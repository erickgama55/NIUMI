// NIÚMI · Recomendación explicable de patrones + estrategias.
import {DIETARY_PATTERNS,getDietaryPattern} from "./dietary-patterns.mjs";
import {NUTRITION_STRATEGIES,getNutritionStrategy} from "./nutrition-strategies.mjs";
import {evaluateDietarySafety,isDietaryPatternAllowed} from "./dietary-safety-engine.mjs";
import {getDietarySources} from "./dietary-evidence.mjs";
const arr=value=>Array.isArray(value)?value:[];
const overlap=(a,b)=>arr(a).some(x=>arr(b).includes(x));
export function buildDietaryRecommendations({assessment={},profileId,assessmentVersion=null,limit=5}={}){
 if(!profileId)throw new Error("profileId es obligatorio para aislar recomendaciones por perfil.");
 const safety=evaluateDietarySafety(assessment);
 const prefs=assessment.foodPattern||"unknown";
 const goals=arr(assessment.goals).length?arr(assessment.goals):[assessment.primaryGoal].filter(Boolean);
 const allergies=arr(assessment.allergies).map(x=>String(x).toLowerCase());
 const dislikes=arr(assessment.dislikes).map(x=>String(x).toLowerCase());
 const budget=assessment.budgetMXN!==null&&assessment.budgetMXN!==undefined&&assessment.budgetMXN!==""&&Number.isFinite(Number(assessment.budgetMXN))?Number(assessment.budgetMXN):null;
 const requestedPattern=assessment.dietaryPatternInterest||null;
 const requestedApproach=assessment.dietaryApproach||null;
 const patterns=DIETARY_PATTERNS.filter(p=>isDietaryPatternAllowed(p.id,safety)).map(p=>{
  const preferenceMatch=(prefs==="vegan"&&p.id==="vegan")||(prefs==="vegetarian"&&["vegetarian","plant-based"].includes(p.id))||(prefs==="pescatarian"&&p.id==="mediterranean")||(prefs==="omnivore"&&["mediterranean","dash","mexican-healthy","flexitarian"].includes(p.id))||(prefs==="flexitarian"&&p.id==="flexitarian");
  const requestedMatch=requestedPattern===p.id;
  const goalMatch=overlap(p.goals,goals);
  const score=(requestedMatch?5:0)+(preferenceMatch?3:0)+(goalMatch?2:0)+(p.id==="mexican-healthy"?1:0);
  return {id:p.id,name:p.name,kind:p.kind,summary:p.summary,evidence:p.evidence,score,requested:requestedMatch,reason:requestedMatch?"Es el patrón que indicaste que te gustaría explorar.":preferenceMatch?"Coincide con el patrón alimentario que declaraste.":goalMatch?"Tiene objetivos relacionados con lo que buscas.":"Puede explorarse como alternativa, sujeto a preferencias y revisión.",cautions:p.cautions,nutrientsToReview:p.nutrientsToReview,sources:getDietarySources(p.sourceIds)};
 }).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name));
 const strategies=NUTRITION_STRATEGIES.map(s=>{
  const goalMatch=overlap(s.goals,goals);
  const approachMatch=(["Sin contar calorías","Alimentación flexible"].includes(requestedApproach)&&s.id==="flexible-eating")||(requestedApproach==="Porciones visuales / método del plato"&&s.id==="plate-method")||(requestedApproach==="Control de energía y cantidades"&&s.id==="energy-adjustment");
  const score=(approachMatch?4:0)+(goalMatch?2:0);
  return {id:s.id,name:s.name,category:s.category,summary:s.summary,score,requested:approachMatch,reason:approachMatch?"Coincide con la forma de seguimiento que prefieres.":goalMatch?"Relacionada con uno de tus objetivos declarados.":"Puede considerarse si coincide con tus preferencias y contexto.",cautions:s.cautions};
 }).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name));
 const selectedPatterns=patterns.slice(0,Math.max(1,Math.min(10,limit)));
 const selectedStrategies=strategies.slice(0,Math.max(1,Math.min(12,limit+2)));
 return {profileId,assessmentVersion,safety,mode:safety.reviewRequired?"education_and_professional_review":"individualized_options",patterns:selectedPatterns,strategies:selectedStrategies,notice:safety.reviewRequired?"Se muestran recursos educativos generales; no se genera una prescripción individual.":"Opciones orientativas: la persona debe revisar evidencia, cautelas y compatibilidad antes de elegir.",constraints:{foodPattern:prefs,requestedPattern,requestedApproach,allergyCount:allergies.length,dislikeCount:dislikes.length,budgetMXN:budget,foodAccess:assessment.foodAccess||null},requiresUserChoice:true,createdAt:null};
}
export function validateDietarySelection({patternId=null,strategyIds=[],assessment={},profileId}={}){
 if(!profileId)throw new Error("profileId es obligatorio.");
 const safety=evaluateDietarySafety(assessment);
 const selectedStrategyIds=arr(strategyIds);
 if(!patternId&&selectedStrategyIds.length===0)return {ok:false,code:"EMPTY_SELECTION"};
 const pattern=patternId?getDietaryPattern(patternId):null;
 if(patternId&&!pattern)return {ok:false,code:"UNKNOWN_PATTERN"};
 if(pattern&&(!isDietaryPatternAllowed(pattern.id,safety)||safety.reviewRequired))return {ok:false,code:"SAFETY_REVIEW_REQUIRED",safety};
 const strategies=arr(strategyIds).map(getNutritionStrategy);
 if(strategies.some(x=>!x))return {ok:false,code:"UNKNOWN_STRATEGY"};
 if(safety.reviewRequired)return {ok:false,code:"SAFETY_REVIEW_REQUIRED",safety};
 return {ok:true,profileId,patternId:pattern?.id||null,strategyIds:strategies.map(x=>x.id),status:"awaiting_user_confirmation",safety};
}
