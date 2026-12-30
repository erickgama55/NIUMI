import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildDailyThread } from '../daily-thread.mjs';
import { buildIntegratedWellbeing } from '../wellbeing-orchestrator.mjs';

// Regresión 2026-12-23: al sincronizar la sesión, Hoy desaparecía.
// Causa: el ciclo de vida de la bóveda se instala siempre; al pasar la
// cuenta de null a la sesión, accountChanged bloqueaba y
// clearRenderedProfileData vaciaba #page-inicio para siempre, aunque no
// hubiera bóveda. refreshDashboard solo rellena hosts existentes.
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

// La plantilla inicial de Hoy trae los bloques vigentes y el placeholder.
for (const block of ['siguiente-accion', 'hoy', 'bienestar-emocional']) {
  assert.ok(index.includes(`data-home-block="${block}"`), `index.html conserva el bloque ${block}`);
}
assert.ok(index.includes('Preparando tu siguiente paso'), 'placeholder inicial presente');

// Limpiar restaura la plantilla (sin datos personales), no vacía Hoy.
assert.ok(app.includes('const homeInitialMarkup=$("#page-inicio")?.innerHTML||"";'), 'se captura la plantilla inicial');
assert.ok(app.includes('home.innerHTML=homeInitialMarkup'), 'clearRenderedProfileData restaura Hoy');
assert.ok(!app.includes('for(const selector of ["#page-inicio","#dynamicPage"])'), 'ya no se vacía #page-inicio');

// Sin bóveda no hay nada que bloquear: sincronizar sesión no limpia Hoy.
assert.ok(
  app.includes('function lockVaultCredential(options={}){if(!vaultDescriptor&&!vaultSessionKey&&!vaultRuntime)return;'),
  'lockVaultCredential es no-op sin bóveda'
);

// refreshDashboard se auto-repara y un error de panel no tumba Hoy.
assert.ok(app.includes('async function refreshDashboardInner()'), 'refresh interno separado');
assert.ok(app.includes('if(homeHost&&!homeHost.innerHTML.trim())homeHost.innerHTML=homeInitialMarkup;'), 'auto-reparación de plantilla');
assert.ok(app.includes('Registra lo que falta para conectar tu día'), 'fallback de siguiente acción tras error');

// Sync: $ devuelve un elemento, no un arreglo.
assert.ok(!app.includes("$('[data-page].active')[0]"), 'onSnapshot lee la página activa correctamente');

// Sin datos: el hilo pide registrar lo que falta, sin inventar valores.
const now = new Date('2026-12-23T17:41:00Z');
const empty = buildIntegratedWellbeing({
  records: [], profileId: 'owner',
  nutritionTargets: { confirmed: false, target: null }, waterGoal: null,
  assessment: null, recovery: null,
  preferences: { profileId: 'owner', experienceMode: 'simple' }, now
});
const emptyThread = buildDailyThread({ records: [], profileId: 'owner', snapshot: empty.snapshot, now });
assert.equal(emptyThread.primary.id, 'registrar-faltante');
assert.ok(emptyThread.primary.ruleIds.length > 0, 'recomendación sin datos con fuente');

// Con datos: el hilo ya no pide registrar lo faltante.
const records = [
  { id: 's1', kind: 'sueno', profileId: 'owner', createdAt: '2026-12-23T13:00:00Z', data: { hours: 8, quality: 4 } },
  { id: 'n1', kind: 'nutricion', profileId: 'owner', createdAt: '2026-12-23T15:00:00Z', data: { food: 'Huevos', calories: 300, protein: 25 } },
  { id: 'h1', kind: 'hidratacion', profileId: 'owner', createdAt: '2026-12-23T16:00:00Z', data: { drink: 'Agua natural', amount: 500 } }
];
const withData = buildIntegratedWellbeing({
  records, profileId: 'owner',
  nutritionTargets: { confirmed: false, target: null }, waterGoal: null,
  assessment: null, recovery: null,
  preferences: { profileId: 'owner', experienceMode: 'simple' }, now
});
const dataThread = buildDailyThread({ records, profileId: 'owner', snapshot: withData.snapshot, now });
assert.notEqual(dataThread.primary.id, 'registrar-faltante');

console.log('home-sync-empty ok');
