import type { Order } from "./types";

export type ProductSale = {
  productId: string;
  name: string;
  variant: string;
  quantity: number;
  revenue: number;
};

// An order-level discount is shared by its lines in proportion to their gross value.
// Largest remainders assign the final đồng so the allocated sum is exactly order.total.
export function netLineAmounts(order: Order): number[] {
  const gross = order.lines.map((line) => line.price * line.quantity);
  const grossTotal = gross.reduce((sum, amount) => sum + amount, 0);
  if (!gross.length) return [];
  if (grossTotal === 0) return gross.map((_, index) => index === 0 ? order.total : 0);

  const divisor = BigInt(grossTotal);
  const shares = gross.map((amount, index) => {
    const scaled = BigInt(amount) * BigInt(order.total);
    return {
      index,
      amount: Number(scaled / divisor),
      remainder: scaled % divisor,
    };
  });
  let unassigned = order.total - shares.reduce((sum, share) => sum + share.amount, 0);
  const byRemainder = [...shares].sort((a, b) =>
    a.remainder === b.remainder
      ? a.index - b.index
      : a.remainder > b.remainder ? -1 : 1,
  );
  for (const share of byRemainder) {
    if (unassigned <= 0) break;
    shares[share.index].amount += 1;
    unassigned -= 1;
  }
  return shares.map((share) => share.amount);
}

export function productSalesAfterDiscount(orders: Order[]): ProductSale[] {
  const products = new Map<string, ProductSale>();
  for (const order of orders) {
    if (order.status !== "completed") continue;
    const netAmounts = netLineAmounts(order);
    order.lines.forEach((line, index) => {
      const current = products.get(line.product_id) ?? {
        productId: line.product_id,
        name: line.name,
        variant: line.variant,
        quantity: 0,
        revenue: 0,
      };
      current.quantity += line.quantity;
      current.revenue += netAmounts[index];
      products.set(line.product_id, current);
    });
  }
  return [...products.values()].sort((a, b) => b.revenue - a.revenue);
}
export function consignmentRevenueByOwner(orders: Order[]): Map<string, number> {
  const byOwner = new Map<string, number>();
  for (const order of orders) {
    if (order.status !== "completed") continue;
    const amounts = netLineAmounts(order);
    order.lines.forEach((line, index) => {
      if (line.collaborator_id) byOwner.set(line.collaborator_id, (byOwner.get(line.collaborator_id) || 0) + amounts[index]);
    });
  }
  return byOwner;
}
