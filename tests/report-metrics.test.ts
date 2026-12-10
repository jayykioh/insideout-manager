import { test } from "node:test";
import assert from "node:assert/strict";
import type { Order } from "../src/lib/types";
import { netLineAmounts, productSalesAfterDiscount } from "../src/lib/report-metrics";

function order(overrides: Partial<Order> = {}): Order {
  return {
    id: "order-1",
    number: "IO-00001",
    user_id: "seller-1",
    created_at: "2026-12-10T04:00:00.000Z",
    total: 1_550_000,
    cash: 1_550_000,
    transfer: 0,
    card: 0,
    payment_method: "cash",
    discount: 50_000,
    note: "",
    status: "completed",
    lines: [{ product_id: "tenace", name: "Áo Tenace", variant: "M", price: 1_600_000, quantity: 1 }],
    ...overrides,
  };
}

test("a discounted single product reports the paid amount", () => {
  const sale = productSalesAfterDiscount([order()]);
  assert.equal(sale[0].revenue, 1_550_000);
  assert.equal(sale.reduce((sum, item) => sum + item.revenue, 0), 1_550_000);
});

test("multi-line discounts reconcile exactly despite fractional shares", () => {
  const discounted = order({
    total: 2,
    discount: 1,
    lines: [
      { product_id: "a", name: "A", variant: "", price: 1, quantity: 1 },
      { product_id: "b", name: "B", variant: "", price: 1, quantity: 1 },
      { product_id: "c", name: "C", variant: "", price: 1, quantity: 1 },
    ],
  });
  assert.deepEqual(netLineAmounts(discounted), [1, 1, 0]);
  assert.equal(productSalesAfterDiscount([discounted]).reduce((sum, item) => sum + item.revenue, 0), discounted.total);
});

test("discount is proportional to each product's original value", () => {
  const discounted = order({
    lines: [
      { product_id: "a", name: "A", variant: "", price: 1_000_000, quantity: 1 },
      { product_id: "b", name: "B", variant: "", price: 600_000, quantity: 1 },
    ],
  });
  assert.deepEqual(netLineAmounts(discounted), [968_750, 581_250]);
});

test("cancelled sales are excluded and archived product lines remain visible", () => {
  const sales = productSalesAfterDiscount([
    order(),
    order({ id: "order-2", status: "cancelled", total: 1_600_000, discount: 0 }),
  ]);
  assert.deepEqual(sales.map((item) => [item.productId, item.quantity, item.revenue]), [["tenace", 1, 1_550_000]]);
});
