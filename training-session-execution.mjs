import { EXERCISE_CATALOG, getExercise, prescribeExercise } from "./training-catalog.mjs";

const profileOf = record => record?.profileId || "owner";
const finiteOptional = value => value === "" || value === null || value === undefined || Number.isFinite(Number(value));

const normalizeExerciseName = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-MX").replace(/[^a-z0-9]+/g, " ").trim();

/** Resolve a routine item by stable catalog ID first, then by a unique exact normalized name. */
export function resolveRoutineExercise(item={}) {
  const explicitId=String(item.exerciseId||item.catalogExerciseId||item.id||"").trim();
  const byId=explicitId?getExercise(explicitId):null;
  if(byId)return {status:"matched_id",exercise:byId};
  const name=normalizeExerciseName(item.name);
  if(!name)return {status:"unmatched",exercise:null};
  const matches=EXERCISE_CATALOG.filter(exercise=>normalizeExerciseName(exercise.name)===name);
  return matches.length===1?{status:"matched_name",exercise:matches[0]}:{status:matches.length?"ambiguous":"unmatched",exercise:null};
}

/** Builds a local execution form from the immutable routine snapshot on an Agenda entry. */
export function buildTrainingExecutionDraft({entry,profileId="owner"}={}) {
  if(!entry||entry.kind!=="agenda"||!/entrenamiento/i.test(String(entry.data?.type||"")))
    return {status:"invalid_entry",exercises:[],message:"La entrada no es una sesión de entrenamiento de Agenda."};
  if(profileOf(entry)!==profileId)
    return {status:"profile_mismatch",exercises:[],message:"La sesión no pertenece al perfil activo."};
  if(String(entry.data?.status||"").toLocaleLowerCase("es-MX")==="cancelado")
    return {status:"cancelled",exercises:[],message:"La sesión está cancelada y no puede iniciarse."};
  const snapshot=entry.data?.routineSnapshot;
  if(!snapshot||!Array.isArray(snapshot.exercises)||!snapshot.exercises.length)
    return {status:"routine_missing",exercises:[],message:"Esta sesión no tiene una rutina estructurada vinculada."};
  return {
    status:"ready",
    agendaId:entry.id,
    profileId,
    routineName:String(snapshot.name||entry.data.routineName||"Rutina"),
    goal:String(snapshot.goal||entry.data?.routineGoal||"salud"),
    level:String(snapshot.level||entry.data?.routineLevel||"principiante"),
    sessionTitle:String(entry.data.title||"Entrenamiento"),
    exercises:snapshot.exercises.map((item,index)=>{
      const resolved=resolveRoutineExercise(item);
      const exercise=resolved.exercise;
      const prescription=exercise?prescribeExercise(exercise,{goal:String(snapshot.goal||entry.data?.routineGoal||"salud"),level:"principiante"}):null;
      return {
        index,
        name:String(item.name||"Ejercicio"),
        catalogExerciseId:exercise?.id||null,
        catalogMatchStatus:resolved.status,
        pattern:exercise?.pattern||null,
        primaryMuscles:exercise?[...exercise.primaryMuscles]:[],
        equipment:exercise?[...exercise.equipment]:[],
        loadType:exercise?.loadType||"externa",
        loadLabel:exercise?.loadLabel||"kg",
        measure:exercise?.measure||"reps",
        trainingType:exercise?.trainingType||"fuerza",
        technique:exercise?[...exercise.technique]:[],
        plannedSets:item.sets??prescription?.sets??null,
        plannedReps:item.reps??(prescription?.reps?prescription.reps.join("–"):""),
        plannedRest:item.rest??prescription?.restSeconds??null,
        plannedLoad:item.load??null,
        completed:false,
        actualSets:"",
        actualReps:"",
        actualLoad:"",
        actualAddedLoad:"",
        actualResistance:"",
        actualSeconds:""
      };
    }),
    message:"Marca únicamente los ejercicios que realmente realizaste. Los parámetros planificados son una referencia, no un registro de ejecución."
  };
}

/** Replaces one execution-draft exercise without mutating the saved routine snapshot. */
export function replaceTrainingExecutionExercise({execution,index,exerciseId}={}) {
  if(!execution||execution.status!=="ready"||!Array.isArray(execution.exercises))throw new Error("La sesión de entrenamiento no está disponible.");
  const position=Number(index),exercise=getExercise(exerciseId);
  if(!Number.isInteger(position)||position<0||position>=execution.exercises.length||!exercise)throw new Error("Selecciona un ejercicio válido del catálogo.");
  const levelLimit=({principiante:1,intermedio:2,avanzado:3})[execution.level]||1;
  if((exercise.difficulty??2)>levelLimit)throw new Error("La variante supera el nivel de dificultad de esta sesión.");
  const previous=execution.exercises[position];
  const prescription=prescribeExercise(exercise,{goal:execution.goal||"salud",level:execution.level||"principiante"});
  const exercises=[...execution.exercises];
  exercises[position]={
    ...previous,name:exercise.name,catalogExerciseId:exercise.id,catalogMatchStatus:"replaced",
    pattern:exercise.pattern,primaryMuscles:[...exercise.primaryMuscles],equipment:[...exercise.equipment],
    loadType:exercise.loadType,loadLabel:exercise.loadLabel,measure:exercise.measure,trainingType:exercise.trainingType||"fuerza",
    technique:[...exercise.technique],
    plannedSets:previous.plannedSets??prescription.sets,
    plannedReps:previous.plannedReps||prescription.reps.join("–"),
    plannedRest:previous.plannedRest??prescription.restSeconds,
    completed:false,actualSets:"",actualReps:"",actualLoad:"",actualAddedLoad:"",actualResistance:"",actualSeconds:""
  };
  return {...execution,exercises};
}

/** Converts only explicitly completed exercises into a real exercise record. */
export function createExerciseSessionRecord({entry,execution,profileId="owner",now=new Date(),idFactory=()=>globalThis.crypto?.randomUUID?.()||("exercise-"+Date.now())}={}) {
  if(!entry||entry.kind!=="agenda"||profileOf(entry)!==profileId)throw new Error("La sesión no pertenece al perfil activo.");
  if(!execution||execution.status!=="ready"||execution.agendaId!==entry.id||execution.profileId!==profileId)
    throw new Error("La ejecución no corresponde a esta sesión o perfil.");
  const completed=(execution.exercises||[]).filter(item=>item.completed===true);
  if(!completed.length)throw new Error("Marca al menos un ejercicio que realmente hayas realizado.");
  const exercises=completed.map(item=>{
    if(!String(item.name||"").trim())throw new Error("Hay un ejercicio sin nombre.");
    if(!finiteOptional(item.actualSets)||!finiteOptional(item.actualLoad)||!finiteOptional(item.actualSeconds))throw new Error("Revisa las series, la carga y los segundos realizados.");
    const sets=item.actualSets===""||item.actualSets==null?null:Number(item.actualSets);
    const load=item.actualLoad===""||item.actualLoad==null?null:Number(item.actualLoad);
    const addedLoad=item.actualAddedLoad===""||item.actualAddedLoad==null?null:Number(item.actualAddedLoad);
    if(sets!==null&&(!Number.isFinite(sets)||sets<=0))throw new Error("Las series realizadas deben ser mayores que cero.");
    if(load!==null&&(!Number.isFinite(load)||load<0))throw new Error("La carga realizada no puede ser negativa.");
    if(addedLoad!==null&&(!Number.isFinite(addedLoad)||addedLoad<0||addedLoad>1000))throw new Error("La carga adicional debe estar entre 0 y 1000 kg.");
    const reps=item.measure==="seconds"?null:(item.actualReps===""||item.actualReps==null?null:String(item.actualReps).trim());
    const seconds=item.measure==="seconds"?(item.actualSeconds===""||item.actualSeconds==null?null:Number(item.actualSeconds)):null;
    if(seconds!==null&&(!Number.isInteger(seconds)||seconds<1||seconds>3600))throw new Error("Los segundos realizados deben ser un entero de 1 a 3600.");
    const resistance=item.actualResistance===""||item.actualResistance==null?null:String(item.actualResistance);
    return {exerciseId:item.catalogExerciseId||null,name:String(item.name),pattern:item.pattern||null,primaryMuscles:Array.isArray(item.primaryMuscles)?[...item.primaryMuscles]:[],loadType:item.loadType||"externa",loadLabel:item.loadLabel||"kg",trainingType:item.trainingType||"fuerza",sets,reps,seconds,load:item.loadType==="externa"?load:null,addedLoad:item.loadType==="peso_corporal"?addedLoad:null,resistance:item.loadType==="resistencia"||item.loadType==="asistencia"?resistance:null};
  });
  const createdAt=new Date(now).toISOString();
  return {
    id:idFactory(),profileId,kind:"ejercicio",createdAt,updatedAt:createdAt,source:"agenda-training-execution",
    data:{
      activity:String(entry.data?.title||"Entrenamiento"),
      type:exercises.every(item=>item.trainingType==="cardio")?"Cardio":exercises.some(item=>item.trainingType==="cardio")?"Mixto":"Fuerza",
      routineName:String(entry.data?.routineSnapshot?.name||entry.data?.routineName||""),
      sourceAgendaId:entry.id,
      exercises,
      completedExerciseCount:exercises.length,
      sessionStatus:"Parcial",
      notes:"Registro creado a partir de ejercicios marcados explícitamente como realizados."
    }
  };
}

/** Marks Agenda complete only after a real exercise record has been created. */
export function completeAgendaTrainingEntry({entry,exerciseRecord,profileId="owner",now=new Date()}={}) {
  if(!entry||entry.kind!=="agenda"||profileOf(entry)!==profileId)throw new Error("La sesión no pertenece al perfil activo.");
  if(!exerciseRecord||exerciseRecord.kind!=="ejercicio"||profileOf(exerciseRecord)!==profileId||
     exerciseRecord.data?.sourceAgendaId!==entry.id||!Array.isArray(exerciseRecord.data?.exercises)||!exerciseRecord.data.exercises.length)
    throw new Error("No existe un registro válido de ejercicios realizados para esta sesión.");
  const completedAt=new Date(now).toISOString();
  return {...entry,data:{...entry.data,status:"Realizado",completedAt,sourceExerciseRecordId:exerciseRecord.id},updatedAt:completedAt};
}

/** Detects an earlier execution for the same Agenda item within the active profile. */
export function findExistingAgendaExerciseRecord(records=[],agendaId,profileId="owner") {
  return (records||[]).find(record=>record.kind==="ejercicio"&&profileOf(record)===profileId&&record.data?.sourceAgendaId===agendaId)||null;
}
