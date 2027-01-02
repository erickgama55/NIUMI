import { selectDailyNutritionRecords, isEstimatedNutritionRecord } from "./food-flow-engine.mjs";
import { bodyWeightKg } from "./body-weight.mjs";
import { EXERCISE_CATALOG } from "./training-catalog.mjs";
// NIÚMI 3.3 · reglas locales y deterministas para el centro de control.
// No modifica objetivos: solo consume metas previamente confirmadas por el usuario.
// Los datos ausentes permanecen como null y nunca se convierten en cero.
const n = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
const dayKey = value => {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};
const sum = (rows, key) => rows.reduce((total, row) => total + (n(row?.data?.[key]) ?? 0), 0);
const normalizeText = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-MX").trim();
// Día local (nunca el slice UTC de un ISO): una fecha de agenda "YYYY-MM-DD"
// ya es un día local; cualquier otro valor se interpreta como instante y se
// convierte al día local correspondiente.
const localDayKey = value => {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    const [y, m, d] = value.trim().split("-").map(Number);
    const check = new Date(y, m - 1, d);
    return check.getFullYear() === y && check.getMonth() === m - 1 && check.getDate() === d ? value.trim() : null;
  }
  return dayKey(value);
};

/**
 * Único criterio de semana de entrenamiento (lunes–domingo, día local),
 * compartido por Inicio (chooseNextAction) y el plan semanal
 * (wellbeing-orchestrator.buildWeeklyTrainingPlan):
 * - completados: unión por día de ejercicio registrado (instante <= ahora) y
 *   agenda de entrenamiento «Realizado» con fecha <= hoy, dentro de la semana.
 *   Un «Realizado» futuro no cuenta.
 * - programados: días de agenda >= hoy, no cancelados ni realizados, que aún
 *   no están completados (un día nunca cuenta dos veces). Los pendientes
 *   pasados no cuentan ni como programados ni como completados.
 * - scheduledToday: agenda de hoy pendiente/confirmada solo si hoy todavía
 *   no hay ejercicio registrado.
 * - meta: misma fuente en ambos consumidores, en este orden: evaluación,
 *   preferencias, objetivo activo y frecuencia de la rutina más reciente;
 *   targetSource dice cuál se usó (null si ninguna).
 */
export function summarizeWeeklyTraining({records=[], assessment=null, preferences={}, now=new Date()}={}) {
  const current = now instanceof Date ? now : new Date(now);
  const nowMs = current.getTime();
  const today = dayKey(current);
  const [y, m, d] = (today || "1970-01-01").split("-").map(Number);
  const monday = new Date(y, m - 1, d);
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  const weekStart = dayKey(monday);
  const weekEndDate = new Date(monday); weekEndDate.setDate(weekEndDate.getDate() + 7);
  const weekEnd = dayKey(weekEndDate);
  const inWeek = key => key !== null && key >= weekStart && key < weekEnd;
  const completed = new Set(), planned = new Set(), scheduledToday = [];
  let exerciseToday = false;
  for (const record of records || []) {
    if (record?.kind === "ejercicio") {
      const timestamp = Date.parse(record.createdAt || "");
      const key = Number.isFinite(timestamp) && timestamp <= nowMs ? dayKey(timestamp) : null;
      if (key && inWeek(key)) completed.add(key);
      if (key === today) exerciseToday = true;
    }
    if (record?.kind === "agenda" && /entrenamiento/i.test(String(record.data?.type || ""))) {
      const key = localDayKey(record.data?.date);
      if (!key || !inWeek(key)) continue;
      const status = normalizeText(record.data?.status);
      if (/^realizad[oa]$/.test(status)) {
        if (key <= today) completed.add(key);
      } else if (!/^cancelad[oa]$/.test(status) && key >= today) {
        planned.add(key);
        if (key === today) scheduledToday.push(record);
      }
    }
  }
  for (const key of completed) planned.delete(key);
  const objectiveTarget = (records || []).filter(r => r?.kind === "objetivos" && /^(actividad|fuerza)$/.test(normalizeText(r.data?.area)) && normalizeText(r.data?.status) === "en curso" && /(sesiones|dias)\s*(por|a la)\s*semana/.test(normalizeText(r.data?.metric)))
    .map(r => Number(String(r.data?.target || "").match(/\d+(?:[.,]\d+)?/)?.[0]?.replace(",", ".")))
    .find(value => Number.isFinite(value) && value > 0);
  const latestRoutine = (records || []).filter(r => r?.kind === "rutinas" && n(r.data?.frequency) !== null && n(r.data?.frequency) > 0)
    .sort((a, b) => (Date.parse(b.updatedAt || b.createdAt || "") || 0) - (Date.parse(a.updatedAt || a.createdAt || "") || 0))[0];
  const candidates = [
    ["assessment", assessment?.exercise?.weeklyTargetDays],
    ["preferences", preferences?.exerciseDays],
    ["objective", objectiveTarget],
    ["routine", latestRoutine?.data?.frequency]
  ];
  let targetDays = null, targetSource = null;
  for (const [source, raw] of candidates) {
    const value = n(raw);
    if (value !== null && value > 0) { targetDays = Math.min(7, Math.max(1, Math.round(value))); targetSource = source; break; }
  }
  return {
    today, weekStart, weekEnd, exerciseToday,
    completedDates: [...completed].sort(), plannedDates: [...planned].sort(),
    completedDays: completed.size, plannedDays: planned.size,
    weeklyCount: completed.size + planned.size,
    scheduledToday: exerciseToday ? [] : scheduledToday,
    targetDays, targetSource
  };
}
export function isRecordFresh(record, { now = new Date(), maxAgeHours = 36 } = {}) {
  const timestamp = Date.parse(record?.createdAt || record?.recordedAt || "");
  const current = new Date(now).getTime();
  return Number.isFinite(timestamp) && timestamp <= current && current - timestamp <= maxAgeHours * 3600000;
}
export function buildDailySnapshot({records=[], nutritionTargets=null, waterGoal=null, now=new Date()}={}) {
  const today=dayKey(now),nowMs=new Date(now).getTime();
  // Duplicados de sync (mismo id) no duplican agua ni sesiones de hoy.
  const seenIds=new Set();
  const validRecords=records.filter(r=>{const t=Date.parse(r?.createdAt||"");return Number.isFinite(t)&&t<=nowMs;}).filter(r=>{
    const id=String(r?.id??"").trim();if(!id)return true;
    if(seenIds.has(id))return false;seenIds.add(id);return true;});
  const todays=validRecords.filter(r=>dayKey(r.createdAt)===today);
  const meals=selectDailyNutritionRecords(validRecords,{now});
  const targets=nutritionTargets?.confirmed===true || nutritionTargets?.status==="confirmed" ? (nutritionTargets.target||nutritionTargets.targets||nutritionTargets) : null;
  const caloriesTarget=n(targets?.calories), proteinTarget=n(targets?.protein);
  const completeTotal=(rows,key)=>{
    if(!rows.length)return {value:null,known:0,missing:0,complete:false,estimatedEntries:0,includesEstimates:false};
    const values=rows.map(row=>n(row?.data?.[key]));
    const known=values.filter(value=>value!==null).reduce((a,b)=>a+b,0);
    const missing=values.filter(value=>value===null).length;
    // Estimado no es faltante: el total se expone con su conteo de estimados
    // para que Inicio lo marque con ≈ en vez de presentarlo como exacto.
    const estimatedEntries=rows.filter((row,index)=>values[index]!==null&&isEstimatedNutritionRecord(row)).length;
    return {value:missing===0?known:null,known,missing,complete:missing===0,estimatedEntries,includesEstimates:estimatedEntries>0};
  };
  const estimatedEntries=meals.filter(row=>isEstimatedNutritionRecord(row)).length;
  // La proyección de bebida endulzada aporta nutrientes, pero no es una comida.
  const mealCount=meals.filter(row=>row.source!=="hydration-sugar-estimate").length;
  const calories=completeTotal(meals,"calories"),protein=completeTotal(meals,"protein");
  const waterRows=todays.filter(r=>r.kind==="hidratacion");
  const waterValues=waterRows.map(r=>n(r.data?.amount));
  const waterMissing=waterValues.filter(v=>v===null||v<=0).length;
  const waterKnown=waterValues.filter(v=>v!==null&&v>0).reduce((a,b)=>a+b,0);
  const waterLogged=waterRows.length&&waterMissing===0?waterKnown:null;
  // Horas fuera de 0–24 son inválidas y no cuentan como registro reciente;
  // horas y calidad salen siempre del mismo registro (nunca se mezclan).
  const sleepRows=validRecords.filter(r=>{const hours=n(r.data?.hours);return r.kind==="sueno"&&isRecordFresh(r,{now,maxAgeHours:36})&&hours!==null&&hours>=0&&hours<=24;}).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
  const lastSleep=sleepRows[0],sleepHours=n(lastSleep?.data?.hours);
  const rawSleepQuality=n(lastSleep?.data?.quality);
  const sleepQuality=rawSleepQuality!==null&&rawSleepQuality>=1&&rawSleepQuality<=5?rawSleepQuality:null;
  const exerciseRows=validRecords.filter(r=>r.kind==="ejercicio").sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
  const lastExercise=exerciseRows[0]||null;
  const exerciseDate=lastExercise?Date.parse(lastExercise.createdAt):null;
  const daysSince=exerciseDate===null?null:Math.max(0,Math.floor((new Date(now).setHours(0,0,0,0)-new Date(exerciseDate).setHours(0,0,0,0))/86400000));
  const rawWaterTarget=n(waterGoal),waterTarget=rawWaterTarget!==null&&rawWaterTarget>0?rawWaterTarget:null;
  const remaining={
    calories:caloriesTarget!==null&&calories.value!==null?Math.max(0,caloriesTarget-calories.value):null,
    protein:proteinTarget!==null&&protein.value!==null?Math.max(0,proteinTarget-protein.value):null
  };
  return {
    date:today,generatedAt:new Date(now).toISOString(),
    calories:{consumed:calories.value,known:calories.known,missingEntries:calories.missing,complete:calories.complete,estimatedEntries:calories.estimatedEntries,includesEstimates:calories.includesEstimates,target:caloriesTarget,remaining:remaining.calories},
    protein:{consumed:protein.value,known:protein.known,missingEntries:protein.missing,complete:protein.complete,estimatedEntries:protein.estimatedEntries,includesEstimates:protein.includesEstimates,target:proteinTarget,remaining:remaining.protein},
    water:{consumed:waterLogged,known:waterKnown,missingEntries:waterMissing,complete:waterRows.length>0&&waterMissing===0,target:waterTarget,remaining:waterTarget!==null&&waterLogged!==null?Math.max(0,waterTarget-waterLogged):null},
    estimatedEntries,
    meals:{count:mealCount,estimatedEntries,nutritionEntries:meals.length},
    sleep:{hours:sleepHours,quality:sleepQuality,recordedAt:lastSleep?.createdAt||null},
    exercise:{sessionsToday:todays.filter(r=>r.kind==="ejercicio").length,lastAt:lastExercise?.createdAt||null,daysSince}
  };
}
export function buildDailyDecisionContext(snapshot={}, action={}, {records=[], recovery=null, now=new Date()}={}) {
  const kinds=new Set((records||[]).filter(r=>{const t=Date.parse(r?.createdAt||"");return Number.isFinite(t)&&t<=new Date(now).getTime();}).map(r=>r.kind));
  const evidence=[];
  const add=(condition,label)=>{if(condition)evidence.push(label);};
  switch(action.type){
    case "safety":
      add(true,"Tu evaluación de seguridad requiere revisión.");
      break;
    case "recovery":
      add(snapshot.sleep?.hours!==null&&snapshot.sleep?.hours!==undefined&&snapshot.sleep.hours<6,"Tu registro reciente muestra menos de 6 horas de sueño.");
      add(isRecordFresh({recordedAt:recovery?.recordedAt},{now,maxAgeHours:36}),"Se consideró tu registro de recuperación de las últimas 36 horas.");
      break;
    case "planned_training":
      add(true,"Hay una sesión de entrenamiento confirmada en tu agenda para hoy.");
      break;
    case "nutrition":
      add(snapshot.protein?.remaining!==null&&snapshot.protein?.remaining!==undefined,"Tu registro nutricional completo permite calcular proteína pendiente.");
      break;
    case "hydration":
      add(snapshot.water?.remaining!==null&&snapshot.water?.remaining!==undefined,"Hay registros de hidratación y una referencia personal configurada.");
      break;
    case "activity":
      add(snapshot.exercise?.daysSince!==null&&snapshot.exercise?.daysSince!==undefined,"Tu último registro de actividad fue hace "+snapshot.exercise.daysSince+" día(s).");
      break;
    case "weekly_target_met":
      add(true,"Tus sesiones registradas y programadas cubren la meta semanal que definiste.");
      break;
    case "planned_rest":
      add(true,"Tu disponibilidad guardada no incluye el día de hoy.");
      break;
    case "rest":
      add(true,"Ya existe un registro de actividad para hoy.");
      break;
    default:
      add(kinds.size>0,"Se revisaron los registros disponibles del perfil activo.");
  }
  const coverage=[
    {id:"nutrition",label:"Alimentación",available:kinds.has("nutricion")},
    {id:"hydration",label:"Hidratación",available:kinds.has("hidratacion")},
    {id:"activity",label:"Actividad",available:kinds.has("ejercicio")},
    {id:"sleep",label:"Sueño",available:kinds.has("sueno")},
    {id:"recovery",label:"Recuperación",available:kinds.has("recuperacion")}
  ];
  const available=coverage.filter(x=>x.available).map(x=>x.label);
  return {
    evidence,
    coverage,
    coverageLabel:available.length?available.join(" · "):"No hay registros disponibles para contextualizar el día",
    generatedAt:new Date(now).toISOString(),
    isPersonalized:evidence.length>0
  };
}
export function chooseNextAction(snapshot, {assessment=null, recovery=null, preferences={}, records=[], now=snapshot?.generatedAt||new Date()}={}) {
  const flags=assessment?.flags||[];
  if(flags.includes("exercise_symptoms")||assessment?.exercise?.status==="review_required"||assessment?.exercise?.status==="restricted")
    return {type:"safety",title:"Prioriza tu seguridad",message:"Tu evaluación indica que la actividad requiere revisión. Evita una recomendación automática y sigue la orientación profesional.",action:"review"};
  const current=new Date(now);
  const scoped=(records||[]).filter(r=>!preferences.profileId||(r.profileId||"owner")===preferences.profileId);
  // Mismo conteo semanal y misma fuente de meta que el plan semanal.
  const weekly=summarizeWeeklyTraining({records:scoped,assessment,preferences,now:current});
  const weeklyCount=weekly.weeklyCount;
  const targetDays=weekly.targetDays;
  const availableDays=assessment?.exercise?.availableDays??preferences.availableDays;
  const dayNames=["domingo","lunes","martes","miercoles","jueves","viernes","sabado"];
  const todayName=dayNames[current.getDay()];
  const normalizedDays=Array.isArray(availableDays)?availableDays.map(value=>normalizeText(value)):null;
  const availabilityKnown=normalizedDays!==null&&normalizedDays.length>0;
  const todayAvailable=!availabilityKnown||normalizedDays.includes(todayName);
  const scheduledItem=[...weekly.scheduledToday].sort((a,b)=>String(a.data?.time||"").localeCompare(String(b.data?.time||"")))[0];
  const recoveryIsFresh=isRecordFresh({recordedAt:recovery?.recordedAt},{now,maxAgeHours:36});
  const fatigue=recoveryIsFresh?n(recovery?.fatigue):null, soreness=recoveryIsFresh?n(recovery?.soreness):null, stress=recoveryIsFresh?n(recovery?.stress):null, recoveryQuality=recoveryIsFresh?n(recovery?.recovery):null, sleep=snapshot?.sleep?.hours;
  if((sleep!==null&&sleep!==undefined&&sleep<6)||(fatigue!==null&&fatigue>=7)||(soreness!==null&&soreness>=7)||(stress!==null&&stress>=8)||(recoveryQuality!==null&&recoveryQuality<=2))
    return {type:"recovery",title:"Hoy conviene priorizar recuperación",message:"Los datos recientes sugieren bajar la exigencia. Puedes elegir descanso o movilidad suave si te resulta cómoda.",action:"recovery"};
  if(scheduledItem)
    return {type:"planned_training",title:"Tienes entrenamiento programado hoy",message:"Tu agenda incluye entrenamiento"+(scheduledItem.data?.time?" a las "+scheduledItem.data.time:"")+". Valora cómo te sientes antes de comenzar y ajusta la sesión si hace falta.",action:"exercise",scheduledId:scheduledItem.id};
  const mealCount=snapshot?.meals?.count||0;
  if(mealCount>0&&snapshot?.protein?.remaining!==null&&snapshot?.protein?.remaining>=25)
    return {type:"nutrition",title:"Te faltan "+Math.round(snapshot.protein.remaining)+" g de proteína",message:"Puedes completar tu objetivo con una comida o colación que encaje con tus preferencias y lo que tienes disponible.",action:"meal"};
  if(snapshot?.water?.consumed!==null&&snapshot?.water?.remaining!==null&&snapshot.water.remaining>=250)
    return {type:"hydration",title:"Tu hidratación aún puede avanzar",message:"Te faltan "+Math.round(snapshot.water.remaining)+" ml para alcanzar la referencia personal que configuraste.",action:"water"};
  if(snapshot?.exercise?.daysSince!==null&&snapshot?.exercise?.daysSince>=2){
    if(targetDays!==null&&weeklyCount>=targetDays)
      return {type:"weekly_target_met",title:"Tu objetivo semanal de actividad ya está cubierto",message:"Ya tienes registradas o programadas suficientes sesiones para la meta semanal que definiste. Puedes priorizar recuperación o elegir otra área de bienestar.",action:"rest",weeklyCount,targetDays,targetSource:weekly.targetSource,completedDays:weekly.completedDays,plannedDays:weekly.plannedDays};
    if(availabilityKnown&&!todayAvailable)
      return {type:"planned_rest",title:"Hoy no es uno de tus días disponibles",message:"Tu disponibilidad habitual no incluye hoy. Puedes descansar o atender otra prioridad; NIÚMI no te propondrá entrenar en un día que marcaste como no disponible.",action:"rest",availableDays};
    const time=String(preferences.timeAvailable||"");
    const shortTime=/menos de 15|15.?30/i.test(time);
    const activity=String(preferences.likedActivities||"").trim();
    const avoid=String(preferences.dislikedActivities||"").trim();
    const suggestion=activity?activity.split(/[,;\n]/)[0].trim():avoid? "una caminata cómoda o movilidad suave":"movimiento suave";
    return {type:"activity",title:"Retoma el movimiento a tu ritmo",message:(shortTime?"Si hoy tienes unos minutos, ":"")+(suggestion||"movimiento suave")+" puede ser una opción breve, siempre que tu evaluación y recuperación lo permitan.",action:"exercise"};
  }
  if(snapshot?.exercise?.daysSince===0)
    return {type:"rest",title:"Ya registraste actividad hoy",message:"Puedes descansar; la recuperación también forma parte del progreso.",action:"rest"};
  if(mealCount===0&&snapshot?.water?.consumed===null)
    return {type:"checkin",title:"Aún no hay registros de hoy",message:"Esto no significa que hayas incumplido tus objetivos. Cuando quieras, registra una comida, agua o cómo te sientes para que NIÚMI pueda orientarte con datos reales.",action:"checkin"};
  if(preferences.readiness==="Aún estoy explorando"||preferences.readiness==="Quiero empezar poco a poco"||preferences.preferredCoaching==="Pasos pequeños y sencillos")
    return {type:"gentle_start",title:"Empieza con un paso pequeño",message:"Elige una acción sencilla que encaje con tu tiempo y energía de hoy. No necesitas cambiar todo de una vez.",action:"checkin"};
  return {type:"neutral",title:"¿Qué puedes hacer ahora?",message:"Registra cómo te sientes o elige una acción pequeña. No hay que completar todo para que el día cuente.",action:"checkin"};
}
export function buildProgressSummary(records=[], {windowDays=28, now=new Date()}={}) {
  const cut=new Date(now).getTime()-windowDays*86400000;
  const seenIds=new Set();
  const weights=records.filter(r=>r.kind==="progreso"&&bodyWeightKg(r)!==null&&Date.parse(r.createdAt)>=cut&&Date.parse(r.createdAt)<=new Date(now).getTime())
    .filter(r=>{const id=String(r?.id??"").trim();if(!id)return true;if(seenIds.has(id))return false;seenIds.add(id);return true;})
    .map(r=>({date:r.createdAt,value:Math.round(bodyWeightKg(r)*10)/10})).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  if(weights.length<2)return {status:"insufficient_data",count:weights.length,first:null,last:null,change:null,trend:null};
  const first=weights[0],last=weights[weights.length-1],change=Math.round((last.value-first.value)*10)/10;
  return {status:"estimated_trend",count:weights.length,first,last,change,trend:change<0?"down":change>0?"up":"stable",windowDays};
}
export function buildConsistencySummary(records=[], {windowDays=7, now=new Date()}={}) {
  const days=new Set();
  const end=new Date(now).getTime(),start=end-windowDays*86400000;
  for(const r of records){const t=Date.parse(r.createdAt);if(Number.isFinite(t)&&t>=start&&t<=end)days.add(dayKey(r.createdAt));}
  return {activeDays:days.size,windowDays,rate:Math.round(days.size/windowDays*100),message:days.size===0?"Puedes empezar con una acción pequeña.":`${days.size} días con al menos un registro en los últimos ${windowDays} días.`};
}
export function buildRoutineDraft({equipment="none",minutes=30,experience="beginner",goal="general",assessment=null,recovery=null,now=new Date()}={}) {
  const allowed=[30,45,60,90,120],duration=allowed.includes(Number(minutes))?Number(minutes):30;
  if(assessment?.exercise?.status==="review_required"||assessment?.exercise?.status==="restricted")
    return {status:"review_required",duration,items:[],message:"La evaluación requiere revisión antes de generar una rutina."};
  const recoveryFresh=isRecordFresh({recordedAt:recovery?.recordedAt},{now,maxAgeHours:36});
  const sleepFresh=isRecordFresh({recordedAt:recovery?.sleepRecordedAt},{now,maxAgeHours:36});
  const sleep=sleepFresh?n(recovery?.sleepHours):null,fatigue=recoveryFresh?n(recovery?.fatigue):null,soreness=recoveryFresh?n(recovery?.soreness):null,stress=recoveryFresh?n(recovery?.stress):null,recoveryQuality=recoveryFresh?n(recovery?.recovery):null;
  const recoveryMode=(sleep!==null&&sleep<6)||(fatigue!==null&&fatigue>=7)||(soreness!==null&&soreness>=7)||(stress!==null&&stress>=8)||(recoveryQuality!==null&&recoveryQuality<=2);
  if(recoveryMode)return {status:"recovery",duration:Math.min(duration,30),equipment:"none",goal,items:[{name:"Respiración tranquila",sets:1,reps:"2–3 min",rest:"según comodidad"},{name:"Movilidad suave de hombros y cadera",sets:1,reps:"3–5 min",rest:"sin forzar"},{name:"Paseo cómodo o marcha suave (opcional)",sets:1,reps:"5–10 min",rest:"detener si hay molestias"}],message:"Hoy conviene reducir la exigencia por los datos de recuperación. Esto no es una obligación ni una prescripción; elige solo lo que resulte cómodo."};
  const equipmentMap={
    none:["peso_corporal"],bands:["peso_corporal","banda"],dumbbells:["peso_corporal","mancuernas","kettlebell","banda"],
    gym:Object.keys({barra:1,mancuernas:1,maquina:1,polea:1,peso_corporal:1,banda:1,kettlebell:1,balon:1,balon_estabilidad:1,smith:1,trx:1,bosu:1,cuerda:1,step:1})
  };
  const allowedEquipment=equipmentMap[equipment]||equipmentMap.none;
  const pool=EXERCISE_CATALOG.filter(item=>item.equipment.some(id=>allowedEquipment.includes(id))&&item.environment!=="rehabilitacion");
  const groups=new Map();
  for(const item of pool){const key=item.pattern;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);}
  const selected=[],used=new Set(),patterns=[...groups.keys()];
  // Selección distribuida por patrón para cubrir el cuerpo sin repetir movimientos.
  while(selected.length<Math.min(patterns.length,Math.max(4,Math.floor(duration/12)))&&patterns.some(key=>groups.get(key).length)){
    for(const key of patterns){const item=groups.get(key).find(x=>!used.has(x.id));if(item){selected.push(item);used.add(item.id);}if(selected.length>=Math.min(patterns.length,Math.max(4,Math.floor(duration/12))))break;}
  }
  if(!selected.length)return {status:"needs_preferences",duration,items:[],message:"No se encontraron ejercicios compatibles con el equipo seleccionado."};
  const sets=experience==="advanced"?3:experience==="intermediate"?2:1;
  const items=selected.map(item=>({exerciseId:item.id,name:item.name,pattern:item.pattern,primaryMuscles:item.primaryMuscles,sets,reps:item.measure==="seconds"?"20–45 s":"8–12",rest:(item.pattern==="movilidad"?"30–45":equipment==="gym"?"75–120":"60–90")+" s",equipment:item.equipment}));
  return {status:"draft",duration,equipment,goal,items,message:"Rutina generada desde el catálogo de ejercicios de NIÚMI, distribuida por patrones de movimiento y filtrada por el equipo disponible. Ajusta la selección a tu técnica y evaluación."};
}
