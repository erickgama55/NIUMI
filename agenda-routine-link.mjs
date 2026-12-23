const profileOf = record => record?.profileId || "owner";
const finiteOrBlank = value => value === "" || value === null || value === undefined
  || (typeof value !== "boolean" && !Array.isArray(value) && Number.isFinite(Number(value)) && Number(value) >= 0);

/**
 * Links a saved routine to an Agenda training without changing the source routine.
 * Copies only values explicitly stored in the routine.
 */
export function attachRoutineToAgendaEntry({entry,routine,profileId="owner"}={}) {
  if(!entry||entry.kind!=="agenda"||! /entrenamiento/i.test(String(entry.data?.type||"")))
    throw new Error("Solo puedes asignar una rutina a una entrada de entrenamiento de Agenda.");
  if(profileOf(entry)!==profileId)throw new Error("La sesión no pertenece al perfil activo.");
  if(!routine||routine.kind!=="rutinas"||profileOf(routine)!==profileId)
    throw new Error("La rutina no pertenece al perfil activo o ya no está disponible.");
  const exercises=Array.isArray(routine.data?.exercises)?routine.data.exercises:[];
  if(!exercises.length)throw new Error("La rutina guardada no contiene ejercicios estructurados.");
  const snapshot=exercises.map((exercise,index)=>{
    if(!String(exercise?.name||"").trim())throw new Error("La rutina contiene un ejercicio sin nombre; corrígela antes de asignarla.");
    if(!finiteOrBlank(exercise.sets)||!finiteOrBlank(exercise.rest)||!finiteOrBlank(exercise.load))
      throw new Error("La rutina contiene parámetros numéricos no válidos.");
    return {
      name:String(exercise.name),
      sets:exercise.sets===""||exercise.sets==null?null:Number(exercise.sets),
      reps:exercise.reps==null?"":String(exercise.reps),
      rest:exercise.rest===""||exercise.rest==null?null:Number(exercise.rest),
      ...(exercise.load===""||exercise.load==null?{}:{load:Number(exercise.load)}),
      order:index+1
    };
  });
  return {
    ...entry,
    data:{
      ...entry.data,
      routineId:routine.id,
      routineName:String(routine.data.name||"Rutina guardada"),
      routineGoal:String(routine.data.goal||""),
      routineSnapshot:{
        sourceRoutineId:routine.id,
        sourceUpdatedAt:routine.updatedAt||routine.createdAt||null,
        name:String(routine.data.name||"Rutina guardada"),
        goal:String(routine.data.goal||""),
        frequency:routine.data.frequency===null||routine.data.frequency===undefined||routine.data.frequency===""?null:(finiteOrBlank(routine.data.frequency)?Number(routine.data.frequency):null),
        exercises:snapshot
      }
    }
  };
}

/** Reads an attached snapshot without depending on later edits to the source routine. */
export function readAgendaRoutineSnapshot(entry) {
  const snapshot=entry?.data?.routineSnapshot;
  if(!snapshot||!Array.isArray(snapshot.exercises))return null;
  return {
    name:String(snapshot.name||entry.data.routineName||"Rutina"),
    goal:String(snapshot.goal||""),
    exercises:snapshot.exercises.map(item=>({...item}))
  };
}
