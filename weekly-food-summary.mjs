// NIÚMI · resumen semanal: solo una comida vinculada a un registro real cuenta como consumida.
const localDay = value => {
 const date = value instanceof Date ? value : new Date(value || "");
 if (!Number.isFinite(date.getTime())) return null;
 return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
};
export function buildWeeklyFoodSummary({records=[],weekOf,profileId=null,now=new Date()}={}) {
 const current=now instanceof Date?now:new Date(now);
 const start=String(weekOf||"");
 const startParts=/^(\d{4})-(\d{2})-(\d{2})$/.exec(start);
 const startDate=startParts?new Date(Number(startParts[1]),Number(startParts[2])-1,Number(startParts[3])):null;
 if(!startDate||localDay(startDate)!==start||!Number.isFinite(current.getTime())) return {plans:[],completed:[],completedIds:new Set(),pending:0,completedToday:[],percent:0};
 const today=localDay(current);
 const inProfile=record=>profileId===null||String(record?.profileId||"owner")===String(profileId||"owner");
 // Duplicate records (same id, e.g. sync retries) count once; duplicate plan
 // slots (same week/day/meal/recipe) must not inflate the denominator either.
 const dedupeById=rows=>{
  const seen=new Set();
  return rows.filter(record=>{
   const id=String(record?.id??"").trim();
   if(!id)return true;
   if(seen.has(id))return false;
   seen.add(id);
   return true;
  });
 };
 const seenSlots=new Set();
 const plans=dedupeById(records.filter(record=>record?.kind==="plansemanal"&&inProfile(record)&&record.data?.weekOf===start)).filter(plan=>{
  const day=String(plan.data?.day||"").trim().toLocaleLowerCase("es-MX");
  const meal=String(plan.data?.meal||"").trim().toLocaleLowerCase("es-MX");
  const recipeId=String(plan.data?.recipeId||"").trim();
  if(!day||!meal||!recipeId)return true;
  const slot=[String(plan.profileId||"owner"),start,day,meal,recipeId].join("|");
  if(seenSlots.has(slot))return false;
  seenSlots.add(slot);
  return true;
 });
 const nutrition=dedupeById(records.filter(record=>record?.kind==="nutricion"&&inProfile(record)));
 const byId=new Map(nutrition.map(record=>[record.id,record]));
 const linkedByPlan=new Map();
 for(const record of nutrition){
  for(const key of [record.data?.plannedMealId,record.data?.sourcePlanId]){
   const planId=String(key||"").trim();
   if(planId&&!linkedByPlan.has(planId))linkedByPlan.set(planId,record);
  }
 }
 // Una comida registrada completa un solo plan: si dos planes apuntan al
 // mismo registro (plannedMealId + sourcePlanId), no se cuenta dos veces.
 const usedActualIds=new Set();
 const completed=plans.flatMap(plan=>{
  const id=String(plan.data?.nutritionRecordId||"").trim();
  const actual=id?byId.get(id):linkedByPlan.get(plan.id);
  if(!actual||actual.data?.plannedMealId!==plan.id&&actual.data?.sourcePlanId!==plan.id)return [];
  const actualKey=String(actual.id??"").trim();
  if(actualKey&&usedActualIds.has(actualKey))return [];
  const consumedDay=localDay(actual.createdAt);
  // A linked consumption after the plan week still completes the plan (eating
  // it late is still eating it); only future records (after `now`) and records
  // from before the plan week do not count.
  if(!consumedDay||consumedDay<start||Date.parse(actual.createdAt)>current.getTime())return [];
  if(actualKey)usedActualIds.add(actualKey);
  return [{plan,actual}];
 });
 const completedIds=new Set(completed.map(item=>item.plan.id));
 const completedToday=completed.filter(item=>localDay(item.actual.createdAt)===today);
 return {plans,completed,completedIds,pending:plans.length-completed.length,completedToday,percent:plans.length?Math.round(completed.length/plans.length*100):0};
}
