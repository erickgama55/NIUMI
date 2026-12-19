const MIN_SLEEP_SAMPLES=3;
const round=value=>Math.round(value*10)/10;

/**
 * Turns descriptive trends into conservative next steps.
 * A change in record counts is never treated as a change in real-world behavior.
 */
export function buildWellbeingRecommendations({trends,profileId=trends?.profileId,now=new Date()}={}){
 if(!trends||trends.status!=="ready")return {status:"unavailable",profileId,generatedAt:new Date(now).toISOString(),items:[],note:"No hay un periodo válido para orientar acciones."};
 const items=[];
 const period=trends.windowDays+" días";
 const metrics=Array.isArray(trends.metrics)?trends.metrics:[];
 const gaps=metrics.filter(item=>item.currentCount===0);
 if(gaps.length){
  items.push({
   id:"recording-coverage",priority:"low",kind:"data_coverage",
   title:"Completa el registro antes de sacar conclusiones",
   message:"No hay registros actuales de "+gaps.map(item=>item.label.toLocaleLowerCase("es-MX")).join(", ")+". Si quieres evaluar estas áreas, registra los datos cuando ocurran.",
   evidence:gaps.map(item=>({area:item.label,currentRecords:item.currentCount,previousRecords:item.previousCount})),
   limitation:"La ausencia de registros no significa que no hayas realizado la actividad o atendido esa área."
  });
 }
 const sleep=metrics.find(item=>item.id==="sleep");
 if(sleep?.sleepComparisonAvailable&&sleep.currentValidValues>=MIN_SLEEP_SAMPLES&&sleep.previousValidValues>=MIN_SLEEP_SAMPLES&&sleep.averageDeltaHours!==null&&sleep.averageDeltaHours<=-1){
  items.push({
   id:"sleep-review",priority:"medium",kind:"measured_change",
   title:"Revisa cómo estás descansando",
   message:"El promedio de sueño registrado bajó "+Math.abs(sleep.averageDeltaHours)+" h frente al periodo anterior. Revisa horarios y condiciones de descanso; vuelve a observar la tendencia antes de cambiar tus objetivos.",
   evidence:[{area:"Sueño",currentValidValues:sleep.currentValidValues,previousValidValues:sleep.previousValidValues,currentAverageHours:sleep.currentAverageHours,previousAverageHours:sleep.previousAverageHours,deltaHours:sleep.averageDeltaHours}],
   limitation:"Es una comparación descriptiva de los valores capturados, no identifica causas ni establece un diagnóstico."
  });
 }else if(sleep&&sleep.currentValidValues>0&&sleep.previousValidValues>0&&(!sleep.sleepComparisonAvailable||sleep.currentValidValues<MIN_SLEEP_SAMPLES||sleep.previousValidValues<MIN_SLEEP_SAMPLES)){
  items.push({
   id:"sleep-more-data",priority:"low",kind:"data_coverage",
   title:"Reúne más registros de sueño",
   message:"Hay algunos datos de sueño, pero todavía no suficientes para orientar un cambio. Mantén el registro de horas dormidas y vuelve a comparar cuando haya al menos "+MIN_SLEEP_SAMPLES+" valores válidos en cada periodo.",
   evidence:[{area:"Sueño",currentValidValues:sleep.currentValidValues||0,previousValidValues:sleep.previousValidValues||0}],
   limitation:"No se interpreta una muestra pequeña como una tendencia."
  });
 }
 const recordChanges=metrics.filter(item=>item.id!=="sleep"&&item.currentCount>0&&item.previousCount>0&&item.direction!=="same");
 if(recordChanges.length){
  items.push({
   id:"record-count-context",priority:"low",kind:"interpretation",
   title:"Interpreta los cambios de registro con contexto",
   message:"Cambió el número de registros en "+recordChanges.map(item=>item.label.toLocaleLowerCase("es-MX")).join(", ")+". Comprueba si también cambió tu frecuencia de captura antes de interpretar el resultado.",
   evidence:recordChanges.map(item=>({area:item.label,currentRecords:item.currentCount,previousRecords:item.previousCount,currentDays:item.currentDays,previousDays:item.previousDays})),
   limitation:"El conteo mide registros guardados, no cumplimiento, calidad de hábitos ni actividad no registrada."
  });
 }
 if(!items.length){
  items.push({
   id:"keep-observing",priority:"low",kind:"observation",
   title:"Continúa observando tus tendencias",
   message:"Con los datos actuales no aparece un cambio que justifique una recomendación específica. Mantén tus objetivos actuales y registra solo lo que quieras monitorear.",
   evidence:[{period,coverageDays:trends.recordCoverage?.currentDays??null,records:trends.recordCoverage?.currentRecords??null}],
   limitation:"No detectar un cambio en los registros no demuestra que todo esté igual."
  });
 }
 return {status:"ready",profileId,generatedAt:new Date(now).toISOString(),windowDays:trends.windowDays,items,note:"Orientación descriptiva basada únicamente en registros del perfil activo. No diagnostica, no atribuye causas y no modifica metas ni datos."};
}
