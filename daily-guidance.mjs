import { selectDailyNutritionRecords } from "./food-flow-engine.mjs";
// NIÚMI 3.3 · reglas locales y deterministas para el centro de control.
// No modifica objetivos: solo consume metas previamente confirmadas por el usuario.
// Los datos ausentes permanecen como null y nunca se convierten en cero.
const n = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
const dayKey = value => {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};
const sum = (rows, key) => rows.reduce((total, row) => total + (n(row?.data?.[key]) ?? 0), 0);
export function isRecordFresh(record, { now = new Date(), maxAgeHours = 36 } = {}) {
  const timestamp = Date.parse(record?.createdAt || record?.recordedAt || "");
  const current = new Date(now).getTime();
  return Number.isFinite(timestamp) && timestamp <= current && current - timestamp <= maxAgeHours * 3600000;
}
export function buildDailySnapshot({records=[], nutritionTargets=null, waterGoal=null, now=new Date()}={}) {
  const today=dayKey(now),nowMs=new Date(now).getTime();
  const validRecords=records.filter(r=>{const t=Date.parse(r?.createdAt||"");return Number.isFinite(t)&&t<=nowMs;});
  const todays=validRecords.filter(r=>dayKey(r.createdAt)===today);
  const meals=selectDailyNutritionRecords(validRecords,{now});
  const targets=nutritionTargets?.confirmed===true || nutritionTargets?.status==="confirmed" ? (nutritionTargets.target||nutritionTargets.targets||nutritionTargets) : null;
  const caloriesTarget=n(targets?.calories), proteinTarget=n(targets?.protein);
  const completeTotal=(rows,key)=>{
    if(!rows.length)return {value:null,known:0,missing:0,complete:false};
    const values=rows.map(row=>n(row?.data?.[key]));
    const known=values.filter(value=>value!==null).reduce((a,b)=>a+b,0);
    const missing=values.filter(value=>value===null).length;
    return {value:missing===0?known:null,known,missing,complete:missing===0};
  };
  const calories=completeTotal(meals,"calories"),protein=completeTotal(meals,"protein");
  const waterRows=todays.filter(r=>r.kind==="hidratacion");
  const waterValues=waterRows.map(r=>n(r.data?.amount));
  const waterMissing=waterValues.filter(v=>v===null||v<=0).length;
  const waterKnown=waterValues.filter(v=>v!==null&&v>0).reduce((a,b)=>a+b,0);
  const waterLogged=waterRows.length&&waterMissing===0?waterKnown:null;
  const sleepRows=validRecords.filter(r=>r.kind==="sueno"&&isRecordFresh(r,{now,maxAgeHours:36})&&n(r.data?.hours)!==null).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
  const lastSleep=sleepRows[0],sleepHours=n(lastSleep?.data?.hours);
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
    calories:{consumed:calories.value,known:calories.known,missingEntries:calories.missing,complete:calories.complete,target:caloriesTarget,remaining:remaining.calories},
    protein:{consumed:protein.value,known:protein.known,missingEntries:protein.missing,complete:protein.complete,target:proteinTarget,remaining:remaining.protein},
    water:{consumed:waterLogged,known:waterKnown,missingEntries:waterMissing,complete:waterRows.length>0&&waterMissing===0,target:waterTarget,remaining:waterTarget!==null&&waterLogged!==null?Math.max(0,waterTarget-waterLogged):null},
    meals:{count:meals.length},
    sleep:{hours:sleepHours,recordedAt:lastSleep?.createdAt||null},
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
  const current=new Date(now), today=dayKey(current);
  const scoped=(records||[]).filter(r=>!preferences.profileId||(r.profileId||"owner")===preferences.profileId);
  const dateParts=today?.split("-").map(Number)||[];
  const todayLocal=dateParts.length===3?new Date(dateParts[0],dateParts[1]-1,dateParts[2]):current;
  const weekStart=new Date(todayLocal.getFullYear(),todayLocal.getMonth(),todayLocal.getDate());
  weekStart.setDate(weekStart.getDate()-(weekStart.getDay()+6)%7);
  const weekEnd=new Date(weekStart);weekEnd.setDate(weekEnd.getDate()+7);
  const weekKey=value=>{const key=String(value||"").slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(key)?key:null;};
  const inCurrentWeek=value=>{const key=weekKey(value);if(!key)return false;const parts=key.split("-").map(Number);const date=new Date(parts[0],parts[1]-1,parts[2]);return date>=weekStart&&date<weekEnd;};
  const isTraining=r=>r.kind==="agenda"&&/entrenamiento/i.test(String(r.data?.type||""));
  const agendaTraining=scoped.filter(isTraining);
  const activeWeekAgenda=agendaTraining.filter(r=>inCurrentWeek(r.data?.date)&&!/cancelad|realizad/i.test(String(r.data?.status||"")));
  const completedAgenda=agendaTraining.filter(r=>inCurrentWeek(r.data?.date)&&/realizad/i.test(String(r.data?.status||"")));
  const completedExercise=scoped.filter(r=>r.kind==="ejercicio"&&inCurrentWeek(r.createdAt));
  const weeklyCompleted=Math.max(completedAgenda.length,completedExercise.length);
  const weeklyPlanned=activeWeekAgenda.length;
  const weeklyCount=weeklyCompleted+weeklyPlanned;
  const availableDays=assessment?.exercise?.availableDays??preferences.availableDays;
  const dayNames=["domingo","lunes","martes","miercoles","jueves","viernes","sabado"];
  const todayName=dayNames[todayLocal.getDay()];
  const normalizedDays=Array.isArray(availableDays)?availableDays.map(value=>String(value).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX").trim()):null;
  const availabilityKnown=normalizedDays!==null&&normalizedDays.length>0;
  const todayAvailable=!availabilityKnown||normalizedDays.includes(todayName);
  const objectiveTarget=scoped.filter(r=>r.kind==="objetivos"&&/^(actividad|fuerza)$/i.test(String(r.data?.area||""))&&/^en curso$/i.test(String(r.data?.status||""))&&/(sesiones|dias)\s*(por|a la)\s*semana/i.test(String(r.data?.metric||""))).map(r=>Number(String(r.data?.target||"").match(/\d+(?:[.,]\d+)?/)?.[0]?.replace(",","."))).find(value=>Number.isFinite(value)&&value>0);
  const targetDays=n(assessment?.exercise?.weeklyTargetDays??preferences.exerciseDays??objectiveTarget);
  const scheduledToday=activeWeekAgenda.filter(r=>weekKey(r.data?.date)===today);
  const scheduledItem=scheduledToday.sort((a,b)=>String(a.data?.time||"").localeCompare(String(b.data?.time||"")))[0];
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
      return {type:"weekly_target_met",title:"Tu objetivo semanal de actividad ya está cubierto",message:"Ya tienes registradas o programadas suficientes sesiones para la meta semanal que definiste. Puedes priorizar recuperación o elegir otra área de bienestar.",action:"rest",weeklyCount,targetDays};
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
  const weights=records.filter(r=>r.kind==="progreso"&&/peso/i.test(String(r.data?.measure||""))&&n(r.data?.value)!==null&&Date.parse(r.createdAt)>=cut&&Date.parse(r.createdAt)<=new Date(now).getTime())
    .map(r=>({date:r.createdAt,value:n(r.data.value)})).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  if(weights.length<2)return {status:"insufficient_data",count:weights.length,first:null,last:null,change:null,trend:null};
  const first=weights[0],last=weights[weights.length-1],change=last.value-first.value;
  return {status:"estimated_trend",count:weights.length,first,last,change,trend:change<0?"down":change>0?"up":"stable",windowDays};
}
export function buildConsistencySummary(records=[], {windowDays=7, now=new Date()}={}) {
  const days=new Set();
  const end=new Date(now).getTime(),start=end-windowDays*86400000;
  for(const r of records){const t=Date.parse(r.createdAt);if(Number.isFinite(t)&&t>=start&&t<=end)days.add(dayKey(r.createdAt));}
  return {activeDays:days.size,windowDays,rate:Math.round(days.size/windowDays*100),message:days.size===0?"Puedes empezar con una acción pequeña.":`${days.size} días con al menos un registro en los últimos ${windowDays} días.`};
}
export function buildRoutineDraft({equipment="none",minutes=20,experience="beginner",goal="general",assessment=null,recovery=null,now=new Date()}={}) {
  const allowed=[10,20,30,45,60],duration=allowed.includes(Number(minutes))?Number(minutes):20;
  if(assessment?.exercise?.status==="review_required"||assessment?.exercise?.status==="restricted")
    return {status:"review_required",duration,items:[],message:"La evaluación requiere revisión antes de generar una rutina."};
  const recoveryFresh=isRecordFresh({recordedAt:recovery?.recordedAt},{now,maxAgeHours:36});
  const sleepFresh=isRecordFresh({recordedAt:recovery?.sleepRecordedAt},{now,maxAgeHours:36});
  const sleep=sleepFresh?n(recovery?.sleepHours):null,fatigue=recoveryFresh?n(recovery?.fatigue):null,soreness=recoveryFresh?n(recovery?.soreness):null,stress=recoveryFresh?n(recovery?.stress):null,recoveryQuality=recoveryFresh?n(recovery?.recovery):null;
  const recoveryMode=(sleep!==null&&sleep<6)||(fatigue!==null&&fatigue>=7)||(soreness!==null&&soreness>=7)||(stress!==null&&stress>=8)||(recoveryQuality!==null&&recoveryQuality<=2);
  if(recoveryMode)return {status:"recovery",duration:Math.min(duration,20),equipment:"none",goal,items:[{name:"Respiración tranquila",sets:1,reps:"2–3 min",rest:"según comodidad"},{name:"Movilidad suave de hombros y cadera",sets:1,reps:"3–5 min",rest:"sin forzar"},{name:"Paseo cómodo o marcha suave (opcional)",sets:1,reps:"5–10 min",rest:"detener si hay molestias"}],message:"Hoy conviene reducir la exigencia por los datos de recuperación. Esto no es una obligación ni una prescripción; elige solo lo que resulte cómodo."};
  const catalog={
    none:[["Marcha en sitio","2","45 s","30 s"],["Sentarse y levantarse de una silla","2","8–10","45 s"],["Empuje a pared","2","8–10","45 s"],["Movilidad de cadera y hombros","2","45 s","30 s"]],
    bands:[["Remo con banda","2","10–12","60 s"],["Sentadilla a silla","2","8–10","60 s"],["Press de pecho con banda","2","10–12","60 s"],["Bisagra de cadera con banda","2","10","60 s"]],
    dumbbells:[["Sentadilla goblet ligera","2","8–10","60 s"],["Remo con mancuerna","2","10 por lado","60 s"],["Press de pecho en suelo","2","8–10","60 s"],["Peso muerto rumano ligero","2","10","60 s"]],
    gym:[["Prensa ligera","2","10–12","75 s"],["Remo sentado","2","10–12","75 s"],["Press de pecho en máquina","2","10","75 s"],["Bisagra de cadera guiada","2","10","75 s"]]
  };
  const setCount=experience==="advanced"?3:experience==="intermediate"?2:1;
  const items=(catalog[equipment]||catalog.none).slice(0,Math.max(2,Math.min(4,Math.floor(duration/8)))).map(([name,sets,reps,rest])=>({name,sets:setCount,reps,rest}));
  return {status:"draft",duration,equipment,goal,items,message:"Borrador general adaptado al equipo y experiencia seleccionados. Mantén un esfuerzo cómodo, detente si aparece dolor o síntomas y no lo uses si tu evaluación requiere revisión."};
}
