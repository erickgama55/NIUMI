import { evaluateAssessment, buildNutritionTargetProposal } from "./personalization-engine.mjs";

const round = value => Math.round(value);
const finite = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));

export function buildAdaptiveNutritionTargets({ assessmentResponses = {}, personalizationConfig = {}, now = new Date().toISOString() } = {}) {
  if (personalizationConfig.confirmed !== true || personalizationConfig.status !== "confirmed") {
    return { ok: false, code: "ASSESSMENT_NOT_CONFIRMED", message: "Primero completa y confirma tu evaluación personal. No se calcularán metas a partir de respuestas sin confirmar." };
  }

  const evaluation = evaluateAssessment(assessmentResponses);
  const proposal = buildNutritionTargetProposal(evaluation, { confirmed: true });
  if (proposal.status !== "proposal_only") {
    return { ok: false, code: "ASSESSMENT_RESTRICTED", message: proposal.reason || "La evaluación no permite generar una meta automática.", flags: evaluation.flags || [] };
  }

  const age = Number(assessmentResponses.age);
  const height = Number(assessmentResponses.heightCm);
  const weight = Number(assessmentResponses.weightKg);
  const bmi = weight / ((height / 100) ** 2);
  const goal = assessmentResponses.primaryGoal || "maintenance";
  if (!finite(age) || age < 18 || !finite(height) || height < 120 || height > 230 || !finite(weight) || weight < 30 || weight > 350 || !Number.isFinite(bmi)) {
    return { ok: false, code: "ASSESSMENT_DATA_INCOMPLETE", message: "La evaluación no contiene edad, estatura y peso válidos para esta estimación." };
  }
  if (bmi < 18.5 && goal === "fat_loss") {
    return { ok: false, code: "LOW_BMI_WEIGHT_LOSS", message: "No se generó una meta de pérdida de peso porque el IMC está por debajo de 18.5. Requiere valoración individual." };
  }

  const calories = Number(proposal.targets.calories);
  const idealReferenceWeight = 22.5 * (height / 100) ** 2;
  const referenceWeight = bmi > 25
    ? idealReferenceWeight + 0.25 * (weight - idealReferenceWeight)
    : weight;
  const proteinFactor = goal === "muscle_gain" ? 1.6
    : goal === "fat_loss" ? 1.4
    : goal === "recomposition" ? 1.5
    : 1.2;
  const protein = round(referenceWeight * proteinFactor);
  const fatPercent = 0.30;
  const fat = round((calories * fatPercent) / 9);
  const carbs = round((calories - protein * 4 - fat * 9) / 4);
  if (!Number.isFinite(calories) || calories <= 0 || carbs < 0) {
    return { ok: false, code: "MACRO_ENERGY_CONFLICT", message: "La energía disponible no permite distribuir macronutrientes de forma coherente. Requiere revisión individual." };
  }

  const warnings = [
    "La energía procede de la evaluación personal confirmada; sigue siendo una estimación, no una prescripción.",
    "La proteína se estima sobre peso de referencia ajustado cuando el IMC supera 25; no se multiplica directamente el peso total.",
    "La distribución de carbohidratos es el remanente energético después de proteína y grasa; todos los macronutrientes son estimaciones orientativas y requieren revisión."
  ];
  if (evaluation.flags?.length) warnings.push("La evaluación contiene indicadores que deben revisarse antes de adoptar cualquier objetivo.");

  return {
    ok: true,
    evaluation,
    target: {
      calories,
      protein,
      carbs,
      fat,
      bmi: Number(bmi.toFixed(1)),
      referenceWeight: Number(referenceWeight.toFixed(1)),
      proteinFactor,
      fatPercent,
      status: "estimated",
      macroStatus: "estimated",
      macroMethod: "Distribución orientativa: proteína por factor de objetivo y peso de referencia ajustado; grasa al 30% de energía; carbohidratos por diferencia. No son valores medidos ni fueron calculados directamente por la evaluación.",
      method: "Energía estimada por la evaluación confirmada; macronutrientes derivados mediante reglas orientativas, no mediciones",
      assessmentVersion: evaluation.version,
      assessmentUpdatedAt: personalizationConfig.updatedAt || null,
      warnings,
      updatedAt: now
    }
  };
}
