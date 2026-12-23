import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const segment = (start, end) => {
  const from = app.indexOf(start);
  assert.ok(from >= 0, `Missing segment start: ${start}`);
  const to = app.indexOf(end, from);
  assert.ok(to > from, `Missing segment end: ${end}`);
  return app.slice(from, to);
};

// 1. refreshFoodFlowSummary must declare profileId from the active profile
//    instead of reading an undeclared variable (ReferenceError).
const foodFlow = segment('async function refreshFoodFlowSummary', 'function weeklyMenuPanel');
assert.match(foodFlow, /const profileId=activeProfileId,all=await allRecords\(profileId\)/,
  'refreshFoodFlowSummary must capture profileId from activeProfileId');
assert.match(foodFlow, /if\(profileId!==activeProfileId\)return/,
  'refreshFoodFlowSummary must drop stale profile results');

// 2. loadProgressTrend does not exist: progress uses loadProgressSmartSummary
//    and there is no #progressMetric element to listen to.
assert.doesNotMatch(app, /loadProgressTrend/, 'app.js must not call the nonexistent loadProgressTrend');
assert.doesNotMatch(app, /progressMetric/, 'app.js must not bind the nonexistent #progressMetric selector');
assert.ok(app.includes('if(key==="progreso"){loadProgressSmartSummary();}'),
  'Opening Progreso must load the smart progress summary');
assert.ok(app.includes('if(key==="progreso")loadProgressSmartSummary();'),
  'Saving a progress record from the page form must refresh the smart summary');
assert.ok(app.includes('if(kind==="progreso")loadProgressSmartSummary()'),
  'Saving a progress record from quick entry must refresh the smart summary, not throw after saving');

// 3. Editing merges the form over existing.data before attaching derived
//    nutrition, so non-form links survive and structured arrays are not
//    destroyed by the form string; explicit empty form fields still clear.
const mergeAt = app.indexOf('data={...existing.data,...data}');
assert.ok(mergeAt >= 0, 'Editing must merge form data over existing.data');
assert.ok(app.includes('if(value&&typeof value==="object"&&typeof data[field]==="string")data[field]=value'),
  'Structured values (ingredients/exercises arrays, snapshots) must survive a form string');
const attachMealAt = app.indexOf('data=attachMealNutritionCalculation(data,pendingMealNutritionCalculation', mergeAt);
const attachHydrationAt = app.indexOf('data=attachHydrationNutritionEstimate(data)', mergeAt);
assert.ok(attachMealAt > mergeAt, 'Meal nutrition must attach after the edit merge');
assert.ok(attachHydrationAt > mergeAt, 'Hydration estimate must attach after the edit merge so removing sugar clears the old estimate');
assert.equal((app.match(/data=attachHydrationNutritionEstimate\(data\)/g) || []).length, 3,
  'Hydration estimate attaches when editing (after the merge), when creating from the page form and from quick entry, never before the merge');

// 4. Smart meal planner consumes the shared daily summaries: future records
//    excluded, planned duplicates deduplicated, sweetened drinks counted
//    once, and zero meals stay pending/null instead of zero.
const planner = segment('async function loadSmartMealPlanner', 'async function loadExerciseInsights');
assert.ok(planner.includes('summarizeDailyNutrition(all,{profileId,now})'),
  'Planner must use summarizeDailyNutrition with the captured profile and timestamp');
assert.ok(planner.includes('summarizeHydrationRecords(all,{profileId,now})'),
  'Planner must use summarizeHydrationRecords with the captured profile and timestamp');
assert.ok(planner.includes('consumed[k]=total&&total.missing===0?total.value:null'),
  'Incomplete or absent nutrition totals must stay null, never zero');
assert.ok(planner.includes('meals.length?" sin datos completos":" pendiente"'),
  'Zero meals must read as pending, not as a completed zero');
assert.doesNotMatch(planner, /meals=all\.filter\(r=>r\.kind==="nutricion"/,
  'Planner must not raw-sum nutrition records');
assert.ok(planner.includes('water=hydration.count?hydration.totalMl:null'),
  'No hydration records must stay null, not zero millilitres');

// 5. "Crear rutina" binds once when the Ejercicio page binds (not inside the
//    exercise form submit) and the saved draft carries structured exercises.
assert.match(app, /function bindGenerateRoutineDraft\(\)\{const button=\$\("#generateRoutineDraft"\);if\(!button\|\|button\.dataset\.bound\)return;button\.dataset\.bound="1";/,
  'Routine draft button must bind through a guarded binder');
assert.ok(app.includes('if(key==="ejercicio"){loadTrainingToday();loadExerciseInsights();loadExerciseRecoveryInsights();bindGenerateRoutineDraft();'),
  'bindPage("ejercicio") must bind the routine draft button');
assert.doesNotMatch(app, /\$\("#generateRoutineDraft"\)\?\.addEventListener/,
  'Routine draft button must not receive its listener inside the exercise submit');
assert.equal((app.match(/button\.addEventListener\("click",async\(\)=>\{const config=await getPref\("personalizationConfig"\)/g) || []).length, 1,
  'Routine draft click handler must be registered exactly once');
assert.ok(app.includes('items:draft.items,exercises:draft.items.map(item=>({...item,rest:Number.isFinite(Number.parseInt(item.rest,10))?Number.parseInt(item.rest,10):null}))'),
  'Saved draft must keep items and map exercises with numeric rest (null when not numeric) for library/Agenda');

// 6. validateForm bounds, bare-DOI sources and the unverified-source mark.
assert.match(app, /hours:\[0,24\]/, 'validateForm must bound hours to [0,24]');
assert.match(app, /year:\[1900,new Date\(\)\.getFullYear\(\)\+1\]/,
  'validateForm must cap year at the current year + 1');
assert.doesNotMatch(app, /year:\[1900,2200\]/, 'validateForm must not accept far-future years');
assert.ok(app.includes('["DOI o URL","text","url","10.xxxx/… o https://…"]'),
  'Fuentes DOI/URL field must be type text so a bare DOI is accepted');
assert.doesNotMatch(app, /\["DOI o URL","url","url"\]/,
  'Fuentes DOI/URL field must not be type url');
assert.ok(app.includes('/^10\\.\\d{4,9}\\/\\S+$/i') && app.includes('/^https:\\/\\/\\S+$/i'),
  'validateForm must accept a bare DOI or an https URL for fuentes');
const doiOrHttps = value => /^10\.\d{4,9}\/\S+$/i.test(value) || /^https:\/\/\S+$/i.test(value);
assert.ok(doiOrHttps('10.1000/xyz123'), 'Bare DOI must be accepted');
assert.ok(doiOrHttps('https://doi.org/10.1000/xyz123'), 'https DOI URL must be accepted');
assert.ok(!doiOrHttps('http://example.com/paper'), 'Plain http URL must be rejected');
assert.ok(!doiOrHttps('example.com/paper'), 'Bare host without scheme must be rejected');
assert.ok(app.includes('key==="ciencia"||key==="fuentes"') && app.includes('declarado por ti · no verificado'),
  'Ciencia/fuentes history must mark evidence as declared by the user and unverified');

// 7. Reports exclude future records and never present missing water as zero.
const reports = segment('async function renderReports', 'function bindExportButtons');
assert.ok(reports.includes('rows=all.filter(r=>Date.parse(r.createdAt)>=cut&&Date.parse(r.createdAt)<=now)'),
  'Reports must exclude future records');
assert.ok(reports.includes('water=waterValues.length?waterValues.reduce((n,v)=>n+v,0):null'),
  'Reports water total must be null when there is no hydration data');
assert.ok(reports.includes('$("#reportWater").textContent=water===null?"—":'),
  'Reports must show — instead of 0 ml when water data is missing');

// 8. Service worker precaches every reachable module and bumps its cache.
const precacheModules = [
  'agenda-routine-link', 'assessment-ui', 'backup-outbox-consistency',
  'family-vault-cutover', 'family-vault-inbox-authentication',
  'family-vault-sync-policy', 'family-vault-vector-clock-store',
  'food-csv-import', 'food-search-index', 'home-experience',
  'indexeddb-family-vault-inbox-adapter', 'inventory-units',
  'mexican-food-catalog', 'nutrition-target-lifecycle',
  'personalization-engine', 'shopping-receiving',
  'training-session-execution', 'usda-foundation-foods',
  'weekly-food-summary', 'weekly-menu-engine', 'weekly-training-agenda',
  'wellbeing-orchestrator', 'wellbeing-trend-guidance', 'wellbeing-trends',
  'scientific-library', 'scientific-ui'
];
for (const name of precacheModules) {
  assert.ok(sw.includes(`"/${name}.mjs"`), `sw.js must precache ${name}.mjs`);
  assert.ok(fs.existsSync(path.join(root, `${name}.mjs`)), `${name}.mjs must exist at the repository root`);
}
const filesBlock = sw.match(/const FILES=\[([\s\S]*?)\];/);
assert.ok(filesBlock, 'sw.js must define the FILES precache list');
const precached = [...filesBlock[1].matchAll(/"([^"]+)"/g)].map(match => match[1]);
assert.ok(precached.length > precacheModules.length, 'Precache list must retain the previous shell files');
for (const entry of precached) {
  const relative = entry === '/' ? 'index.html' : entry.replace(/^\//, '');
  assert.ok(fs.existsSync(path.join(root, relative)), `Precached file must exist: ${entry}`);
}
assert.match(sw, /const CACHE="niumi-shell-v3\.3\.(29|[3-9]\d)-/,
  'Service-worker cache version must be bumped for the new precache');
assert.doesNotMatch(sw, /niumi-shell-v3\.3\.25-/, 'Old service-worker cache version must be gone');

console.log('PASS: módulos funcionales integrales — profileId, progreso, edición sin destruir vínculos, planner con resúmenes, rutina enlazada, validación/biblioteca, reportes sin futuros y precache completo.');
