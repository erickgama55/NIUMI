const STORAGE_KEY="niumi-ui-language";
const DEFAULT_LANGUAGE="es-MX";
const SUPPORTED_LANGUAGES=new Set(["es-MX","en-US"]);
const pairs=[
 ["XP HISTORY","HISTORIAL DE XP"],["ACHIEVEMENTS","LOGROS"],["Logros desbloqueables","Unlockable achievements"],
 ["Últimos movimientos","Recent activity"],["Rookie","Principiante"],["Actualizado:","Updated:"],
 ["Última actualización de puntuación","Last score update"],["Buscar módulo","Search modules"],
 ["Cerrar menú","Close menu"],["Abrir menú","Open menu"],["Cuenta","Account"],["Inicio","Home"],
 ["Ajustes","Settings"],["Mi evolución","My progress"],["Ejercicio y rutinas","Exercise & routines"],
 ["Nutrición y comidas","Nutrition & meals"],["Hidratación","Hydration"],["Sueño y recuperación","Sleep & recovery"],
 ["Preferencias de experiencia","Experience preferences"],["Modo de uso","Experience mode"],
 ["Sencillo","Simple"],["Avanzado","Advanced"],["Guardar modo","Save mode"],
 ["Preferencias y mantenimiento","Preferences & maintenance"],["Exportar respaldo JSON","Export JSON backup"],
 ["Restaurar respaldo JSON","Restore JSON backup"],["Borrar todos los registros locales","Delete all local records"],
 ["Guardar","Save"],["Cancelar","Cancel"],["Cerrar","Close"],["Editar","Edit"],["Buscar","Search"],
 ["Fecha","Date"],["Nombre","Name"],["Sin datos","No data"],["Sin fecha","No date"]
];
const esToEn=new Map(pairs.map(([es,en])=>[es,en]));
const enToEs=new Map(pairs.map(([es,en])=>[en,es]));
let currentLanguage=DEFAULT_LANGUAGE;
let observer=null;
let scheduled=false;
function safeStorageRead(){
  try{return localStorage.getItem(STORAGE_KEY)}catch{return null}
}
function safeStorageWrite(value){
  try{localStorage.setItem(STORAGE_KEY,value)}catch{}
}
function translateText(value,language){
 const map=language==="en-US"?esToEn:enToEs;
 const trimmed=value.trim();
 if(!trimmed)return value;
 const translated=map.get(trimmed);
 return translated===undefined?value:value.replace(trimmed,translated);
}
function translateTree(root=document.body,language=currentLanguage){
  if(!root)return;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  const nodes=[];
  while(walker.nextNode())nodes.push(walker.currentNode);
  for(const node of nodes){
    const parent=node.parentElement;
    if(!parent||parent.closest("script,style,textarea,input,[contenteditable=true]"))continue;
    const nextValue=translateText(node.nodeValue,language);
    if(nextValue!==node.nodeValue)node.nodeValue=nextValue;
  }
  root.querySelectorAll("[placeholder],[title],[aria-label]").forEach(element=>{
    for(const attribute of ["placeholder","title","aria-label"]){
      if(element.hasAttribute(attribute)){
        const currentValue=element.getAttribute(attribute);
        const nextValue=translateText(currentValue,language);
        if(nextValue!==currentValue)element.setAttribute(attribute,nextValue);
      }
    }
  });
}
function applyLanguage(language){
  currentLanguage=SUPPORTED_LANGUAGES.has(language)?language:DEFAULT_LANGUAGE;
  document.documentElement.lang=currentLanguage;
  document.documentElement.dataset.language=currentLanguage;
  safeStorageWrite(currentLanguage);
  const button=document.getElementById("languageToggle");
  if(button){
    button.textContent=currentLanguage==="es-MX"?"EN":"ES";
    button.setAttribute("aria-label",currentLanguage==="es-MX"?"Switch to American English":"Cambiar a español");
    button.setAttribute("title",currentLanguage==="es-MX"?"Switch to American English":"Cambiar a español");
    button.setAttribute("aria-pressed",String(currentLanguage==="en-US"));
  }
  translateTree(document.body,currentLanguage);
  window.dispatchEvent(new CustomEvent("niumi:languagechange",{detail:{language:currentLanguage}}));
}
export function initNiumiLanguage(){
  const saved=safeStorageRead();
  currentLanguage=SUPPORTED_LANGUAGES.has(saved)?saved:DEFAULT_LANGUAGE;
  const topActions=document.querySelector(".top-actions");
  if(topActions&&!document.getElementById("languageToggle")){
    const button=document.createElement("button");
    button.type="button";
    button.id="languageToggle";
    button.className="language-toggle";
    button.addEventListener("click",()=>applyLanguage(currentLanguage==="es-MX"?"en-US":"es-MX"));
    const theme=document.getElementById("themeToggle");
    if(theme?.parentElement===topActions)topActions.insertBefore(button,theme.nextSibling);
    else topActions.prepend(button);
  }
  applyLanguage(currentLanguage);
  if(observer)observer.disconnect();
  observer=new MutationObserver(()=>{
    if(scheduled)return;
    scheduled=true;
    queueMicrotask(()=>{
      scheduled=false;
      translateTree(document.body,currentLanguage);
    });
  });
  observer.observe(document.body,{childList:true,subtree:true,characterData:true});
  return {getLanguage:()=>currentLanguage,setLanguage:applyLanguage};
}
