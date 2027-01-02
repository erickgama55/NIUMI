const normalizeAgendaExerciseName=value=>String(value||"ejercicio").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLocaleLowerCase("es-MX").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")

/** Convert a saved Agenda execution into completed daily-session summaries without inventing set-level data. */
export function buildAgendaDailyExercises({agendaEntry,exerciseRecord,today}={}){
 const agendaDate=String(agendaEntry?.data?.date||"").slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(agendaDate)||agendaDate!==today)return [];
 if(!agendaEntry?.id||!exerciseRecord?.id||exerciseRecord?.data?.sourceAgendaId!==agendaEntry.id)return [];
 if(!Array.isArray(exerciseRecord.data?.exercises))return [];
 return exerciseRecord.data.exercises.map(item=>({
  exerciseId:item.exerciseId||("agenda:"+agendaEntry.id+":"+normalizeAgendaExerciseName(item.name)),
  name:item.name,pattern:item.pattern||null,primaryMuscles:Array.isArray(item.primaryMuscles)?item.primaryMuscles:[],
  plannedSets:item.sets??null,plannedReps:item.reps??null,plannedRir:null,status:"completed",
  sourceRecordId:exerciseRecord.id,sourceAgendaId:agendaEntry.id,sourceKind:"agenda-execution",
  sets:[],actualSummary:{sets:item.sets??null,reps:item.reps??null,seconds:item.seconds??null,load:item.load??null,addedLoad:item.addedLoad??null,resistance:item.resistance??null,loadType:item.loadType??null,loadLabel:item.loadLabel??null,trainingType:item.trainingType??"fuerza"}
 }));
}
