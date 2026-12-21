import {test} from 'node:test';
import assert from 'node:assert/strict';
import {notifyShiftClose} from '../src/lib/notifications';

test('the local closing notification contains the employee name and no sales or reconciliation detail',async t=>{
 const descriptors=['Notification','navigator'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)] as const);
 t.after(()=>{for(const [key,value] of descriptors){if(value)Object.defineProperty(globalThis,key,value);else Reflect.deleteProperty(globalThis,key);}});
 const shown:{title:string;options:NotificationOptions}[]=[];
 Object.defineProperty(globalThis,'Notification',{configurable:true,value:{permission:'granted'}});
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{serviceWorker:{ready:Promise.resolve({showNotification:async(title:string,options:NotificationOptions)=>{shown.push({title,options});}})}}});
 await notifyShiftClose('em Híu');
 assert.equal(shown.length,1);assert.equal(shown[0].title,'em Híu đã kết ca 🌷');
 assert.ok(shown[0].options.body?.includes('Cảm ơn em Híu'));assert.ok(shown[0].options.body?.includes('Về nhà cẩn thận'));
 assert.equal(shown[0].options.data.url,'/shift');
 assert.ok(!/doanh thu|dự kiến|thực đếm|chênh lệch|₫/i.test(JSON.stringify(shown)));
});
