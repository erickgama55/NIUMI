import test from "node:test";
import assert from "node:assert/strict";
import { summarizeDailyNutrition } from "../food-flow-engine.mjs";

test("daily fiber and sodium aggregation preserves missing values", () => {
  const now = new Date(2026, 11, 18, 13, 0, 0);
  const records = [
    { id: "a", kind: "nutricion", profileId: "owner", createdAt: new Date(2026, 11, 18, 8).toISOString(), data: { calories: 500, fiber: null, sodium: "" } },
    { id: "b", kind: "nutricion", profileId: "owner", createdAt: new Date(2026, 11, 18, 9).toISOString(), data: { calories: 300, fiber: 8, sodium: 300 } }
  ];
  const summary = summarizeDailyNutrition(records, { profileId: "owner", now });
  assert.deepEqual(summary.totals.fiber, { value: 8, known: 1, confirmed: 1, estimated: 0, missing: 1, complete: false, includesEstimates: false });
  assert.deepEqual(summary.totals.sodium, { value: 300, known: 1, confirmed: 1, estimated: 0, missing: 1, complete: false, includesEstimates: false });
});
