import { bodyWeightKg } from "./body-weight.mjs";
const n=value=>value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value))?Number(value):null;
const DEFAULT_FOCUSES=["protein","calories","water","activity","sleep","weight"];
export const HOME_FOCUS_OPTIONS=[
 {id:"protein",label:"Proteína",category:"Nutrición",page:"nutricion"},
 {id:"calories",label:"Energía",category:"Nutrición",page:"nutricion"},
 {id:"water",label:"Hidratación",category:"Nutrición",page:"hidratacion"},
 {id:"activity",label:"Actividad",category:"Actividad",page:"ejercicio"},
 {id:"sleep",label:"Sueño",category:"Sueño",page:"sueno"},
 {id:"weight",label:"Peso",category:"Cuerpo",page:"progreso"},
 {id:"recovery",label:"Recuperación",category:"Actividad",page:"ejercicio"}
];
// Último registro válido y no futuro; predicate acota el tipo de medición.
const latest=(rows,kind,nowMs,predicate=()=>true)=>rows.filter(r=>{const t=Date.parse(r.createdAt||"");return r.kind===kind&&Number.isFinite(t)&&t<=nowMs&&predicate(r);}).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt))[0]||null;
export function normalizeHomeFocuses(value){
 const valid=new Set(HOME_FOCUS_OPTIONS.map(x=>x.id));
 if(!Array.isArray(value))return DEFAULT_FOCUSES.slice();
 return value.filter((x,i,a)=>valid.has(x)&&a.indexOf(x)===i);
}
export function buildHomeExperience({snapshot={},records=[],focuses=DEFAULT_FOCUSES,profileId="owner",now=new Date()}={}){
 // Duplicados de sync (mismo id) cuentan una vez en conteos e historial.
 const seenIds=new Set();
 const rows=records.filter(r=>(r.profileId||"owner")===profileId).filter(r=>{
  const id=String(r?.id??"").trim();if(!id)return true;
  if(seenIds.has(id))return false;seenIds.add(id);return true;});
 const nowMs=new Date(now).getTime();
 const safeNowMs=Number.isFinite(nowMs)?nowMs:Date.now();
 // Peso solo de mediciones de peso (no cintura u otra medida) y sin futuros;
 // la última sesión tampoco puede ser futura.
 const weight=latest(rows,"progreso",safeNowMs,r=>bodyWeightKg(r)!==null);
 const weightKg=weight?Math.round(bodyWeightKg(weight)*10)/10:null;
 const recovery=latest(rows,"recuperacion",safeNowMs);
 const exercise=latest(rows,"ejercicio",safeNowMs);
 const sleep=snapshot.sleep||{};
 const definitions={
  protein:{value:snapshot.protein?.consumed===null||snapshot.protein?.consumed===undefined?"—":Math.round(snapshot.protein.consumed)+" g",detail:snapshot.protein?.remaining===null||snapshot.protein?.remaining===undefined?"Meta o registro incompleto":Math.round(snapshot.protein.remaining)+" g restantes",known:snapshot.protein?.consumed!==null&&snapshot.protein?.consumed!==undefined},
  calories:{value:snapshot.calories?.consumed===null||snapshot.calories?.consumed===undefined?"—":Math.round(snapshot.calories.consumed)+" kcal",detail:snapshot.calories?.remaining===null||snapshot.calories?.remaining===undefined?"Meta o registro incompleto":Math.round(snapshot.calories.remaining)+" kcal restantes",known:snapshot.calories?.consumed!==null&&snapshot.calories?.consumed!==undefined},
  water:{value:snapshot.water?.consumed===null||snapshot.water?.consumed===undefined?"—":Math.round(snapshot.water.consumed).toLocaleString("es-MX")+" ml",detail:snapshot.water?.target===null||snapshot.water?.target===undefined?"Sin referencia personal":snapshot.water.remaining===null?"Registro incompleto":Math.round(snapshot.water.remaining).toLocaleString("es-MX")+" ml restantes",known:snapshot.water?.consumed!==null&&snapshot.water?.consumed!==undefined},
  activity:{value:snapshot.exercise?.sessionsToday===undefined?"—":String(snapshot.exercise.sessionsToday),detail:exercise?"Última sesión: "+new Date(exercise.createdAt).toLocaleDateString("es-MX"):"Sin sesión registrada",known:!!exercise||snapshot.exercise?.sessionsToday>0},
  sleep:{value:n(sleep.hours)===null?"—":n(sleep.hours)+" h",detail:sleep.recordedAt?"Registro reciente"+(n(sleep.quality)!==null?" · calidad "+n(sleep.quality)+"/5":""):"Sin registro reciente",known:n(sleep.hours)!==null},
  weight:{value:weightKg===null?"—":weightKg+" kg",detail:weight?"Última medición: "+new Date(weight.createdAt).toLocaleDateString("es-MX"):"Sin medición registrada",known:weightKg!==null},
  recovery:{value:n(recovery?.data?.recovery)===null?"—":n(recovery.data.recovery)+"/5",detail:recovery?"Último registro: "+new Date(recovery.createdAt).toLocaleDateString("es-MX"):"Sin registro de recuperación",known:n(recovery?.data?.recovery)!==null}
 };
 const selected=normalizeHomeFocuses(focuses);
 const categories=[
  // count son registros guardados: la proyección hydration-sugar-estimate
  // no es un registro ni una comida (su hidratación original ya cuenta).
  {id:"nutrition",label:"Nutrición",description:"Comidas, energía, proteína e hidratación.",page:"nutricion",count:rows.filter(r=>["nutricion","hidratacion"].includes(r.kind)&&r.source!=="hydration-sugar-estimate").length,countLabel:"registros"},
  {id:"activity",label:"Actividad",description:"Entrenamientos, movimiento y recuperación.",page:"ejercicio",count:rows.filter(r=>["ejercicio","recuperacion"].includes(r.kind)).length},
  {id:"body",label:"Cuerpo",description:"Peso y evolución de tus mediciones.",page:"progreso",count:rows.filter(r=>r.kind==="progreso").length},
  {id:"heart",label:"Corazón y salud",description:"Indicadores cardiovasculares y biomarcadores.",page:"cardiovascular",count:rows.filter(r=>["cardiovascular","laboratorios"].includes(r.kind)).length},
  {id:"sleep",label:"Sueño y bienestar",description:"Descanso, hábitos y bienestar emocional.",page:"sueno",count:rows.filter(r=>["sueno","habitos","mental"].includes(r.kind)).length}
 ];
 const chronological=rows.filter(r=>r.createdAt&&Number.isFinite(Date.parse(r.createdAt))).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).map(r=>({id:r.id,label:r.kind==="nutricion"?"Alimentación":r.kind==="hidratacion"?"Hidratación":r.kind==="ejercicio"?"Actividad":r.kind==="sueno"?"Sueño":r.kind==="progreso"?"Medición corporal":r.kind==="recuperacion"?"Recuperación":r.kind==="habitos"?"Bienestar":r.kind,detail:String(Object.values(r.data||{}).find(v=>v!==null&&v!==undefined&&v!=="")??"Registro guardado"),date:new Date(r.createdAt).toLocaleString("es-MX")}));
 return {focuses:selected,metrics:selected.map(id=>({...HOME_FOCUS_OPTIONS.find(x=>x.id===id),...definitions[id]})),categories,chronological,totalRecords:rows.length};
}
