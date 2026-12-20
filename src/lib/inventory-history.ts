import type { Movement, Snapshot } from "./types";
import { netLineAmounts } from "./report-metrics";

export function inventoryEntry(movement: Movement, snapshot: Snapshot) {
  const product = snapshot.products.find((product) => product.id === movement.product_id);
  const order = movement.order_id ? snapshot.orders.find((order) => order.id === movement.order_id) : undefined;
  const line = order?.lines.find((line) => line.product_id === movement.product_id);
  const amounts = order ? netLineAmounts(order) : [];
  const itemTotal = line && order
    ? order.lines.reduce((sum, line, index) => sum + (line.product_id === movement.product_id ? amounts[index] : 0), 0)
    : undefined;
  return {
    order,
    productName: line?.name || product?.name || "Sản phẩm không xác định",
    variant: line?.variant || product?.variant,
    stockAfter: movement.stock_after,
    itemTotal,
  };
}
