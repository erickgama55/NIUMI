// NIÚMI · Filtros conservadores de seguridad. No diagnostica.
const REVIEW_CONDITIONS = new Set(["cardiovascular","hypertension_uncontrolled","diabetes_uncontrolled","kidney_disease","liver_disease","pregnancy","lactation","eating_disorder","recent_surgery","complex_condition","bariatric_surgery","malnutrition","unintentional_weight_loss"]);
const RESTRICTIVE_PATTERN_IDS = new Set(["ketogenic","low_carbohydrate"]);
export function evaluateDietarySafety(assessment={}){
 const conditions=Array.isArray(assessment.conditions)?assessment.conditions:[];
 const flags=[];
 if(conditions.some(x=>REVIEW_CONDITIONS.has(x)))flags.push("professional_review");
 if(assessment.healthScreeningComplete!==true)flags.push("screening_incomplete");
 const ageKnown=assessment.age!==null&&assessment.age!==undefined&&assessment.age!==""&&Number.isFinite(Number(assessment.age));
 if(!ageKnown)flags.push("age_unknown");
 if(assessment.eatingDisorderHistory===true||conditions.includes("eating_disorder"))flags.push("eating_disorder_risk");
 if(assessment.pregnant===true||assessment.lactating===true||conditions.includes("pregnancy")||conditions.includes("lactation"))flags.push("special_population");
 if(assessment.under18===true||(assessment.age!==null&&assessment.age!==undefined&&assessment.age!==""&&Number.isFinite(Number(assessment.age))&&Number(assessment.age)<18))flags.push("minor");
 if(assessment.unintentionalWeightLoss===true||conditions.includes("unintentional_weight_loss"))flags.push("unintentional_weight_loss");
 const reviewRequired=flags.length>0;
 return Object.freeze({status:reviewRequired?"professional_review_required":"general_guidance_eligible",reviewRequired,flags,allowGeneralEducation:true,allowAutomatedIndividualizedPrescription:!reviewRequired,reason:reviewRequired?"Se limita la recomendación individual automatizada hasta revisión profesional o aclaración de seguridad.":"No se detectaron indicadores declarados que activen este filtro; esto no equivale a autorización clínica."});
}
export function isDietaryPatternAllowed(patternId,safety){
 if(!safety||safety.reviewRequired)return false;
 return !RESTRICTIVE_PATTERN_IDS.has(patternId);
}
