import { test } from "node:test";
import assert from "node:assert/strict";
import { seed } from "../src/lib/demo";
import { withPendingOrders } from "../src/lib/pos-orders";
import type { Pending } from "../src/lib/client";

function fixture() {
  const snapshot = seed();
  const product = snapshot.products[0];
  const item: Pending = {
    id: crypto.randomUUID(), shop_id: snapshot.shop_id, actor_id: snapshot.user.id,
    status: "pending", created_at: new Date().toISOString(),
    payload: {
      id: "", lines: [{ product_id: product.id, quantity: 2, price: 500000 }],
      cash: 950000, transfer: 0, card: 0, payment_method: "cash", discount: 50000,
      note: "Khách quen", occurred_at: new Date().toISOString(), offline: true,
    },
  };
  item.payload.id = item.id;
  return { snapshot, product, item };
}

test("pending discounted orders survive a fresh snapshot and reserve stock once", () => {
  const { snapshot, product, item } = fixture();
  const result = withPendingOrders(snapshot, [item]);
  assert.equal(result.orders[0].total, 950000);
  assert.equal(result.orders[0].discount, 50000);
  assert.equal(result.orders[0].lines[0].price, 500000);
  assert.equal(result.orders[0].sync, "pending");
  assert.equal(result.products[0].stock, product.stock);
  assert.equal(result.products[0].reserved_stock, 2);
  assert.equal(snapshot.orders.length, 0);
  assert.equal(withPendingOrders(snapshot, [item]).products[0].reserved_stock, 2);
});

test("a server-confirmed order replaces the local sale without subtracting stock twice", () => {
  const { snapshot, item } = fixture();
  const confirmed = withPendingOrders(snapshot, [item]);
  confirmed.orders[0].sync = undefined;
  confirmed.products[0].stock -= 2;
  confirmed.products[0].reserved_stock = undefined;
  const result = withPendingOrders(confirmed, [item]);
  assert.equal(result.orders.length, 1);
  assert.equal(result.orders[0].sync, undefined);
  assert.equal(result.products[0].stock, confirmed.products[0].stock);
  assert.equal(result.products[0].reserved_stock, 0);
});

test("rejected offline sales remain visible with the error and do not reserve stock", () => {
  const { snapshot, item } = fixture();
  item.status = "attention";
  item.error = "Giá đã thay đổi";
  const result = withPendingOrders(snapshot, [item]);
  assert.equal(result.orders[0].sync, "attention");
  assert.equal(result.orders[0].error, item.error);
  assert.equal(result.products[0].stock, snapshot.products[0].stock);
  assert.equal(result.products[0].reserved_stock, 0);
});

test("outbox sales are isolated by both shop and employee", () => {
  const { snapshot, item } = fixture();
  const result = withPendingOrders(snapshot, [
    { ...item, shop_id: crypto.randomUUID() },
    { ...item, actor_id: crypto.randomUUID() },
  ]);
  assert.equal(result.orders.length, 0);
  assert.equal(result.products[0].stock, snapshot.products[0].stock);
});
