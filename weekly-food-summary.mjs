// NIÚMI · resumen semanal: solo una comida vinculada a un registro real cuenta como consumida.
const localDay = value => {
 const date = value instanceof Date ? value : new Date(value || "");
 if (!Number.isFinite(date.getTime())) return null;
 return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
};
const addDays = (day, count) => {
 const [year,month,date] = day.split("-").map(Number);
 const value = new Date(year,month-1,date);
 value.setDate(value.getDate()+count);
 return localDay(value);
};
export function buildWeeklyFoodSummary({records=[],weekOf,profileId=null,now=new Date()}={}) {
 const current=now instanceof Date?now:new Date(now);
 const start=String(weekOf||"");
 if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!Number.isFinite(current.getTime())) return {plans:[],completed:[],completedIds:new Set(),pending:0,completedToday:[],percent:0};
 const end=addDays(start,7),today=localDay(current);
 const inProfile=record=>profileId===null||String(record?.profileId||"owner")===String(profileId||"owner");
 const plans=records.filter(record=>record?.kind==="plansemanal"&&inProfile(record)&&record.data?.weekOf===start);
 const nutrition=records.filter(record=>record?.kind==="nutricion"&&inProfile(record));
 const byId=new Map(nutrition.map(record=>[record.id,record]));
 const linkedByPlan=new Map();
 for(const record of nutrition){
  for(const key of [record.data?.plannedMealId,record.data?.sourcePlanId]){
   const planId=String(key||"").trim();
   if(planId&&!linkedByPlan.has(planId))linkedByPlan.set(planId,record);
  }
 }
 const completed=plans.flatMap(plan=>{
  const id=String(plan.data?.nutritionRecordId||"").trim();
  const actual=id?byId.get(id):linkedByPlan.get(plan.id);
  if(!actual||actual.data?.plannedMealId!==plan.id&&actual.data?.sourcePlanId!==plan.id)return [];
  const consumedDay=localDay(actual.createdAt);
  if(!consumedDay||consumedDay<start||consumedDay>=end||Date.parse(actual.createdAt)>current.getTime())return [];
  return [{plan,actual}];
 });
 const completedIds=new Set(completed.map(item=>item.plan.id));
 const completedToday=completed.filter(item=>localDay(item.actual.createdAt)===today);
 return {plans,completed,completedIds,pending:plans.length-completed.length,completedToday,percent:plans.length?Math.round(completed.length/plans.length*100):0};
}
