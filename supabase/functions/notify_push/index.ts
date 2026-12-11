import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webPush from "npm:web-push@3.6.7";
import { messageForRecipient } from "./recipient.ts";

const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY")!;
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY")!;

webPush.setVapidDetails(
  "mailto:innoir.store@gmail.com",
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY
);

serve(async (req) => {
  try {
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const body = await req.json();
    const incoming = body.record;
    const table = body.table;
    
    if (!incoming || !incoming.shop_id || !incoming.id || !['orders','expenses'].includes(table)) {
      return new Response("Invalid payload", { status: 400 });
    }
    // Resolve the committed record instead of trusting webhook-supplied details.
    const {data:payload,error:recordError}=await supabaseClient.from(table).select('*').eq('id',incoming.id).eq('shop_id',incoming.shop_id).single();
    if(recordError || !payload)return new Response('Record not found',{status:404});
    if(table==='orders' && payload.status!=='completed')return new Response(JSON.stringify({success:true}),{headers:{'Content-Type':'application/json'}});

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

    const notificationPayload = {
      title,
      options: {
        body: bodyText,
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
      }
    };

    const sendPromises = notifySubs.flatMap((sub: { id: string; user_id: string; endpoint: string; p256dh: string; auth: string }) => {
      const scopedPayload=messageForRecipient({userId:sub.user_id,role:roles.get(sub.user_id) as string|undefined,actorId:payload.user_id||payload.actor_id,table,items:consignedItems||[],general:notificationPayload});
      if(!scopedPayload)return [];
      const pushSubscription = {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.p256dh,
          auth: sub.auth
        }
      };
      
      return [webPush.sendNotification(pushSubscription, JSON.stringify(scopedPayload))
        .catch(async (err: Error & { statusCode?: number }) => {
          if (err.statusCode === 410 || err.statusCode === 404) {
            // Subscription expired or invalid
            await supabaseClient.from("push_subscriptions").delete().eq("id", sub.id);
          } else {
            console.error("Error sending push notification:", err);
          }
        })];
    });

    await Promise.all(sendPromises);

    return new Response(JSON.stringify({ success: true }), {
      headers: { "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error: unknown) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }), {
      headers: { "Content-Type": "application/json" },
      status: 400,
    });
  }
});
