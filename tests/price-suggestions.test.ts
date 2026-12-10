import assert from "node:assert/strict";
import { test } from "node:test";
import { suggestedMoneyExpansions } from "../src/lib/price-suggestions";

test("typing 5 suggests 50,000₫ and 500,000₫ immediately", () => {
  assert.deepEqual(suggestedMoneyExpansions("5"), [50_000, 500_000]);
  assert.deepEqual(suggestedMoneyExpansions("50"), [50_000, 500_000]);
});

test("suggestions respect the order total and disappear for complete amounts", () => {
  assert.deepEqual(suggestedMoneyExpansions("5", 100_000), [50_000]);
  assert.deepEqual(suggestedMoneyExpansions("5", 40_000), [5_000]);
  assert.deepEqual(suggestedMoneyExpansions("50000", 1_000_000), []);
  assert.deepEqual(suggestedMoneyExpansions("0"), []);
  assert.deepEqual(suggestedMoneyExpansions("5e2"), []);
});
