import fs from 'node:fs';
import assert from 'node:assert/strict';
const app=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../ui-polish.css',import.meta.url),'utf8');
// Ningún módulo huérfano: todo label tiene ruta en un hub (incl. archivo secundario)
const labels=[...app.match(/const labels=\{([\s\S]*?)\};/)[1].matchAll(/(\w+):"/g)].map(m=>m[1]);
const nav=[...html.matchAll(/<button class="nav-item" data-page="([^"]+)"/g)].map(m=>m[1]);
assert.deepEqual([...new Set(nav)].sort(),[...labels].sort(),'cada módulo debe seguir alcanzable vía hub o buscador');
assert.equal(nav.length,new Set(nav).size,'sin destinos duplicados en la navegación');
// Cinco hubs
assert.deepEqual([...html.matchAll(/data-hub="([^"]+)"/g)].map(m=>m[1]),['hoy','comida','actividad','salud','mas']);
// Secundarios fuera de la navegación principal pero alcanzables
for(const page of ['compras','ciencia','finanzas'])assert.match(html,new RegExp('nav-secondary[\\s\\S]*data-page="'+page+'"'),page+' debe vivir en archivo secundario');
// Buscador de módulos con estado accesible y Escape
assert.match(html,/id="moduleSearch" type="search"/);
assert.match(html,/id="moduleSearchStatus" role="status"/);
assert.match(app,/function bindModuleSearch\(\)/);
assert.match(app,/normalize\("NFD"\)/,'la búsqueda ignora acentos');
assert.match(app,/event\.key==="Escape"/);
// Hub activo se abre y se marca; barra móvil = hubs
assert.match(app,/hub\.classList\.toggle\("has-active",on\);if\(on\)hub\.open=true/);
assert.match(html,/data-page="hidratacion"><svg class="mobile-icon"[\s\S]*?Salud<\/button>/);
assert.match(app,/\["inicio","nutricion","ejercicio","hidratacion"\]/);
// Inicio: exactamente 3 bloques, sin duplicados retirados
assert.deepEqual([...html.matchAll(/data-home-block="([^"]+)"/g)].map(m=>m[1]),['siguiente-accion','hoy','registrar']);
for(const gone of ['homeHealthCategories','homeWellbeingTrends','homeAllHealthList','weeklyMealsHome','dailyReviewHome','dashGamification','recentList','stat-grid'])
  assert.ok(!html.includes(gone),gone+' ya no se duplica en Inicio');
for(const kept of ['dailyNextAction','nextMealRecommendation','dashCaloriesRemaining','dashProteinRemaining','dashWaterProgress','dashSleepStatus','dashExercise','homeFocusMetrics','editHomeFocus'])
  assert.ok(html.includes('id="'+kept+'"'),kept+' sigue en Inicio');
// Enlaces a donde vive lo retirado
for(const dest of ['progreso','reportes','plansemanal','objetivos','checkin'])
  assert.match(html,new RegExp('data-open="'+dest+'"'),dest+' enlazado desde Inicio');
// Ajustes honesto: sin promesas no aplicadas
assert.doesNotMatch(app,/ajustes:\{[^}]*"Idioma"/);
assert.match(app,/idioma, unidades y notificaciones aún no están disponibles/);
// Objetivos táctiles de hubs/buscador
assert.match(css,/\.module-search input\{[^}]*min-height:44px/);
assert.match(css,/\.nav-hub \.nav-item\[data-page\]\{padding-left:22px;min-height:44px\}/);
console.log('poda-hubs-inicio ok');
