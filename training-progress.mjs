import { buildDailyTrainingSessions, trainingLocalDayKey } from "./training-daily-session.mjs";
const finite=value=>typeof value!=="boolean"&&value!==null&&value!==undefined&&value!==""&&!Array.isArray(value)&&Number.isFinite(Number(value));
const number=value=>finite(value)?Number(value):null;
// Series/carga imposibles (negativas) son dato inválido, no volumen negativo.
const nonNegative=value=>{const parsed=number(value);return parsed!==null&&parsed>=0?parsed:null;};
const positiveInt=value=>{const parsed=number(value);return parsed!==null&&Number.isInteger(parsed)&&parsed>0?parsed:null;};
const profileOf=record=>record?.profileId||"owner";
const timestamp=value=>{const parsed=Date.parse(value);return Number.isFinite(parsed)?parsed:null;};
const normalizeExerciseName=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX").replace(/[^a-z0-9]+/g," ").trim();
const normalizeReps=value=>String(value??"").trim().replace(/\s+/g,"").replace(/[–—]/g,"-");

/** Parse only explicit repetition counts. Ranges and prose stay unknown. */
function parseRepetitions(value,sets){
 if(value===null||value===undefined||value==="")return {total:null,perSet:null,derivedSets:null};
 const raw=String(value).trim();
 if(/^\d+(?:\s*[,;]\s*\d+)+$/.test(raw)){
  const values=raw.split(/[,;]/).map(part=>Number(part.trim()));
  if(values.some(value=>value<=0))return {total:null,perSet:null,derivedSets:null};
  return {total:values.reduce((sum,item)=>sum+item,0),perSet:null,derivedSets:values.length};
 }
 if(/^\d+$/.test(raw)){
  const perSet=Number(raw);if(perSet<=0)return {total:null,perSet:null,derivedSets:null};
  const count=positiveInt(sets);
  return {total:count===null?null:perSet*count,perSet,derivedSets:null};
 }
 return {total:null,perSet:null,derivedSets:null};
}
function exerciseRows(record){
 const data=record?.data||{};
 // Las sesiones nuevas guardan cada serie en exerciseSets. Usar ese detalle
 // conserva volumen cuando la carga cambia entre series; el resumen legacy
 // (data.exercises) puede tener load=null en ese caso.
 if(Array.isArray(data.exerciseSets)){
  return data.exerciseSets.map(item=>{
   const sets=Array.isArray(item?.sets)?item.sets:[];
   const validReps=sets.map(set=>positiveInt(set?.reps));
   const validLoads=sets.map(set=>nonNegative(set?.load));
   const validAddedLoads=sets.map(set=>nonNegative(set?.addedLoad));
   const repsKnown=sets.length>0&&validReps.every(value=>value!==null);
   const allStrengthSets=repsKnown&&validLoads.every(value=>value!==null);
   const volume=allStrengthSets?sets.reduce((sum,set,index)=>sum+validLoads[index]*validReps[index],0):null;
   const loads=[...new Set(validLoads.filter(value=>value!==null))];
   const addedLoads=[...new Set(validAddedLoads.filter(value=>value!==null))];
   return {
    name:String(item?.name||"").trim(),
    sets:sets.length?sets.length:null,
    reps:repsKnown?validReps.join(","):null,
    load:allStrengthSets&&loads.length===1?loads[0]:null,
    addedLoad:repsKnown&&validAddedLoads.every(value=>value!==null)&&addedLoads.length===1?addedLoads[0]:null,addedLoads,
    volume,volumeKnown:allStrengthSets
   };
  }).filter(item=>item.name);
 }
 if(Array.isArray(data.exercises)){
  return data.exercises.map(item=>({
   name:String(item?.name||"").trim(),sets:positiveInt(item?.sets),reps:item?.reps??null,load:nonNegative(item?.load)
  })).filter(item=>item.name);
 }
 const name=String(data.activity||data.exercise||"").trim();
 if(!name)return [];
 return [{name,sets:positiveInt(data.sets),reps:data.reps??null,load:nonNegative(data.load)}];
}
function normalizedStatus(value){return String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX").trim();}

/**
 * Aggregates only explicitly recorded exercise sessions from the active profile.
 * Volume is calculated only where both load and explicit repetition counts exist.
 */
export function buildTrainingProgress({records=[],profileId="owner",now=new Date(),exerciseName="",windowDays=90}={}){
 const end=now instanceof Date?now.getTime():Date.parse(now);
 const safeEnd=Number.isFinite(end)?end:Date.now();
 const start=safeEnd-Math.max(1,Number(windowDays)||90)*86400000;
 // Duplicados de sync (mismo id) cuentan una vez: sesiones, agenda y volumen.
 const seenIds=new Set();
 const scoped=(records||[]).filter(record=>profileOf(record)===profileId).filter(record=>{
  const id=String(record?.id??"").trim();if(!id)return true;
  if(seenIds.has(id))return false;seenIds.add(id);return true;});
 const sessions=scoped.filter(record=>record.kind==="ejercicio").map(record=>{
  const at=timestamp(record.createdAt);
  if(at===null||at>safeEnd)return null;
  const exercises=exerciseRows(record).map(item=>{
   const parsed=parseRepetitions(item.reps,item.sets);
   const sets=item.sets??parsed.derivedSets;
   const volume=item.volumeKnown===true?item.volume:(item.load!==null&&parsed.total!==null?item.load*parsed.total:null);
   return {...item,sets,repsTotal:parsed.total,volume,repScheme:normalizeReps(item.reps)};
  });
  return {id:record.id||null,date:record.createdAt,at,exercises};
 }).filter(Boolean).sort((a,b)=>a.at-b.at);
 const inWindow=sessions.filter(session=>session.at>=start);
 const recent=inWindow.filter(session=>session.at>=safeEnd-7*86400000);
 const aggregate=rows=>{
  const exercises=rows.flatMap(session=>session.exercises);
  const knownVolumes=exercises.filter(item=>item.volume!==null);
  const knownSets=exercises.filter(item=>item.sets!==null);
  return {
   sessions:new Set(rows.map(session=>trainingLocalDayKey(new Date(session.at)))).size,
   exercises:exercises.length,
   sets:knownSets.reduce((sum,item)=>sum+item.sets,0),
   exercisesWithKnownSets:knownSets.length,
   volume:knownVolumes.length?knownVolumes.reduce((sum,item)=>sum+item.volume,0):null,
   exercisesWithKnownVolume:knownVolumes.length,
   exercisesMissingVolume:exercises.length-knownVolumes.length
  };
 };
 const week=aggregate(recent),period=aggregate(inWindow);
 const agenda=scoped.filter(record=>record.kind==="agenda"&&/entrenamiento/i.test(String(record.data?.type||"")));
 // Día local de la sesión (fecha de agenda; sin fecha, el día de creación).
 const agendaDay=record=>{
  const raw=String(record.data?.date||"").trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(raw))return raw;
  const at=timestamp(record.data?.date)||timestamp(record.createdAt);
  if(at===null)return null;
  const date=new Date(at);
  return date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0");
 };
 const todayDate=new Date(safeEnd);
 const todayKey=todayDate.getFullYear()+"-"+String(todayDate.getMonth()+1).padStart(2,"0")+"-"+String(todayDate.getDate()).padStart(2,"0");
 const isDue=record=>{const day=agendaDay(record);return day!==null&&day<=todayKey;};
 const isPending=record=>["pendiente","confirmado"].includes(normalizedStatus(record.data?.status));
 // Adherencia solo sobre sesiones vencidas (fecha <= hoy): las futuras no
 // penalizan y un «Realizado» futuro no cuenta como completado. Las
 // canceladas quedan fuera del denominador.
 const dueCompleted=agenda.filter(record=>normalizedStatus(record.data?.status)==="realizado"&&isDue(record)).length;
 const duePending=agenda.filter(record=>isPending(record)&&isDue(record)).length;
 const dueSessions=dueCompleted+duePending;
 const agendaSummary={
  completed:dueCompleted,
  scheduled:agenda.filter(isPending).length,
  upcomingScheduled:agenda.filter(record=>{const day=agendaDay(record);return isPending(record)&&day!==null&&day>todayKey;}).length,
  cancelled:agenda.filter(record=>normalizedStatus(record.data?.status)==="cancelado").length,
  linked:agenda.filter(record=>Array.isArray(record.data?.routineSnapshot?.exercises)&&record.data.routineSnapshot.exercises.length>0).length,
  adherence:{dueSessions,completed:dueCompleted,pending:duePending,rate:dueSessions?dueCompleted/dueSessions:null}
 };
 const names=new Map();
 for(const session of inWindow)for(const item of session.exercises){
  const key=normalizeExerciseName(item.name);
  if(key&&!names.has(key))names.set(key,item.name);
 }
 const selectedKey=normalizeExerciseName(exerciseName);
 const history=selectedKey?inWindow.flatMap(session=>session.exercises.filter(item=>normalizeExerciseName(item.name)===selectedKey).map(item=>({
  date:session.date,sessionId:session.id,name:item.name,sets:item.sets,reps:item.reps,load:item.load,addedLoad:item.addedLoad??null,addedLoads:item.addedLoads??[],volume:item.volume
 }))).sort((a,b)=>timestamp(a.date)-timestamp(b.date)):[];
 const loadRows=history.filter(item=>item.load!==null);
 const latest=loadRows.at(-1)||null;
 const bestLoad=loadRows.length?Math.max(...loadRows.map(item=>item.load)):null;
 let comparison={status:"insufficient_data",change:null,changePercent:null,volumeChange:null,volumeChangePercent:null,previous:null,latest};
 if(loadRows.length>=2){
  const previous=loadRows.at(-2);
  // El volumen sí es comparable entre esquemas distintos y se expone aparte:
  // subir carga recortando series no debe leerse como «+20%» si el volumen cae.
  const volumeChange=previous.volume!==null&&latest.volume!==null?latest.volume-previous.volume:null;
  const volumeChangePercent=volumeChange!==null&&previous.volume>0?volumeChange/previous.volume*100:null;
  if(normalizeReps(previous.reps)!==normalizeReps(latest.reps)){
   comparison={status:"different_rep_scheme",change:null,changePercent:null,volumeChange,volumeChangePercent,previous,latest};
  }else if(previous.sets===null||latest.sets===null){
   comparison={status:"unknown_sets",change:null,changePercent:null,volumeChange,volumeChangePercent,previous,latest};
  }else if(previous.sets!==latest.sets){
   comparison={status:"different_sets",change:null,changePercent:null,volumeChange,volumeChangePercent,previous,latest};
  }else{
   const change=latest.load-previous.load;
   comparison={status:"comparable",change,changePercent:previous.load>0?change/previous.load*100:null,volumeChange,volumeChangePercent,previous,latest};
  }
 }
 const weeklyBuckets=[];
 for(let offset=3;offset>=0;offset--){
  const bucketEnd=safeEnd-offset*7*86400000;
  const bucketStart=bucketEnd-7*86400000;
  const bucket=aggregate(sessions.filter(session=>session.at>=bucketStart&&session.at<bucketEnd));
  weeklyBuckets.push({start:new Date(bucketStart).toISOString(),end:new Date(bucketEnd).toISOString(),...bucket});
 }
 const dailySessions=buildDailyTrainingSessions({records:scoped,profileId,now});
 return {
  dailySessions,
  profileId,windowDays:Math.max(1,Number(windowDays)||90),
  week,period,agenda:agendaSummary,
  exerciseNames:[...names.values()].sort((a,b)=>a.localeCompare(b,"es")),
  selectedExercise:exerciseName||null,
  history,bestLoad,comparison,weeklyBuckets,
  note:"El volumen solo incluye ejercicios con carga y repeticiones calculables. No se estiman cargas corporales ni se convierten rangos en valores exactos."
 };
}
