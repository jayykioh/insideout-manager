import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webPush from "npm:web-push@3.6.7";
import { messageForRecipient, shiftCloseAdminMessage, type ShiftCloseDetails, type PushMessage } from "./recipient.ts";
import { deliverBatch } from "./delivery.ts";

const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY")!;
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY")!;

webPush.setVapidDetails(
  "mailto:innoir.store@gmail.com",
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY
);

serve(async (req) => {
  const webhookSecret=Deno.env.get('INSIDEOUT_PUSH_WEBHOOK_SECRET');
  if(!webhookSecret || req.headers.get('x-insideout-webhook')!==webhookSecret)return new Response('Unauthorized webhook',{status:401});
  const supabaseClient=createClient(Deno.env.get('SUPABASE_URL')||'',Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'');
  let job:{id:string;attempts:number;delivered_subscription_ids:string[]}|null=null;
  try {

    const body = await req.json();
    const incoming = body.record;
    const table = body.table;
    
    if (!incoming || !incoming.shop_id || !incoming.id || !['orders','expenses','shifts'].includes(table)) {
      return new Response("Invalid payload", { status: 400 });
    }
    const lookup=await supabaseClient.from('push_notification_jobs').select('id').eq('record_id',incoming.id).eq('shop_id',incoming.shop_id).eq('source_table',table).maybeSingle();
    if(lookup.error)throw lookup.error;
    if(!lookup.data)return new Response(JSON.stringify({success:true,skipped:'not_queued'}),{status:202});
    const claimed=await supabaseClient.rpc('claim_push_job',{p_id:lookup.data.id});
    if(claimed.error)throw claimed.error;
    job=claimed.data;
    if(!job)return new Response(JSON.stringify({success:true,skipped:'already_claimed_or_complete'}),{status:202});
    // Resolve the committed record instead of trusting webhook-supplied details.
    const {data:payload,error:recordError}=await supabaseClient.from(table).select('*').eq('id',incoming.id).eq('shop_id',incoming.shop_id).single();
    if(recordError)throw recordError;
    if(!payload || (table==='orders' && payload.status!=='completed') || (table==='shifts' && !['submitted','approved'].includes(payload.status))){
      await supabaseClient.from('push_notification_jobs').update({status:'skipped',completed_at:new Date().toISOString(),last_error:'Record no longer eligible'}).eq('id',job.id);
      return new Response(JSON.stringify({success:true,skipped:true}));
    }

    const { data: subscriptions, error } = await supabaseClient
      .from("push_subscriptions")
      .select("*")
      .eq("shop_id", payload.shop_id);

    if (error) {
      throw error;
    }

    // Identify if it's an order or expense based on the table name
    const title = "Thông báo mới";
    let bodyText = "";
    let shiftDetails: ShiftCloseDetails | null = null;
    if (table === 'shifts') {
      const details = await supabaseClient.rpc('shift_close_notification_details', {p_shop: payload.shop_id, p_shift: payload.id});
      if (details.error) throw details.error;
      if (!details.data) throw Error('Closed shift details not found');
      shiftDetails = details.data;
    }

    // Filter out the person who created the action
    const notifySubs = subscriptions.filter((sub: { user_id: string }) => {
      if (payload.user_id && sub.user_id === payload.user_id) return false;
      if (payload.actor_id && sub.user_id === payload.actor_id) return false; // for expenses
      return true;
    });
    const recipientIds = notifySubs.map((sub: { user_id: string }) => sub.user_id);
    const { data: recipients, error: recipientsError } = recipientIds.length
      ? await supabaseClient.from("members").select("id,role").eq("shop_id", payload.shop_id).eq("active", true).in("id", recipientIds)
      : { data: [], error: null };
    if (recipientsError) throw recipientsError;
    const roles = new Map((recipients || []).map((member: { id: string; role: string }) => [member.id, member.role]));
    const { data: consignedItems, error: itemsError } = table === "orders"
      ? await supabaseClient.from("order_items").select("collaborator_id,name,quantity").eq("shop_id", payload.shop_id).eq("order_id", payload.id).not("collaborator_id", "is", null)
      : { data: [], error: null };
    if (itemsError) throw itemsError;

    if (table === "orders") {
      const moneyFmt = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(payload.total);
      
      let sellerName = "Nhân viên";
      if (payload.user_id) {
        const { data: member } = await supabaseClient
          .from("members")
          .select("name")
          .eq("id", payload.user_id)
          .single();
        if (member) sellerName = member.name;
      }
      
      const methods = [];
      if (Number(payload.cash) > 0) methods.push("Tiền mặt");
      if (Number(payload.transfer) > 0) methods.push("Chuyển khoản");
      if (Number(payload.card) > 0) methods.push("Quẹt thẻ");
      const methodText = methods.join(" + ") || "Khác";

      bodyText = `Người bán: ${sellerName}\nĐơn hàng mới: ${moneyFmt}\nThanh toán: ${methodText}\nMã đơn: ${payload.number || payload.id.slice(0,8).toUpperCase()}`;
    } else if (table === "expenses") {
      bodyText = `Chi phí mới: ${new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(payload.amount)} - ${payload.note}`;
    }

    const notificationPayload: PushMessage = shiftDetails ? shiftCloseAdminMessage(shiftDetails) : {
      title,
      options: {
        body: bodyText,
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        data: {url:table==='orders'?'/orders':'/finance'},
      }
    };

    const eligibleSubs = notifySubs.flatMap((sub: { id: string; user_id: string; endpoint: string; p256dh: string; auth: string }) => {
      const scopedPayload=messageForRecipient({userId:sub.user_id,role:roles.get(sub.user_id) as string|undefined,actorId:payload.user_id||payload.actor_id,table,items:consignedItems||[],general:notificationPayload,employeeName:shiftDetails?.employee_name});
      if(!scopedPayload)return [];
      return [{...sub,message:scopedPayload}];
    });
    const jobId=job.id;
    const result=await deliverBatch({recipients:eligibleSubs,delivered:job.delivered_subscription_ids,
      send:sub=>webPush.sendNotification({endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}},JSON.stringify({...sub.message,options:{...sub.message.options,tag:'io-push-'+jobId}}),{TTL:86400,urgency:'high',timeout:10000}),
      onSent:async ids=>{const saved=await supabaseClient.from('push_notification_jobs').update({delivered_subscription_ids:ids,sent_count:ids.length}).eq('id',jobId);if(saved.error)throw saved.error;},
      onExpired:async sub=>{await supabaseClient.from('push_subscriptions').delete().eq('id',sub.id).eq('endpoint',sub.endpoint).eq('p256dh',sub.p256dh);},
    });
    const status=result.failures.length?(job.attempts>=5?'failed':'pending'):eligibleSubs.length?'sent':'skipped';
    const saved=await supabaseClient.from('push_notification_jobs').update({status,recipient_count:eligibleSubs.length,sent_count:result.delivered.length,expired_count:result.expired,
      last_error:result.failures.length?JSON.stringify(result.failures):eligibleSubs.length?null:'No eligible registered device',next_attempt_at:new Date(Date.now()+60000).toISOString(),completed_at:['sent','skipped','failed'].includes(status)?new Date().toISOString():null}).eq('id',job.id);
    if(saved.error)throw saved.error;
    console.log(JSON.stringify({event:'push_delivery',job_id:job.id,table,status,recipients:eligibleSubs.length,sent:result.delivered.length,expired:result.expired,failed:result.failures.length}));

    return new Response(JSON.stringify({ success: result.failures.length===0,status,sent:result.delivered.length }), {
      headers: { "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error: unknown) {
    const message=error && typeof error==='object' && 'message' in error ? String(error.message) : String(error);
    if(job)await supabaseClient.from('push_notification_jobs').update({status:job.attempts>=5?'failed':'pending',last_error:message,next_attempt_at:new Date(Date.now()+60000).toISOString()}).eq('id',job.id);
    return new Response(JSON.stringify({ error: message }), {
      headers: { "Content-Type": "application/json" },
      status: 400,
    });
  }
});
