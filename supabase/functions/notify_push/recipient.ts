export type ConsignedItem = {collaborator_id:string;name:string;quantity:number};
export type PushMessage = {title:string;options:{body:string;icon:string;badge:string;data?:{url:string}}};

// A collaborator payload is built from their own lines, never the whole order.
export function messageForRecipient(input:{userId:string;role?:string;actorId?:string;table:string;items:ConsignedItem[];general:PushMessage}):PushMessage|null {
  if(!input.role || input.userId===input.actorId)return null;
  if(input.role==='collaborator'){
    if(input.table!=='orders')return null;
    const ownItems=input.items.filter(item=>item.collaborator_id===input.userId);
    if(!ownItems.length)return null;
    return {title:'Sản phẩm ký gửi vừa bán',options:{
      body:`${ownItems.map(item=>`${item.name} ×${item.quantity}`).join(', ')} · Xem doanh thu trong Báo cáo`,
      icon:'/icons/icon-192.png',badge:'/icons/icon-192.png',data:{url:'/collaborator/reports'},
    }};
  }
  return input.role==='admin'||input.role==='staff' ? input.general : null;
}
