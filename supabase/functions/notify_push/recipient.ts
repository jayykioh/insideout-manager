export type ConsignedItem = {collaborator_id:string;name:string;quantity:number};
export type PushMessage = {title:string;options:{body:string;icon:string;badge:string;data?:{url:string}}};

export function shiftCloseStaffMessage(employeeName: string): PushMessage {
  const name = employeeName.trim() || "Nhân viên";
  return {
    title: `${name} đã kết ca 🌷`,
    options: {
      body: `Cảm ơn ${name} vì một ngày làm việc chăm chỉ nha! Về nhà cẩn thận, ăn ngon và nghỉ ngơi thật ấm áp nhé 💛`,
      icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: {url: '/shift'},
    },
  };
}

export type ShiftCloseDetails = {
  employee_name: string;
  total_sales: number;
  order_count: number;
  expected_cash: number;
  actual_cash: number;
  note: string;
};

export function shiftCloseAdminMessage(details: ShiftCloseDetails): PushMessage {
  const money = (value: number) => new Intl.NumberFormat('vi-VN', {style: 'currency', currency: 'VND', maximumFractionDigits: 0}).format(value);
  const note = Array.from(details.note.trim());
  return {
    title: `${details.employee_name} đã kết ca`,
    options: {
      body: [
        `${details.order_count} đơn · Doanh thu: ${money(details.total_sales)}`,
        `Tiền mặt dự kiến: ${money(details.expected_cash)}`,
        `Thực đếm: ${money(details.actual_cash)}`,
        `Chênh lệch: ${money(details.actual_cash - details.expected_cash)}`,
        ...(note.length ? [`Ghi chú: ${note.slice(0, 200).join('')}${note.length > 200 ? '…' : ''}`] : []),
      ].join('\n'),
      icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: {url: '/admin/attendance'},
    },
  };
}

// A collaborator payload is built from their own lines, never the whole order.
export function messageForRecipient(input:{userId:string;role?:string;actorId?:string;table:string;items:ConsignedItem[];general:PushMessage;employeeName?:string}):PushMessage|null {
  if(!input.role || input.userId===input.actorId)return null;
  if(input.table==='shifts'){
    if(input.role==='admin')return input.general;
    // Build a fresh public message: never inherit any financial fields or note.
    return input.role==='staff' ? shiftCloseStaffMessage(input.employeeName || 'Nhân viên') : null;
  }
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
