import { explainRule, recommendScientificRules } from "./scientific-library.mjs";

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
 const normalizeAnswer=value=>String(value||"").normalize("NFD").replace(/\\p{M}/gu,"").toLocaleLowerCase("es-MX").replace(/[^a-z0-9_ ]+/g," ").replace(/\\s+/g," ").trim();
 const symptomAliases=new Set(["chest_pain","dolor de pecho","fainting","desmayo","severe_breathlessness","falta de aire intensa","symptomatic_palpitations","palpitaciones con sintomas"]);
 const conditionAliases=new Set(["cardiovascular","hipertension no controlada","hypertension_uncontrolled","diabetes no controlada","diabetes_uncontrolled","enfermedad renal","kidney_disease","enfermedad hepatica","liver_disease","cirugia reciente","recent_surgery","embarazo","pregnancy","lactancia","lactation","antecedentes de trastorno alimentario","eating_disorder","otra condicion compleja","complex_condition"]);
 const matchesSafetyAlias=(items,aliases)=>items.some(item=>{const value=normalizeAnswer(item);return [...aliases].some(alias=>value===alias||value.includes(alias));});
 if(matchesSafetyAlias(symptoms,symptomAliases))safetyFlags.push("Síntomas de alarma declarados durante actividad");
 if(matchesSafetyAlias(conditions,conditionAliases))safetyFlags.push("Condición declarada que requiere contextualización profesional");
 if(limitations)safetyFlags.push("Restricciones o limitaciones declaradas");
 const adultEvidence=age!==null&&age>=18;
 const known={age:age!==null,experience:nonEmpty(experience),goal:nonEmpty(goal),health:conditions.length>0&& !conditions.includes("No sé / prefiero no responder"),limitations:nonEmpty(profile.limitations)||nonEmpty(profile.professionalRestrictions),availableDays:asArray(profile.availableDays).length>0};
 const missing=Object.entries(known).filter(([,value])=>!value).map(([key])=>key);
 const scoped=(records||[]).filter(row=>(row?.profileId||"owner")===profileId&&row.kind==="ejercicio");
 const sessions28d=scoped.filter(row=>{const at=Date.parse(row.createdAt);const end=now instanceof Date?now.getTime():Date.parse(now);return Number.isFinite(at)&&at<=end&&at>=end-28*86400000;}).length;
 const coreMissing=["age","experience","goal","health"].some(key=>missing.includes(key));
 const applicable=confirmed&&adultEvidence&&safetyFlags.length===0&&!coreMissing;
 const normalizedGoal=goal.toLocaleLowerCase("es-MX");
 const goalRule=/(fuerza|strength)/.test(normalizedGoal)?"training-strength-load":/(masa|hipertrof|muscle|recompos)/.test(normalizedGoal)?"training-hypertrophy-volume":"training-frequency";
 const scientificGoal=/(fuerza|strength)/.test(normalizedGoal)?"fuerza":/(masa|hipertrof|muscle|recompos)/.test(normalizedGoal)?"hipertrofia":/(perder grasa|perdida de grasa|fat loss)/.test(normalizedGoal)?"perdida_grasa":"salud";
 const scientificRecommendations=applicable?recommendScientificRules({goal:scientificGoal,weightKg:profile.weightKg}).filter(item=>item.domain==="entrenamiento"):[];
 const selectedRuleIds=[goalRule,"training-frequency","training-effort-rir","training-rest","training-progression"];
 const sources=["training-frequency","training-hypertrophy-volume","training-strength-load","training-effort-rir","training-rest","training-progression"].map(id=>explainRule(id)).filter(Boolean);
 const profileFactors=Object.freeze({
  age,physiologicalSex:profile.physiologicalSex||null,heightCm:Number(profile.heightCm)||null,weightKg:Number(profile.weightKg)||null,
  experience:experience||null,goal:goal||null,activityLevel:profile.activityLevel||profile.dailyActivity||null,
  exerciseDays:Number(profile.exerciseDays)||null,availableDays:Object.freeze(asArray(profile.availableDays)),
  exerciseMinutes:Number(profile.exerciseMinutes)||null,equipment:profile.equipment||profile.exerciseLocation||null,
  healthConditions:Object.freeze(conditions),exerciseSymptoms:Object.freeze(symptoms),
  limitations:limitations?true:false
 });
 const reasons=[];
 if(!confirmed)reasons.push("La evaluación de este perfil no está confirmada.");
 if(age===null)reasons.push("Falta la edad.");
 else if(!adultEvidence)reasons.push("La evidencia para adultos no se extrapola automáticamente a menores de 18 años.");
 if(safetyFlags.length)reasons.push("Hay respuestas de salud o limitaciones que requieren revisión antes de personalizar dosis.");
 if(coreMissing)reasons.push("Faltan datos esenciales de Perfil y Evaluación para ajustar esta referencia.");
 return Object.freeze({
  profileId,applicability:applicable?"adult_reference_contextualized":"population_reference_only",
  confirmed:confirmed===true,adultEvidence,safetyFlags:Object.freeze(safetyFlags),
  missingFields:Object.freeze(missing),reasons:Object.freeze(reasons),
  evidencePopulation:"Las referencias de entrenamiento de esta síntesis proceden principalmente de adultos; la composición de las muestras varía entre estudios.",
  sessions28d,hasTrainingHistory:sessions28d>0,
  ruleIds:Object.freeze(selectedRuleIds),goalRule,
  profileFactors,coreProfileComplete:!coreMissing,
  recommendations:Object.freeze(scientificRecommendations),
  sources:Object.freeze(sources),
  disclaimer:"Los rangos poblacionales son referencias, no un óptimo individual. No se calculan dosis clínicas ni se sustituye una valoración profesional."
 });
}
