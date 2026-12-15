const ACTIVITY_FACTORS = [1.2, 1.375, 1.55, 1.725, 1.9];

function finitePositive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

export function calculateNutritionTargets(input = {}) {
  const age = Number(input.age);
  const height = finitePositive(input.height);
  const weight = finitePositive(input.weight);
  const activity = Number(input.activity);
  const goal = ["loss", "maintain", "recomp", "gain"].includes(input.goal) ? input.goal : "maintain";
  const sex = ["female", "male"].includes(input.sex) ? input.sex : "unknown";

  if (!Number.isInteger(age) || age < 18 || age > 110) {
    return { ok: false, code: "AGE_OUT_OF_RANGE", message: "Esta estimación está diseñada para adultos de 18 años o más." };
  }
  if (!height || height < 100 || height > 250 || !weight || weight < 30 || weight > 350) {
    return { ok: false, code: "ANTHROPOMETRICS_INVALID", message: "Revisa estatura y peso; se requieren valores válidos." };
  }
  if (!ACTIVITY_FACTORS.includes(activity)) {
    return { ok: false, code: "ACTIVITY_INVALID", message: "Selecciona un nivel de actividad válido." };
  }

  const bmi = weight / ((height / 100) ** 2);
  const safety = input.safety || {};
  const reviewReasons = [];
  if (safety.pregnancy || safety.lactation) reviewReasons.push("embarazo o lactancia");
  if (safety.eatingDisorder || safety.activeEatingDisorder) reviewReasons.push("antecedentes o síntomas de trastorno de la conducta alimentaria");
  if (safety.complexClinicalCondition) reviewReasons.push("condición clínica compleja");
  if (safety.medicalRestriction) reviewReasons.push("restricción alimentaria indicada por un profesional");
  if (bmi < 18.5 && goal === "loss") reviewReasons.push("IMC bajo para un objetivo de pérdida de peso");
  if (reviewReasons.length) {
    return { ok: false, code: "PROFESSIONAL_REVIEW_REQUIRED", reviewReasons, message: "No se generó una meta automática. Conviene individualizarla con un profesional." };
  }

  const base = 10 * weight + 6.25 * height - 5 * age;
  const bmr = sex === "female" ? base - 161 : sex === "male" ? base + 5 : base - 78;
  const maintenance = bmr * activity;
  const adjustment = goal === "loss" ? -0.10 : goal === "gain" ? 0.05 : 0;
  const calories = Math.round(maintenance * (1 + adjustment));

  // When BMI is above 25, use an adjusted reference weight rather than
  // multiplying protein grams directly by total body weight.
  const referenceWeight = bmi > 25
    ? (22.5 * (height / 100) ** 2) + 0.25 * (weight - (22.5 * (height / 100) ** 2))
    : weight;
  const proteinFactor = goal === "gain" ? 1.6 : goal === "loss" ? 1.4 : 1.3;
  const protein = Math.round(referenceWeight * proteinFactor);
  const fat = Math.round((calories * 0.30) / 9);
  const carbs = Math.max(0, Math.round((calories - protein * 4 - fat * 9) / 4));
  const warnings = [];
  if (bmi >= 30) warnings.push("La estimación no sustituye una evaluación clínica ni considera por sí sola la distribución de grasa o la composición corporal.");
  if (calories < bmr) warnings.push("La meta calculada queda por debajo del metabolismo basal estimado; requiere revisión antes de adoptarse.");
  if (sex === "unknown") warnings.push("Se utilizó el promedio de las constantes de la ecuación por no especificar sexo biológico.");
  return {
    ok: true,
    target: {
      bmr: Math.round(bmr),
      maintenance: Math.round(maintenance),
      calories,
      protein,
      carbs,
      fat,
      bmi: Number(bmi.toFixed(1)),
      referenceWeight: Number(referenceWeight.toFixed(1)),
      method: "Mifflin-St Jeor; ajuste energético inicial por objetivo; proteína sobre peso de referencia ajustado cuando corresponde",
      adjustmentPercent: Math.round(adjustment * 100),
      warnings,
      updatedAt: new Date().toISOString()
    }
  };
}
