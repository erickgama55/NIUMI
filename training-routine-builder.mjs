// Rutinas generadas desde el catálogo real de NIÚMI, no desde una lista ilustrativa.
const EQUIPMENT_MAP = Object.freeze({none:["peso_corporal"],bands:["banda","peso_corporal"],dumbbells:["mancuernas","peso_corporal"],gym:["barra","mancuernas","maquina","polea","peso_corporal","banda","kettlebell","smith","trx","step","balon","balon_estabilidad","bosu","cuerda"]});
const PATTERN_ORDER=["sentadilla","bisagra","empuje_horizontal","jalon_horizontal","unilateral_pierna","jalon_vertical","empuje_vertical","flexion_rodilla","extension_rodilla","abduccion_cadera","pantorrilla","core","biceps","triceps","hombro_lateral","hombro_posterior"];
const n=value=>Number.isFinite(Number(value))?Number(value):0;
export function buildCatalogRoutine({equipment="none",minutes=60,experience="beginner",goal="general",catalog=[]}={}){
 const duration=Math.max(10,Math.min(120,n(minutes)||60));const available=new Set(EQUIPMENT_MAP[equipment]||EQUIPMENT_MAP.none);const candidates=catalog.filter(item=>Array.isArray(item.equipment)&&item.equipment.some(tag=>available.has(tag)));const targetCount=Math.max(3,Math.min(12,Math.floor(duration/10)));const selected=[];const used=new Set();
 for(const pattern of PATTERN_ORDER){if(selected.length>=targetCount)break;const choices=candidates.filter(item=>item.pattern===pattern&&!used.has(item.id));if(!choices.length)continue;const choice=goal==="endurance"&&pattern==="core"?(choices.find(item=>item.measure==="seconds")||choices[0]):choices[0];selected.push(choice);used.add(choice.id);}
 for(const item of candidates){if(selected.length>=targetCount)break;if(!used.has(item.id)){selected.push(item);used.add(item.id);}}
 const sets=experience==="advanced"?4:experience==="intermediate"?3:2;const reps=goal==="strength"?"5–8":goal==="endurance"?"12–15":"8–12";const rest=goal==="strength"?"120–180 s":goal==="endurance"?"45–60 s":"60–90 s";
 // Selección greedy: cubre patrones distintos y penaliza repetir músculos
 // principales/equipo cuando hay alternativas compatibles.
 const balanced=[];const remaining=[...selected];const muscleUse=new Map();const equipmentUse=new Map();
 while(remaining.length&&balanced.length<targetCount){
   let bestIndex=0,bestScore=-Infinity;
   for(let index=0;index<remaining.length;index++){
     const item=remaining[index];const primary=item.primaryMuscles||[];const novel=primary.filter(muscle=>!muscleUse.has(muscle)).length;
     const repeated=primary.reduce((sum,muscle)=>sum+(muscleUse.get(muscle)||0),0);
     const equipment=item.equipment||[];const equipmentPenalty=equipment.reduce((sum,tag)=>sum+(equipmentUse.get(tag)||0),0);
     const score=novel*4-repeated*2-equipmentPenalty*0.25+(item.compound?0.5:0);
     if(score>bestScore){bestScore=score;bestIndex=index;}
   }
   const [chosen]=remaining.splice(bestIndex,1);balanced.push(chosen);
   for(const muscle of chosen.primaryMuscles||[])muscleUse.set(muscle,(muscleUse.get(muscle)||0)+1);
   for(const tag of chosen.equipment||[])equipmentUse.set(tag,(equipmentUse.get(tag)||0)+1);
 }
 return {duration,equipment,goal,items:balanced.map(item=>{const seconds=item.measure==="seconds"?(goal==="endurance"?40:30):null;return {exerciseId:item.id,name:item.name,pattern:item.pattern,equipment:item.equipment,primaryMuscles:item.primaryMuscles,sets,reps:seconds?seconds+" s":reps,seconds,rest};}),message:balanced.length?"Selección equilibrada de "+balanced.length+" ejercicios del catálogo NIÚMI, filtrada por equipo y diversidad muscular. Puedes sustituir ejercicios compatibles desde la sesión.":"No hay ejercicios compatibles con ese equipo; amplía el equipo disponible para generar la rutina."};
}
