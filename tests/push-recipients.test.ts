import {test} from 'node:test';
import assert from 'node:assert/strict';
import {messageForRecipient} from '../supabase/functions/notify_push/recipient';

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
