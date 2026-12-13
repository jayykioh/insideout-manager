import type {Member,Order} from './types';
import {netLineAmounts} from './report-metrics';

export function collaboratorOrders(orders:Order[],owner:string,members:Member[]):Order[]{
  return orders.flatMap<Order>(order=>{
    const amounts=netLineAmounts(order);
    const lines=order.lines.flatMap((line,index)=>line.collaborator_id===owner?[{...line,net_total:amounts[index]}]:[]);
    if(!lines.length)return [];
    const total=lines.reduce((sum,line)=>sum+line.net_total,0);
    // Match SQL payment-remainder ties in method-name order.
    const [transfer,card,cash]=netLineAmounts({...order,total,lines:[order.transfer,order.card,order.cash].map(price=>({product_id:'',name:'',variant:'',quantity:1,price}))});
    return [{id:order.id,number:order.number,created_at:order.created_at,user_id:order.user_id,
      seller_name:members.find(m=>m.id===order.user_id)?.name||order.seller_name||'Nhân viên cũ',
      status:order.status,scope:'collaborator',total,discount:lines.reduce((sum,line)=>sum+line.price*line.quantity,0)-total,
      lines,cash,transfer,card,payment_method:card>0?'card':transfer>0?'bank_transfer':'cash',note:order.user_id===owner?order.note:'',sync:order.sync}];
  }).sort((a,b)=>b.created_at.localeCompare(a.created_at));
}
