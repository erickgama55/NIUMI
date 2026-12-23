import { buildDailySnapshot, chooseNextAction, buildConsistencySummary, buildRoutineDraft, isRecordFresh, summarizeWeeklyTraining } from "./daily-guidance.mjs";
import { buildProgressSummary } from "./daily-guidance.mjs";
import { scaleFood } from "./recipe-engine.mjs";
import { bodyWeightKg } from "./body-weight.mjs";

const finite = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
const number = value => finite(value) ? Number(value) : null;
const normalize = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-MX").trim();
const dateValue = value => { const n = Date.parse(value); return Number.isFinite(n) ? n : null; };
const median = values => { const sorted=[...values].sort((a,b)=>a-b); if(!sorted.length)return null; const m=Math.floor(sorted.length/2); return sorted.length%2?sorted[m]:(sorted[m-1]+sorted[m])/2; };

/**
 * Weekly training coordination from confirmed targets, real logs and Agenda.
 * Counts calendar days once, so a completed log and its Agenda entry never double count.
 * Missing targets or availability remain explicitly unknown.
 */
export function buildWeeklyTrainingPlan({records=[],profileId="owner",assessment=null,preferences={},now=new Date()}={}) {
  const scoped=(records||[]).filter(record=>(record.profileId||"owner")===profileId);
  const exerciseStatus=assessment?.exercise?.status;
  if(assessment?.flags?.includes("exercise_symptoms")||exerciseStatus==="review_required"||exerciseStatus==="restricted")
    return {status:"review_required",targetDays:null,targetSource:null,completedDays:0,plannedDays:0,remainingDays:null,availableDays:null,nextAvailableDays:[],scheduledToday:false,message:"La evaluación requiere revisión antes de planificar actividad."};
  // Conteo y fuente de meta idénticos a los de chooseNextAction (día local):
  // completados = unión ejercicio/agenda «Realizado» <= hoy; programados =
  // agenda >= hoy no cancelada/realizada y aún no completada ese día.
  const weekly=summarizeWeeklyTraining({records:scoped,assessment,preferences,now});
  const {today,weekStart,weekEnd,targetDays:target,targetSource}=weekly;
  const completed=new Set(weekly.completedDates),planned=new Set(weekly.plannedDates);
  const [y,m,d]=weekStart.split("-").map(Number);
  const monday=new Date(y,m-1,d);
  const rawAvailable=assessment?.exercise?.availableDays??preferences.availableDays;
  const dayNames=["domingo","lunes","martes","miercoles","jueves","viernes","sabado"];
  const availableDays=Array.isArray(rawAvailable)?[...new Set(rawAvailable.map(value=>normalize(value)).filter(value=>dayNames.includes(value)))]:null;
  const availabilityKnown=availableDays!==null&&availableDays.length>0;
  const dayDates=[];
  for(let offset=0;offset<7;offset++){
    const date=new Date(monday);date.setDate(date.getDate()+offset);
    const key=String(date.getFullYear()).padStart(4,"0")+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0");
    if(key<today)continue;
    const weekday=dayNames[date.getDay()];
    if(availabilityKnown&&!availableDays.includes(weekday))continue;
    if(completed.has(key)||planned.has(key))continue;
    dayDates.push({date:key,day:weekday});
  }
  const completedDays=weekly.completedDays,plannedDays=weekly.plannedDays;
  const remainingDays=target===null?null:Math.max(0,target-completedDays-plannedDays);
  let status="target_unknown";
  if(target!==null&&remainingDays===0)status="target_met";
  else if(target!==null&&remainingDays>0&&availabilityKnown&&dayDates.length===0)status="availability_needs_review";
  else if(target!==null&&remainingDays>0&&availabilityKnown)status="needs_scheduling";
  else if(target!==null&&remainingDays>0)status="availability_unknown";
  const message=target===null
    ?"Configura un objetivo semanal de sesiones para calcular tu planificación."
    :status==="target_met"
      ?"Tu objetivo semanal ya está cubierto entre sesiones realizadas y entrenamientos programados."
      :status==="availability_needs_review"
        ?"Quedan sesiones por planificar, pero no hay días disponibles futuros sin ocupar esta semana."
        :status==="needs_scheduling"
          ?"Quedan "+remainingDays+" sesión(es) por planificar esta semana."
          :"El objetivo está definido; falta confirmar tus días habituales para sugerir cuándo entrenar.";
  return {status,weekStart,weekEnd,targetDays:target,targetSource,completedDays,plannedDays,completedDates:weekly.completedDates,plannedDates:weekly.plannedDates,scheduledToday:weekly.scheduledToday.length>0,remainingDays,availableDays:availabilityKnown?availableDays:null,nextAvailableDays:dayDates,message};
}

/**
 * One deterministic context for Home, recommendations, Fito and training.
 * It never writes records, changes targets, or mixes profiles.
 */
export function buildIntegratedWellbeing({records=[], profileId="owner", nutritionTargets=null, waterGoal=null, assessment=null, recovery=null, preferences={}, now=new Date()}={}) {
  const scoped=(records||[]).filter(record => (record.profileId || "owner") === profileId);
  const snapshot=buildDailySnapshot({records:scoped,nutritionTargets,waterGoal,now});
  const action=chooseNextAction(snapshot,{assessment,recovery,preferences,records:scoped,now});
  const consistency=buildConsistencySummary(scoped,{windowDays:7,now});
  const progress=buildProgressTrend(scoped,{now});
  const routineReadiness=assessment?.exercise?.status==="review_required" || assessment?.exercise?.status==="restricted" ? "review_required" : "general_guidance_only";
  const constraints=assessment?.hardConstraints||{};
  const mealConstraints={
    allergies:constraints.allergies||[],
    dislikes:[...(constraints.dislikedFoods||[]),...(preferences.dislikes||[])],
    intolerances:constraints.intolerances||[],
    maxCookingMinutes:constraints.maxCookingMinutes??preferences.cookingTime??null,
    budgetMXN:constraints.budgetMXN??preferences.budgetMXN??null
  };
  return {
    profileId, generatedAt:new Date(now).toISOString(), snapshot, nextAction:action,
    consistency, progress, routineReadiness, weeklyTraining:buildWeeklyTrainingPlan({records:scoped,profileId,assessment,preferences,now}), mealConstraints,
    missingInputs:[
      ...(snapshot.calories.remaining===null?["calories"]:[]),
      ...(snapshot.protein.remaining===null?["protein"]:[]),
      ...(snapshot.water.consumed===null?["hydration"]:[]),
      ...(snapshot.sleep.hours===null?["sleep"]:[])
    ],
    experience:buildExperiencePresentation(preferences.experienceMode||"simple")
  };
}

/** A conservative trend: at least three comparable measurements over 14 days. */
export function buildProgressTrend(records=[],{metric="Peso (kg)",windowDays=90,now=new Date()}={}) {
  const end=new Date(now).getTime(),start=end-windowDays*86400000,key=normalize(metric);
  const seenIds=new Set();
  const rows=(records||[]).filter(r=>r.kind==="progreso"&&(key.includes("peso")?bodyWeightKg(r)!==null:normalize(r.data?.measure)===key&&finite(r.data?.value)&&typeof r.data?.value!=="boolean"&&Number(r.data.value)>0))
    .filter(r=>{const id=String(r?.id??"").trim();if(!id)return true;if(seenIds.has(id))return false;seenIds.add(id);return true;})
    .map(r=>({date:r.data?.date||r.createdAt,value:key.includes("peso")?Math.round(bodyWeightKg(r)*10)/10:Number(r.data.value),timestamp:dateValue(r.data?.date||r.createdAt)}))
    .filter(r=>r.timestamp!==null&&r.timestamp>=start&&r.timestamp<=end)
    .sort((a,b)=>a.timestamp-b.timestamp);
  if(rows.length<3 || rows[rows.length-1].timestamp-rows[0].timestamp<14*86400000) {
    return {status:"insufficient_data",metric,count:rows.length,first:rows[0]||null,last:rows.at(-1)||null,change:null,direction:null,weeklyMedianChange:null,points:rows};
  }
  const first=rows[0],last=rows.at(-1),change=last.value-first.value;
  const buckets=new Map();
  for(const row of rows){const week=Math.floor((row.timestamp-start)/(7*86400000));if(!buckets.has(week))buckets.set(week,[]);buckets.get(week).push(row.value);}
  const weekly=[...buckets.entries()].sort((a,b)=>a[0]-b[0]).map(([week,values])=>({week,median:median(values),count:values.length}));
  const weeklyMedianChange=weekly.length>1?weekly.at(-1).median-weekly[0].median:null;
  return {status:"trend_available",metric,count:rows.length,first,last,change,direction:change<0?"down":change>0?"up":"stable",weeklyMedianChange,weekly,points:rows};
}

/** Returns a safe replacement without guessing ingredient weight or missing nutrients. */
export function applyRecipeSubstitution({ingredients=[],index,replacement,originalFood,servings=1}={}) {
  if(!Array.isArray(ingredients)||!Number.isInteger(index)||index<0||index>=ingredients.length)throw new Error("Selecciona un ingrediente válido.");
  if(!replacement?.id||!replacement?.data)throw new Error("El alimento sustituto no está completo.");
  const current=ingredients[index],grams=number(current.grams);
  if(grams===null||grams<=0)throw new Error("La cantidad del ingrediente no está expresada en gramos verificables; no se puede recalcular sin inventar una equivalencia.");
  const nutrition=scaleFood({...replacement,grams},grams);
  const next=ingredients.map((item,i)=>i===index?{
    ...item,name:replacement.data.food||nutrition.name,foodId:replacement.id,grams,
    calories:nutrition.calories,protein:nutrition.protein,carbs:nutrition.carbs,fat:nutrition.fat,cost:nutrition.cost,
    substitution:{from:current.name,to:replacement.data.food||nutrition.name,at:new Date().toISOString(),source:"profile-food-catalog"}
  }:item);
  const keys=["calories","protein","carbs","fat","cost"];
  const totals=Object.fromEntries(keys.map(key=>{
    const vals=next.map(item=>number(item[key]));
    return [key,vals.length&&vals.every(v=>v!==null&&v>=0)?vals.reduce((a,b)=>a+b,0):null];
  }));
  const rawServings=number(servings);
  const portionCount=rawServings!==null&&rawServings>0?rawServings:1;
  return {ingredients:next,totals,perServing:Object.fromEntries(keys.map(key=>[key,totals[key]===null?null:totals[key]/portionCount])),inventoryChanged:false,source:"profile-food-catalog"};
}

/** Context for Fito's four local roles. Only records supplied by the active profile are used. */
export function buildFitoContext({records=[],profileId="owner",role="orientador",assessment=null,preferences={},now=new Date()}={}) {
  const scoped=(records||[]).filter(r=>(r.profileId||"owner")===profileId);
  const recent=scoped.filter(r=>{const t=dateValue(r.createdAt);return t!==null&&t<=new Date(now).getTime()&&t>=new Date(now).getTime()-7*86400000;});
  const count=kind=>recent.filter(r=>r.kind===kind).length;
  const sleep=recent.filter(r=>r.kind==="sueno"&&number(r.data?.hours)!==null);
  const averageSleep=sleep.length?sleep.reduce((s,r)=>s+Number(r.data.hours),0)/sleep.length:null;
  const exercise=count("ejercicio"),meals=count("nutricion"),hydration=count("hidratacion");
  const safe=assessment?.exercise?.status!=="review_required"&&assessment?.exercise?.status!=="restricted";
  const roleMap={
    orientador:"resume el estado reciente y propone una acción pequeña y segura",
    planificador:"organiza una próxima acción realista con tiempo, preferencias y recursos disponibles",
    analista:"describe tendencias y datos registrados, distinguiendo faltantes de ceros",
    acompanante:"reconoce avances sin culpa y ayuda a elegir un paso manejable"
  };
  const normalizedRole=normalize(role).replace(/[^a-z]/g,"");
  const selected=roleMap[normalizedRole]||roleMap.orientador;
  const activeRole=normalizedRole in roleMap?normalizedRole:"orientador";
  const guidance=activeRole==="analista"
    ? `En los registros de la semana: ${meals} comidas, ${exercise} sesiones de actividad, ${hydration} registros de hidratación y ${averageSleep===null?"sin promedio de sueño":averageSleep.toFixed(1)+" h promedio de sueño"}. Esto resume capturas, no toda tu actividad real.`
    : activeRole==="planificador"
      ? `Para organizar el siguiente paso, toma en cuenta el tiempo disponible (${preferences.timeAvailable??"sin especificar"}), los días que elegiste (${(preferences.availableDays||[]).join(", ")||"sin especificar"}) y tus alimentos/preferencias. No propongas una carga que contradiga tu evaluación.`
      : activeRole==="acompanante"
        ? "Lo que registraste es información útil, no una calificación. Los días sin registros no borran avances; elige un paso pequeño que puedas sostener."
        : !safe
          ? "Tu evaluación requiere revisión antes de sugerir ejercicio. Podemos revisar alimentación, descanso y organización sin indicar actividad física."
          : averageSleep!==null&&averageSleep<6
            ? "Tus registros recientes muestran poco sueño. Hoy conviene priorizar recuperación y evitar aumentar la exigencia."
            : "Revisa una necesidad concreta del día y elige una acción pequeña que encaje con tu objetivo, preferencias y recursos.";
  return {
    profileId,role:activeRole,purpose:selected,guidance,
    summary:{meals,exercise,hydration,sleepRecords:sleep.length,averageSleep:averageSleep===null?null:Math.round(averageSleep*10)/10},
    safety:{exerciseAllowedForGeneralGuidance:safe,requiresReview:!safe,flags:assessment?.flags||[]},
    constraints:{dislikes:preferences.dislikes||[],availableDays:preferences.availableDays||[],timeAvailable:preferences.timeAvailable??null},
    consent:{remoteFitoConsent:preferences.remoteFitoConsent===true},
    note:"Contexto local del perfil activo. Los datos faltantes no se interpretan como cero."
  };
}

/** Explicitly simple vs advanced presentation contract; it never deletes data or capabilities. */
export function buildExperiencePresentation(mode="simple") {
  const advanced=mode==="advanced";
  return {
    mode:advanced?"advanced":"simple",
    showSecondaryMetrics:advanced,
    showClinicalDetails:advanced,
    showTechnicalControls:advanced,
    showPrimaryActions:true,
    compactForms:!advanced,
    showProgressGraphs:advanced,
    preserveAllModules:true
  };
}

/** Adapts the existing routine draft to the confirmed assessment and stated constraints. */
export function buildAdaptiveRoutine({equipment="none",minutes=20,experience="beginner",goal="general",assessment=null,recovery=null,preferences={},now=new Date()}={}) {
  if(assessment?.exercise?.status==="review_required"||assessment?.exercise?.status==="restricted"||assessment?.flags?.length) {
    return {status:"review_required",duration:Number(minutes)||20,items:[],message:"La evaluación requiere revisión antes de generar actividad."};
  }
  const asList=value=>Array.isArray(value)?value:String(value??"").split(/[,;\n]/).map(item=>item.trim()).filter(Boolean);
  const equipmentOptions=["none","bands","dumbbells","gym"];
  const experienceOptions=["beginner","intermediate","advanced","none"];
  const selectedEquipment=equipmentOptions.includes(equipment)?equipment:(equipmentOptions.includes(preferences.equipment)?preferences.equipment:"none");
  const selectedExperience=experienceOptions.includes(preferences.experience)?preferences.experience:(experienceOptions.includes(experience)?experience:"beginner");
  const allowedMinutes=number(minutes)||number(preferences.exerciseMinutes)||20;
  const base=buildRoutineDraft({equipment:selectedEquipment,minutes:allowedMinutes,experience:selectedExperience,goal,assessment,recovery,now});
  if(base.status!=="draft")return base;
  const excluded=asList(preferences.dislikedActivities).map(normalize);
  const liked=asList(preferences.likedActivities).map(normalize);
  let items=base.items.filter(item=>!excluded.some(term=>term&&normalize(item.name).includes(term)));
  if(liked.length)items.sort((a,b)=>Number(liked.some(term=>normalize(b.name).includes(term)))-Number(liked.some(term=>normalize(a.name).includes(term))));
  const dailyActivity=normalize(preferences.dailyActivity);
  if(["sedentary","principalmente sentado/a","principalmente sentado","sedentaria","sedentario"].includes(dailyActivity)||selectedExperience==="none")items=items.slice(0,Math.max(1,Math.ceil(items.length/2))).map(item=>({...item,sets:Math.min(1,item.sets)}));
  if(!items.length)return {status:"needs_preferences",duration:base.duration,items:[],message:"No hay ejercicios compatibles con las actividades que prefieres evitar. Ajusta tus preferencias antes de generar una rutina."};
  return {...base,equipment:selectedEquipment,items,adapted:true,message:"Rutina general adaptada al equipo, tiempo, experiencia y preferencias declaradas. No es una prescripción ni un plan de rehabilitación."};
}
