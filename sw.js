const CACHE="niumi-shell-v3.3.27-integral-modulos-cuentas";
const FILES=["/","/index.html","/styles.css","/next-meal-guidance.mjs","/app.js","/apple-health-import.mjs","/smart-meals.mjs","/shopping-list-dedupe.mjs","/daily-guidance.mjs","/dashboard-control.mjs","/daily-review.mjs","/training-progress.mjs","/training-recovery-insights.mjs","/recipe-engine.mjs","/sync-core.mjs","/profile-isolation.mjs","/nutrition-engine.mjs","/meal-nutrition-integration.mjs","/hydration-nutrition-estimate.mjs","/hydration-summary.mjs","/natural-food-parser.mjs","/natural-food-nutrition.mjs","/food-identity.mjs","/food-catalog-memory.mjs","/food-equivalences.mjs","/food-catalog-quality.mjs","/food-flow-engine.mjs","/fito-endpoint-security.mjs","/backup-crypto.mjs","/vault-restore.mjs","/vault-restore-transaction.mjs","/vault-crypto.mjs","/vault-migration.mjs","/vault-repository.mjs",
  "/vault-storage.mjs","/vault-runtime.mjs","/family-profile-crypto.mjs","/family-profile-keyring.mjs","/family-profiles.mjs","/family-vault-runtime.mjs","/family-vault-backup.mjs","/family-vault-restore-persistence.mjs","/family-vault-cutover-persistence.mjs","/family-vault-migration.mjs","/profile-encrypted-storage.mjs","/indexeddb-family-vault-adapter.mjs","/vault-lifecycle.mjs","/vault-pending-ownership.mjs","/vault-access-policy.mjs","/vault-app-router.mjs","/vault-app-bridge.mjs","/indexeddb-vault-adapter.mjs","/manifest.json","/assets/niumi-icon.svg","/assets/niumi-apple-touch-icon.png","/ui-polish.css","/ui-polish.mjs","/gamification.mjs","/rank-engine.mjs",
  "/agenda-routine-link.mjs","/assessment-ui.mjs","/backup-outbox-consistency.mjs","/family-vault-cutover.mjs","/family-vault-inbox-authentication.mjs","/family-vault-sync-policy.mjs","/family-vault-vector-clock-store.mjs","/food-csv-import.mjs","/food-search-index.mjs","/home-experience.mjs","/indexeddb-family-vault-inbox-adapter.mjs","/inventory-units.mjs","/mexican-food-catalog.mjs","/nutrition-target-lifecycle.mjs","/personalization-engine.mjs","/shopping-receiving.mjs","/training-session-execution.mjs","/usda-foundation-foods.mjs","/weekly-food-summary.mjs","/weekly-menu-engine.mjs","/weekly-training-agenda.mjs","/wellbeing-orchestrator.mjs","/wellbeing-trend-guidance.mjs","/wellbeing-trends.mjs"];
self.addEventListener("install",event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)));self.skipWaiting()});
self.addEventListener("activate",event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("niumi-shell-")&&key!==CACHE).map(key=>caches.delete(key)))));self.clients.claim()});
self.addEventListener("fetch",event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=="GET"||url.origin!==self.location.origin)return;
  // Only the static shell is cached. URLs with query strings (invitation
  // tokens, personal parameters) must never land in Cache Storage.
  const cacheable=!url.search&&FILES.includes(url.pathname);
  event.respondWith(fetch(event.request).then(response=>{
    if(response.ok&&cacheable){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(url.pathname,copy))}
    return response;
  }).catch(()=>cacheable?caches.match(url.pathname).then(cached=>cached||caches.match("/index.html")):caches.match("/index.html")));
});
