import test from "node:test";
import assert from "node:assert/strict";
import { buildDailySnapshot } from "../daily-guidance.mjs";

const now = new Date(2026, 11, 18, 13, 0, 0);
const row = (id, kind, time, data, profileId = "owner") => ({
  id, kind, profileId, createdAt: new Date(2026, 11, 18, time).toISOString(), data
});

test("daily snapshot and next-meal summary deduplicate the same planned-meal consumption", () => {
  const snapshot = buildDailySnapshot({
    records: [
      row("planned-meal:p1", "nutricion", 8, { plannedMealId: "p1", calories: "500", protein: "40" }),
      row("retry-copy", "nutricion", 8, { plannedMealId: "p1", calories: "500", protein: "40" }),
      row("plan", "plansemanal", 8, { calories: "900", protein: "90" })
    ],
    nutritionTargets: { confirmed: true, target: { calories: 2000, protein: 150 } },
    now
  });
  assert.equal(snapshot.meals.count, 1);
  assert.equal(snapshot.calories.consumed, 500);
  assert.equal(snapshot.protein.consumed, 40);
  assert.equal(snapshot.calories.remaining, 1500);
  assert.equal(snapshot.protein.remaining, 110);
});

test("daily snapshot excludes future nutrition entries and preserves missing nutrient state", () => {
  const snapshot = buildDailySnapshot({
    records: [
      row("known", "nutricion", 8, { calories: "500", protein: "" }),
      row("future", "nutricion", 14, { calories: "700", protein: "50" })
    ],
    nutritionTargets: { confirmed: true, target: { calories: 2000, protein: 150 } },
    now
  });
  assert.equal(snapshot.meals.count, 1);
  assert.equal(snapshot.calories.consumed, 500);
  assert.equal(snapshot.protein.consumed, null);
  assert.equal(snapshot.protein.known, 0);
  assert.equal(snapshot.protein.missingEntries, 1);
});
