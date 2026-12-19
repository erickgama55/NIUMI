import assert from "node:assert/strict";
import { buildAdaptiveNutritionTargets } from "../nutrition-engine.mjs";
import { evaluateAssessment } from "../personalization-engine.mjs";

const assessmentResponses = {
  age: 33,
  physiologicalSex: "male",
  heightCm: 170,
  weightKg: 99,
  targetWeightKg: 78,
  primaryGoal: "fat_loss",
  activityLevel: "sedentary",
  conditions: [],
  exerciseSymptoms: [],
  experience: "beginner",
  dailyActivity: "sedentary"
};
const evaluation = evaluateAssessment(assessmentResponses);
assert.equal(evaluation.energy.status, "estimated");
const config = { status: "confirmed", confirmed: true, evaluation, updatedAt: "2026-12-15T12:00:00.000Z" };
const loss = buildAdaptiveNutritionTargets({ assessmentResponses, personalizationConfig: config, now: "2026-12-15T13:00:00.000Z" });
assert.equal(loss.ok, true);
assert.equal(loss.target.calories, evaluation.energy.value);
assert.ok(loss.target.calories > 1200);
assert.ok(loss.target.referenceWeight < assessmentResponses.weightKg);
assert.ok(loss.target.protein < Math.round(assessmentResponses.weightKg * 1.8));
assert.ok(loss.target.carbs >= 0);
assert.ok(loss.target.fat > 0);
assert.equal(loss.target.status, "estimated");
assert.equal(loss.target.macroStatus, "estimated");
assert.match(loss.target.macroMethod, /No son valores medidos/);
assert.ok(loss.target.warnings.some(w => /macronutrientes son estimaciones orientativas/.test(w)));

const notConfirmed = buildAdaptiveNutritionTargets({ assessmentResponses, personalizationConfig: { ...config, confirmed: false } });
assert.equal(notConfirmed.code, "ASSESSMENT_NOT_CONFIRMED");

const restrictedResponses = { ...assessmentResponses, conditions: ["pregnancy"] };
const restricted = buildAdaptiveNutritionTargets({ assessmentResponses: restrictedResponses, personalizationConfig: { ...config, evaluation: evaluateAssessment(restrictedResponses) } });
assert.equal(restricted.code, "ASSESSMENT_RESTRICTED");

const lowWeight = { ...assessmentResponses, heightCm: 180, weightKg: 50, primaryGoal: "fat_loss" };
const lowWeightResult = buildAdaptiveNutritionTargets({ assessmentResponses: lowWeight, personalizationConfig: { ...config, evaluation: evaluateAssessment(lowWeight) } });
assert.equal(lowWeightResult.code, "LOW_BMI_WEIGHT_LOSS");

const maintainResponses = { ...assessmentResponses, primaryGoal: "maintenance" };
const maintain = buildAdaptiveNutritionTargets({ assessmentResponses: maintainResponses, personalizationConfig: { ...config, evaluation: evaluateAssessment(maintainResponses) } });
assert.equal(maintain.ok, true);
assert.equal(maintain.target.calories, evaluateAssessment(maintainResponses).energy.value);
console.log("PASS: nutrition targets require a confirmed assessment, respect safety flags, and calculate macros from adjusted reference weight.");
