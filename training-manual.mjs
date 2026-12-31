import { EXERCISE_CATALOG, EQUIPMENT, EQUIPMENT_PRESETS, SESSION_FOCUSES, exerciseFitsEquipment } from "./training-catalog.mjs";

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const optionRows = (items, selected="") => items.map(([value,label]) => `<option value="${esc(value)}"${value===selected?" selected":""}>${esc(label)}</option>`).join("");
const normalized = value => String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es-MX").trim();

export function validateManualSetValue(field,raw) {
 const value=String(raw??"").trim()===""?null:Number(raw);
 const empty=String(raw??"").trim()==="";
 if(empty)return {valid:field!=="reps",value:null};
 if(!Number.isFinite(value))return {valid:false,value:null};
 if(field==="reps")return {valid:Number.isInteger(value)&&value>=1&&value<=1000,value};
 if(field==="rir")return {valid:Number.isInteger(value)&&value>=0&&value<=10,value};
 if(field==="load")return {valid:value>=0&&value<=1000,value};
 return {valid:false,value:null};
}

export function searchTrainingExercises(query="",equipmentPreset="gimnasio") {
 const tokens=normalized(query).split(/\s+/).filter(Boolean);
 if(!tokens.length)return [];
 const available=EXERCISE_CATALOG.filter(item=>exerciseFitsEquipment(item,EQUIPMENT_PRESETS[equipmentPreset]?.equipment||[]));
 return available.filter(item=>{
  const haystack=normalized([item.name,item.pattern,...item.primaryMuscles,...item.secondaryMuscles,...item.equipment.map(id=>EQUIPMENT[id]||id)].join(" "));
  return tokens.every(token=>haystack.includes(token));
 }).slice(0,12);
}

export function manualRoutineMarkup() {
 const equipment=Object.values(EQUIPMENT_PRESETS).map(item=>[item.id,item.label]);
 const focuses=Object.entries(SESSION_FOCUSES).map(([id,item])=>[id,item.label]);
 return `<article class="module-card training-manual" id="trainingManualCard">
  <p>Registra tu propia rutina. NIÚMI identificará los músculos y el equipo de cada ejercicio y reunirá estos datos con el resto de tu entrenamiento.</p>
  <div class="form-grid">
   <div class="field"><label for="manualEquipment">Equipo disponible</label><select id="manualEquipment">${optionRows(equipment,"gimnasio")}</select></div>
   <div class="field"><label for="manualFocus">Sesión</label><select id="manualFocus">${optionRows(focuses,"cuerpo_completo")}</select></div>
  </div>
  <div class="field full training-exercise-search"><label for="manualExerciseSearch">Ejercicio</label><input id="manualExerciseSearch" type="search" autocomplete="off" placeholder="Busca ejercicio o aparato…"><div id="manualExerciseResults" class="training-exercise-results" role="listbox" hidden></div><small class="field-hint">Busca por nombre, músculo o equipo. El catálogo muestra la zona principal y secundaria.</small></div>
  <div id="manualSelectedExercise" class="training-manual-selected notice">Selecciona un ejercicio para registrar sus series.</div>
  <div class="form-grid training-manual-fields">
   <div class="field"><label for="manualSets">Series</label><input id="manualSets" type="number" min="1" max="30" step="1" value="3"></div>
   <div class="field"><label for="manualReps">Repeticiones por serie</label><input id="manualReps" type="number" min="1" max="1000" step="1" value="10"></div>
   <div class="field"><label for="manualLoad">Peso (kg, opcional)</label><input id="manualLoad" type="number" min="0" max="1000" step="0.5" placeholder="No aplica / sin carga"></div>
   <div class="field"><label for="manualRir">Repeticiones en reserva (RIR, opcional)</label><select id="manualRir"><option value="">No registrar</option><option>0</option><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></div>
   <div class="field"><label for="manualRest">Descanso entre series (segundos)</label><input id="manualRest" type="number" min="0" max="900" step="5" value="90"></div>
  </div>
  <div class="training-manual-timer"><div><b id="manualTimerClock">01:30</b><small id="manualTimerLabel">Temporizador de descanso</small></div><div class="btn-row"><button class="btn btn-outline" id="manualTimerStart" type="button">Iniciar descanso</button><button class="btn btn-outline" id="manualTimerReset" type="button">Reiniciar</button></div></div>
  <div class="btn-row"><button class="btn btn-outline" id="manualAddExercise" type="button">Añadir ejercicio a la sesión</button></div>
  <div id="manualExerciseDraft" class="list-stack"><div class="empty-inline">Aún no agregas ejercicios.</div></div>
  <div class="btn-row"><button class="btn btn-gold" id="manualSaveSession" type="button">Guardar rutina realizada</button></div>
  <p id="manualSessionStatus" class="field-hint" role="status" aria-live="polite"></p>
 </article>`;
}

export function bindManualRoutine({profileId,getRecords,saveSession,isCurrentProfile=()=>true,toast=()=>{}}) {
 const root=document.querySelector("#trainingManualCard");
 if(!root||root.dataset.bound)return;
 root.dataset.bound="1";
 const $=selector=>root.querySelector(selector);
 const equipment=$("#manualEquipment"),focus=$("#manualFocus"),search=$("#manualExerciseSearch"),results=$("#manualExerciseResults"),selectedHost=$("#manualSelectedExercise"),draftHost=$("#manualExerciseDraft"),status=$("#manualSessionStatus");
 let selected=null,draft=[],timerId=null,remaining=90;
 const setup=()=>({preset:equipment.value});
 const renderTimer=()=>{$("#manualTimerClock").textContent=String(Math.floor(remaining/60)).padStart(2,"0")+":"+String(remaining%60).padStart(2,"0");};
 const stopTimer=()=>{if(timerId!==null)clearInterval(timerId);timerId=null;};
 const available=()=>EXERCISE_CATALOG.filter(item=>exerciseFitsEquipment(item,EQUIPMENT_PRESETS[equipment.value]?.equipment||[]));
 const renderResults=()=>{
  const query=normalized(search.value);
  if(!query){results.hidden=true;results.innerHTML="";return;}
  const matches=searchTrainingExercises(query,equipment.value);
  results.innerHTML=matches.length?matches.map(item=>`<button type="button" class="training-exercise-result" role="option" data-manual-exercise="${esc(item.id)}"><b>${esc(item.name)}</b><small>${esc(item.primaryMuscles.join(", "))}${item.secondaryMuscles.length?" · "+esc(item.secondaryMuscles.join(", ")):""} · ${esc(item.equipment.map(id=>EQUIPMENT[id]||id).join(", "))}</small></button>`).join(""):'<p class="empty-inline">No se encontraron coincidencias con el equipo seleccionado.</p>';
  results.hidden=false;
 };
 const renderSelected=()=>{
  selectedHost.innerHTML=selected?`<div class="training-manual-exercise"><b>${esc(selected.name)}</b><span class="pill">${esc(selected.primaryMuscles.join(", "))}</span><small>Secundarios: ${esc(selected.secondaryMuscles.join(", ")||"No especificados")} · Equipo: ${esc(selected.equipment.map(id=>EQUIPMENT[id]||id).join(", "))}</small></div>`:'Selecciona un ejercicio para registrar sus series.';
 };
 const renderDraft=()=>{
  draftHost.innerHTML=draft.length?draft.map((item,index)=>`<article class="training-manual-draft-item" data-manual-item="${index}"><div class="list-item"><div><b>${esc(item.name)}</b><small>${item.sets.length} series · ${esc(item.primaryMuscles.join(", "))}</small></div><button class="mini-btn danger" type="button" data-manual-remove="${index}">Quitar</button></div><div class="training-manual-set-editor"><b>Detalle por serie</b>${item.sets.map((set,setIndex)=>`<div class="training-manual-set-row"><span>Serie ${setIndex+1}</span><label>Reps<input type="number" min="1" max="1000" step="1" value="${set.reps}" data-manual-set="${index}" data-manual-field="reps" data-manual-index="${setIndex}"></label><label>Kg<input type="number" min="0" max="1000" step="0.5" value="${set.load??""}" placeholder="—" data-manual-set="${index}" data-manual-field="load" data-manual-index="${setIndex}"></label><label>RIR<input type="number" min="0" max="10" step="1" value="${set.rir??""}" placeholder="—" data-manual-set="${index}" data-manual-field="rir" data-manual-index="${setIndex}"></label></div>`).join("")}</div></article>`).join(""):'<div class="empty-inline">Aún no agregas ejercicios.</div>';
 };
 search.addEventListener("input",renderResults);
 results.addEventListener("click",event=>{
  const button=event.target.closest("[data-manual-exercise]");if(!button)return;
  selected=EXERCISE_CATALOG.find(item=>item.id===button.dataset.manualExercise)||null;
  search.value=selected?.name||"";results.hidden=true;renderSelected();
 });
 equipment.addEventListener("change",()=>{if(selected&&!exerciseFitsEquipment(selected,EQUIPMENT_PRESETS[equipment.value]?.equipment||[])){selected=null;renderSelected();}renderResults();});
 $("#manualAddExercise").addEventListener("click",()=>{
  if(!selected){status.textContent="Primero selecciona un ejercicio del catálogo.";return;}
  const sets=Number($("#manualSets").value),reps=Number($("#manualReps").value),loadRaw=$("#manualLoad").value,load=loadRaw===""?null:Number(loadRaw),rirRaw=$("#manualRir").value,rir=rirRaw===""?null:Number(rirRaw),rest=Number($("#manualRest").value);
  if(!Number.isInteger(sets)||sets<1||sets>30||!Number.isInteger(reps)||reps<1||reps>1000||(load!==null&&(!Number.isFinite(load)||load<0||load>1000))||!Number.isInteger(rest)||rest<0||rest>900){status.textContent="Revisa series, repeticiones, peso y descanso.";return;}
  draft.push({exerciseId:selected.id,name:selected.name,pattern:selected.pattern,primaryMuscles:[...selected.primaryMuscles],secondaryMuscles:[...selected.secondaryMuscles],equipment:[...selected.equipment],restSeconds:rest,sets:Array.from({length:sets},()=>({load,reps,rir}))});
  renderDraft();status.textContent=selected.name+" añadido.";selected=null;search.value="";renderSelected();results.hidden=true;
 });
 draftHost.addEventListener("change",event=>{
  const input=event.target.closest("[data-manual-set][data-manual-field][data-manual-index]");
  if(!input)return;
  const item=draft[Number(input.dataset.manualSet)],set=item?.sets?.[Number(input.dataset.manualIndex)],field=input.dataset.manualField;
  if(!set||!["reps","load","rir"].includes(field))return;
  const {valid,value}=validateManualSetValue(field,input.value);
  if(!valid){status.textContent=field==="reps"?"Las repeticiones deben ser un entero entre 1 y 1000.":field==="rir"?"El RIR debe estar entre 0 y 10.":"La carga debe estar entre 0 y 1000 kg.";input.value=set[field]??"";return;}
  set[field]=value;
  status.textContent="Serie "+(Number(input.dataset.manualIndex)+1)+" actualizada.";
 });
 draftHost.addEventListener("click",event=>{const button=event.target.closest("[data-manual-remove]");if(!button)return;draft.splice(Number(button.dataset.manualRemove),1);renderDraft();});
 $("#manualTimerStart").addEventListener("click",()=>{
  stopTimer();remaining=Math.max(0,Math.min(900,Math.round(Number($("#manualRest").value)||0)));renderTimer();
  if(!remaining){$("#manualTimerLabel").textContent="Sin descanso configurado";return;}
  $("#manualTimerLabel").textContent="Descanso en curso";
  timerId=setInterval(()=>{remaining=Math.max(0,remaining-1);renderTimer();if(!remaining){stopTimer();$("#manualTimerLabel").textContent="Descanso terminado";try{navigator.vibrate?.([150,80,150]);}catch{}}},1000);
 });
 $("#manualTimerReset").addEventListener("click",()=>{stopTimer();remaining=Math.max(0,Math.round(Number($("#manualRest").value)||0));$("#manualTimerLabel").textContent="Temporizador de descanso";renderTimer();});
 const saveButton=$("#manualSaveSession");
 let saving=false;
 saveButton.addEventListener("click",async()=>{
  if(saving)return;
  if(!draft.length){status.textContent="Añade al menos un ejercicio.";return;}
  if(!isCurrentProfile()){status.textContent="El perfil activo cambió. Vuelve a abrir Ejercicio.";return;}
  saving=true;saveButton.disabled=true;saveButton.setAttribute("aria-busy","true");
  try{
   await saveSession({focus:focus.value,equipmentPreset:equipment.value,exerciseSets:draft.map(item=>({...item,sets:item.sets.map(set=>({...set}))}))});
   draft=[];renderDraft();status.textContent="Rutina guardada en el historial del perfil activo.";toast("Entrenamiento guardado.");
  }catch(error){status.textContent=error?.message||"No se pudo guardar la rutina.";}
  finally{saving=false;saveButton.disabled=false;saveButton.removeAttribute("aria-busy");}
 });
 renderSelected();renderTimer();renderDraft();
 return ()=>stopTimer();
}
