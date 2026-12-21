import { shiftCloseStaffMessage } from "../../supabase/functions/notify_push/recipient";

/** Browser-side PWA notification utility.
 *  Keeps all notification logic in one place so components stay clean.
 */

export type NotifPermission = "default" | "granted" | "denied" | "unsupported";

/** Return current permission state (or 'unsupported' if API unavailable). */
export function getPermission(): NotifPermission {
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission as NotifPermission;
}

/** Ask the user for permission and return the resulting state. */
export async function requestPermission(shopId?: string): Promise<NotifPermission> {
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission === "default") {
    try {
      await Notification.requestPermission();
    } catch {
      return "denied";
    }
  }
  
  if (Notification.permission === "granted") {
    // If we have shopId, subscribe to push
    if (shopId) {
      await ensurePushSubscription(shopId);
    }
    return "granted";
  }
  return "denied";
}

let subscriptionSync:Promise<void>|null=null;
export function ensurePushSubscription(shopId:string):Promise<void>{
  if(subscriptionSync)return subscriptionSync;
  subscriptionSync=subscribeToPush(shopId).finally(()=>{subscriptionSync=null;});
  return subscriptionSync;
}
async function subscribeToPush(shopId: string) {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) throw Error('Thiết bị chưa hỗ trợ push. Trên iPhone hãy mở app từ Màn hình chính.');
  if(getPermission()!=='granted')throw Error('Chưa cấp quyền thông báo.');
  let readyTimer:ReturnType<typeof setTimeout>|undefined;
  const reg = await Promise.race([navigator.serviceWorker.ready,new Promise<never>((_,reject)=>{readyTimer=setTimeout(()=>reject(Error('Service worker chưa sẵn sàng. Hãy mở lại PWA và thử lại.')),8000);})]).finally(()=>clearTimeout(readyTimer));
    let sub = await reg.pushManager.getSubscription();
    const key='BN78Dz6xgilZm5NbwO5tZiCW2z9n_MGedQRMZgT-47Gyo8ed9B2H_44YdTzFi8K8p9cNiAPcFALT3fFw9M2GSkU';
    const existingKey=sub?.options.applicationServerKey;
    const existing=existingKey?btoa(String.fromCharCode(...new Uint8Array(existingKey))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''):null;
    if (sub && existing!==key) {
      await sub.unsubscribe();
      sub=null;
    }
    sub ||= await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: "BN78Dz6xgilZm5NbwO5tZiCW2z9n_MGedQRMZgT-47Gyo8ed9B2H_44YdTzFi8K8p9cNiAPcFALT3fFw9M2GSkU"
    });
    
    const subData = sub.toJSON();
    if (subData.endpoint && subData.keys?.p256dh && subData.keys?.auth) {
      const response=await fetch('/api/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: subData.endpoint,
          p256dh: subData.keys.p256dh,
          auth: subData.keys.auth,
          shop_id: shopId
        })
      });
      if(!response.ok)throw Error('Không lưu được thiết bị nhận thông báo. Hãy đăng nhập và thử bật lại.');
    }else throw Error('Không tạo được đăng ký push trên thiết bị.');
}
export async function unsubscribeFromPush() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    try {
      await fetch("/api/push/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      });
    } finally {
      await subscription.unsubscribe();
    }
  } catch (error) {
    console.error("Push unsubscribe error", error);
  }
}

export type NotifPayload = {
  title: string;
  body: string;
  /** Optional URL to open on click (defaults to current origin). */
  url?: string;
  /** One of the named icons below. */
  icon?: "sale" | "cancel" | "shift" | "sync" | "expense";
};

const ICONS: Record<string, string> = {
  sale: "/icons/icon-192.png",
  cancel: "/icons/icon-192.png",
  shift: "/icons/icon-192.png",
  sync: "/icons/icon-192.png",
  expense: "/icons/icon-192.png",
};

/** Show a local notification via the service worker (supports vibrate, click-to-focus). */
export async function notify(payload: NotifPayload): Promise<void> {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;

  const options: NotificationOptions = {
    body: payload.body,
    icon: ICONS[payload.icon ?? "sale"] ?? "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    data: { url: payload.url ?? "/" },
    silent: false,
  };

  // Prefer service worker showNotification (keeps notifications when tab is backgrounded)
  if ("serviceWorker" in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(payload.title, options);
      return;
    } catch {
      // fallback to Notification constructor
    }
  }

  // Fallback for browsers without service worker
  new Notification(payload.title, options);
}

/** Convenience wrappers for each transaction type. */
export const notifyCheckout = (total: string, method: string) =>
  notify({
    title: "Thanh toán thành công ✓",
    body: `${total} · ${method}`,
    icon: "sale",
    url: "/orders",
  });

export const notifyCancel = (number: string) =>
  notify({
    title: "Đơn hàng đã hủy",
    body: `${number} đã được hủy thành công.`,
    icon: "cancel",
    url: "/orders",
  });

export const notifyShiftOpen = () =>
  notify({
    title: "Ca làm việc bắt đầu",
    body: "Chúc một ngày làm việc hiệu quả!",
    icon: "shift",
    url: "/shift",
  });

export const notifyShiftClose = (employeeName: string) => {
  const message = shiftCloseStaffMessage(employeeName);
  return notify({
    title: message.title,
    body: message.options.body,
    icon: "shift",
    url: "/shift",
  });
};

export const notifyExpense = (note: string, amount: string) =>
  notify({
    title: "Chi phí đã ghi nhận",
    body: `${note} · ${amount}`,
    icon: "expense",
    url: "/finance",
  });

export const notifySync = (count: number) =>
  notify({
    title: "Đã đồng bộ dữ liệu",
    body: `${count} đơn hàng đã được xác nhận với máy chủ.`,
    icon: "sync",
    url: "/orders",
  });
