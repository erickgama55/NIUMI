// Identidad estable de una sesión diaria por perfil y fecha local.
export function localTrainingDateKey(value=new Date()){const d=value instanceof Date?value:new Date(value);if(!Number.isFinite(d.getTime()))return null;return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
export function dailyTrainingSessionId(profileId="owner",date=localTrainingDateKey()){if(!date)throw new Error("Fecha local inválida.");return "training-day-"+String(profileId)+"-"+date;}
const clone=item=>({...item,sets:Array.isArray(item?.sets)?item.sets.map(set=>({...set})):[]});
export function createDailyTrainingSessionRecord({profileId="owner",date=localTrainingDateKey(),plannedExercises=[],existing=null,now=new Date()}={}){
 if(!profileId||!date)throw new Error("Perfil y fecha local son obligatorios.");
 const id=dailyTrainingSessionId(profileId,date);if(existing&&(existing.id!==id||existing.profileId!==profileId||existing.kind!=="training-session"))throw new Error("La sesión existente no corresponde al perfil y fecha.");
 const previous=Array.isArray(existing?.data?.plannedExercises)?existing.data.plannedExercises:[];const byId=new Map(previous.map(item=>[item.exerciseId,item]));
 for(const item of plannedExercises){if(!item?.exerciseId||!String(item.name||"").trim())continue;const old=byId.get(item.exerciseId);byId.set(item.exerciseId,{...old,...item,status:old?.status==="completed"||item.status==="completed"||(Array.isArray(item.sets)&&item.sets.length>0)?"completed":"planned",sets:old?.status==="completed"&&(!Array.isArray(item.sets)||item.sets.length===0)?(old.sets||[]):Array.isArray(item.sets)?item.sets:(old?.sets||[])});}
 const timestamp=new Date(now).toISOString();return {id,profileId,kind:"training-session",createdAt:existing?.createdAt||timestamp,updatedAt:timestamp,source:"daily-training-session",data:{date,plannedExercises:[...byId.values()]}};
}
export function mergeDailyTrainingSession({sessionRecord=null,exerciseRecords=[],profileId="owner",date=localTrainingDateKey()}={}){
 const valid=sessionRecord?.kind==="training-session"&&sessionRecord.profileId===profileId&&sessionRecord.id===dailyTrainingSessionId(profileId,date)?sessionRecord:null;
 const planned=(valid?.data?.plannedExercises||[]).map(clone);const completed=[];for(const record of exerciseRecords){if(record?.kind!=="ejercicio"||record.profileId!==profileId||localTrainingDateKey(record.createdAt)!==date)continue;const rows=record.data?.exerciseSets||record.data?.exercises||[];for(const row of rows){const exerciseId=row.exerciseId||null;completed.push({...row,exerciseId,status:"completed",sourceRecordId:record.id||null});}}
 const completedIds=new Set(completed.map(x=>x.exerciseId).filter(Boolean));const merged=planned.map(item=>completedIds.has(item.exerciseId)?{...item,status:"completed"}:item);
 for(const item of completed){const index=merged.findIndex(row=>item.exerciseId&&row.exerciseId===item.exerciseId);if(index>=0){merged[index]={...merged[index],...item,status:"completed"};}else merged.push(item);}
 return {id:dailyTrainingSessionId(profileId,date),profileId,date,plannedExercises:merged,plannedCount:merged.length,completedCount:merged.filter(x=>x.status==="completed").length,plannedOnlyCount:merged.filter(x=>x.status!=="completed").length};
}
