import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deliverBatch} from '../supabase/functions/notify_push/delivery';
import {ensurePushSubscription} from '../src/lib/notifications';
import {readFileSync} from 'node:fs';
import {transformSync} from 'esbuild';

test('deployed push entrypoint parses outside the Next TypeScript compilation',()=>{
 assert.doesNotThrow(()=>transformSync(readFileSync('supabase/functions/notify_push/index.ts','utf8'),{loader:'ts'}));
});

test('partial push failures preserve successful devices and retry only failed deliveries',async()=>{
 const sent:string[]=[];const persisted:string[][]=[];const expired:string[]=[];
 const first=await deliverBatch({recipients:[{id:'ok'},{id:'retry'},{id:'expired'}],delivered:[],send:async r=>{sent.push(r.id);if(r.id==='retry')throw {statusCode:503};if(r.id==='expired')throw {statusCode:410};},onSent:async ids=>{persisted.push(ids);},onExpired:async r=>{expired.push(r.id);}});
 assert.deepEqual(first.delivered,['ok']);assert.deepEqual(expired,['expired']);assert.deepEqual(first.failures,[{id:'retry',status:503}]);assert.deepEqual(persisted,[['ok']]);
 sent.length=0;
 const next=await deliverBatch({recipients:[{id:'ok'},{id:'retry'}],delivered:first.delivered,send:async r=>{sent.push(r.id);},onSent:async()=>{},onExpired:async()=>{}});
 assert.deepEqual(sent,['retry']);assert.deepEqual(next.delivered,['ok','retry']);assert.equal(next.failures.length,0);
});

test('subscription sync retains a valid subscription and surfaces failed server registration',async t=>{
 const originals=['Notification','navigator','window','fetch'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)] as const);
 t.after(()=>{for(const [key,descriptor] of originals){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}});
 const key='BN78Dz6xgilZm5NbwO5tZiCW2z9n_MGedQRMZgT-47Gyo8ed9B2H_44YdTzFi8K8p9cNiAPcFALT3fFw9M2GSkU';
 let unsubscribe=0,subscribe=0,registrations=0;
 const sub={options:{applicationServerKey:Buffer.from(key,'base64url')},unsubscribe:async()=>{unsubscribe++;},toJSON:()=>({endpoint:'https://push.example/device',keys:{p256dh:'key',auth:'auth'}})};
 Object.defineProperty(globalThis,'Notification',{configurable:true,value:{permission:'granted'}});
 Object.defineProperty(globalThis,'window',{configurable:true,value:{PushManager:{}}});
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{serviceWorker:{ready:Promise.resolve({pushManager:{getSubscription:async()=>sub,subscribe:async()=>{subscribe++;return sub;}}})}}});
 Object.defineProperty(globalThis,'fetch',{configurable:true,value:async()=>{registrations++;return new Response('{}',{status:200});}});
 await Promise.all([ensurePushSubscription('shop'),ensurePushSubscription('shop')]);
 assert.equal(registrations,1);assert.equal(subscribe,0);assert.equal(unsubscribe,0);
 Object.defineProperty(globalThis,'fetch',{configurable:true,value:async()=>new Response('{}',{status:401})});
 await assert.rejects(ensurePushSubscription('shop'),/Không lưu được thiết bị/);
 assert.equal(unsubscribe,0);
});
