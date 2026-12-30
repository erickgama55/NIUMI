import { evaluateAssessment } from "./personalization-engine.mjs";
import { invalidateNutritionTarget } from "./nutrition-target-lifecycle.mjs";
import { buildDietaryRecommendations, validateDietarySelection } from "./dietary-recommendation-engine.mjs";

const GROUPS = [
 {id:"personal",title:"1. Datos personales y medidas",fields:[
  ["age","Edad","number"],["physiologicalSex","Variable fisiológica para estimaciones","select",["","Femenino","Masculino","Prefiero no responder"]],
  ["heightCm","Estatura (cm)","number"],["weightKg","Peso actual (kg)","number"],["targetWeightKg","Peso objetivo (kg, opcional)","number"],["waistCm","Cintura (cm, opcional)","number"]]},
 {id:"goals",title:"2. Objetivos y prioridades",fields:[
  ["primaryGoal","Objetivo principal","select",["","Perder grasa","Ganar masa muscular","Recomposición corporal","Mantener peso y mejorar hábitos","Mejorar fuerza","Mejorar resistencia","Movilidad y bienestar","Otro"]],
  ["readiness","¿Qué tan listo/a te sientes para hacer cambios?","select",["","Aún estoy explorando","Quiero empezar poco a poco","Estoy listo/a para comenzar","Ya tengo una rutina estable"]],
  ["preferredCoaching","¿Cómo prefieres que te acompañe NIÚMI?","select",["","Pasos pequeños y sencillos","Explicaciones detalladas","Retos y seguimiento","Flexible, sin presión"]]]},
 {id:"health",title:"3. Salud y seguridad",fields:[
  ["conditions","¿Tienes alguna condición relevante? (selección múltiple)","checks",["Cardiovascular","Hipertensión no controlada","Diabetes no controlada","Enfermedad renal","Enfermedad hepática","Embarazo","Lactancia","Antecedentes de trastorno alimentario","Cirugía reciente","Otra condición compleja","Ninguna","No sé / prefiero no responder"]],
  ["exerciseSymptoms","¿Has presentado síntomas durante la actividad?","checks",["Dolor de pecho","Desmayo","Falta de aire intensa","Palpitaciones con síntomas","Ninguno","No sé / prefiero no responder"]],
  ["medications","Medicamentos relevantes (opcional)","textarea"],["professionalRestrictions","Restricciones o indicaciones profesionales (opcional)","textarea"],
  ["allergyStatus","¿Cómo describirías tus alergias alimentarias?","select",["","No tengo alergias conocidas","Tengo alergias alimentarias","No sé / prefiero no responder"]],
  ["allergies","Si tienes alergias, ¿cuáles? (separa con comas)","text"],["intolerances","Intolerancias alimentarias (separa con comas)","text"]]},
 {id:"food",title:"4. Alimentación y preferencias",fields:[
  ["foodPattern","¿Cómo es actualmente tu alimentación?","select",["","Omnívora","Vegetariana","Vegana","Pescetariana","Flexitariana","Otra","No tengo preferencia"]],
  ["dietaryPatternInterest","¿Qué patrón te gustaría explorar? (opcional)","select",["","Mediterráneo","DASH","Mexicano saludable / milpa","Basado en plantas","Flexitariano","Bajo en carbohidratos","Cetogénico","Vegetariano","Vegano","Prefiero que NIÚMI compare opciones"]],
  ["dietaryApproach","¿Qué tipo de estrategia prefieres?","select",["","Sin contar calorías","Porciones visuales / método del plato","Control de energía y cantidades","Alimentación flexible","Aún no lo sé"]],
  ["foodAccess","¿Qué tan accesibles son para ti los alimentos frescos?","select",["","Fácilmente disponibles","Disponibilidad variable","Difíciles de conseguir","No estoy seguro/a"]],
  ["dislikes","Alimentos que no te gustan (separa con comas)","text"],["mealCount","¿Cuántas comidas sueles hacer al día?","select",["","1–2","3","4","5 o más","Varía mucho"]],
  ["cookingTime","Tiempo máximo habitual para cocinar (min)","number"],["budgetMXN","Presupuesto aproximado para comida (MXN por día)","number"],
  ["kitchenEquipment","Equipo disponible en cocina","text"],["refrigeration","¿Tienes refrigerador donde comes?","select",["","Sí","No","A veces"]],
  ["transport","¿Sueles llevar comida contigo?","select",["","Sí","No","A veces"]]]},
 {id:"activity",title:"5. Actividad física y experiencia",fields:[
  ["dailyActivity","Actividad habitual del día","select",["","Principalmente sentado/a","Ligera","Moderada","Físicamente activa"]],
  ["activityLevel","Nivel general de actividad","select",["","sedentary","light","moderate","high"]],
  ["experience","Experiencia con ejercicio","select",["","none","beginner","intermediate","advanced"]],
  ["exerciseDays","Objetivo de sesiones por semana","number"],["availableDays","¿Qué días puedes entrenar habitualmente? (selección múltiple)","checks",["Lunes","Martes","Miércoles","Jueves","Viernes","Sábado","Domingo"]],["exerciseMinutes","Minutos disponibles por sesión","number"],
  ["exerciseLocation","¿Dónde prefieres entrenar?","select",["","Casa","Gimnasio","Exterior","Combinado"]],
  ["equipment","Equipo disponible","text"],["likedActivities","Actividades que disfrutas","text"],["dislikedActivities","Actividades que prefieres evitar","text"],["limitations","Molestias o limitaciones de movimiento (opcional)","textarea"]]},
 {id:"wellbeing",title:"6. Sueño e hidratación",fields:[
  ["sleepHours","Horas habituales de sueño","number"],["sleepQuality","Calidad del sueño","select",["","Buena","Regular","Mala","Variable"]],
  ["stress","Nivel de estrés habitual","select",["","Bajo","Moderado","Alto","Variable"]],
  ["fatigue","¿Sueles sentir fatiga durante el día?","select",["","No","A veces","Frecuentemente"]],
  ["hydrationContext","Contexto de hidratación (calor, sudoración, actividad)","textarea"]]},
 {id:"resources",title:"7. Tiempo, recursos y adherencia",fields:[
  ["timeAvailable","Tiempo diario que puedes dedicar a tu bienestar","select",["","Menos de 15 min","15–30 min","30–60 min","Más de una hora"]],
  ["mainBarrier","¿Qué suele dificultar más mantener tus hábitos?","select",["","Falta de tiempo","Presupuesto","Cansancio","Organización","Motivación","Acceso a alimentos/equipo","Otro"]],
  ["reminderPreference","¿Quieres recordatorios?","select",["","No","Sí, discretos","Solo recordatorios importantes"]]]},
];

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const keyMap = {"Femenino":"female","Masculino":"male","Perder grasa":"fat_loss","Ganar masa muscular":"muscle_gain","Recomposición corporal":"recomposition","Mantener peso y mejorar hábitos":"maintenance","Principalmente sentado/a":"sedentary","Ligera":"light","Moderada":"moderate","Físicamente activa":"high"};
const reverseMap = Object.fromEntries(Object.entries(keyMap).map(([a,b])=>[b,a]));
Object.assign(reverseMap,{omnivore:"Omnívora",vegetarian:"Vegetariana",vegan:"Vegana",pescatarian:"Pescetariana",flexitarian:"Flexitariana",unknown:"No tengo preferencia",mediterranean:"Mediterráneo",dash:"DASH","mexican-healthy":"Mexicano saludable / milpa","plant-based":"Basado en plantas",low_carbohydrate:"Bajo en carbohidratos",ketogenic:"Cetogénico",dietaryPatternInterest:"Prefiero que NIÚMI compare opciones"});
function control(field, values={}) {
 const [name,label,type,options]=field, value=values[name] ?? "";
 if(type==="checks"){
  const selected=Array.isArray(value)?value:[];
  return `<fieldset class="field full assessment-checks"><legend>${esc(label)}</legend><div class="assessment-options">${options.map(x=>`<label><input type="checkbox" name="${name}" value="${esc(x)}" ${selected.includes(x)?"checked":""}> ${esc(x)}</label>`).join("")}</div></fieldset>`;
 }
 if(type==="select")return `<div class="field"><label for="assess-${name}">${esc(label)}</label><select id="assess-${name}" name="${name}">${options.map((x,i)=>`<option value="${esc(x)}" ${String(value)===x?"selected":""}>${esc(x||"Selecciona…")}</option>`).join("")}</select></div>`;
 if(type==="textarea")return `<div class="field full"><label for="assess-${name}">${esc(label)}</label><textarea id="assess-${name}" name="${name}" rows="3">${esc(value)}</textarea></div>`;
 return `<div class="field"><label for="assess-${name}">${esc(label)}</label><input id="assess-${name}" name="${name}" type="${type}" ${type==="number"?'min="0" step="any"':''} value="${esc(value)}"></div>`;
}
export function isDietaryHealthScreeningComplete({age,conditions=[],allergyStatus="",allergies=[]}={}) {
 const answers=Array.isArray(conditions)?conditions:[];
 const unknown=answers.includes("No sé / prefiero no responder");
 const hasNone=answers.includes("Ninguna");
 const substantive=answers.filter(x=>x!=="Ninguna"&&x!=="No sé / prefiero no responder");
 const conditionsConsistent=!unknown&&!(hasNone&&substantive.length>0)&&(hasNone||substantive.length>0);
 const ageKnown=age!==null&&age!==undefined&&age!==""&&Number.isFinite(Number(age))&&Number(age)>0;
 const allergyKnown=allergyStatus==="No tengo alergias conocidas"||(allergyStatus==="Tengo alergias alimentarias"&&Array.isArray(allergies)&&allergies.length>0);
 return ageKnown&&conditionsConsistent&&allergyKnown;
}
export function assessmentPanelMarkup(){
 return `<article class="module-card assessment-panel"><div class="assessment-top"><div><p class="eyebrow">EVALUACIÓN PERSONAL · NIÚMI</p><h3>Configura tu punto de partida</h3><p class="muted">Responde a tu ritmo. Puedes guardar y continuar después; las preguntas opcionales no bloquean el uso de la aplicación.</p></div><span class="pill" id="assessmentProgress">0 de 7 secciones</span></div>
 <div class="notice">Tus respuestas pertenecen al perfil activo. NIÚMI las utiliza para preparar propuestas, no para diagnosticar. Las alergias y restricciones se tratarán como límites estrictos.</div>
 <form id="assessmentForm">${GROUPS.map((g,i)=>`<details class="assessment-section" data-assessment-section="${g.id}" ${i===0?"open":""}><summary><span>${g.title}</span><span class="assessment-section-progress" data-section-progress="${g.id}">0/${g.fields.length}</span></summary><div class="form-grid">${g.fields.map(f=>control(f)).join("")}</div><p class="field-hint">Si no conoces una respuesta, déjala vacía. No se interpretará como “no”.</p></details>`).join("")}
 <div class="btn-row"><button class="btn btn-outline" type="button" id="assessmentSave">Guardar y continuar después</button><button class="btn btn-gold" type="submit">Evaluar mis respuestas</button></div></form>
 <div id="assessmentResult" class="assessment-result" aria-live="polite"><p class="muted">Cuando termines, NIÚMI mostrará qué datos pudo utilizar y qué falta revisar.</p></div>
 </article>`;
}
function readForm(form){
 const data={};
 for(const g of GROUPS)for(const [name,,type] of g.fields){
  if(type==="checks")data[name]=[...form.querySelectorAll(`input[name="${name}"]:checked`)].map(x=>x.value);
  else {const el=form.elements.namedItem(name);if(el)data[name]=el.value;}
 }
 data.age=data.age===""?null:Number(data.age);
 for(const k of ["heightCm","weightKg","targetWeightKg","waistCm","cookingTime","budgetMXN","exerciseDays","exerciseMinutes","sleepHours"])data[k]=data[k]===""?null:Number(data[k]);
 data.physiologicalSex=keyMap[data.physiologicalSex]||data.physiologicalSex;
 data.activityLevel=data.activityLevel||"";
 data.primaryGoal=keyMap[data.primaryGoal]||data.primaryGoal;
 data.conditions=(data.conditions||[]).map(x=>({"Enfermedad renal":"kidney_disease","Enfermedad hepática":"liver_disease","Cardiovascular":"cardiovascular","Hipertensión no controlada":"hypertension_uncontrolled","Diabetes no controlada":"diabetes_uncontrolled","Embarazo":"pregnancy","Lactancia":"lactation","Antecedentes de trastorno alimentario":"eating_disorder","Cirugía reciente":"recent_surgery","Otra condición compleja":"complex_condition"}[x]||x));
 data.exerciseSymptoms=(data.exerciseSymptoms||[]).map(x=>({"Dolor de pecho":"chest_pain","Desmayo":"fainting","Falta de aire intensa":"severe_breathlessness","Palpitaciones con síntomas":"symptomatic_palpitations"}[x]||x));
 data.allergies=String(data.allergies||"").split(",").map(x=>x.trim()).filter(Boolean);
 data.intolerances=String(data.intolerances||"").split(",").map(x=>x.trim()).filter(Boolean);
 data.dislikes=String(data.dislikes||"").split(",").map(x=>x.trim()).filter(Boolean);
 data.foodPattern=({"Omnívora":"omnivore","Vegetariana":"vegetarian","Vegana":"vegan","Pescetariana":"pescatarian","Flexitariana":"flexitarian","No tengo preferencia":"unknown"}[data.foodPattern]||data.foodPattern);
 data.dietaryPatternInterest=({"Mediterráneo":"mediterranean","DASH":"dash","Mexicano saludable / milpa":"mexican-healthy","Basado en plantas":"plant-based","Flexitariano":"flexitarian","Bajo en carbohidratos":"low_carbohydrate","Cetogénico":"ketogenic","Vegetariano":"vegetarian","Vegano":"vegan"}[data.dietaryPatternInterest]||data.dietaryPatternInterest);
 return data;
}
function hydrate(form,data={}){
 for(const [key,value] of Object.entries(data)){
  const nodes=form.querySelectorAll(`[name="${key}"]`);
  if(!nodes.length)continue;
  if(nodes[0].type==="checkbox")nodes.forEach(n=>n.checked=Array.isArray(value)&&value.includes(n.value));
  else if(nodes.length===1)nodes[0].value=(reverseMap[value]||value||"");
 }
}
export async function saveAssessmentDraft(value,{getPref,setPref,profileId}) {
 await setPref("assessmentDraft",value,profileId);
 const now = new Date().toISOString();
 const current=await getPref("personalizationConfig",profileId)||{};
 if(current.confirmed===true)await setPref("personalizationConfig",{...current,status:"pending",confirmed:false,invalidatedAt:now,invalidationReason:"La evaluación cambió; requiere nueva revisión y confirmación."},profileId);
 const target = await getPref("nutritionTargets",profileId);
 const invalidatedTarget = invalidateNutritionTarget(target, { now });
 if (invalidatedTarget) await setPref("nutritionTargets", invalidatedTarget,profileId);
 return value;
}
export async function bindAssessmentPanel({getPref,setPref,getProfileId=()=>"owner",toast=()=>{}}){
 const form=document.querySelector("#assessmentForm");if(!form||form.dataset.bound==="1")return;
 form.dataset.bound="1";
 const profileId=getProfileId();
 const draft=await getPref("assessmentDraft",profileId)||{},responses=await getPref("assessmentResponses",profileId)||draft;
 if(getProfileId()!==profileId)return;
 hydrate(form,responses);
 const progress=()=>{const completed=GROUPS.map(g=>{const count=g.fields.filter(([name,,type])=>type==="checks"?form.querySelectorAll(`input[name="${name}"]:checked`).length>0:String(form.elements.namedItem(name)?.value||"").trim()!=="").length;const badge=form.querySelector(`[data-section-progress="${g.id}"]`);if(badge)badge.textContent=`${count}/${g.fields.length}`;return count>0;});const filled=completed.filter(Boolean).length;const el=document.querySelector("#assessmentProgress");if(el)el.textContent=`${filled} de 7 secciones iniciadas`;};
 form.addEventListener("input",progress);form.addEventListener("change",progress);progress();
 const save=async()=>{if(getProfileId()!==profileId)throw new Error("El perfil cambió. Vuelve a abrir la evaluación.");return saveAssessmentDraft(readForm(form),{getPref,setPref,profileId});};
 document.querySelector("#assessmentSave").addEventListener("click",async()=>{try{await save();toast("Evaluación guardada en este perfil. Puedes continuar después.");}catch(error){toast(error.message);}});
 form.addEventListener("submit",async event=>{
  event.preventDefault();if(getProfileId()!==profileId)return;const value=await save();await setPref("assessmentResponses",value,profileId);if(getProfileId()!==profileId)return;const evaluation=evaluateAssessment(value);
  await setPref("personalizationConfig",{status:evaluation.status,confirmed:false,evaluation,updatedAt:new Date().toISOString()},profileId);if(getProfileId()!==profileId)return;
  const host=document.querySelector("#assessmentResult");
  const conditionAnswer=(value.conditions||[]);
  const healthScreeningComplete=isDietaryHealthScreeningComplete({age:value.age,conditions:conditionAnswer,allergyStatus:value.allergyStatus,allergies:value.allergies});
  const dietaryAssessment={...value,healthScreeningComplete,allergies:value.allergyStatus==="No tengo alergias conocidas"?[]:value.allergies,goals:[value.primaryGoal],conditions:(value.conditions||[]).filter(x=>!["Ninguna","No sé / prefiero no responder"].includes(x))};
  const dietaryRecommendations=buildDietaryRecommendations({profileId,assessmentVersion:new Date().toISOString(),assessment:dietaryAssessment});
  await setPref("dietaryRecommendationDraft",dietaryRecommendations,profileId);
  if(getProfileId()!==profileId)return;
  await setPref("dietarySelectionDraft",null,profileId);
  if(getProfileId()!==profileId)return;
  const energy=evaluation.energy.value===null?"Pendiente":`${evaluation.energy.value.toLocaleString("es-MX")} kcal/día (estimación)`;
  host.innerHTML=`<div class="notice ${evaluation.flags.length?"warn":""}"><h3>Resultado preliminar</h3><p><b>Estado:</b> ${esc(evaluation.status==="professional_review_required"?"Requiere revisión profesional":"Listo para revisar")}</p><p><b>Energía:</b> ${esc(energy)}</p><p><b>Proteína:</b> Pendiente de contexto suficiente.</p><p><b>Hidratación:</b> ${esc(evaluation.hydration.reason)}</p><p><b>Actividad:</b> ${esc(evaluation.exercise.level==="beginner"?"Enfoque inicial de bajo impacto":"Adaptar a la experiencia reportada")} · ${esc(evaluation.exercise.status)}</p>${evaluation.exercise.recommendations?.length?`<ul>${evaluation.exercise.recommendations.map(x=>`<li>${esc(x)}</li>`).join("")}</ul>`:""}${evaluation.flags.length?`<p><b>Precauciones:</b> ${esc(evaluation.flags.join(", "))}</p>`:""}<section class="dietary-recommendations" aria-labelledby="dietaryRecommendationTitle"><h3 id="dietaryRecommendationTitle">Opciones de alimentación para explorar</h3><p>Patrones reconocidos y estrategias combinables. Son propuestas orientativas, no una prescripción.</p>${dietaryRecommendations.safety.reviewRequired?`<div class="notice warn">Por ahora solo se muestra información general. Completa edad, salud y alergias o solicita revisión profesional antes de generar opciones individualizadas. ${esc(dietaryRecommendations.safety.flags.join(", "))}</div>`:""}<div class="dietary-option-list">${dietaryRecommendations.patterns.map(p=>`<article class="dietary-option"><h4>${esc(p.name)}</h4><p>${esc(p.summary)}</p><small>Evidencia: ${esc(p.evidence)}</small><p>${esc(p.reason)}</p><details><summary>Limitaciones y nutrientes a revisar</summary><ul>${p.cautions.map(x=>`<li>${esc(x)}</li>`).join("")}</ul><p>${esc(p.nutrientsToReview.join(", ")||"Según composición individual")}</p><p>Fuentes: ${p.sources.map(x=>esc(x.citation)).join("; ")}</p></details><label><input type="radio" name="dietaryPatternChoice" value="${esc(p.id)}"> Explorar este patrón</label></article>`).join("")}</div><h4>Estrategias combinables</h4><div class="dietary-strategy-list">${dietaryRecommendations.strategies.map(s=>`<label class="dietary-strategy"><input type="checkbox" name="dietaryStrategyChoice" value="${esc(s.id)}" ${dietaryRecommendations.safety.reviewRequired?"disabled":""}><span><b>${esc(s.name)}</b><small>${esc(s.summary)}</small></span></label>`).join("")}</div><button type="button" class="btn btn-outline" id="saveDietaryChoice" ${dietaryRecommendations.safety.reviewRequired?"disabled":""}>Guardar mi selección para revisar</button><p id="dietaryChoiceStatus" class="field-hint" aria-live="polite"></p></section><p>Esta propuesta no modifica metas de otros módulos hasta que la revises y confirmes.</p><button type="button" class="btn btn-gold" id="assessmentConfirm" ${evaluation.status==="professional_review_required"?"disabled":""}>Confirmar esta configuración</button></div>`;
  document.querySelector("#saveDietaryChoice")?.addEventListener("click",async()=>{const patternId=host.querySelector('input[name="dietaryPatternChoice"]:checked')?.value||null;const strategyIds=[...host.querySelectorAll('input[name="dietaryStrategyChoice"]:checked')].map(x=>x.value);const result=validateDietarySelection({profileId,patternId,strategyIds,assessment:dietaryAssessment});const status=host.querySelector("#dietaryChoiceStatus");if(!result.ok){if(status)status.textContent="No se puede guardar esta selección: "+result.code;return;}if(getProfileId()!==profileId)return;await setPref("dietarySelectionDraft",{...result,assessmentVersion:dietaryRecommendations.assessmentVersion,savedAt:new Date().toISOString()},profileId);if(status)status.textContent="Selección guardada como borrador. Aún no activa un plan ni cambia tus objetivos.";});
  document.querySelector("#assessmentConfirm")?.addEventListener("click",async()=>{if(getProfileId()!==profileId)return;await setPref("personalizationConfig",{status:"confirmed",confirmed:true,evaluation,updatedAt:new Date().toISOString()},profileId);if(getProfileId()!==profileId)return;await setPref("assessmentDraft",value,profileId);toast("Configuración confirmada para este perfil.");host.insertAdjacentHTML("afterbegin",'<div class="notice">Configuración confirmada. Los módulos se integrarán progresivamente con estas preferencias.</div>');document.querySelector("#assessmentConfirm")?.remove();});
 });
}
