// Rutinas generadas desde el catálogo real de NIÚMI, no desde una lista ilustrativa.
const EQUIPMENT_MAP = Object.freeze({none:["peso_corporal"],bands:["banda","peso_corporal"],dumbbells:["mancuernas","peso_corporal"],gym:["barra","mancuernas","maquina","polea","peso_corporal","banda","kettlebell","smith","trx","step","balon","balon_estabilidad","bosu","cuerda"]});
const PATTERN_ORDER=["sentadilla","bisagra","empuje_horizontal","jalon_horizontal","unilateral_pierna","jalon_vertical","empuje_vertical","flexion_rodilla","extension_rodilla","abduccion_cadera","pantorrilla","core","biceps","triceps","hombro_lateral","hombro_posterior","antebrazo"];
const n=value=>Number.isFinite(Number(value))?Number(value):0;
export function buildCatalogRoutine({equipment="none",minutes=60,experience="beginner",goal="general",catalog=[]}={}) {
 const duration=Math.max(10,Math.min(120,n(minutes)||60));
 const level=({principiante:"beginner",intermedio:"intermediate",avanzado:"advanced",beginner:"beginner",intermediate:"intermediate",advanced:"advanced"})[experience]||"beginner";
 const maxDifficulty=level==="beginner"?1:level==="intermediate"?2:3;
 const available=new Set(EQUIPMENT_MAP[equipment]||EQUIPMENT_MAP.none);
 const compatible=catalog.filter(item=>Array.isArray(item.equipment)&&item.equipment.some(tag=>available.has(tag)));
 const candidates=compatible.filter(item=>(Number(item.difficulty)||2)<=maxDifficulty);
 const targetCount=Math.max(3,Math.min(level==="beginner"?6:level==="intermediate"?9:12,Math.floor(duration/10)));
 const selected=[];const used=new Set();
 // Las sesiones largas pueden reservar un espacio para antebrazo: es trabajo accesorio
 // útil, pero no debe desplazar patrones principales en sesiones cortas.
 const forearmChoices=duration>=90?candidates.filter(item=>item.pattern==="antebrazo"):[];
 const reserveForearm=forearmChoices.length>0;
 const patternLimit=targetCount-(reserveForearm?1:0);
 for(const pattern of PATTERN_ORDER){
  if(selected.length>=patternLimit)break;
  if(pattern==="antebrazo"&&reserveForearm)continue;
  const choices=candidates.filter(item=>item.pattern===pattern&&!used.has(item.id));
  if(!choices.length)continue;
  const choice=goal==="endurance"&&pattern==="core"?(choices.find(item=>item.measure==="seconds")||choices[0]):choices[0];
  selected.push(choice);used.add(choice.id);
 }
 if(reserveForearm&&selected.length<targetCount){const choice=forearmChoices.find(item=>!used.has(item.id));if(choice){selected.push(choice);used.add(choice.id);}}
 for(const item of candidates){if(selected.length>=targetCount)break;if(!used.has(item.id)){selected.push(item);used.add(item.id);}}
 // Resistencia debe incluir al menos una opción medida por tiempo cuando el catálogo la ofrece.
 if(goal==="endurance"&&!selected.some(item=>item.measure==="seconds")){
  const timedCore=candidates.find(item=>item.measure==="seconds"&&item.pattern==="core");
  if(timedCore){if(selected.length>=targetCount)selected.pop();selected.push(timedCore);}
 }
 const sets=level==="beginner"?2:level==="intermediate"?3:4;
 const reps=goal==="strength"?(level==="beginner"?"8–10":level==="intermediate"?"6–8":"5–8"):goal==="endurance"?"12–15":level==="beginner"?"10–12":"8–12";
 const rest=goal==="strength"?(level==="beginner"?"120–180 s":"150–210 s"):goal==="endurance"?"45–60 s":level==="beginner"?"90–120 s":"60–90 s";
 const rir=level==="beginner"?"3–4":level==="intermediate"?"2–3":"1–3";
 const balanced=[];const remaining=[...selected];const muscleUse=new Map();const equipmentUse=new Map();
 while(remaining.length&&balanced.length<targetCount){
  let bestIndex=0,bestScore=-Infinity;
  for(let index=0;index<remaining.length;index++){
   const item=remaining[index];const primary=item.primaryMuscles||[];
   const novel=primary.filter(muscle=>!muscleUse.has(muscle)).length;
   const repeated=primary.reduce((sum,muscle)=>sum+(muscleUse.get(muscle)||0),0);
   const equipmentTags=item.equipment||[];
   const equipmentPenalty=equipmentTags.reduce((sum,tag)=>sum+(equipmentUse.get(tag)||0),0);
   const score=novel*4-repeated*2-equipmentPenalty*.25+(item.compound?0.5:0);
   if(score>bestScore){bestScore=score;bestIndex=index;}
  }
  const [chosen]=remaining.splice(bestIndex,1);balanced.push(chosen);
  for(const muscle of chosen.primaryMuscles||[])muscleUse.set(muscle,(muscleUse.get(muscle)||0)+1);
  for(const tag of chosen.equipment||[])equipmentUse.set(tag,(equipmentUse.get(tag)||0)+1);
 }
 const items=balanced.map(item=>{
  const seconds=item.measure==="seconds"?(goal==="endurance"?level==="beginner"?20:40:30):null;
  return {exerciseId:item.id,name:item.name,pattern:item.pattern,equipment:item.equipment,primaryMuscles:item.primaryMuscles,difficulty:item.difficulty??2,sets,reps:seconds?seconds+" s":reps,seconds,rest,rir};
 });
 const shortfall=items.length<targetCount;
 const levelLabel=level==="beginner"?"principiante":level==="intermediate"?"intermedio":"avanzado";
 const message=items.length
  ? "Rutina de nivel "+levelLabel+": "+items.length+" ejercicios seleccionados por dificultad, equipo y diversidad muscular."+(shortfall?" Hay menos ejercicios compatibles de este nivel en el catálogo; no se añadieron variantes más difíciles para completar la duración.":" Puedes sustituir ejercicios por alternativas del mismo patrón y nivel.")
  : "No hay ejercicios compatibles con el nivel y equipo seleccionados; amplía el equipo o revisa el catálogo.";
 return {duration,equipment,experience:level,goal,targetCount,items,message};
}
