const CACHE="niumi-shell-v3.3.85-neon-muscle-labels-inside";
const FILES=["/","/index.html","/styles.css","/neon-theme.css","/ui-microinteractions.css","/neon-color-accents.css","/progress-training-visuals.css","/assets/niumi-icon.svg","/assets/niumi-apple-touch-icon.png","/next-meal-guidance.mjs","/dietary-recommendation-engine.mjs","/dietary-patterns.mjs","/nutrition-strategies.mjs","/dietary-safety-engine.mjs","/dietary-evidence.mjs","/app.js","/firebase-runtime-config.mjs","/apple-health-import.mjs","/smart-meals.mjs","/shopping-list-dedupe.mjs","/daily-guidance.mjs","/body-weight.mjs","/dashboard-control.mjs","/daily-review.mjs","/training-progress.mjs","/training-daily-session.mjs","/training-routine-builder.mjs","/training-day-session.mjs","/training-recovery-insights.mjs","/recipe-engine.mjs","/sync-core.mjs","/profile-isolation.mjs","/nutrition-engine.mjs","/meal-nutrition-integration.mjs","/hydration-nutrition-estimate.mjs","/hydration-summary.mjs","/natural-food-parser.mjs","/natural-food-nutrition.mjs","/household-measures.mjs","/food-identity.mjs","/food-catalog-memory.mjs","/seed-food-catalog.mjs","/food-equivalences.mjs","/food-catalog-quality.mjs","/food-flow-engine.mjs","/fito-endpoint-security.mjs","/backup-crypto.mjs","/vault-restore.mjs","/vault-restore-transaction.mjs","/vault-crypto.mjs","/vault-migration.mjs","/vault-repository.mjs",
  "/vault-storage.mjs","/vault-runtime.mjs","/family-profile-crypto.mjs","/family-profile-rotation.mjs","/family-profile-keyring.mjs","/family-profile-key-envelope.mjs","/family-vault-owner-identity.mjs","/family-vault-shared-profile-namespace.mjs","/family-recipient-key-store.mjs","/family-profiles.mjs","/family-vault-runtime.mjs","/family-vault-backup.mjs","/family-vault-restore-persistence.mjs","/family-vault-cutover-persistence.mjs","/family-vault-migration.mjs","/family-vault-owner-scoped-migration.mjs",
  "/family-vault-owner-scoped-migration-coordinator.mjs",
  "/family-vault-owner-scoped-runtime-source.mjs",
  "/family-vault-owner-scoped-staging.mjs",
  "/family-vault-owner-scoped-causal-staging.mjs",
  "/family-vault-shared-profile-physical-keys.mjs","/indexeddb-family-vault-owner-migration-staging.mjs","/profile-encrypted-storage.mjs","/indexeddb-family-vault-adapter.mjs","/vault-lifecycle.mjs","/vault-pending-ownership.mjs","/vault-access-policy.mjs","/vault-app-router.mjs","/vault-app-bridge.mjs","/indexeddb-vault-adapter.mjs","/manifest.json","/assets/niumi-icon.svg","/assets/niumi-home-horizon.svg","/assets/niumi-apple-touch-icon.png","/ui-polish.css","/ui-polish.mjs","/gamification.mjs","/rank-engine.mjs",
  "/agenda-routine-link.mjs","/assessment-ui.mjs","/backup-outbox-consistency.mjs","/family-vault-cutover.mjs","/family-vault-inbox-apply.mjs","/family-vault-inbox-authentication.mjs","/family-vault-remote-transport.mjs","/firestore-family-vault-remote-adapter.mjs","/firestore-family-vault-recipient-adapter.mjs","/family-vault-active-storage-context.mjs","/family-vault-recipient-device-onboarding.mjs",
  "/family-vault-recipient-shared-profile-storage.mjs",
  "/family-vault-owner-scoped-encrypted-adapter.mjs","/family-vault-shared-profile-grant-store.mjs","/family-vault-recipient-onboarding.mjs",
  "/family-vault-recipient-device-context.mjs",
  "/family-vault-owner-grant-issuer.mjs",
  "/family-vault-owner-scoped-cutover.mjs",
  "/family-vault-owner-profile-storage-base.mjs",
  "/indexeddb-family-owner-restore-cutover.mjs",
  "/indexeddb-family-owner-restore-staging.mjs",
  "/indexeddb-family-owner-vault-repository.mjs","/family-vault-sync-coordinator.mjs","/family-vault-sync-engine.mjs","/family-vault-sync-local-adapter.mjs","/family-vault-sync-policy.mjs","/family-vault-sync-session.mjs","/family-vault-epoch-manifest.mjs","/family-vault-vector-clock-store.mjs","/food-csv-import.mjs","/food-search-index.mjs","/home-experience.mjs","/indexeddb-family-vault-inbox-adapter.mjs","/inventory-units.mjs","/mexican-food-catalog.mjs","/nutrition-target-lifecycle.mjs","/personalization-engine.mjs","/shopping-receiving.mjs","/training-session-execution.mjs","/training-agenda-daily-sync.mjs","/usda-foundation-foods.mjs","/weekly-food-summary.mjs","/weekly-menu-engine.mjs","/weekly-training-agenda.mjs","/wellbeing-orchestrator.mjs","/wellbeing-trend-guidance.mjs","/wellbeing-trends.mjs","/scientific-library.mjs","/scientific-ui.mjs","/training-catalog.mjs","/training-ui.mjs","/training-live.mjs","/training-exercise-images-1.mjs","/training-exercise-images-2.mjs","/training-exercise-images-3.mjs","/daily-thread.mjs","/muscle-map.mjs","/muscle-explorer.mjs","/assets/muscle-body-front.svg","/assets/muscle-body-back.svg","/four-week-comparison.mjs","/one-tap-habits.mjs","/smart-shopping-list.mjs"];
self.addEventListener("install",event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)));self.skipWaiting()});
self.addEventListener("activate",event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("niumi-shell-")&&key!==CACHE).map(key=>caches.delete(key)))));self.clients.claim()});
self.addEventListener("fetch",event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=="GET"||url.origin!==self.location.origin)return;
  // Only the static shell is cached. URLs with query strings (invitation
  // tokens, personal parameters) must never land in Cache Storage.
  // La clave de caché es siempre la ruta sin query: un icono precacheado
  // con ?v= se sirve offline y ningún token de la URL entra en Cache Storage.
  const precached=FILES.includes(url.pathname);
  event.respondWith(fetch(event.request).then(response=>{
    if(response.ok&&precached){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(url.pathname,copy))}
    return response;
  }).catch(async()=>{
    if(precached){const cached=await caches.match(url.pathname);if(cached)return cached}
    if(event.request.mode==="navigate")return caches.match("/index.html");
    // Sin conexión y sin caché: 504 honesto, nunca HTML por un .mjs o imagen
    // (rompería el MIME y ocultaría el fallo real).
    return new Response("",{status:504,statusText:"Sin conexión"});
  }));
});
