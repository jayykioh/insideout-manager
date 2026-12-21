import {test} from 'node:test';
import assert from 'node:assert/strict';
import {messageForRecipient,shiftCloseAdminMessage,shiftCloseStaffMessage} from '../supabase/functions/notify_push/recipient';

const general={title:'Đơn mới',options:{body:'Tổng đơn 9.000.000đ',icon:'icon',badge:'badge'}};
const items=[{collaborator_id:'alice',name:'Áo Alice',quantity:2},{collaborator_id:'bob',name:'Áo Bob',quantity:1}];
test('each collaborator receives only their own lines in a mixed order',()=>{
  for(const [userId,own,other] of [['alice','Áo Alice','Áo Bob'],['bob','Áo Bob','Áo Alice']]){
    const result=messageForRecipient({userId,role:'collaborator',table:'orders',items,general});
    assert.ok(result);assert.ok(result.options.body.includes(own));assert.ok(!result.options.body.includes(other));assert.ok(!result.options.body.includes('9.000.000'));
    assert.equal(result.options.data?.url,'/collaborator/reports');
  }
});
test('collaborators receive no unrelated orders, shop-only orders or expenses',()=>{
  assert.equal(messageForRecipient({userId:'charlie',role:'collaborator',table:'orders',items,general}),null);
  assert.equal(messageForRecipient({userId:'alice',role:'collaborator',table:'orders',items:[],general}),null);
  assert.equal(messageForRecipient({userId:'alice',role:'collaborator',table:'expenses',items,general}),null);
});
test('unrecognized and inactive recipients fail closed while admin behavior stays intact',()=>{
  assert.equal(messageForRecipient({userId:'alice',table:'orders',items,general}),null);
  assert.equal(messageForRecipient({userId:'alice',role:'unknown',table:'orders',items,general}),null);
  assert.equal(messageForRecipient({userId:'alice',role:'admin',actorId:'alice',table:'orders',items,general}),null);
  assert.equal(messageForRecipient({userId:'manager',role:'admin',table:'orders',items,general}),general);
});

test('shift close details go only to administrators; staff receive a fresh friendly message',()=>{
 const details={employee_name:'Linh',total_sales:9000000,order_count:42,expected_cash:3000000,actual_cash:2900000,note:'Ghi chú đối soát riêng tư'};
 const admin=shiftCloseAdminMessage(details);
 const base={actorId:'linh',table:'shifts',items:[],general:admin,employeeName:details.employee_name};
 assert.equal(messageForRecipient({...base,userId:'manager',role:'admin'}),admin);
 assert.ok(admin.options.body.includes('9.000.000'));assert.ok(admin.options.body.includes('3.000.000'));assert.ok(admin.options.body.includes('2.900.000'));assert.ok(admin.options.body.includes('-100.000'));assert.ok(admin.options.body.includes(details.note));
 assert.equal(admin.options.data?.url,'/admin/attendance');
 const staff=messageForRecipient({...base,userId:'other-staff',role:'staff'})!;
 assert.deepEqual(staff,shiftCloseStaffMessage('Linh'));
 assert.equal(staff.title,'Linh đã kết ca 🌷');
 assert.ok(staff.options.body.includes('Cảm ơn Linh'));assert.ok(staff.options.body.includes('Về nhà cẩn thận'));
 const serialized=JSON.stringify(staff);
 for(const privateText of ['9.000.000','3.000.000','2.900.000','100.000','42',details.note,'Doanh thu','Thực đếm','Chênh lệch'])assert.ok(!serialized.includes(privateText),privateText);
 assert.equal(staff.options.data?.url,'/shift');
 for(const role of ['collaborator','unknown',undefined])assert.equal(messageForRecipient({...base,userId:'other',role}),null);
 assert.equal(messageForRecipient({...base,userId:'linh',role:'staff'}),null);
});

test('admin shift notes fit in push payloads while blank employee names stay readable',()=>{
 const message=shiftCloseAdminMessage({employee_name:'Linh',total_sales:0,order_count:0,expected_cash:0,actual_cash:0,note:'💛'.repeat(5000)});
 assert.ok(message.options.body.endsWith('…'));assert.ok(Buffer.byteLength(JSON.stringify(message))<4096);
 assert.equal(shiftCloseStaffMessage('  ').title,'Nhân viên đã kết ca 🌷');
});
