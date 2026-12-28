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
 ...[["My profile & assessment","Mi perfil y evaluación"],["My profile","Mi perfil"],["Food database","Base de alimentos"],["Recipes & menus","Recetas y menús"],["Exercise & routines","Ejercicio y rutinas"],["Sleep & recovery","Sueño y recuperación"],["Habits & wellbeing","Hábitos y bienestar"],["Digestive health","Salud digestiva"],["Supplements","Suplementos"],["Medications","Medicamentos"],["Laboratory tests","Laboratorios"],["Cardiovascular health","Salud cardiovascular"],["Emotional wellbeing","Bienestar emocional"],["Sports performance","Rendimiento deportivo"],["Injuries & mobility","Lesiones y movilidad"],["Alcohol & substances","Alcohol y sustancias"],["Shopping & inventory","Compras e inventario"],["Wellbeing budget","Presupuesto bienestar"],["Family group","Grupo familiar"],["Professionals","Profesionales"],["Devices","Dispositivos"],["Scientific library","Biblioteca científica"],["Privacy & security","Privacidad y seguridad"],["Weekly planner","Planificador semanal"],["Routine library","Biblioteca de rutinas"],["Goals & targets","Objetivos y metas"],["Recovery & fatigue","Recuperación y fatiga"],["Shopping list","Lista de compras"],["Personal budget","Presupuesto personal"],["Wellbeing agenda","Agenda de bienestar"],["Daily check-in","Revisión diaria"],["Fito journal","Bitácora de Fito"],["Scientific sources","Fuentes científicas"],["Pantry inventory","Inventario de despensa"],["Nutrition and meals","Nutrición y comidas"],["Profile and assessment","Perfil y evaluación"],["Current weight","Peso actual"],["Target weight","Peso objetivo"],["Height","Estatura"],["Age","Edad"],["Main goal","Objetivo principal"],["Biological sex (optional)","Sexo biológico (opcional)"],["Activity level","Nivel de actividad"],["Save changes","Guardar cambios"],["Add record","Agregar registro"],["No records yet","Aún no hay registros"],["Something went wrong","Ocurrió un error"],["Try again","Intentar de nuevo"],["Are you sure?","¿Estás seguro?"],["Confirm","Confirmar"],["Delete","Eliminar"],["Yes","Sí"],["No","No"],["Today","Hoy"],["Yesterday","Ayer"],["This week","Esta semana"],["This month","Este mes"],["Water","Agua"],["Protein","Proteína"],["Calories","Calorías"],["Carbohydrates","Carbohidratos"],["Fat","Grasas"],["Fiber","Fibra"],["Weight","Peso"],["Training","Entrenamiento"],["Duration","Duración"],["Intensity","Intensidad"],["Rest","Descanso"],["Notes","Notas"],["Description","Descripción"],["Required field","Campo obligatorio"],["Invalid value","Valor no válido"],["Please wait…","Espera…"],["Connection failed","No se pudo conectar"],["Saved locally","Guardado localmente"],["Changes saved","Cambios guardados"],["No results found","No se encontraron resultados"],["Search","Buscar"],["Filter","Filtrar"],["Clear","Limpiar"],["Apply","Aplicar"]]

 // Navegación y textos de la portada.
 ...[["Hoy","Today"],["Comida","Food"],["Actividad","Activity"],["Salud","Health"],["Más","More"],["Ejercicio","Exercise"],["Sueño","Sleep"],["Hábitos","Habits"],["Familia","Family"],["Perfil y evaluación","Profile & assessment"],["Registro nutricional","Nutrition log"],["Menú semanal","Weekly menu"],["Inventario de despensa","Pantry inventory"],["Presupuesto","Budget"],["Cardiovascular","Cardiovascular"],["Revisión diaria","Daily review"],["Mi evolución","My progress"],["Biblioteca de rutinas","Routine library"],["Reportes","Reports"],["Ajustes","Settings"],["Fuentes científicas","Scientific sources"],["Bitácora de Fito","Fito journal"],["Archivo y módulos secundarios","Archive and secondary modules"],["Compras (archivo)","Shopping (archive)"],["Biblioteca científica (archivo)","Scientific library (archive)"],["Presupuesto bienestar (archivo)","Wellbeing budget (archive)"],["Saltar al contenido","Skip to content"],["Navegación principal","Main navigation"],["Buscar módulo…","Search modules…"],["Buscar módulo","Search module"],["Cerrar menú","Close menu"],["Abrir menú","Open menu"],["Abrir más opciones","Open more options"],["Datos en este dispositivo","Data on this device"],["Tu espacio personal","Your personal space"],["Conócete, cuídate y evoluciona","Know yourself, care for yourself, and grow"],["Tu bienestar,","Your wellbeing,"],["a tu ritmo.","at your own pace."],["Panel personal","Personal dashboard"],["Tu día en equilibrio","Your balanced day"],["Siguiente acción","Next action"],["¿Qué puedes hacer ahora?","What can you do now?"],["Preparando tu siguiente paso…","Preparing your next step…"],["Los datos faltantes no se estiman automáticamente.","Missing data is not estimated automatically."],["Tu siguiente comida","Your next meal"],["Ideas ajustadas a lo que ya registraste hoy y a tu despensa.","Ideas tailored to what you logged today and your pantry."],["Centro de control","Control center"],["Objetivos, actividad y recuperación de hoy en una sola vista.","Today's goals, activity, and recovery in one view."],["Calorías restantes","Calories remaining"],["Proteína restante","Protein remaining"],["Meta pendiente de confirmar","Goal pending confirmation"],["Sin referencia personal","No personal reference"],["Sin registro reciente","No recent record"],["Actividad registrada hoy","Activity logged today"],["Alimentación registrada hoy","Food logged today"],["Calorías registradas","Calories logged"],["Proteína registrada","Protein logged"],["Sin datos completos","Incomplete data"],["Mis enfoques","My focus areas"],["Elige los indicadores que quieres tener siempre a la vista.","Choose the indicators you want to keep in view."],["Editar","Edit"],["Guardar enfoques","Save focus areas"],["Tus hábitos y suplementos","Your habits and supplements"],["Constancia diaria","Daily consistency"],["Tu constancia aparecerá aquí.","Your consistency will appear here."],["Mi evolución →","My progress →"],["Reportes e historial →","Reports and history →"],["NIÚMI es una herramienta de acompañamiento y organización del bienestar. No diagnostica ni sustituye la valoración o el tratamiento de profesionales de la salud.","NIÚMI is a tool for supporting and organizing wellbeing. It does not diagnose or replace assessment or treatment by health professionals."],["Cuenta personal","Personal account"],["Sincroniza tus dispositivos","Sync your devices"],["Tus datos actuales permanecen en este dispositivo hasta iniciar sesión.","Your current data stays on this device until you sign in."],["Los cambios se guardan primero en este dispositivo.","Changes are saved on this device first."],["Sincronizar ahora","Sync now"],["Iniciar sesión","Sign in"],["Crear cuenta (con invitación)","Create account (invitation required)"],["Código de invitación (64 caracteres)","Invitation code (64 characters)"],["Pega aquí el código recibido","Paste the code you received here"],["Aceptar invitación","Accept invitation"],["Ya verifiqué mi correo","I've verified my email"],["Olvidé mi contraseña","I forgot my password"],["Cerrar sesión","Sign out"],["Correo electrónico","Email address"],["Contraseña","Password"],["Versión 3.3 · evolución integral","Version 3.3 · integrated wellbeing"],["Nutrición · entrenamiento · planificación · seguimiento","Nutrition · training · planning · tracking"],["TU ESPACIO PERSONAL ·","YOUR PERSONAL SPACE ·"],["CONÓCETE","KNOW YOURSELF"],["CUÍDATE","CARE FOR YOURSELF"],["EVOLUCIONA","GROW"],["PANEL PERSONAL","PERSONAL DASHBOARD"],["1 · SIGUIENTE ACCIÓN","1 · NEXT ACTION"],["2 · HOY","2 · TODAY"],["3 · CONSTANCIA DIARIA","3 · DAILY CONSISTENCY"],["Preparando sugerencias con tus registros…","Preparing suggestions from your records…"],["Selecciona tus indicadores principales. Los datos no disponibles seguirán apareciendo como pendientes.","Choose your main indicators. Unavailable data will continue to appear as pending."],["Archivo y módulos secundarios","Archive and secondary modules"],["La evaluación no sustituye una valoración profesional.","The assessment does not replace a professional evaluation."]]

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
  // Traducir cada vista nueva explícitamente, sin observar cada mutación del DOM.
  window.addEventListener("niumi:rendered",()=>translateTree(document.body,currentLanguage));
  window.addEventListener("niumi:languagechange",()=>translateTree(document.body,currentLanguage));
  return {getLanguage:()=>currentLanguage,setLanguage:applyLanguage,refresh:()=>translateTree(document.body,currentLanguage)};
}
