import { selectDailyNutritionRecords, isEstimatedNutritionRecord } from "./food-flow-engine.mjs";
const number=value=>value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value))?Number(value):null;
// Impossible values (negative nutrients/hydration, sleep outside 0-24 h) are
// treated as missing/invalid, never as negative totals or registered data.
const nonNegative=value=>{const parsed=number(value);return parsed!==null&&parsed>=0?parsed:null;};
const validSleepHours=value=>{const parsed=number(value);return parsed!==null&&parsed>=0&&parsed<=24?parsed:null;};
const estimatedNutrition=record=>isEstimatedNutritionRecord(record);
const localDay=value=>{const date=value instanceof Date?value:new Date(value);return Number.isNaN(date.getTime())?null:`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;};
const timestamp=record=>Date.parse(record?.createdAt||record?.recordedAt||"");
const status=(hasData,complete=true)=>!hasData?"no_data":complete?"registered":"pending";
const inWindow=(record,now,hours=36)=>{const time=timestamp(record),current=new Date(now).getTime();return Number.isFinite(time)&&time<=current&&current-time<=hours*3600000;};

/** Build a read-only daily summary. Source records remain the sole source of truth. */
export function buildDailyReview({records=[],profileId="owner",date=new Date(),now=new Date()}={}){
 const key=typeof date==="string"?date:localDay(date);
 // Duplicate records (same id, e.g. sync retries) count once.
 // Alcance de perfil antes de deduplicar: el mismo id en otro perfil no
 // puede borrar la comida/agua de este perfil.
 const seenIds=new Set();
 const deduped=(records||[]).filter(record=>(record?.profileId||"owner")===profileId).filter(record=>{
  const id=String(record?.id??"").trim();
  if(!id)return true;
  if(seenIds.has(id))return false;
  seenIds.add(id);
  return true;
 });
 const scoped=deduped.filter(record=>Number.isFinite(timestamp(record))&&timestamp(record)<=new Date(now).getTime());
 const day=scoped.filter(record=>localDay(record.createdAt)===key);
 // Meals come from the food-flow engine: a sweetened hydration beverage with a
 // complete estimate counts once, and duplicate plannedMealId consumptions
 // are deduplicated. For a past review day, probe at that day's end; for
 // today, probe at `now` so future records stay excluded.
 const currentDate=localDay(now)===key;
 const dayMatch=/^(\d{4})-(\d{2})-(\d{2})$/.exec(key||"");
 const probe=currentDate||!dayMatch||key>localDay(now)?now:new Date(Number(dayMatch[1]),Number(dayMatch[2])-1,Number(dayMatch[3]),23,59,59,999);
 const meals=selectDailyNutritionRecords(scoped,{profileId,now:probe});
 const water=day.filter(record=>record.kind==="hidratacion");
 const exercise=day.filter(record=>record.kind==="ejercicio");
 // Prefer the latest sleep record with plausible hours; an implausible latest
 // record only surfaces as pending when no valid record exists.
 const pickSleep=rows=>{
  const sorted=[...rows].sort((a,b)=>timestamp(b)-timestamp(a));
  return sorted.find(record=>validSleepHours(record.data?.hours)!==null)||sorted[0]||null;
 };
 const sleepSame=pickSleep(day.filter(record=>record.kind==="sueno"));
 const recoverySame=day.filter(record=>record.kind==="recuperacion").sort((a,b)=>timestamp(b)-timestamp(a))[0]||null;
 const recentSleep=currentDate?pickSleep(scoped.filter(record=>record.kind==="sueno"&&inWindow(record,now))):null;
 const recentRecovery=currentDate?scoped.filter(record=>record.kind==="recuperacion"&&inWindow(record,now)).sort((a,b)=>timestamp(b)-timestamp(a))[0]||null:null;
 const sleep=sleepSame||recentSleep,recovery=recoverySame||recentRecovery;
 const nutrientMissing=meals.reduce((count,record)=>count+(["calories","protein"].some(field=>nonNegative(record.data?.[field])===null)?1:0),0);
 const estimatedEntries=meals.filter(estimatedNutrition).length;
 const waterMissing=water.filter(record=>nonNegative(record.data?.amount)===null).length;
 const sumKnown=(rows,field)=>rows.reduce((sum,record)=>sum+(nonNegative(record.data?.[field])??0),0);
 const review=scoped.filter(record=>record.kind==="mental"&&String(record.data?.trainingReadinessDate||record.data?.date||"").slice(0,10)===key&&record.data?.trainingReadiness).sort((a,b)=>timestamp(b)-timestamp(a))[0]||null;
 const sleepKnown=Boolean(sleep&&validSleepHours(sleep.data?.hours)!==null);
 const recoveryKnown=Boolean(recovery&&["fatigue","soreness","stress","recovery"].some(field=>number(recovery.data?.[field])!==null));
 const areas=[
  {id:"nutrition",label:"Nutrición",status:status(meals.length>0,nutrientMissing===0&&estimatedEntries===0),detail:meals.length?(`${meals.length} comida(s) · ${nutrientMissing?nutrientMissing+" con nutrientes pendientes":estimatedEntries?estimatedEntries+" con nutrientes estimados por confirmar":"nutrientes registrados y confirmados"}`):"No hay comidas registradas."},
  {id:"water",label:"Hidratación",status:status(water.length>0,waterMissing===0),detail:water.length?(`${water.length} registro(s) · ${waterMissing?waterMissing+" sin cantidad":"cantidades registradas"}`):"No hay líquidos registrados."},
  {id:"movement",label:"Movimiento",status:status(exercise.length>0),detail:exercise.length?`${exercise.length} sesión(es) de ejercicio registradas.`:"No hay sesiones registradas; no significa que no hayas hecho actividad."},
  {id:"sleep",label:"Sueño",status:status(Boolean(sleep),sleepKnown),detail:sleep?(sleepSame?"Registro del día seleccionado.":"Último registro dentro de las últimas 36 horas."):"Sin registro disponible para esta revisión."},
  {id:"recovery",label:"Recuperación",status:status(Boolean(recovery),recoveryKnown),detail:recovery?(recoverySame?"Registro del día seleccionado.":"Último registro dentro de las últimas 36 horas."):"Sin registro disponible para esta revisión."},
  {id:"wellbeing",label:"Disposición para entrenar",status:status(Boolean(review)),detail:review?String(review.data.trainingReadiness):"Aún no has respondido cómo te sientes para entrenar en Inicio."}
 ];
 const values=areas.reduce((out,area)=>{out[area.status]=(out[area.status]||0)+1;return out;},{});
 return {
  date:key,profileId,areas,counts:{registered:values.registered||0,pending:values.pending||0,noData:values.no_data||0},
  nutrition:{meals:meals.length,caloriesKnownEntries:meals.filter(r=>nonNegative(r.data?.calories)!==null).length,proteinKnownEntries:meals.filter(r=>nonNegative(r.data?.protein)!==null).length,caloriesKnown:meals.some(r=>nonNegative(r.data?.calories)!==null)?sumKnown(meals,"calories"):null,proteinKnown:meals.some(r=>nonNegative(r.data?.protein)!==null)?sumKnown(meals,"protein"):null,caloriesComplete:meals.length>0&&meals.every(r=>nonNegative(r.data?.calories)!==null&&!estimatedNutrition(r)),proteinComplete:meals.length>0&&meals.every(r=>nonNegative(r.data?.protein)!==null&&!estimatedNutrition(r)),estimatedEntries,missingEntries:nutrientMissing},
  hydration:{entries:water.length,knownEntries:water.filter(r=>nonNegative(r.data?.amount)!==null).length,ml:water.some(r=>nonNegative(r.data?.amount)!==null)?sumKnown(water,"amount"):null,missingEntries:waterMissing},
  movement:{sessions:exercise.length},
  sleep:sleep?{hours:validSleepHours(sleep.data?.hours),recordedAt:sleep.createdAt,source:sleepSame?"same_day":"recent_36h"}:null,
  recovery:recovery?{fatigue:number(recovery.data?.fatigue),soreness:number(recovery.data?.soreness),stress:number(recovery.data?.stress),quality:number(recovery.data?.recovery),recordedAt:recovery.createdAt,source:recoverySame?"same_day":"recent_36h"}:null,
  personal:review?{trainingReadiness:review.data?.trainingReadiness||"",notes:review.data?.trainingReadinessNotes||"",recordId:review.id}:null
 };
}

/** Stable ID lets reopening/editing the same profile/day update one review instead of creating duplicates. */
export function dailyReviewRecordId(profileId,date){return `daily-review:${String(profileId||"owner")}:${String(date||"")}`;}

const HOME_ACTIONS={
 nutrition:{page:"nutricion",action:"Completa los datos de tus comidas.",button:"Revisar nutrición"},
 water:{page:"hidratacion",action:"Registra el agua o las bebidas que sí tomaste.",button:"Revisar hidratación"},
 movement:{page:"ejercicio",action:"Si hiciste actividad, puedes registrarla. No se asume que hayas estado inactivo.",button:"Revisar actividad"},
 sleep:{page:"sueno",action:"Añade tu registro de sueño cuando tengas el dato.",button:"Registrar sueño"},
 recovery:{page:"sueno",action:"Registra tu descanso si deseas hacerlo; la recuperación se refleja en Hoy y en tu sesión.",button:"Registrar descanso"},
 wellbeing:{page:"inicio",action:"Puedes responder la pregunta breve de disposición para entrenar en Inicio.",button:"Ir a Inicio"}
};
/** Home checklist: only unresolved areas become optional shortcuts. */
export function buildDailyReviewDashboard({records=[],profileId="owner",now=new Date()}={}){
 const review=buildDailyReview({records,profileId,date:now,now});
 const actions=review.areas.filter(area=>area.status!=="registered").map(area=>({...area,...HOME_ACTIONS[area.id]}));
 const total=review.areas.length,done=review.counts.registered;
 return {date:review.date,total,done,percent:total?Math.round(done/total*100):0,counts:review.counts,complete:done===total,actions,review};
}
