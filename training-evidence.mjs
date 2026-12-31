import { explainRule } from "./scientific-library.mjs";

const asArray=value=>Array.isArray(value)?value:[];
const nonEmpty=value=>value!==null&&value!==undefined&&String(value).trim()!=="";

/**
 * Contextualizes population-level training evidence against one confirmed profile.
 * It never fabricates an individualized optimum or overrides clinical restrictions.
 */
export function buildTrainingEvidenceContext({assessment=null,confirmed=false,records=[],profileId="owner",now=new Date()}={}) {
 const profile=assessment&&typeof assessment==="object"?assessment:{};
 const conditions=asArray(profile.conditions),symptoms=asArray(profile.exerciseSymptoms);
 const age=Number.isFinite(Number(profile.age))&&nonEmpty(profile.age)?Number(profile.age):null;
 const experience=String(profile.experience||"").trim();
 const goal=String(profile.primaryGoal||"").trim();
 const limitations=nonEmpty(profile.limitations)||nonEmpty(profile.professionalRestrictions);
 const safetyFlags=[];
 if(symptoms.some(item=>["chest_pain","fainting","severe_breathlessness","symptomatic_palpitations"].includes(item)))safetyFlags.push("Síntomas de alarma declarados durante actividad");
 if(conditions.some(item=>["cardiovascular","hypertension_uncontrolled","diabetes_uncontrolled","kidney_disease","recent_surgery","pregnancy","complex_condition"].includes(item)))safetyFlags.push("Condición declarada que requiere contextualización profesional");
 if(limitations)safetyFlags.push("Restricciones o limitaciones declaradas");
 const adultEvidence=age!==null&&age>=18&&age<=64;
 const known={age:age!==null,experience:nonEmpty(experience),goal:nonEmpty(goal),health:conditions.length>0&& !conditions.includes("No sé / prefiero no responder"),limitations:nonEmpty(profile.limitations)||nonEmpty(profile.professionalRestrictions),availableDays:asArray(profile.availableDays).length>0};
 const missing=Object.entries(known).filter(([,value])=>!value).map(([key])=>key);
 const scoped=(records||[]).filter(row=>(row?.profileId||"owner")===profileId&&row.kind==="ejercicio");
 const sessions28d=scoped.filter(row=>{const at=Date.parse(row.createdAt);const end=now instanceof Date?now.getTime():Date.parse(now);return Number.isFinite(at)&&at<=end&&at>=end-28*86400000;}).length;
 const applicable=confirmed&&adultEvidence&&safetyFlags.length===0;
 const sources=["training-frequency","training-hypertrophy-volume","training-strength-load","training-effort-rir","training-rest","training-progression"].map(id=>explainRule(id)).filter(Boolean);
 const reasons=[];
 if(!confirmed)reasons.push("La evaluación de este perfil no está confirmada.");
 if(age===null)reasons.push("Falta la edad.");
 else if(!adultEvidence)reasons.push("La evidencia de adultos de 18–64 años no se extrapola automáticamente a esta edad.");
 if(safetyFlags.length)reasons.push("Hay respuestas de salud o limitaciones que requieren revisión antes de personalizar dosis.");
 if(missing.length)reasons.push("Faltan datos de perfil para ajustar la referencia.");
 return Object.freeze({
  profileId,applicability:applicable?"adult_reference_contextualized":"population_reference_only",
  confirmed:confirmed===true,adultEvidence,safetyFlags:Object.freeze(safetyFlags),
  missingFields:Object.freeze(missing),reasons:Object.freeze(reasons),
  evidencePopulation:"Las referencias de entrenamiento de esta síntesis proceden principalmente de adultos; la composición de las muestras varía entre estudios.",
  sessions28d,hasTrainingHistory:sessions28d>0,
  ruleIds:Object.freeze(["training-frequency","training-hypertrophy-volume","training-strength-load","training-effort-rir","training-rest","training-progression"]),
  sources:Object.freeze(sources),
  disclaimer:"Los rangos poblacionales son referencias, no un óptimo individual. No se calculan dosis clínicas ni se sustituye una valoración profesional."
 });
}
