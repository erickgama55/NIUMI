import { buildWeeklyTrainingPlan } from "./wellbeing-orchestrator.mjs";

const normalize = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-MX").trim();
const timestamp = value => { const parsed=Date.parse(value); return Number.isFinite(parsed)?parsed:null; };
const hasNumber = value => value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value));
const localDayKey = value => { if(typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value))return value; const date=new Date(value); return Number.isNaN(date.getTime())?"":date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0"); };

/**
 * Creates a read-only proposal. It never persists Agenda entries.
 * Recovery signals are considered only while fresh (36 hours).
 */
export function buildWeeklyTrainingAgendaDraft({records=[],profileId="owner",assessment=null,preferences={},now=new Date()}={}) {
  const scoped=(records||[]).filter(record=>(record.profileId||"owner")===profileId);
  const plan=buildWeeklyTrainingPlan({records:scoped,profileId,assessment,preferences,now});
  if(plan.status==="review_required")return {status:"review_required",plan,sessions:[],message:"La evaluación requiere revisión antes de proponer entrenamientos."};
  if(plan.status==="target_unknown")return {status:"target_unknown",plan,sessions:[],message:"Configura y confirma un objetivo semanal antes de crear propuestas."};
  if(plan.status==="availability_unknown")return {status:"availability_unknown",plan,sessions:[],message:"Configura tus días disponibles en Perfil y evaluación. No se elegirán días por ti."};
  if(plan.status==="availability_needs_review")return {status:"availability_needs_review",plan,sessions:[],message:"No quedan días disponibles sin ocupar esta semana. Revisa tu disponibilidad o la semana siguiente."};
  if(plan.status==="target_met")return {status:"target_met",plan,sessions:[],message:"Tu objetivo semanal ya está cubierto; no hace falta agregar sesiones."};
  const nowMs=new Date(now).getTime(),fresh=row=>{const t=timestamp(row?.createdAt);return t!==null&&t<=nowMs&&nowMs-t<=36*60*60*1000;};
  const recovery=scoped.filter(row=>row.kind==="recuperacion"&&fresh(row)).sort((a,b)=>timestamp(b.createdAt)-timestamp(a.createdAt))[0];
  const sleep=scoped.filter(row=>row.kind==="sueno"&&fresh(row)).sort((a,b)=>timestamp(b.createdAt)-timestamp(a.createdAt))[0];
  const recoveryData=recovery?.data||{},sleepHours=Number(sleep?.data?.hours);
  const recoveryConcern=(hasNumber(recoveryData.fatigue)&&Number(recoveryData.fatigue)>=7)
    ||(hasNumber(recoveryData.soreness)&&Number(recoveryData.soreness)>=7)
    ||(hasNumber(recoveryData.stress)&&Number(recoveryData.stress)>=8)
    ||(hasNumber(recoveryData.recovery)&&Number(recoveryData.recovery)<=2)
    ||(sleep&&hasNumber(sleep.data?.hours)&&sleepHours<6);
  if(recoveryConcern)return {status:"recovery_review",plan,sessions:[],message:"Tus registros recientes sugieren priorizar recuperación. No se propondrán sesiones nuevas ahora; revisa cómo te sientes y vuelve a generar la propuesta."};
  const sessions=plan.nextAvailableDays.slice(0,plan.remainingDays).map((day,index)=>({
    title:"Entrenamiento · sesión "+(index+1),
    type:"Entrenamiento",
    date:day.date,
    time:"",
    location:"",
    status:"Pendiente",
    notes:"Propuesta semanal de NIÚMI. Hora y contenido específico pendientes de definir. Confirma esta sesión solo si sigue siendo adecuada para ti."
  }));
  return {status:sessions.length?"ready":"no_sessions",plan,sessions,message:sessions.length?"Revisa las fechas y confirma para agregarlas a tu Agenda. Todavía no se ha guardado ningún registro.":"No hay sesiones nuevas que proponer."};
}

/** Materializes entries only when called from the user's explicit confirmation action. */
export function materializeWeeklyTrainingAgendaDraft({draft,records=[],profileId="owner",now=new Date(),idFactory=()=>globalThis.crypto?.randomUUID?.()||("agenda-"+Date.now()+"-"+Math.random().toString(16).slice(2))}={}) {
  if(draft?.status!=="ready"||!Array.isArray(draft.sessions))return [];
  const scoped=(records||[]).filter(record=>(record.profileId||"owner")===profileId);
  const occupied=new Set();
  for(const record of scoped){
    if(record.kind==="ejercicio"){
      const key=localDayKey(record.createdAt);
      if(key)occupied.add(key);
    }
    if(record.kind==="agenda"&&/entrenamiento/i.test(String(record.data?.type||""))&&normalize(record.data?.status)!=="cancelado"){
      const key=String(record.data?.date||"");
      if(key)occupied.add(key);
    }
  }
  const createdAt=new Date(now).toISOString();
  const todayKey=localDayKey(now);
  const seenDates=new Set();
  return draft.sessions.filter(session=>{
    // Sin duplicar el mismo día dentro del borrador ni materializar
    // fechas pasadas o imposibles de un borrador viejo/manipulado.
    const date=String(session?.date||"");
    const parsed=/^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if(!parsed||occupied.has(date)||seenDates.has(date)||date<todayKey)return false;
    const check=new Date(Number(parsed[1]),Number(parsed[2])-1,Number(parsed[3]));
    if(localDayKey(check)!==date)return false;
    seenDates.add(date);return true;
  }).map(session=>({
    id:idFactory(),profileId,kind:"agenda",data:{...session},createdAt,updatedAt:createdAt,source:"weekly-training-plan"
  }));
}
