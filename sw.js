const CACHE="niumi-shell-v3.3.0-integral-ui-polish";
const FILES=["/","/index.html","/styles.css","/app.js","/apple-health-import.mjs","/smart-meals.mjs","/daily-guidance.mjs","/recipe-engine.mjs","/sync-core.mjs","/profile-isolation.mjs","/nutrition-engine.mjs","/fito-endpoint-security.mjs","/backup-crypto.mjs","/vault-restore.mjs","/vault-restore-transaction.mjs","/vault-crypto.mjs","/vault-migration.mjs","/vault-repository.mjs",
  "/vault-storage.mjs","/vault-runtime.mjs","/family-profile-crypto.mjs","/family-profile-keyring.mjs","/family-profiles.mjs","/family-vault-runtime.mjs","/family-vault-backup.mjs","/family-vault-restore-persistence.mjs","/family-vault-cutover-persistence.mjs","/family-vault-migration.mjs","/profile-encrypted-storage.mjs","/indexeddb-family-vault-adapter.mjs","/vault-lifecycle.mjs","/vault-pending-ownership.mjs","/vault-access-policy.mjs","/vault-app-router.mjs","/vault-app-bridge.mjs","/indexeddb-vault-adapter.mjs","/manifest.json","/assets/niumi-icon.svg","/ui-polish.css","/ui-polish.mjs"];
self.addEventListener("install",event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)));self.skipWaiting()});
self.addEventListener("activate",event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("niumi-shell-")&&key!==CACHE).map(key=>caches.delete(key)))));self.clients.claim()});
self.addEventListener("fetch",event=>{
  if(event.request.method!=="GET"||new URL(event.request.url).origin!==self.location.origin)return;
  event.respondWith(fetch(event.request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy))}return response}).catch(()=>caches.match(event.request).then(cached=>cached||caches.match("/index.html"))));
});
