import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seed, reduceCommand } from '../src/lib/demo';
import { inventoryEntry } from '../src/lib/inventory-history';
import type { Order, Movement } from '../src/lib/types';

test('inventory history links the actual order and allocates its discount to the product',()=>{
 const s=seed();const product=s.products[0];
 const order:Order={id:crypto.randomUUID(),number:'IO-QA',user_id:s.user.id,created_at:new Date().toISOString(),status:'completed',total:750000,cash:750000,transfer:0,card:0,payment_method:'cash',discount:250000,note:'',lines:[{product_id:product.id,name:'Tên lúc bán',variant:'Đen / M',quantity:1,price:400000},{product_id:crypto.randomUUID(),name:'Khác',variant:'M',quantity:1,price:600000}]};
 s.orders=[order];
 const movement:Movement={id:crypto.randomUUID(),product_id:product.id,quantity:-1,reason:'Bán hàng',created_at:order.created_at,order_id:order.id,stock_after:4};
 const entry=inventoryEntry(movement,s);
 assert.equal(entry.order?.number,'IO-QA');assert.equal(entry.productName,'Tên lúc bán');assert.equal(entry.stockAfter,4);assert.equal(entry.itemTotal,300000);
 product.stock=99;assert.equal(inventoryEntry(movement,s).stockAfter,4);
 s.orders=[];assert.equal(inventoryEntry(movement,s).order,undefined);assert.equal(inventoryEntry(movement,s).itemTotal,undefined);
});

test('demo sales and returns freeze stock balances and reference their order',()=>{
 let s=seed();const product=s.products[0];const id=crypto.randomUUID();
 s=reduceCommand(s,{type:'checkout',payload:{id,lines:[{product_id:product.id,quantity:1,price:product.price}],cash:product.price,transfer:0,card:0,payment_method:'cash',discount:0,note:'',occurred_at:new Date().toISOString(),offline:false}});
 assert.equal(s.movements[0].order_id,id);assert.equal(s.movements[0].stock_after,product.stock-1);
 s=reduceCommand(s,{type:'cancel',payload:{id,reason:'Đổi ý'}});
 assert.equal(s.movements[0].order_id,id);assert.equal(s.movements[0].stock_after,product.stock);
 assert.equal(s.movements[1].stock_after,product.stock-1);
});
