import fs from 'node:fs';
import assert from 'node:assert/strict';
const app=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../ui-polish.css',import.meta.url),'utf8');
// Ningún módulo visible huérfano: todo label tiene ruta en un hub (incl.
// archivo secundario), salvo los ocultos de la navegación por decisión
// 2026-12-23 y 2026-12-30, que conservan pantalla, código y datos sin exponerse.
const HIDDEN_MODULES=['profesionales','recuperacion','deportivo','lesiones','agenda','objetivos','alimentos','listaCompras','habitos','digestiva','cardiovascular','medicamentos','laboratorios','inventario','presupuesto'];
const labels=[...app.match(/const labels=\{([\s\S]*?)\};/)[1].matchAll(/(\w+):"/g)].map(m=>m[1]);
const nav=[...html.matchAll(/<button class="nav-item" data-page="([^"]+)"/g)].map(m=>m[1]);
assert.deepEqual([...new Set(nav)].sort(),labels.filter(page=>!HIDDEN_MODULES.includes(page)).sort(),'cada módulo visible debe seguir alcanzable vía hub o buscador');
for(const page of HIDDEN_MODULES){
  assert.ok(!nav.includes(page),page+' oculto de hubs y buscador');
  assert.ok(!html.includes('data-open="'+page+'"'),page+' sin enlaces visibles desde Inicio');
  assert.ok(labels.includes(page),page+' conserva su etiqueta/pantalla');
  assert.ok(app.includes(page+':{icon:'),page+' conserva su configuración y formulario');
}
assert.match(app,/const HIDDEN_MODULES=\["profesionales","recuperacion","deportivo","lesiones","agenda","objetivos","alimentos","listaCompras","habitos","digestiva","cardiovascular","medicamentos","laboratorios","inventario","presupuesto"\]/);
assert.ok(!app.includes(':"recuperacion"'),'ningún destino visible apunta a Recuperación oculta');
const dailyReview=fs.readFileSync(new URL('../daily-review.mjs',import.meta.url),'utf8');
const homeExperience=fs.readFileSync(new URL('../home-experience.mjs',import.meta.url),'utf8');
assert.ok(!dailyReview.includes('page:"recuperacion"'),'revisión diaria enlaza a Sueño, no a Recuperación oculta');
assert.ok(!homeExperience.includes('page:"recuperacion"'),'enfoque Recuperación enlaza a Ejercicio');
// Señal absorbida: molestia reciente avisa en la sesión de Entrenamiento
assert.match(app,/trainingInjuryNotice/);
assert.match(app,/r\.kind==="lesiones"/);
const duplicateDestinations=nav.filter((page,index)=>nav.indexOf(page)!==index);
assert.ok(duplicateDestinations.every(page=>page==="ejercicio"),'los accesos directos del hub Entrenar pueden repetir ejercicio; ningún otro destino se duplica');
assert.equal(new Set(nav).size,labels.filter(page=>!HIDDEN_MODULES.includes(page)).length,'todos los módulos visibles conservan al menos una ruta');
// Cinco hubs
assert.deepEqual([...html.matchAll(/data-hub="([^"]+)"/g)].map(m=>m[1]),['hoy','comida','entrenar','salud','mas']);
// Secundarios fuera de la navegación principal pero alcanzables
for(const page of ['compras','ciencia','finanzas'])assert.match(html,new RegExp('nav-secondary[\\s\\S]*data-page="'+page+'"'),page+' debe vivir en archivo secundario');
// Buscador de módulos con estado accesible y Escape
assert.match(html,/id="moduleSearch" type="search"/);
assert.match(html,/id="moduleSearchStatus" role="status"/);
assert.match(app,/function bindModuleSearch\(\)/);
assert.match(app,/normalize\("NFD"\)/,'la búsqueda ignora acentos');
assert.match(app,/event\.key==="Escape"/);
// Hub activo se abre y se marca; barra móvil = hubs
assert.match(app,/hub\.classList\.toggle\("has-active",on\);const compactMobile=window\.matchMedia\("\(max-width:700px\)"\)\.matches&&document\.body\.classList\.contains\("sidebar-collapsed"\);if\(compactMobile\)hub\.open=false;else if\(on\)hub\.open=true/);
const mobileBar=html.slice(html.indexOf('<nav class="mobile-bar"'),html.indexOf("</nav>",html.indexOf('<nav class="mobile-bar"')));
assert.deepEqual([...mobileBar.matchAll(/data-page="([^"]+)"/g)].map(m=>m[1]),["inicio","nutricion","ejercicio","hidratacion"],"la barra inferior conserva Hoy, Comida, Entrenar y Salud");
assert.doesNotMatch(mobileBar, /id="mobileMenu"|>Más<|Abrir más opciones/, "solo se elimina el botón Más de la barra inferior");
assert.doesNotMatch(app, /mobileMenu/, "la navegación ya no conserva el botón Más");
assert.match(app, /\$\("#menuToggle"\)\?\.addEventListener\("click"/, "el menú principal conserva su único disparador");
// Inicio: exactamente 3 bloques, sin duplicados retirados
assert.deepEqual([...html.matchAll(/data-home-block="([^"]+)"/g)].map(m=>m[1]),['siguiente-accion','hoy','bienestar-emocional']);
assert.match(html,/id="trainingReadinessForm"/,'Inicio includes the daily training readiness question');
assert.match(html,/Tu respuesta también estará disponible en Revisión diaria\./,'the daily readiness response is surfaced in the daily review without a duplicate wellbeing route');
assert.doesNotMatch(html,/class="training-readiness-link"[\s\S]*?data-open="mental"/,'the readiness prompt does not create a second navigation destination');
assert.match(app,/function renderTrainingReadiness\(/,'the daily readiness response is rendered from profile records');
assert.match(app,/trainingReadinessDate:date/,'the response is stored with its local date');
assert.match(app,/kind:"mental"/,'the response is stored in Emotional wellbeing');
assert.match(app,/trainingReadiness:selected/,'the selected readiness value is persisted');
assert.match(app,/trainingReadinessNotes/,'the optional note is persisted');
assert.doesNotMatch(html,/data-page="(?:habitos|digestiva|cardiovascular|medicamentos|laboratorios)"/,'simplified health modules are not exposed in navigation');
assert.doesNotMatch(app,/\["habitos","Ánimo y hábitos"/,'habits quick action is removed');
assert.doesNotMatch(app,/\["medicamentos","Medicamentos"/,'medications quick action is removed');
for(const gone of ['homeHealthCategories','homeWellbeingTrends','homeAllHealthList','weeklyMealsHome','dailyReviewHome','dashGamification','recentList','stat-grid'])
  assert.ok(!html.includes(gone),gone+' ya no se duplica en Inicio');
for(const kept of ['dailyNextAction','nextMealRecommendation','dashCaloriesRemaining','dashProteinRemaining','dashWaterProgress','dashSleepStatus','dashExercise','homeFocusMetrics','editHomeFocus'])
  assert.ok(html.includes('id="'+kept+'"'),kept+' sigue en Inicio');
// Enlaces a donde vive lo retirado
for(const dest of ['progreso','reportes'])
  assert.match(html,new RegExp('data-open="'+dest+'"'),dest+' enlazado desde Inicio');
// Ajustes honesto: sin promesas no aplicadas
assert.doesNotMatch(app,/ajustes:\{[^}]*"Idioma"/);
assert.match(app,/idioma, unidades y notificaciones aún no están disponibles/);
// Objetivos táctiles de hubs/buscador
assert.match(css,/\.module-search input\{[^}]*min-height:44px/);
assert.match(css,/\.nav-hub \.nav-item\[data-page\]\{padding-left:22px;min-height:44px\}/);
console.log('poda-hubs-inicio ok');
