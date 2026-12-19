const n=value=>value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value))?Number(value):null;
const progress=(consumed,target,complete)=>{const used=n(consumed),goal=n(target);return complete===true&&used!==null&&goal!==null&&goal>0?Math.max(0,Math.min(100,Math.round(used/goal*100))):null;};

/** Presentation-only model for the Home control center. It never creates targets or fills missing data. */
export function buildDashboardControlModel({snapshot={},training=null,recovery=null}={}){
 const latest=recovery?.recovery?.latest||null,sleep=recovery?.recovery?.latestSleep||null;
 const status=recovery?.status||"no_recovery_data";
 const recoveryLabel={repeated_signals:"Señales repetidas",single_recent_signal:"Señal reciente",no_repeated_signal:"Sin señales repetidas",no_recovery_data:"Faltan registros"}[status]||"Sin datos";
 const metric=(record,key,min,max)=>{const value=n(record?.[key]);return value!==null&&value>=min&&value<=max?value:null;};
 return {
  calories:{percent:progress(snapshot.calories?.consumed,snapshot.calories?.target,snapshot.calories?.complete),consumed:n(snapshot.calories?.consumed),known:n(snapshot.calories?.known),remaining:n(snapshot.calories?.remaining),target:n(snapshot.calories?.target),complete:snapshot.calories?.complete===true,missingEntries:n(snapshot.calories?.missingEntries)??0},
  protein:{percent:progress(snapshot.protein?.consumed,snapshot.protein?.target,snapshot.protein?.complete),consumed:n(snapshot.protein?.consumed),known:n(snapshot.protein?.known),remaining:n(snapshot.protein?.remaining),target:n(snapshot.protein?.target),complete:snapshot.protein?.complete===true,missingEntries:n(snapshot.protein?.missingEntries)??0},
  water:{percent:progress(snapshot.water?.consumed,snapshot.water?.target,snapshot.water?.complete),consumed:n(snapshot.water?.consumed),known:n(snapshot.water?.known)??0,missingEntries:n(snapshot.water?.missingEntries)??0,complete:snapshot.water?.complete===true,remaining:n(snapshot.water?.remaining),target:n(snapshot.water?.target),status:snapshot.water?.missingEntries>0?"incomplete":snapshot.water?.consumed===null?"no_record":n(snapshot.water?.target)===null?"target_unconfigured":"ready"},
  sleep:{hours:metric(snapshot.sleep,"hours",0,24),recordedAt:snapshot.sleep?.recordedAt||null,quality:metric(sleep,"quality",1,5),status:metric(snapshot.sleep,"hours",0,24)===null?"no_recent_record":metric(snapshot.sleep,"hours",0,24)<6?"short_rest":"recorded"},
  training:{sessions7d:n(training?.week?.sessions)??n(training?.training?.sessions7d),volume7d:n(training?.week?.volume)},
  recovery:{status,label:recoveryLabel,fatigue:metric(latest,"fatigue",1,10),soreness:metric(latest,"soreness",1,10),stress:metric(latest,"stress",1,10),quality:metric(latest,"recovery",1,5),repeatedSignals:Array.isArray(recovery?.repeatedSignals)?recovery.repeatedSignals:[],weeklyTrends:recovery?.weeklyTrends||{},message:recovery?.message||"No hay registros suficientes para contextualizar la recuperación.",trainingGuidance:recovery?.trainingGuidance||{status:"recovery_unrecorded",label:"Faltan datos de recuperación",message:"No hay registros suficientes para contextualizar la actividad.",nextStep:"Registra sueño o recuperación si deseas contextualizar tu actividad."}},
  note:"Las barras solo aparecen cuando existe un consumo completo y una meta personal confirmada o configurada. Los datos faltantes permanecen sin porcentaje."
 };
}
