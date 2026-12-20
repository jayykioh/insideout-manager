import { openDB } from "idb";
import { seed, reduceCommand, staffSnapshot } from "./demo";
import type { Snapshot, Command, Member, Checkout, ConsignmentState, ConsignmentFee, CollaboratorSpending } from "./types";
import { netLineAmounts } from "./report-metrics";
import { unsubscribeFromPush } from "./notifications";
import { consignmentProductSchema } from "./domain";
import { businessDay } from "./domain";
import type { ConsignmentReport } from "./types";
import type { Product, ConsignmentSalesPage } from "./types";
import { checkoutSchema } from "./domain";
import { withPendingOrders } from "./pos-orders";
const db = () =>
  openDB("insideout-v1", 1, {
    upgrade(db) {
      db.createObjectStore("kv");
      db.createObjectStore("outbox", { keyPath: "id" });
    },
  });
export async function request(path: string, body?: unknown) {
  const r = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const data = await r.json();
  if (!r.ok) throw Object.assign(Error(data.error || "Không kết nối được máy chủ."), {status:r.status});
  return data;
}
export function isDemo() {
  return (
    typeof window !== "undefined" &&
    sessionStorage.getItem("io-demo") === "true"
  );
}
export async function demoLogin(memberId: string) {
  const store = await db();
  const s: Snapshot = (await store.get("kv", "demo")) || seed();
  const user = s.members.find((x) => x.id === memberId && x.active);
  if (!user) throw Error("Hồ sơ không hoạt động.");
  s.user = user;
  await store.put("kv", s, "demo");
  sessionStorage.setItem("io-demo", "true");
  sessionStorage.setItem("io-user", user.id);
  return user;
}
export async function profiles(): Promise<Member[]> {
  if (isDemo()) {
    const store = await db();
    return ((await store.get("kv", "demo")) || seed()).members;
  }
  return request("auth/profiles");
}
let snapshotPromise: Promise<Snapshot> | null = null;
export async function snapshot(fresh = false): Promise<Snapshot> {
  if (fresh && snapshotPromise) await snapshotPromise.catch(() => {});
  if (snapshotPromise) return snapshotPromise;
  snapshotPromise = (async () => {
    try {
      const store = await db();
      if (isDemo()) {
        const s: Snapshot = (await store.get("kv", "demo")) || seed();
        const user=s.members.find(m=>m.id===sessionStorage.getItem("io-user")&&m.active);
        if (!user) throw Error("AUTH_REQUIRED");
        s.user=user;
        return staffSnapshot(s);
      }
      try {
        const s = await request("state");
        const safe:Snapshot={...s,members:[s.user],products:s.products.map(({cost,...p}:Snapshot['products'][number])=>{void cost;return p;}),orders:s.orders.filter((o:Snapshot['orders'][number])=>s.user.role==='collaborator'||o.user_id===s.user.id).map(({cost_total,...o}:Snapshot['orders'][number])=>{void cost_total;return o;}),shifts:s.shifts.filter((sh:Snapshot['shifts'][number])=>sh.user_id===s.user.id),expenses:[],audit:[],movements:[],pay_rules:[],payroll_periods:[],devices:[],consignment_fees:[],collaborator_spending:[],consignment_requests:[],reconciliation_checkpoints:[],reconciliation_movements:[]};
        await store.put("kv", safe, "cache");
        return withPendingOrders(s, await pending());
      } catch (e) {
        if (!navigator.onLine) {
          const cached = await store.get("kv", "cache");
          if (cached && sessionStorage.getItem("io-user") === cached.user.id)
            return withPendingOrders(cached, await pending());
        }
        throw e;
      }
    } finally {
      snapshotPromise = null;
    }
  })();
  return snapshotPromise;
}
export async function execute(command: Command) {
  if (isDemo()) {
    const store = await db();
    const tx=store.transaction('kv','readwrite');
    const s: Snapshot = (await tx.store.get("demo")) || seed();
    const user=s.members.find(m=>m.id===sessionStorage.getItem('io-user')&&m.active);
    if (!user) {tx.abort();throw Error("AUTH_REQUIRED");}
    s.user=user;
    const updated = reduceCommand(s, command);
    await tx.store.put(updated, "demo");
    await tx.done;
    return;
  }
  await request("command", command);
}
export async function consignmentState(ownerId?: string): Promise<ConsignmentState> {
  if (!isDemo()) return request(`consignment/state${ownerId ? `?owner=${encodeURIComponent(ownerId)}` : ""}`);
  const store = await db();
  const s: Snapshot = (await store.get("kv", "demo")) || seed();
  const actor = s.members.find(m => m.id === sessionStorage.getItem("io-user") && m.active);
  const owner = s.members.find(m => m.id === (ownerId || actor?.id) && m.role === "collaborator");
  if (!actor || !owner || (actor.role !== "admin" && actor.id !== owner.id)) throw Error("FORBIDDEN");
  const sales = s.orders.filter(o => o.status === "completed").flatMap(o => {
    const allocated = netLineAmounts(o);
    return o.lines.flatMap((line, index) => (line.collaborator_id || s.products.find(p => p.id === line.product_id)?.collaborator_id) === owner.id ? [{product_id:line.product_id,name:line.name,variant:line.variant,quantity:line.quantity,amount:allocated[index],created_at:o.created_at,order_number:o.number,seller_id:o.user_id,seller_name:s.members.find(m=>m.id===o.user_id)?.name || "Nhân viên cũ"}] : []);
  }).sort((a,b) => b.created_at.localeCompare(a.created_at));
  const productSales = new Map<string,{product_id:string;units:number;revenue:number}>();
  for (const sale of sales) { const item = productSales.get(sale.product_id) || {product_id:sale.product_id,units:0,revenue:0}; item.units += sale.quantity; item.revenue += sale.amount; productSales.set(sale.product_id,item); }
  return {owner,products:s.products.filter(p => p.collaborator_id === owner.id),revenue:sales.reduce((n,x) => n+x.amount,0),units_sold:sales.reduce((n,x) => n+x.quantity,0),product_sales:[...productSales.values()],sales,spending:(s.collaborator_spending || []).filter(x => x.collaborator_id === owner.id),fees:(s.consignment_fees || []).filter(x => x.collaborator_id === owner.id),requests:(s.consignment_requests || []).filter(x => x.collaborator_id === owner.id)};
}
export async function consignmentSales(offset = 0): Promise<ConsignmentSalesPage> {
  if (!isDemo()) return request(`consignment/sales?offset=${offset}`);
  const state = await consignmentState();
  return {total:state.sales.length,sales:state.sales.slice(offset,offset+25)};
}
export async function consignmentReport(from:string|null,to:string|null,offset=0):Promise<ConsignmentReport> {
  const params=new URLSearchParams({offset:String(offset)});
  if(from&&to){params.set('from',from);params.set('to',to);}
  if(!isDemo())return request(`consignment/report?${params}`);
  const state=await consignmentState();
  const inRange=(at:string)=>{const day=businessDay(at);return (!from||day>=from)&&(!to||day<=to);};
  const sales=state.sales.filter(s=>inRange(s.created_at));
  const store=await db();const data:Snapshot=await store.get('kv','demo');
  const revenue=sales.reduce((n,s)=>n+s.amount,0);
  const gross=sales.reduce((n,s)=>n+(data.orders.find(o=>o.number===s.order_number)?.lines.find(l=>l.product_id===s.product_id)?.price||0)*s.quantity,0);
  const aggregate=(key:(s:typeof sales[number])=>string)=>{
    const groups=new Map<string,typeof sales>();for(const s of sales){const k=key(s);groups.set(k,[...(groups.get(k)||[]),s]);}
    return [...groups].map(([key,items])=>({key,items,units:items.reduce((n,s)=>n+s.quantity,0),revenue:items.reduce((n,s)=>n+s.amount,0),orders:new Set(items.map(s=>s.order_number)).size}));
  };
  return {total:sales.length,sales:sales.slice(offset,offset+25),revenue,gross,discount:gross-revenue,units:sales.reduce((n,s)=>n+s.quantity,0),orders:new Set(sales.map(s=>s.order_number)).size,commission:Math.round(revenue*.05),
    spending:state.spending.filter(s=>inRange(s.created_at)).reduce((n,s)=>n+s.amount,0),fees_paid:state.fees.filter(f=>f.paid_at&&inRange(f.paid_at)).reduce((n,f)=>n+f.amount,0),
    products:aggregate(s=>s.product_id+'|'+s.name+'|'+s.variant).map(g=>({product_id:g.items[0].product_id,name:g.items[0].name,variant:g.items[0].variant,units:g.units,revenue:g.revenue})).sort((a,b)=>b.revenue-a.revenue),
    sellers:aggregate(s=>s.seller_id||'').map(g=>({seller_id:g.key,seller_name:g.items[0].seller_name||'Nhân viên cũ',units:g.units,orders:g.orders,revenue:g.revenue})).sort((a,b)=>b.revenue-a.revenue),
    days:aggregate(s=>businessDay(s.created_at)).map(g=>({day:g.key,units:g.units,orders:g.orders,revenue:g.revenue})).sort((a,b)=>b.day.localeCompare(a.day)),
    months:aggregate(s=>businessDay(s.created_at).slice(0,7)).map(g=>({month:g.key,units:g.units,orders:g.orders,revenue:g.revenue})).sort((a,b)=>b.month.localeCompare(a.month))};
}
export async function saveConsignmentProduct(payload: unknown) {
  const input = consignmentProductSchema.parse(payload);
  if (!isDemo()) return request("consignment/product",input);
  const store = await db();
  const s: Snapshot = (await store.get("kv","demo")) || seed();
  const actor=s.members.find(m=>m.id===sessionStorage.getItem("io-user")&&m.active);
  if (actor?.role!=="collaborator") throw Error("FORBIDDEN");
  const existing=s.products.find(p=>p.id===input.id);
  if(input.id && existing?.collaborator_id!==actor.id) throw Error("Sản phẩm không thuộc tài khoản này.");
  if(s.products.some(p=>p.sku===input.sku&&p.id!==input.id)) throw Error("SKU đã tồn tại.");
  const id=existing?.id || crypto.randomUUID();
  if(existing) {
    const changed=input.expected_stock!==undefined&&input.stock!==input.expected_stock;
    if(changed&&existing.stock!==input.expected_stock)throw Error("Tồn kho đã thay đổi. Đóng và mở lại sản phẩm để kiểm tra số lượng mới.");
    if(changed)s.movements.unshift({id:crypto.randomUUID(),product_id:id,quantity:input.stock-existing.stock,stock_after:input.stock,reason:"Sửa số lượng trong sản phẩm",created_at:new Date().toISOString()});
    Object.assign(existing,{...input,stock:changed?input.stock:existing.stock});
  }
  else s.products.unshift({...input,id,sale_type:"collaborator",collaborator_id:actor.id} as Product);
  await store.put("kv",s,"demo");
  return {id};
}
export async function uploadConsignmentPhoto(id:string,file:File) {
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024)throw Error('Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB.');
  const bitmap=await createImageBitmap(file);
  const canvas=document.createElement('canvas');canvas.width=800;canvas.height=800;
  const side=Math.min(bitmap.width,bitmap.height);
  canvas.getContext('2d')!.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,800,800);bitmap.close();
  if(isDemo()){
    const store=await db();const s:Snapshot=await store.get('kv','demo');
    const actor=s.members.find(m=>m.id===sessionStorage.getItem('io-user')&&m.active);
    const product=s.products.find(p=>p.id===id&&p.collaborator_id===actor?.id);
    if(actor?.role!=='collaborator'||!product)throw Error('FORBIDDEN');
    product.image_url=canvas.toDataURL('image/webp',.85);await store.put('kv',s,'demo');return;
  }
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('Không xử lý được ảnh.')),'image/webp',.85));
  const body=new FormData();body.set('id',id);body.set('kind','product');body.set('file',blob,'image.webp');
  const response=await fetch('/api/assets',{method:'POST',body});const result=await response.json();
  if(!response.ok)throw Error(result.error || 'Không tải được ảnh.');
}
export async function adjustConsignmentStock(product_id:string,quantity:number,reason:string) {
  if(!isDemo()) return request("consignment/stock",{product_id,quantity,reason});
  const store=await db();const s:Snapshot=await store.get("kv","demo");
  const actor=s.members.find(m=>m.id===sessionStorage.getItem("io-user")&&m.active);
  const p=s.products.find(p=>p.id===product_id&&p.collaborator_id===actor?.id);
  if(actor?.role!=="collaborator"||!p||!Number.isInteger(quantity)||quantity===0||p.stock+quantity<0||!reason.trim())throw Error("Điều chỉnh không hợp lệ.");
  p.stock+=quantity;s.movements.unshift({id:crypto.randomUUID(),product_id:p.id,quantity,stock_after:p.stock,reason,created_at:new Date().toISOString()});await store.put("kv",s,"demo");
}
export async function consignmentAction(type:"request_fee"|"set_fee"|"record_spending"|"confirm_fee"|"request_product_change"|"resolve_product_change",payload:{collaborator_id?:string;month?:string;amount?:number;note?:string;product_id?:string;request_id?:string}) {
  if (!isDemo()) return request("consignment/action",{type,payload});
  const store = await db();
  const s: Snapshot = (await store.get("kv", "demo")) || seed();
  const actor = s.members.find(m => m.id === sessionStorage.getItem("io-user") && m.active);
  const owner = s.members.find(m => m.id === (payload.collaborator_id || actor?.id) && m.role === "collaborator");
  if (!actor || !owner || ((type !== "request_fee" && type !== "request_product_change") && actor.role !== "admin") || ((type === "request_fee" || type === "request_product_change") && actor.id !== owner.id)) throw Error("FORBIDDEN");
  const month = payload.month || new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Ho_Chi_Minh"}).slice(0,7)+"-01";
  const fee = (s.consignment_fees ||= []).find(x => x.collaborator_id === owner.id && x.month === month);
  if (type === "set_fee") {
    if (!Number.isSafeInteger(payload.amount) || payload.amount! < 0) throw Error("Phí không hợp lệ.");
    owner.consignment_fee = payload.amount;
  }
  if (type === "record_spending") {
    if (!Number.isSafeInteger(payload.amount) || payload.amount! <= 0 || !payload.note?.trim()) throw Error("Khoản chi không hợp lệ.");
    (s.collaborator_spending ||= []).unshift({id:crypto.randomUUID(),collaborator_id:owner.id,amount:payload.amount!,note:payload.note,created_at:new Date().toISOString()} as CollaboratorSpending & {collaborator_id:string});
  }
  if (type === "request_fee" || type === "confirm_fee") {
    const record = fee || {id:crypto.randomUUID(),collaborator_id:owner.id,month,amount:owner.consignment_fee ?? 4000000,requested_at:null,paid_at:null} as ConsignmentFee & {collaborator_id:string};
    if (type === "request_fee") record.requested_at ||= new Date().toISOString();
    else record.paid_at ||= new Date().toISOString();
    if (!fee) s.consignment_fees!.unshift(record);
  }
  if (type === "request_product_change") {
    if (!s.products.some(product => product.id === payload.product_id && product.collaborator_id === owner.id) || !payload.note?.trim()) throw Error("Yêu cầu không hợp lệ.");
    (s.consignment_requests ||= []).unshift({id:crypto.randomUUID(),collaborator_id:owner.id,product_id:payload.product_id!,note:payload.note!.trim(),created_at:new Date().toISOString(),resolved_at:null});
  }
  if (type === "resolve_product_change") {
    const request = s.consignment_requests?.find(item => item.id === payload.request_id && item.collaborator_id === owner.id && !item.resolved_at);
    if (!request) throw Error("Yêu cầu không tồn tại.");
    request.resolved_at = new Date().toISOString();
  }
  await store.put("kv",s,"demo");
}
export type Pending = {
  id: string;
  shop_id: string;
  actor_id: string;
  payload: Checkout;
  status: "pending" | "attention";
  error?: string;
  created_at: string;
  order?: import("./types").Order;
};
export async function pending(): Promise<Pending[]> {
  return (await db()).getAll("outbox");
}
export async function queueCheckout(s: Snapshot, payload: Checkout, order?: import("./types").Order) {
  await (
    await db()
  ).put("outbox", {
    id: payload.id,
    shop_id: s.shop_id,
    actor_id: s.user.id,
    payload,
    order,
    status: "pending",
    created_at: new Date().toISOString(),
  });
  if('serviceWorker' in navigator){navigator.serviceWorker.ready.then(reg=>{const sync=(reg as ServiceWorkerRegistration & {sync?:{register:(tag:string)=>Promise<void>}}).sync;return sync?.register('insideout-orders');}).catch(()=>{});}
}
let syncPromise: Promise<void> | null = null;
export async function syncQueue(s: Snapshot) {
  if (isDemo() || !navigator.onLine) return;
  const previous = syncPromise;
  const run = (async () => {
    if (previous) await previous;
    if (!navigator.onLine) return;
    const store = await db();
    const items = await pending();
    for (const item of items
      .filter(
        (x) =>
          x.shop_id === s.shop_id &&
          x.actor_id === s.user.id &&
          x.status === "pending",
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at))) {
      try {
        await execute({ type: "checkout", payload: item.payload });
        await store.delete("outbox", item.id);
      } catch (e) {
        const status=(e as Error & {status?:number}).status;
        if (!navigator.onLine || !status || status>=500 || status===401 || status===408 || status===429) break;
        await store.put("outbox", {
          ...item,
          status: "attention",
          error: (e as Error).message,
        });
        break;
      }
    }
  })();
  syncPromise = run;
  try {
    await run;
  } finally {
    if (syncPromise === run) syncPromise = null;
  }
}
export async function submitCheckout(s:Snapshot,payload:Checkout,order?:import("./types").Order){
 checkoutSchema.parse(payload);
 if(isDemo()){await execute({type:'checkout',payload});return true;}
 await queueCheckout(s,payload,order);
 await syncQueue(s);
 const remaining=(await pending()).find(x=>x.id===payload.id);
 if(remaining?.status==='attention'){
  // A definitive server rejection rolled back the sale. Keep the editable
  // cart and remove only this new attempt, so correcting it cannot duplicate it.
  await (await db()).delete('outbox',payload.id);
  throw Error(remaining.error || 'Đơn chưa được lưu. Kiểm tra lại giỏ hàng.');
 }
 return !remaining;
}
export async function retryPending(id: string) {
  const store = await db();
  const item = await store.get("outbox", id);
  if (item)
    await store.put("outbox", { ...item, status: "pending", error: undefined });
}
export async function resolvePending(item:Pending,reason:string){
 await execute({type:'resolve_order',payload:{checkout:item.payload,actor_id:item.actor_id,reason}});
 await (await db()).delete('outbox',item.id);
}
export async function lock() {
  sessionStorage.removeItem("io-user");
  await (await db()).delete("kv", "cache");
  if (!isDemo()) {
    await unsubscribeFromPush();
    await request("auth/lock", {});
  }
}
