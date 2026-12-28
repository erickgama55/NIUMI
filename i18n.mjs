const STORAGE_KEY="niumi-ui-language";
const DEFAULT_LANGUAGE="es-MX";
const SUPPORTED_LANGUAGES=new Set(["es-MX","en-US"]);
const pairs=[
 // Todas las entradas usan una sola convención: inglés, español.
 ["XP HISTORY","HISTORIAL DE XP"],["ACHIEVEMENTS","LOGROS"],["Unlockable achievements","Logros desbloqueables"],
 ["Recent activity","Últimos movimientos"],["Rookie","Principiante"],["Updated:","Actualizado:"],
 ["Last score update","Última actualización de puntuación"],["Search modules","Buscar módulo"],
 ["Close menu","Cerrar menú"],["Open menu","Abrir menú"],["Account","Cuenta"],["Home","Inicio"],
 ["Settings","Ajustes"],["My progress","Mi evolución"],["Exercise & routines","Ejercicio y rutinas"],
 ["Nutrition & meals","Nutrición y comidas"],["Hydration","Hidratación"],["Sleep & recovery","Sueño y recuperación"],
 ["Experience preferences","Preferencias de experiencia"],["Experience mode","Modo de uso"],
 ["Simple","Sencillo"],["Advanced","Avanzado"],["Save mode","Guardar modo"],
 ["Preferences & maintenance","Preferencias y mantenimiento"],["Export JSON backup","Exportar respaldo JSON"],
 ["Restore JSON backup","Restaurar respaldo JSON"],["Delete all local records","Borrar todos los registros locales"],
 ["Save","Guardar"],["Cancel","Cancelar"],["Close","Cerrar"],["Edit","Editar"],["Search","Buscar"],
 ["Date","Fecha"],["Name","Nombre"],["No data","Sin datos"],["No date","Sin fecha"],
 // Navegación, panel principal y RANK. Los nombres propios se conservan.
 ["Home","Inicio"],["My progress","Mi evolución"],["Daily review","Revisión diaria"],
 ["Season","Temporada"],["7 days remaining","7 días restantes"],["Unlocked","Desbloqueados"],
 ["Unlockable achievements","Logros por desbloquear"],["Achievements","Logros"],
 ["Recent activity","Actividad reciente"],["Weekly progress","Progreso semanal"],
 ["Your progress","Tu progreso"],["Your achievements","Tus logros"],
 ["Activity","Actividad"],["Nutrition","Nutrición"],["Health","Salud"],
 ["Food","Comida"],["Exercise","Ejercicio"],["Hydration","Hidratación"],
 ["Sleep","Sueño"],["Recovery","Recuperación"],["Routines","Rutinas"],
 ["Routine library","Biblioteca de rutinas"],["Nutrition log","Registro nutricional"],
 ["Recipes and menus","Recetas y menús"],["Weekly menu","Menú semanal"],
 ["Pantry inventory","Inventario de despensa"],["Budget","Presupuesto"],
 ["Daily review","Revisión diaria"],["Reports","Reportes"],["History","Historial"],
 ["Dashboard","Panel principal"],["Overview","Resumen"],["Progress","Progreso"],
 ["Today","Hoy"],["Meals","Comidas"],["Records","Registros"],
 ["No records yet","Aún no hay registros"],["No data available","No hay datos disponibles"],
 ["Remaining","Restantes"],["Completed","Completado"],["In progress","En curso"],
 ["Locked","Bloqueado"],["Level","Nivel"],["Points","Puntos"],
 ["Experience points","Puntos de experiencia"],["Current streak","Racha actual"],
 ["Days","Días"],["Day","Día"],["Week","Semana"],["Month","Mes"],
 ["Last 7 days","Últimos 7 días"],["Last 30 days","Últimos 30 días"],
 ["View all","Ver todo"],["See more","Ver más"],["Show more","Mostrar más"],
 ["Show less","Mostrar menos"],["Open","Abrir"],["Close","Cerrar"],
 ["Back","Volver"],["Next","Siguiente"],["Previous","Anterior"],
 ["Continue","Continuar"],["Start","Comenzar"],["Finish","Finalizar"],
 ["Done","Listo"],["Save changes","Guardar cambios"],["Delete","Eliminar"],
 ["Remove","Quitar"],["Add","Agregar"],["Add new","Agregar nuevo"],
 ["Edit","Editar"],["Search","Buscar"],["Search…","Buscar…"],
 ["Search...","Buscar..."],["Filter","Filtrar"],["Sort by","Ordenar por"],
 ["Select","Seleccionar"],["Select all","Seleccionar todo"],
 ["Cancel","Cancelar"],["Confirm","Confirmar"],["Settings","Ajustes"],
 ["Account","Cuenta"],["Profile","Perfil"],["Preferences","Preferencias"],
 ["Help","Ayuda"],["Notifications","Notificaciones"],
 ["Loading…","Cargando…"],["Loading...","Cargando..."],
 ["Updated","Actualizado"],["Last updated","Última actualización"],
 ["View details","Ver detalles"],["Learn more","Más información"],
 ["See details","Ver detalles"],["Back to home","Volver al inicio"],
 ["Welcome","Bienvenido"],["Welcome back","Qué bueno verte de nuevo"],
 ["Your activity","Tu actividad"],["Your health","Tu salud"],
 ["Your nutrition","Tu nutrición"],["Your routines","Tus rutinas"],
 ["Main menu","Menú principal"],["More","Más"],["Menu","Menú"],
 ["Quick actions","Acciones rápidas"],["Quick access","Acceso rápido"],
 ["Personal information","Información personal"],["Personal data","Datos personales"],
 ["Weekly summary","Resumen semanal"],["Daily summary","Resumen diario"],
 ["Total","Total"],["Average","Promedio"],["Target","Objetivo"],
 ["Goal","Meta"],["Goals","Metas"],["Status","Estado"],
 ["Name","Nombre"],["Date","Fecha"],["Time","Hora"],
 ["Notes","Notas"],["Description","Descripción"],["Details","Detalles"]
 ,
 ...[["My profile & assessment","Mi perfil y evaluación"],["My profile","Mi perfil"],["Food database","Base de alimentos"],["Recipes & menus","Recetas y menús"],["Exercise & routines","Ejercicio y rutinas"],["Sleep & recovery","Sueño y recuperación"],["Habits & wellbeing","Hábitos y bienestar"],["Digestive health","Salud digestiva"],["Supplements","Suplementos"],["Medications","Medicamentos"],["Laboratory tests","Laboratorios"],["Cardiovascular health","Salud cardiovascular"],["Emotional wellbeing","Bienestar emocional"],["Sports performance","Rendimiento deportivo"],["Injuries & mobility","Lesiones y movilidad"],["Alcohol & substances","Alcohol y sustancias"],["Shopping & inventory","Compras e inventario"],["Wellbeing budget","Presupuesto bienestar"],["Family group","Grupo familiar"],["Professionals","Profesionales"],["Devices","Dispositivos"],["Scientific library","Biblioteca científica"],["Privacy & security","Privacidad y seguridad"],["Weekly planner","Planificador semanal"],["Routine library","Biblioteca de rutinas"],["Goals & targets","Objetivos y metas"],["Recovery & fatigue","Recuperación y fatiga"],["Shopping list","Lista de compras"],["Personal budget","Presupuesto personal"],["Wellbeing agenda","Agenda de bienestar"],["Daily check-in","Revisión diaria"],["Fito journal","Bitácora de Fito"],["Scientific sources","Fuentes científicas"],["Pantry inventory","Inventario de despensa"],["Nutrition and meals","Nutrición y comidas"],["Profile and assessment","Perfil y evaluación"],["Current weight","Peso actual"],["Target weight","Peso objetivo"],["Height","Estatura"],["Age","Edad"],["Main goal","Objetivo principal"],["Biological sex (optional)","Sexo biológico (opcional)"],["Activity level","Nivel de actividad"],["Save changes","Guardar cambios"],["Add record","Agregar registro"],["No records yet","Aún no hay registros"],["Something went wrong","Ocurrió un error"],["Try again","Intentar de nuevo"],["Are you sure?","¿Estás seguro?"],["Confirm","Confirmar"],["Delete","Eliminar"],["Yes","Sí"],["No","No"],["Today","Hoy"],["Yesterday","Ayer"],["This week","Esta semana"],["This month","Este mes"],["Water","Agua"],["Protein","Proteína"],["Calories","Calorías"],["Carbohydrates","Carbohidratos"],["Fat","Grasas"],["Fiber","Fibra"],["Weight","Peso"],["Training","Entrenamiento"],["Duration","Duración"],["Intensity","Intensidad"],["Rest","Descanso"],["Notes","Notas"],["Description","Descripción"],["Required field","Campo obligatorio"],["Invalid value","Valor no válido"],["Please wait…","Espera…"],["Connection failed","No se pudo conectar"],["Saved locally","Guardado localmente"],["Changes saved","Cambios guardados"],["No results found","No se encontraron resultados"],["Search","Buscar"],["Filter","Filtrar"],["Clear","Limpiar"],["Apply","Aplicar"]],

 // Navegación y textos de la portada.
 ...[["Today","Hoy"],["Food","Comida"],["Activity","Actividad"],["Health","Salud"],["More","Más"],["Exercise","Ejercicio"],["Sleep","Sueño"],["Habits","Hábitos"],["Family","Familia"],["Profile & assessment","Perfil y evaluación"],["Nutrition log","Registro nutricional"],["Weekly menu","Menú semanal"],["Pantry inventory","Inventario de despensa"],["Budget","Presupuesto"],["Cardiovascular","Cardiovascular"],["Daily review","Revisión diaria"],["My progress","Mi evolución"],["Routine library","Biblioteca de rutinas"],["Reports","Reportes"],["Settings","Ajustes"],["Scientific sources","Fuentes científicas"],["Fito journal","Bitácora de Fito"],["Archive and secondary modules","Archivo y módulos secundarios"],["Shopping (archive)","Compras (archivo)"],["Scientific library (archive)","Biblioteca científica (archivo)"],["Wellbeing budget (archive)","Presupuesto bienestar (archivo)"],["Skip to content","Saltar al contenido"],["Main navigation","Navegación principal"],["Search modules…","Buscar módulo…"],["Search module","Buscar módulo"],["Close menu","Cerrar menú"],["Open menu","Abrir menú"],["Open more options","Abrir más opciones"],["Data on this device","Datos en este dispositivo"],["Your personal space","Tu espacio personal"],["Know yourself, care for yourself, and grow","Conócete, cuídate y evoluciona"],["Your wellbeing,","Tu bienestar,"],["at your own pace.","a tu ritmo."],["Personal dashboard","Panel personal"],["Your balanced day","Tu día en equilibrio"],["Next action","Siguiente acción"],["What can you do now?","¿Qué puedes hacer ahora?"],["Preparing your next step…","Preparando tu siguiente paso…"],["Missing data is not estimated automatically.","Los datos faltantes no se estiman automáticamente."],["Your next meal","Tu siguiente comida"],["Ideas tailored to what you logged today and your pantry.","Ideas ajustadas a lo que ya registraste hoy y a tu despensa."],["Control center","Centro de control"],["Today's goals, activity, and recovery in one view.","Objetivos, actividad y recuperación de hoy en una sola vista."],["Calories remaining","Calorías restantes"],["Protein remaining","Proteína restante"],["Goal pending confirmation","Meta pendiente de confirmar"],["No personal reference","Sin referencia personal"],["No recent record","Sin registro reciente"],["Activity logged today","Actividad registrada hoy"],["Food logged today","Alimentación registrada hoy"],["Calories logged","Calorías registradas"],["Protein logged","Proteína registrada"],["Incomplete data","Sin datos completos"],["My focus areas","Mis enfoques"],["Choose the indicators you want to keep in view.","Elige los indicadores que quieres tener siempre a la vista."],["Edit","Editar"],["Save focus areas","Guardar enfoques"],["Your habits and supplements","Tus hábitos y suplementos"],["Daily consistency","Constancia diaria"],["Your consistency will appear here.","Tu constancia aparecerá aquí."],["My progress →","Mi evolución →"],["Reports and history →","Reportes e historial →"],["NIÚMI is a tool for supporting and organizing wellbeing. It does not diagnose or replace assessment or treatment by health professionals.","NIÚMI es una herramienta de acompañamiento y organización del bienestar. No diagnostica ni sustituye la valoración o el tratamiento de profesionales de la salud."],["Personal account","Cuenta personal"],["Sync your devices","Sincroniza tus dispositivos"],["Your current data stays on this device until you sign in.","Tus datos actuales permanecen en este dispositivo hasta iniciar sesión."],["Changes are saved on this device first.","Los cambios se guardan primero en este dispositivo."],["Sync now","Sincronizar ahora"],["Sign in","Iniciar sesión"],["Create account (invitation required)","Crear cuenta (con invitación)"],["Invitation code (64 characters)","Código de invitación (64 caracteres)"],["Paste the code you received here","Pega aquí el código recibido"],["Accept invitation","Aceptar invitación"],["I've verified my email","Ya verifiqué mi correo"],["I forgot my password","Olvidé mi contraseña"],["Sign out","Cerrar sesión"],["Email address","Correo electrónico"],["Password","Contraseña"],["Version 3.3 · integrated wellbeing","Versión 3.3 · evolución integral"],["Nutrition · training · planning · tracking","Nutrición · entrenamiento · planificación · seguimiento"],["YOUR PERSONAL SPACE ·","TU ESPACIO PERSONAL ·"],["KNOW YOURSELF","CONÓCETE"],["CARE FOR YOURSELF","CUÍDATE"],["GROW","EVOLUCIONA"],["PERSONAL DASHBOARD","PANEL PERSONAL"],["1 · NEXT ACTION","1 · SIGUIENTE ACCIÓN"],["2 · TODAY","2 · HOY"],["3 · DAILY CONSISTENCY","3 · CONSTANCIA DIARIA"],["Preparing suggestions from your records…","Preparando sugerencias con tus registros…"],["Choose your main indicators. Unavailable data will continue to appear as pending.","Selecciona tus indicadores principales. Los datos no disponibles seguirán apareciendo como pendientes."],["Archive and secondary modules","Archivo y módulos secundarios"],["The assessment does not replace a professional evaluation.","La evaluación no sustituye una valoración profesional."]]

];
const esToEn=new Map(pairs.map(([en,es])=>[es,en]));
const enToEs=new Map(pairs.map(([en,es])=>[en,es]));
let currentLanguage=DEFAULT_LANGUAGE;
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
  // Las vistas asíncronas actualizan regiones concretas después del render inicial.
  // Observar solo el contenedor de contenido y traducir nodos añadidos evita un observer global.
  const contentRoot=document.getElementById("content");
  if(contentRoot&&!contentRoot.dataset.languageObserver){
    const observer=new MutationObserver(records=>{
      for(const record of records){
        for(const node of record.addedNodes){
          if(node.nodeType===Node.ELEMENT_NODE||node.nodeType===Node.TEXT_NODE)translateTree(node,currentLanguage);
        }
      }
    });
    observer.observe(contentRoot,{childList:true,subtree:true});
    contentRoot.dataset.languageObserver="active";
  }
  window.addEventListener("niumi:rendered",()=>translateTree(document.body,currentLanguage));
  window.addEventListener("niumi:languagechange",()=>translateTree(document.body,currentLanguage));
  return {getLanguage:()=>currentLanguage,setLanguage:applyLanguage,refresh:()=>translateTree(document.body,currentLanguage)};
}
