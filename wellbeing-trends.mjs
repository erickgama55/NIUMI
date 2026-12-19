const DAY=86400000;
const timestamp=value=>{const t=Date.parse(value||"");return Number.isFinite(t)?t:null;};
const number=value=>value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value))?Number(value):null;
const profileOf=row=>row?.profileId||"owner";
const mean=values=>values.length?Math.round(values.reduce((sum,value)=>sum+value,0)/values.length*10)/10:null;

/**
 * Descriptive longitudinal view for one profile.
 * Counts represent records, not proof of behavior or adherence.
 * It never infers missing values, clinical status, or causality.
 */
export function buildWellbeingTrends({records=[],profileId="owner",now=new Date(),windowDays=28}={}){
 const end=now instanceof Date?now.getTime():Date.parse(now);
 if(!Number.isFinite(end))return {status:"invalid_date",profileId,windowDays:null,metrics:[],note:"No se pudo determinar el periodo."};
 const days=[7,28,90].includes(Number(windowDays))?Number(windowDays):28;
 const start=end-days*DAY,previousStart=start-days*DAY;
 const scoped=(records||[]).filter(row=>profileOf(row)===profileId).map(row=>({...row,_at:timestamp(row.createdAt)})).filter(row=>row._at!==null&&row._at<=end&&row._at>=previousStart);
 const current=scoped.filter(row=>row._at>=start),previous=scoped.filter(row=>row._at>=previousStart&&row._at<start);
 const definitions=[
  {id:"nutrition",label:"Alimentación",kind:"nutricion",unit:"registros"},
  {id:"hydration",label:"Hidratación",kind:"hidratacion",unit:"registros"},
  {id:"activity",label:"Actividad",kind:"ejercicio",unit:"sesiones"},
  {id:"sleep",label:"Sueño",kind:"sueno",unit:"registros"},
  {id:"recovery",label:"Recuperación",kind:"recuperacion",unit:"registros"}
 ];
 const metrics=definitions.map(def=>{
  const nowRows=current.filter(row=>row.kind===def.kind),beforeRows=previous.filter(row=>row.kind===def.kind);
  const daysCount=rows=>new Set(rows.map(row=>new Date(row._at).toISOString().slice(0,10))).size;
  const currentDays=daysCount(nowRows),previousDays=daysCount(beforeRows);
  const delta=nowRows.length-beforeRows.length;
  const direction=nowRows.length===0&&beforeRows.length===0?"no_data":nowRows.length===0?"none_current":beforeRows.length===0?"new_records":delta===0?"same":delta>0?"more_records":"fewer_records";
  const result={id:def.id,label:def.label,unit:def.unit,currentCount:nowRows.length,previousCount:beforeRows.length,currentDays,previousDays,delta,direction};
  if(def.id==="sleep"){
   const values=rows=>rows.map(row=>number(row.data?.hours)).filter(value=>value!==null&&value>=0&&value<=24);
   const currentValues=values(nowRows),previousValues=values(beforeRows);
   result.currentAverageHours=mean(currentValues);result.previousAverageHours=mean(previousValues);
   result.sleepComparisonAvailable=currentValues.length>=1&&previousValues.length>=1;
   result.averageDeltaHours=result.sleepComparisonAvailable?Math.round((result.currentAverageHours-result.previousAverageHours)*10)/10:null;
   result.currentValidValues=currentValues.length;result.previousValidValues=previousValues.length;
  }
  return result;
 });
 const weightRows=scoped.filter(row=>row.kind==="progreso"&&/peso/i.test(String(row.data?.measure||""))&&number(row.data?.value)!==null&&number(row.data?.value)>0).sort((a,b)=>a._at-b._at);
 const currentWeights=weightRows.filter(row=>row._at>=start),previousWeights=weightRows.filter(row=>row._at<start);
 const first=currentWeights[0],last=currentWeights.at(-1);
 const weight={currentCount:currentWeights.length,previousCount:previousWeights.length,first: first?{date:first.createdAt,value:number(first.data.value)}:null,last:last?{date:last.createdAt,value:number(last.data.value)}:null,change:first&&last&&currentWeights.length>=2?Math.round((number(last.data.value)-number(first.data.value))*10)/10:null,unit:"kg"};
 const totalCurrentDays=new Set(current.map(row=>new Date(row._at).toISOString().slice(0,10))).size;
 const totalPreviousDays=new Set(previous.map(row=>new Date(row._at).toISOString().slice(0,10))).size;
 return {status:"ready",profileId,windowDays:days,period:{from:new Date(start).toISOString(),to:new Date(end).toISOString(),previousFrom:new Date(previousStart).toISOString(),previousTo:new Date(start).toISOString()},metrics,weight,recordCoverage:{currentDays:totalCurrentDays,previousDays:totalPreviousDays,currentRecords:current.length,previousRecords:previous.length},note:"Comparación descriptiva de registros entre periodos equivalentes. Más o menos registros no demuestra mejoría, deterioro ni cumplimiento. Los datos faltantes no se estiman."};
}
