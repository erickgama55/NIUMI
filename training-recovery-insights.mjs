const finite=value=>typeof value!=="boolean"&&value!==null&&value!==undefined&&value!==""&&!Array.isArray(value)&&Number.isFinite(Number(value));
const numeric=value=>finite(value)?Number(value):null;
const profileOf=record=>record?.profileId||"owner";
const timeOf=value=>{const parsed=Date.parse(value);return Number.isFinite(parsed)?parsed:null;};
const inRange=(value,min,max)=>value!==null&&value>=min&&value<=max;
const dayMs=86400000;

/** Describes training and recovery records for one profile. Temporal overlap is not causation. */
export function buildTrainingRecoveryInsights({records=[],profileId="owner",now=new Date(),windowDays=28}={}){
 const end=now instanceof Date?now.getTime():Date.parse(now),safeEnd=Number.isFinite(end)?end:Date.now();
 const days=Math.max(1,Number(windowDays)||28),start=safeEnd-days*dayMs;
 // Duplicados de sync (mismo id) cuentan una vez: un solo registro malo
 // duplicado no se convierte en «señales repetidas».
 const seenIds=new Set();
 const scoped=(records||[]).filter(row=>profileOf(row)===profileId).filter(row=>{
  const id=String(row?.id??"").trim();if(!id)return true;
  if(seenIds.has(id))return false;seenIds.add(id);return true;});
 const sessions=scoped.filter(row=>row.kind==="ejercicio").map(row=>timeOf(row.createdAt)).filter(at=>at!==null&&at<=safeEnd&&at>=start).sort((a,b)=>a-b);
 const rows=scoped.filter(row=>row.kind==="recuperacion"||row.kind==="sueno").map(row=>{
  const at=timeOf(row.createdAt);if(at===null||at>safeEnd||at<start)return null;
  const data=row.data||{};
  if(row.kind==="recuperacion")return {kind:"recovery",at,date:row.createdAt,
   fatigue:inRange(numeric(data.fatigue),1,10)?numeric(data.fatigue):null,
   soreness:inRange(numeric(data.soreness),1,10)?numeric(data.soreness):null,
   stress:inRange(numeric(data.stress),1,10)?numeric(data.stress):null,
   recovery:inRange(numeric(data.recovery),1,5)?numeric(data.recovery):null};
  return {kind:"sleep",at,date:row.createdAt,
   hours:inRange(numeric(data.hours),0,24)?numeric(data.hours):null,
   quality:inRange(numeric(data.quality),1,5)?numeric(data.quality):null};
 }).filter(Boolean).sort((a,b)=>a.at-b.at);
 const recovery=rows.filter(row=>row.kind==="recovery"),sleep=rows.filter(row=>row.kind==="sleep");
 const recentCut=safeEnd-7*dayMs,freshCut=safeEnd-36*60*60*1000;
 const recentRecovery=recovery.filter(row=>row.at>=recentCut),recentSleep=sleep.filter(row=>row.at>=recentCut);
 const latestFresh=items=>items.filter(row=>row.at>=freshCut).at(-1)||null;
 const latest=latestFresh(recovery),latestSleep=latestFresh(sleep);
 const count=(items,key,limit,high)=>items.filter(row=>row[key]!==null&&(high?row[key]>=limit:row[key]<=limit)).length;
 const signals={fatigue:count(recentRecovery,"fatigue",7,true),soreness:count(recentRecovery,"soreness",7,true),stress:count(recentRecovery,"stress",8,true),recovery:count(recentRecovery,"recovery",2,false),sleep:recentSleep.filter(row=>row.hours!==null&&row.hours<6).length};
 const repeated=Object.entries(signals).filter(([,value])=>value>=2).map(([key])=>key);
 const freshConcern=!!(latest&&((latest.fatigue!==null&&latest.fatigue>=7)||(latest.soreness!==null&&latest.soreness>=7)||(latest.stress!==null&&latest.stress>=8)||(latest.recovery!==null&&latest.recovery<=2)))||!!(latestSleep&&latestSleep.hours!==null&&latestSleep.hours<6);
 const nearby=rows.filter(row=>row.at>=recentCut&&sessions.some(at=>at>=recentCut&&Math.abs(at-row.at)<=dayMs));
 const paired=new Set(nearby.flatMap(row=>sessions.filter(at=>at>=recentCut&&Math.abs(at-row.at)<=dayMs)));
 const hasRecentRecoveryData=recentRecovery.length>0||recentSleep.length>0;
 const status=repeated.length?"repeated_signals":freshConcern?"single_recent_signal":hasRecentRecoveryData?"no_repeated_signal":"no_recovery_data";
 const message={repeated_signals:"Hay señales desfavorables repetidas en los últimos 7 días. Revisa descanso, molestias y exigencia antes de decidir tu próxima sesión.",single_recent_signal:"Hay una señal reciente que merece atención, pero una sola medición no establece una tendencia. Valora cómo te sientes antes de entrenar.",no_repeated_signal:"No se identifican señales desfavorables repetidas en los registros recientes. Esto no garantiza por sí solo que estés recuperado.",no_recovery_data:"Aún no hay registros de recuperación o sueño suficientes para contextualizar la carga."}[status];
 const trendDefinitions={fatigue:{source:recovery,key:"fatigue",label:"Fatiga",unit:"/10",higherIsBetter:false},soreness:{source:recovery,key:"soreness",label:"Dolor muscular",unit:"/10",higherIsBetter:false},stress:{source:recovery,key:"stress",label:"Estrés",unit:"/10",higherIsBetter:false},recovery:{source:recovery,key:"recovery",label:"Recuperación percibida",unit:"/5",higherIsBetter:true},sleepHours:{source:sleep,key:"hours",label:"Horas de sueño",unit:" h",higherIsBetter:true},sleepQuality:{source:sleep,key:"quality",label:"Calidad del sueño",unit:"/5",higherIsBetter:true}};
 const weeklyTrends=Object.fromEntries(Object.entries(trendDefinitions).map(([id,d])=>{const values=d.source.filter(row=>row[d.key]!==null),current=values.filter(row=>row.at>=recentCut),previous=values.filter(row=>row.at>=safeEnd-14*dayMs&&row.at<recentCut),average=items=>items.length?Math.round(items.reduce((sum,row)=>sum+row[d.key],0)/items.length*10)/10:null,currentAverage=average(current),previousAverage=average(previous),delta=currentAverage!==null&&previousAverage!==null?Math.round((currentAverage-previousAverage)*10)/10:null,comparable=current.length>=2&&previous.length>=2,direction=!comparable?"insufficient":Math.abs(delta)<0.5?"stable":delta>0?(d.higherIsBetter?"favorable":"unfavorable"):(d.higherIsBetter?"unfavorable":"favorable");return [id,{label:d.label,unit:d.unit,currentCount:current.length,previousCount:previous.length,currentAverage,previousAverage,delta,direction,comparable}];}));

 const historyForWindow=windowDays=>Object.fromEntries(Object.entries(trendDefinitions).map(([id,d])=>{const step=windowDays===7?dayMs:7*dayMs,start=safeEnd-windowDays*dayMs,count=Math.ceil(windowDays*dayMs/step),periods=Array.from({length:count},(_,index)=>{const from=start+index*step,to=Math.min(safeEnd,from+step),items=d.source.filter(row=>row.at>=from&&row.at<to&&row[d.key]!==null),average=items.length?Math.round(items.reduce((sum,row)=>sum+row[d.key],0)/items.length*10)/10:null,fmt=value=>new Date(value).toLocaleDateString("es-MX",{day:"numeric",month:"short",timeZone:"UTC"});return {period:index+1,from:new Date(from).toISOString(),to:new Date(to).toISOString(),label:fmt(from)+"–"+fmt(to),count:items.length,average};});return [id,periods];}));
 const historyByWindow={7:historyForWindow(7),28:historyForWindow(28),90:historyForWindow(90)},weeklyHistory=historyByWindow[28];
 const lastSessionAt=sessions.length?new Date(sessions.at(-1)).toISOString():null;
 const hoursSinceLastSession=lastSessionAt===null?null:Math.max(0,(safeEnd-Date.parse(lastSessionAt))/3600000);
 return {profileId,windowDays:days,weeklyTrends,weeklyHistory,historyByWindow,training:{sessions7d:sessions.filter(at=>at>=recentCut).length,sessions28d:sessions.filter(at=>at>=safeEnd-28*dayMs).length,sessions90d:sessions.length,lastSessionAt,hoursSinceLastSession},recovery:{entries28d:recovery.filter(row=>row.at>=safeEnd-28*dayMs).length,sleepEntries28d:sleep.filter(row=>row.at>=safeEnd-28*dayMs).length,entries90d:recovery.length,sleepEntries90d:sleep.length,latest,latestSleep,signals7d:signals},context:{recoveryEntriesWithin24hOfTraining:nearby.length,trainingSessionsNearRecoveryEntries:paired.size,description:"Coincidencia temporal dentro de 24 horas; no implica que una sesión haya causado los cambios percibidos."},status,repeatedSignals:repeated,message,note:"Solo se consideran registros del perfil activo y de los últimos "+days+" días. Las señales repetidas son descriptivas, no diagnósticas. Datos ausentes, inválidos o antiguos no se convierten en cero."};
}


/** Turns recorded training/recovery context into a cautious, non-diagnostic next-step note. */
export function buildTrainingRecoveryGuidance(insights={}){
 const status=insights.status||"no_recovery_data";
 const hours= numeric(insights.training?.hoursSinceLastSession);
 const recentTraining=hours!==null&&hours<=36;
 if(status==="repeated_signals"||status==="single_recent_signal")return {
  status:"review_before_next_session",label:status==="repeated_signals"?"Revisa antes de entrenar":"Señal reciente por revisar",
  message:recentTraining?"Hay señales recientes de recuperación y también una sesión registrada en las últimas 36 horas. La coincidencia temporal no demuestra causalidad; valora molestias, fatiga y descanso antes de decidir otra sesión.":"Hay señales recientes que conviene revisar antes de tu próxima sesión. Una medición aislada no establece una tendencia y estos datos no son un diagnóstico.",
  nextStep:"Revisa tu registro de recuperación y cómo te sientes."
 };
 if(status==="no_recovery_data")return {
  status:recentTraining?"training_without_recovery":"recovery_unrecorded",label:recentTraining?"Actividad reciente · recuperación sin datos":"Faltan datos de recuperación",
  message:recentTraining?"Hay actividad registrada recientemente, pero no hay registros suficientes de sueño o recuperación para contextualizarla. No se puede concluir si estás recuperado.":"Sin registros recientes de sueño o recuperación, NIÚMI no puede valorar la relación con tu actividad.",
  nextStep:"Registra sueño o recuperación si deseas contextualizar tu actividad."
 };
 return {
  status:"no_repeated_signals",label:"Sin señales repetidas registradas",
  message:"Los registros recientes no muestran señales desfavorables repetidas. Esto no garantiza recuperación completa; considera también cómo te sientes.",
  nextStep:"Mantén el seguimiento y ajusta según tus sensaciones."
 };
}
