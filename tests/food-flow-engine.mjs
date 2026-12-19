import test from "node:test";
import assert from "node:assert/strict";
import { selectDailyNutritionRecords, summarizeDailyNutrition, findPlannedMealConsumption, isEstimatedNutritionRecord } from "../food-flow-engine.mjs";

const now = new Date(2026, 11, 18, 13, 0, 0);
const record = (id, kind, createdAt, data, profileId = "owner") => ({ id, kind, createdAt, data, profileId });

test("daily nutrition includes only real intake for the active profile and local day", () => {
  const rows = [
    record("today", "nutricion", new Date(2026, 11, 18, 8).toISOString(), { calories: 500 }),
    record("plan", "plansemanal", new Date(2026, 11, 18, 8).toISOString(), { calories: 700 }),
    record("other-profile", "nutricion", new Date(2026, 11, 18, 9).toISOString(), { calories: 900 }, "paty"),
    record("yesterday", "nutricion", new Date(2026, 11, 17, 23).toISOString(), { calories: 300 }),
    record("future", "nutricion", new Date(2026, 11, 18, 14).toISOString(), { calories: 200 })
  ];
  assert.deepEqual(selectDailyNutritionRecords(rows, { profileId: "owner", now }), [rows[0]]);
});

test("planned meal records are counted once when a retry finds an existing linked record", () => {
  const first = record("planned-meal:p1", "nutricion", new Date(2026, 11, 18, 8).toISOString(), { plannedMealId: "p1", calories: "600", protein: "35" });
  const duplicate = record("legacy-copy", "nutricion", new Date(2026, 11, 18, 8, 1).toISOString(), { plannedMealId: "p1", calories: "600", protein: "35" });
  const summary = summarizeDailyNutrition([first, duplicate], { profileId: "owner", now });
  assert.equal(summary.count, 1);
  assert.equal(summary.totals.calories.value, 600);
  assert.equal(findPlannedMealConsumption([first], "p1").id, first.id);
});

test("unknown nutrients remain incomplete instead of being treated as zero", () => {
  const rows = [
    record("a", "nutricion", new Date(2026, 11, 18, 8).toISOString(), { calories: "500", protein: "" }),
    record("b", "nutricion", new Date(2026, 11, 18, 9).toISOString(), { calories: "300", protein: "20" })
  ];
  const summary = summarizeDailyNutrition(rows, { profileId: "owner", now });
  assert.deepEqual(summary.totals.calories, { value: 800, known: 2, confirmed: 2, estimated: 0, missing: 0, complete: true, includesEstimates: false });
  assert.deepEqual(summary.totals.protein, { value: 20, known: 1, confirmed: 1, estimated: 0, missing: 1, complete: false, includesEstimates: false });
});

test("an existing plan-linked consumption can be recovered without another nutrition record", () => {
  const existing = record("planned-meal:p2", "nutricion", new Date(2026, 11, 18, 10).toISOString(), { plannedMealId: "p2", calories: "400" });
  assert.equal(findPlannedMealConsumption([existing], "p2"), existing);
  assert.equal(findPlannedMealConsumption([existing], "missing"), null);
});

test("estimated smart-meal nutrients remain visible but are not marked confirmed", () => {
  const estimate = { ...record("estimate", "nutricion", new Date(2026, 11, 18, 8).toISOString(), { calories: "420", protein: "22", notes: "Estimación de receta NIÚMI; revisar cantidades reales." }), source: "smart-meals" };
  const confirmed = record("confirmed", "nutricion", new Date(2026, 11, 18, 9).toISOString(), { calories: "300", protein: "20" });
  const summary = summarizeDailyNutrition([estimate, confirmed], { profileId: "owner", now });
  assert.equal(isEstimatedNutritionRecord(estimate), true);
  assert.equal(summary.totals.calories.value, 720);
  assert.equal(summary.totals.calories.estimated, 1);
  assert.equal(summary.totals.calories.confirmed, 1);
  assert.equal(summary.totals.calories.complete, false);
});
