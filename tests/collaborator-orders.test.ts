import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collaboratorOrders} from '../src/lib/collaborator-orders';
import {seed,STAFF,COLLABORATOR} from '../src/lib/demo';
import type {Order} from '../src/lib/types';

test('collaborator history shows their net portion of staff-sold mixed orders',()=>{
 const s=seed();
 const order:Order={id:'mixed',number:'IO-1',user_id:STAFF,shift_id:'staff-shift',created_at:new Date().toISOString(),status:'completed',total:600000,cash:100000,transfer:500000,card:0,payment_method:'bank_transfer',discount:100000,note:'Private shop note',cost_total:12345,
 lines:[{product_id:'own',name:'Own shirt',variant:'M',price:350000,quantity:1,collaborator_id:COLLABORATOR},{product_id:'other',name:'Private other goods',variant:'L',price:350000,quantity:1,collaborator_id:'another'}]};
 const history=collaboratorOrders([order],COLLABORATOR,s.members);
 assert.equal(history.length,1);const projected=history[0];
 assert.equal(projected.total,300000);assert.equal(projected.discount,50000);assert.equal(projected.cash,50000);assert.equal(projected.transfer,250000);assert.equal(projected.card,0);
 assert.equal(projected.lines.length,1);assert.equal(projected.lines[0].net_total,300000);assert.equal(projected.seller_name,'Hoàng Nam');
 assert.equal(projected.note,'');assert.equal(projected.cost_total,undefined);assert.ok(!JSON.stringify(projected).includes('Private other goods'));
 assert.deepEqual(collaboratorOrders([order],'unrelated',s.members),[]);
});
