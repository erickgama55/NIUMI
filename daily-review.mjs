const number=value=>value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value))?Number(value):null;
const estimatedNutrition=record=>record?.kind==="nutricion"&&(record.source==="smart-meals"||/estimaci[oó]n|estimad[oa]|aproximad[oa]/i.test(String(record.data?.notes||"")));
const localDay=value=>{const date=value instanceof Date?value:new Date(value);return Number.isNaN(date.getTime())?null:`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;};
const timestamp=record=>Date.parse(record?.createdAt||record?.recordedAt||"");
const status=(hasData,complete=true)=>!hasData?"no_data":complete?"registered":"pending";
const inWindow=(record,now,hours=36)=>{const time=timestamp(record),current=new Date(now).getTime();return Number.isFinite(time)&&time<=current&&current-time<=hours*3600000;};

/** Build a read-only daily summary. Source records remain the sole source of truth. */
export function buildDailyReview({records=[],profileId="owner",date=new Date(),now=new Date()}={}){
 const key=typeof date==="string"?date:localDay(date);
 const scoped=(records||[]).filter(record=>(record.profileId||"owner")===profileId&&Number.isFinite(timestamp(record))&&timestamp(record)<=new Date(now).getTime());
 const day=scoped.filter(record=>localDay(record.createdAt)===key);
 const meals=day.filter(record=>record.kind==="nutricion");
 const water=day.filter(record=>record.kind==="hidratacion");
 const exercise=day.filter(record=>record.kind==="ejercicio");
 const sleepSame=day.filter(record=>record.kind==="sueno").sort((a,b)=>timestamp(b)-timestamp(a))[0]||null;
 const recoverySame=day.filter(record=>record.kind==="recuperacion").sort((a,b)=>timestamp(b)-timestamp(a))[0]||null;
 const currentDate=localDay(now)===key;
 const recentSleep=currentDate?scoped.filter(record=>record.kind==="sueno"&&inWindow(record,now)).sort((a,b)=>timestamp(b)-timestamp(a))[0]||null:null;
 const recentRecovery=currentDate?scoped.filter(record=>record.kind==="recuperacion"&&inWindow(record,now)).sort((a,b)=>timestamp(b)-timestamp(a))[0]||null:null;
 const sleep=sleepSame||recentSleep,recovery=recoverySame||recentRecovery;
 const nutrientMissing=meals.reduce((count,record)=>count+(["calories","protein"].some(field=>number(record.data?.[field])===null)?1:0),0);
 const estimatedEntries=meals.filter(estimatedNutrition).length;
 const waterMissing=water.filter(record=>number(record.data?.amount)===null).length;
 const sumKnown=(rows,field)=>rows.reduce((sum,record)=>sum+(number(record.data?.[field])??0),0);
 const review=scoped.filter(record=>record.kind==="checkin"&&record.data?.date===key).sort((a,b)=>timestamp(b)-timestamp(a))[0]||null;
 const sleepKnown=Boolean(sleep&&number(sleep.data?.hours)!==null);
 const recoveryKnown=Boolean(recovery&&["fatigue","soreness","stress","recovery"].some(field=>number(recovery.data?.[field])!==null));
 const areas=[
  {id:"nutrition",label:"Nutrición",status:status(meals.length>0,nutrientMissing===0&&estimatedEntries===0),detail:meals.length?(`${meals.length} comida(s) · ${nutrientMissing?nutrientMissing+" con nutrientes pendientes":estimatedEntries?estimatedEntries+" con nutrientes estimados por confirmar":"nutrientes registrados y confirmados"}`):"No hay comidas registradas."},
  {id:"water",label:"Hidratación",status:status(water.length>0,waterMissing===0),detail:water.length?(`${water.length} registro(s) · ${waterMissing?waterMissing+" sin cantidad":"cantidades registradas"}`):"No hay líquidos registrados."},
  {id:"movement",label:"Movimiento",status:status(exercise.length>0),detail:exercise.length?`${exercise.length} sesión(es) de ejercicio registradas.`:"No hay sesiones registradas; no significa que no hayas hecho actividad."},
  {id:"sleep",label:"Sueño",status:status(Boolean(sleep),sleepKnown),detail:sleep?(sleepSame?"Registro del día seleccionado.":"Último registro dentro de las últimas 36 horas."):"Sin registro disponible para esta revisión."},
  {id:"recovery",label:"Recuperación",status:status(Boolean(recovery),recoveryKnown),detail:recovery?(recoverySame?"Registro del día seleccionado.":"Último registro dentro de las últimas 36 horas."):"Sin registro disponible para esta revisión."},
  {id:"wellbeing",label:"Estado general",status:status(Boolean(review)),detail:review?"Revisión personal guardada.":"Aún no has guardado tu percepción del día."}
 ];
 const values=areas.reduce((out,area)=>{out[area.status]=(out[area.status]||0)+1;return out;},{});
 return {
  date:key,profileId,areas,counts:{registered:values.registered||0,pending:values.pending||0,noData:values.no_data||0},
  nutrition:{meals:meals.length,caloriesKnownEntries:meals.filter(r=>number(r.data?.calories)!==null).length,proteinKnownEntries:meals.filter(r=>number(r.data?.protein)!==null).length,caloriesKnown:meals.some(r=>number(r.data?.calories)!==null)?sumKnown(meals,"calories"):null,proteinKnown:meals.some(r=>number(r.data?.protein)!==null)?sumKnown(meals,"protein"):null,caloriesComplete:meals.length>0&&meals.every(r=>number(r.data?.calories)!==null&&!estimatedNutrition(r)),proteinComplete:meals.length>0&&meals.every(r=>number(r.data?.protein)!==null&&!estimatedNutrition(r)),estimatedEntries,missingEntries:nutrientMissing},
  hydration:{entries:water.length,knownEntries:water.filter(r=>number(r.data?.amount)!==null).length,ml:water.some(r=>number(r.data?.amount)!==null)?sumKnown(water,"amount"):null,missingEntries:waterMissing},
  movement:{sessions:exercise.length},
  sleep:sleep?{hours:number(sleep.data?.hours),recordedAt:sleep.createdAt,source:sleepSame?"same_day":"recent_36h"}:null,
  recovery:recovery?{fatigue:number(recovery.data?.fatigue),soreness:number(recovery.data?.soreness),stress:number(recovery.data?.stress),quality:number(recovery.data?.recovery),recordedAt:recovery.createdAt,source:recoverySame?"same_day":"recent_36h"}:null,
  personal:review?{mood:review.data?.mood||"",energy:number(review.data?.energy),stress:number(review.data?.stress),notes:review.data?.notes||"",recordId:review.id}:null
 };
}

/** Stable ID lets reopening/editing the same profile/day update one review instead of creating duplicates. */
export function dailyReviewRecordId(profileId,date){return `daily-review:${String(profileId||"owner")}:${String(date||"")}`;}

const HOME_ACTIONS={
 nutrition:{page:"nutricion",action:"Completa los datos de tus comidas.",button:"Revisar nutrición"},
 water:{page:"hidratacion",action:"Registra el agua o las bebidas que sí tomaste.",button:"Revisar hidratación"},
 movement:{page:"ejercicio",action:"Si hiciste actividad, puedes registrarla. No se asume que hayas estado inactivo.",button:"Revisar actividad"},
 sleep:{page:"sueno",action:"Añade tu registro de sueño cuando tengas el dato.",button:"Registrar sueño"},
 recovery:{page:"recuperacion",action:"Registra cómo te sientes físicamente si deseas hacerlo.",button:"Revisar recuperación"},
 wellbeing:{page:"checkin",action:"Guarda tu percepción personal y cierra la revisión del día.",button:"Cerrar revisión"}
};
/** Home checklist: only unresolved areas become optional shortcuts. */
export function buildDailyReviewDashboard({records=[],profileId="owner",now=new Date()}={}){
 const review=buildDailyReview({records,profileId,date:now,now});
 const actions=review.areas.filter(area=>area.status!=="registered").map(area=>({...area,...HOME_ACTIONS[area.id]}));
 const total=review.areas.length,done=review.counts.registered;
 return {date:review.date,total,done,percent:total?Math.round(done/total*100):0,counts:review.counts,complete:done===total,actions,review};
}
