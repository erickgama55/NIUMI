import assert from "node:assert/strict";
import { invalidateNutritionTarget, isNutritionTargetUsable } from "../nutrition-target-lifecycle.mjs";

const config = { status: "confirmed", confirmed: true, evaluation: { version: "assessment-v1" } };
const target = { profileId: "owner", assessmentVersion: "assessment-v1", calories: 1800, status: "estimated" };
assert.equal(isNutritionTargetUsable(target, { profileId: "owner", personalizationConfig: config }), true);
assert.equal(isNutritionTargetUsable(target, { profileId: "member-2", personalizationConfig: config }), false);
assert.equal(isNutritionTargetUsable({ ...target, profileId: undefined }, { profileId: "member-2", personalizationConfig: config }), false);
assert.equal(isNutritionTargetUsable(target, { profileId: "owner", personalizationConfig: { ...config, confirmed: false } }), false);
assert.equal(isNutritionTargetUsable(target, { profileId: "owner", personalizationConfig: { ...config, status: "pending" } }), false);
assert.equal(isNutritionTargetUsable({ ...target, assessmentVersion: "old-version" }, { profileId: "owner", personalizationConfig: config }), false);
const stale = invalidateNutritionTarget(target, { now: "2026-12-19T12:00:00.000Z" });
assert.equal(stale.status, "stale");
assert.equal(stale.invalidatedAt, "2026-12-19T12:00:00.000Z");
assert.equal(stale.calories, target.calories);
assert.equal(isNutritionTargetUsable(stale, { profileId: "owner", personalizationConfig: config }), false);
assert.equal(invalidateNutritionTarget(null), null);
console.log("PASS: stale nutrition targets cannot be reused across profiles or after assessment changes.");
