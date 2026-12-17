// NIÚMI · Esquema y motor determinista de evaluación personal.
// No diagnostica ni sustituye valoración profesional. Los resultados son propuestas.
export const ASSESSMENT_VERSION = "1.0.0";
export const ASSESSMENT_STATUS = Object.freeze({
  UNKNOWN: "unknown", PENDING: "pending", ESTIMATED: "estimated",
  CONFIRMED: "confirmed", RESTRICTED: "restricted"
});
const finite = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
const clamp = (n,min,max) => Math.min(max,Math.max(min,n));
const round = n => Math.round(n);

export const ASSESSMENT_SECTIONS = Object.freeze([
  {id:"personal",title:"Datos personales y medidas",fields:["birthDate","age","physiologicalSex","heightCm","weightKg","targetWeightKg","waistCm"]},
  {id:"goals",title:"Objetivos y prioridades",fields:["primaryGoal","secondaryGoals","readiness","preferredCoaching"]},
  {id:"health",title:"Salud y seguridad",fields:["conditions","medications","allergies","intolerances","exerciseSymptoms","professionalRestrictions"]},
  {id:"food",title:"Alimentación y contexto",fields:["foodPattern","dislikes","mealCount","cookingTime","budgetMXN","kitchenEquipment","refrigeration","transport"]},
  {id:"activity",title:"Actividad física",fields:["dailyActivity","experience","exerciseDays","exerciseMinutes","availableDays","exerciseLocation","equipment","likedActivities","dislikedActivities","limitations"]},
  {id:"wellbeing",title:"Sueño y bienestar",fields:["sleepHours","sleepQuality","stress","fatigue","hydrationContext"]},
  {id:"resources",title:"Recursos y adherencia",fields:["timeAvailable","mainBarrier","reminderPreference"]},
  {id:"review",title:"Revisión y consentimiento",fields:["configurationConfirmed","remoteFitoConsent"]}
]);

const SAFETY_CONDITIONS = new Set(["cardiovascular","hypertension_uncontrolled","diabetes_uncontrolled","kidney_disease","liver_disease","pregnancy","lactation","eating_disorder","recent_surgery","complex_condition"]);
const ALARM_SYMPTOMS = new Set(["chest_pain","fainting","severe_breathlessness","symptomatic_palpitations"]);
const FLUID_RESTRICTIONS = new Set(["kidney_disease","heart_failure","liver_disease","fluid_restriction"]);

export function evaluateAssessment(input = {}) {
  const a = input && typeof input === "object" ? input : {};
  const health = a.health && typeof a.health === "object" ? a.health : {conditions:a.conditions,exerciseSymptoms:a.exerciseSymptoms,fluidRestriction:a.fluidRestriction,eatingDisorderHistory:a.eatingDisorderHistory};
  const conditions = Array.isArray(health.conditions) ? health.conditions : [];
  const symptoms = Array.isArray(health.exerciseSymptoms) ? health.exerciseSymptoms : [];
  const flags = [];
  if (conditions.includes("No sé / prefiero no responder") || symptoms.includes("No sé / prefiero no responder")) flags.push("health_screening_unknown");
  if (conditions.some(x => SAFETY_CONDITIONS.has(x))) flags.push("professional_review");
  if (symptoms.some(x => ALARM_SYMPTOMS.has(x))) flags.push("exercise_safety_review");
  if (health.pregnancy === true || health.lactation === true) flags.push("special_population_review");
  if (health.eatingDisorderHistory === true) flags.push("eating_disorder_review");
  const age = finite(a.age) ? Number(a.age) : null;
  const height = finite(a.heightCm) ? Number(a.heightCm) : null;
  const weight = finite(a.weightKg) ? Number(a.weightKg) : null;
  const sex = a.physiologicalSex;
  const adult = age !== null && age >= 18;
  const validMeasures = adult && height >= 120 && height <= 230 && weight >= 30 && weight <= 350;
  const hasMajorFlag = flags.length > 0;
  let energy = {value:null,unit:"kcal/day",status:ASSESSMENT_STATUS.PENDING,method:null,reason:"Faltan datos esenciales o confirmación."};
  if (!adult && age !== null) energy = {...energy,status:ASSESSMENT_STATUS.RESTRICTED,reason:"El cálculo automático de adultos no se aplica a menores de 18 años."};
  else if (hasMajorFlag) energy = {...energy,status:ASSESSMENT_STATUS.RESTRICTED,reason:"Se requiere revisión profesional antes de proponer un objetivo energético personalizado."};
  else if (validMeasures && (sex === "male" || sex === "female")) {
    const s = sex === "male" ? 5 : -161;
    const bmr = 10 * weight + 6.25 * height - 5 * age + s;
    const activityFactor = ({sedentary:1.2,light:1.375,moderate:1.55,high:1.725})[a.activityLevel] || null;
    if (activityFactor) {
      const tdee = bmr * activityFactor;
      const goal = a.primaryGoal || "maintenance";
      const adjustment = goal === "fat_loss" ? -0.10 : goal === "muscle_gain" ? 0.05 : 0;
      const kcal = round(tdee * (1 + adjustment));
      energy = {value:kcal,unit:"kcal/day",status:ASSESSMENT_STATUS.ESTIMATED,method:"Mifflin–St Jeor × factor de actividad; ajuste inicial conservador",inputsUsed:["age","physiologicalSex","heightCm","weightKg","activityLevel","primaryGoal"],reason:"Estimación inicial para revisión; no es una medición ni una prescripción clínica."};
    }
  }
  const bmi = height !== null && weight !== null && height > 0 && weight > 0 ? weight / ((height/100) ** 2) : null;
  const bmiResult = bmi && Number.isFinite(bmi) ? {value:round(bmi*10)/10,unit:"kg/m²",status:ASSESSMENT_STATUS.ESTIMATED,reason:"Indicador de cribado poblacional; no determina por sí solo salud ni capacidad física."} : {value:null,unit:"kg/m²",status:ASSESSMENT_STATUS.PENDING};
  const hydrationRestricted = conditions.some(x => FLUID_RESTRICTIONS.has(x)) || health.fluidRestriction === true;
  const hydration = hydrationRestricted
    ? {value:null,unit:"ml/day",status:ASSESSMENT_STATUS.RESTRICTED,reason:"No se calcula una meta automática por posible restricción de líquidos."}
    : {value:null,unit:"ml/day",status:ASSESSMENT_STATUS.PENDING,reason:"Se requiere más contexto; no se impone una meta universal."};
  const exerciseNeedsReview = symptoms.some(x => ALARM_SYMPTOMS.has(x)) || hasMajorFlag || Boolean(String(a.limitations || "").trim());
  const beginner = a.experience === "none" || a.dailyActivity === "sedentary";
  const exercise = {
    level: beginner ? "beginner" : "adapt_to_reported_experience",
    impact: beginner ? "low" : "individual",
    status: exerciseNeedsReview ? "review_required" : "general_guidance_only",
    weeklyTargetDays: finite(a.exerciseDays) ? clamp(Number(a.exerciseDays),0,7) : null,
    availableDays: Array.isArray(a.availableDays) ? a.availableDays.filter(day=>["Lunes","Martes","Miércoles","Jueves","Viernes","Sábado","Domingo"].includes(day)) : null,
    recommendations: exerciseNeedsReview ? [] : beginner
      ? ["Comienza con caminatas cómodas de 5–10 minutos, 2–3 días por semana, si puedes realizarlas sin síntomas.", "Añade pausas breves para levantarte y moverte durante el día.", "Aumenta primero la duración poco a poco; no subas duración e intensidad al mismo tiempo.", "Detén la actividad si aparece dolor de pecho, desmayo, falta de aire intensa o palpitaciones con síntomas."]
      : ["Mantén inicialmente una carga que puedas completar con buena técnica y recuperación.", "Registra duración, esfuerzo percibido y molestias para ajustar progresivamente."],
    reason: exerciseNeedsReview ? "Se requiere aclarar síntomas, restricciones o limitaciones antes de proponer actividad." : "Orientación general, no una prescripción ni valoración de capacidad funcional."
  };
  return {
    version:ASSESSMENT_VERSION,
    status:hasMajorFlag ? "professional_review_required" : energy.status === ASSESSMENT_STATUS.PENDING ? "pending_essential_data" : "ready_to_review",
    flags,
    energy,
    bmi:bmiResult,
    protein:{value:null,unit:"g/day",status:ASSESSMENT_STATUS.PENDING,reason:"No se fija proteína sin valorar objetivo, contexto clínico y base de peso apropiada."},
    hydration,
    exercise,
    hardConstraints:{
      allergies:Array.isArray(a.allergies)?a.allergies:[],
      intolerances:Array.isArray(a.intolerances)?a.intolerances:[],
      foodPattern:a.foodPattern || "unknown",
      dislikedFoods:Array.isArray(a.dislikes)?a.dislikes:[],
      maxCookingMinutes:finite(a.cookingTime)?clamp(Number(a.cookingTime),0,240):null,
      budgetMXN:finite(a.budgetMXN)?Math.max(0,Number(a.budgetMXN)):null
    },
    requiresUserConfirmation:true,
    remoteFitoConsent:a.remoteFitoConsent === true
  };
}

export function canRecommendExercise(result) {
  return Boolean(result && result.exercise && result.exercise.status !== "review_required");
}

export function filterMealByAssessment(meal, config = {}) {
  if (!meal || typeof meal !== "object") return false;
  const text = [meal.name,...(meal.ingredients||[])].join(" ").toLocaleLowerCase("es-MX");
  const contains = list => (Array.isArray(list)?list:[]).some(term => term && text.includes(String(term).toLocaleLowerCase("es-MX")));
  if (contains(config.allergies)) return false;
  if (contains(config.dislikedFoods)) return false;
  if (Number.isFinite(config.maxCookingMinutes) && Number(meal.minutes)>config.maxCookingMinutes) return false;
  if (config.foodPattern === "vegan" && !meal.tags?.includes("vegano")) return false;
  if (config.foodPattern === "vegetarian" && !meal.tags?.some(t=>["vegetariano","vegano"].includes(t))) return false;
  if (Number.isFinite(config.budgetMXN) && Number(meal.cost)>config.budgetMXN) return false;
  return true;
}

export function buildPersonalizationContext(result, {profileId, confirmed=false, remoteFitoConsent=false} = {}) {
  if (!profileId) throw new Error("profileId es obligatorio para aislar el contexto.");
  return {
    profileId,
    assessmentVersion:result?.version || ASSESSMENT_VERSION,
    confirmed:Boolean(confirmed),
    goals:confirmed ? {energy:result?.energy?.value ?? null} : {},
    safetyFlags:result?.flags || [],
    remoteFitoConsent:Boolean(remoteFitoConsent && result?.remoteFitoConsent)
  };
}


/**
 * Convierte la evaluación en una propuesta limitada para la calculadora existente.
 * Nunca guarda objetivos ni inventa macros: la interfaz debe pedir confirmación explícita.
 */
export function buildNutritionTargetProposal(result, {confirmed=false} = {}) {
  const energy = result?.energy;
  if (!confirmed) return {status:"requires_confirmation",targets:null,reason:"Confirma primero la evaluación personal."};
  if (!energy || energy.status !== ASSESSMENT_STATUS.ESTIMATED || !Number.isFinite(energy.value) || energy.value <= 0) {
    return {status:"not_available",targets:null,reason:energy?.reason || "No hay una estimación energética utilizable."};
  }
  return {
    status:"proposal_only",
    targets:{calories:energy.value},
    missing:["protein","carbs","fat","bmr","maintenance"],
    method:energy.method,
    reason:"Solo se propone energía. Los macronutrientes y demás campos requieren evaluación independiente; no se guardan automáticamente."
  };
}
