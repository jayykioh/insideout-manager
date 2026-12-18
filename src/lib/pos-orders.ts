import type { Pending } from "./client";
import type { Order, Snapshot } from "./types";

// Server snapshots do not include sales still stored in this device's outbox.
export function withPendingOrders(snapshot: Snapshot, queue: Pending[]): Snapshot {
  const local = queue.filter((item) =>
    item.shop_id === snapshot.shop_id && item.actor_id === snapshot.user.id &&
    !snapshot.orders.some((order) => order.id === item.id),
  );
  const reserved = new Map<string, number>();
  const orders: Order[] = local.map((item) => {
    const p = item.payload;
    const lines = p.lines.map((line) => {
      const product = snapshot.products.find((product) => product.id === line.product_id);
      if (item.status === "pending") {
        reserved.set(line.product_id, (reserved.get(line.product_id) || 0) + line.quantity);
      }
      const saved = item.order?.lines.find((saved) => saved.product_id === line.product_id);
      return { ...line, name: saved?.name || product?.name || "Sản phẩm", variant: saved?.variant || product?.variant || "", collaborator_id: saved?.collaborator_id ?? product?.collaborator_id };
    });
    return {
      ...item.order,
      id: item.id, number: item.order?.number || "POS-" + item.id.slice(0, 8).toUpperCase(),
      user_id: item.actor_id, shift_id: p.shift_id, created_at: p.occurred_at,
      total: p.cash + p.transfer + p.card, cash: p.cash, transfer: p.transfer, card: p.card,
      payment_method: p.payment_method, discount: p.discount, note: p.note,
      status: "completed", sync: item.status, error: item.error, lines,
    };
  });
  return {
    ...snapshot,
    orders: [...orders, ...snapshot.orders].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    products: snapshot.products.map((product) => ({ ...product, reserved_stock: reserved.get(product.id) || 0 })),
  };
}
