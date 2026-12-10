/** Expand a short amount as the cashier types, without guessing a discount rate. */
export function suggestedMoneyExpansions(raw: string, maxAmount = 1_000_000_000): number[] {
  if (!/^[1-9]\d{0,3}$/.test(raw) || !Number.isSafeInteger(maxAmount)) return [];

  const entered = Number(raw);
  let first = entered;
  while (first < 10_000) first *= 10;

  const suggestions = [first, first * 10].filter((amount) => amount <= maxAmount);
  if (suggestions.length) return suggestions;

  const smaller = entered * 1_000;
  return smaller > entered && smaller <= maxAmount ? [smaller] : [];
}
