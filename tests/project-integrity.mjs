import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { computeRankCompetitiveScore, getRankSeason } from '../rank-engine.mjs';
import { VaultStorageService } from '../vault-storage.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const syncRetryPolicy = fs.readFileSync(path.join(root, 'sync-retry-policy.mjs'), 'utf8');
const vaultOwnership = fs.readFileSync(path.join(root, 'vault-pending-ownership.mjs'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const rules = JSON.parse(fs.readFileSync(path.join(root, 'firebase.json'), 'utf8'));

for (const match of app.matchAll(/from\s+["'](\.\/[.\w-]+)["']/g)) {
  const relative = match[1];
  assert.ok(fs.existsSync(path.join(root, relative)), `Missing app module: ${relative}`);
}
for (const match of sw.matchAll(/"(\/[a-zA-Z0-9_./-]+)"/g)) {
  const relative = match[1].replace(/^\//, '');
  assert.ok(fs.existsSync(path.join(root, relative)), `Missing service-worker asset: ${match[1]}`);
}
for (const asset of ['/app.js', '/styles.css', '/manifest.json']) {
  assert.ok(html.includes(asset), `index.html does not reference ${asset}`);
}
assert.equal(rules.firestore.rules, 'firebase/firestore.rules');
assert.equal(rules.firestore.indexes, 'firebase/firestore.indexes.json');
assert.ok(fs.existsSync(path.join(root, rules.firestore.indexes)));
const firestoreIndexes = JSON.parse(fs.readFileSync(path.join(root, rules.firestore.indexes), 'utf8'));
assert.ok(firestoreIndexes.indexes.some(index => index.collectionGroup === 'records' && index.fields.some(field => field.fieldPath === 'profileId' && field.order === 'ASCENDING') && index.fields.some(field => field.fieldPath === 'createdAt' && field.order === 'DESCENDING')));
assert.ok(fs.existsSync(path.join(root, rules.firestore.rules)));
assert.ok(fs.existsSync(path.join(root, '.firebaserc')), 'Missing Firebase project alias');
assert.equal(JSON.parse(fs.readFileSync(path.join(root, '.firebaserc'), 'utf8')).projects.default, 'niumioax');
assert.ok(sw.includes('/vault-pending-ownership.mjs'), 'Service worker must cache pending-vault ownership module');
assert.ok(vaultOwnership.includes('resolvePendingVaultOwnership'), 'Pending-vault ownership gate must be present');
assert.ok(fs.existsSync(path.join(root, 'fito-worker/worker.js')));
assert.ok(fs.existsSync(path.join(root, 'rank-engine.mjs')), 'RANK competitive engine must be present');
assert.ok(fs.existsSync(path.join(root, 'sync-outbox-settlement.mjs')), 'Outbox settlement policy module must exist');
assert.ok(fs.existsSync(path.join(root, 'tests/sync-outbox-settlement.mjs')), 'Outbox settlement race tests must exist');
assert.ok(fs.existsSync(path.join(root, 'tests/sync-retry-policy.mjs')), 'Bounded sync retry tests must exist');
assert.ok(app.includes('import { getSyncRetryDelay, shouldScheduleSyncRetry } from "./sync-retry-policy.mjs";'), 'Outbox recovery must use the tested retry policy');
assert.ok(app.includes('function scheduleSyncRetry()') && app.includes('scheduleSyncRetry();'), 'Transient outbox failures must schedule bounded automatic retries');
assert.ok(app.includes('const remainingOps=(await getAllOutbox()).filter(op=>isCurrentProfileOutbox(op,activeProfileId,legacyProfilesArchive.length>0));'), 'Outbox completion must verify that the active profile queue is actually empty');
assert.ok(app.includes('clearSyncRetry(true);syncRequested=false;vaultLifecycle?.accountChanged'), 'Account changes must cancel retries from the previous identity');
assert.ok(app.includes('currentMembership=null;syncAllowed=false;clearSyncRetry(true);syncRequested=false;'), 'Membership revocation or verification failure must cancel scheduled retries');
assert.ok(app.includes('if(!currentUser.emailVerified){\n      currentMembership=null;clearSyncRetry(true);syncRequested=false;'), 'Unverified accounts must cancel any pending sync retry');
assert.ok(app.includes('if(!snap.exists()||snap.data().status!=="active"||!["admin","member"].includes(snap.data().role)){\n      currentMembership=null;clearSyncRetry(true);syncRequested=false;'), 'Inactive or missing memberships must cancel any pending sync retry');
assert.ok(app.includes('if(remainingOps.length){') && app.includes('scheduleSyncRetry();') && app.includes('clearSyncRetry(true);'), 'Remaining operations must retain bounded retries; retry state resets only after the queue drains');
assert.ok(app.includes('syncAllowed = !!currentUser && currentMembership?.status==="active" && !vaultDescriptor && !localDataBlocked && !familyProfiles.some(profile => profile.id !== "owner");'), 'Transient merge failures must preserve retry eligibility only for verified, active, unblocked accounts');
assert.ok(app.includes('const retry=cloudUnsub?flushOutbox():mergeCloudData(currentUser);'), 'Automatic retries must rerun initial reconciliation until the remote snapshot listener is installed');
assert.ok(app.includes('(cloudUnsub ? flushOutbox() : mergeCloudData(currentUser)).catch(console.warn);'), 'Returning to a visible tab must reconcile the initial cloud snapshot when no listener is installed');
assert.ok(app.includes('if (document.visibilityState === "visible" && navigator.onLine && currentUser) { clearSyncRetry(true);'), 'Returning to the app must reset exhausted retry attempts before recovery');
assert.ok(app.includes('if(currentUser){clearSyncRetry(true);mergeCloudData(currentUser).catch(console.warn)}'), 'A manual sync must restart the bounded retry budget after earlier attempts were exhausted');
assert.ok(app.includes('if(syncAllowed)scheduleSyncRetry();'), 'Transient initial reconciliation failures must schedule bounded retries');
assert.ok(app.includes('queueMicrotask(() => mergeCloudData(user).catch(error => { console.warn("NIÚMI queued reconciliation:", error);'), 'Queued reconciliation failures must be caught and surfaced without creating unhandled promise rejections');
assert.ok(app.includes('const retryScheduled=scheduleSyncRetry();'), 'Outbox status must reflect whether another automatic retry was actually scheduled');
assert.ok(app.includes('reintentos automáticos agotados; vuelve a sincronizar manualmente o al recuperar la conexión.'), 'Exhausted retries must not be reported as if another timer were pending');
assert.ok(sw.includes('/sync-retry-policy.mjs') || swc.includes('/sync-retry-policy.mjs'), 'Service worker must cache the sync retry policy');
assert.ok(syncRetryPolicy.includes('RETRY_DELAYS_MS') && syncRetryPolicy.includes('shouldScheduleSyncRetry'), 'Sync retry policy must enforce bounded attempts and eligibility');
assert.ok(app.includes('import { resolveOutboxSettlement } from "./sync-outbox-settlement.mjs";'), 'Outbox settlement must use the independently tested policy');
assert.ok(app.includes('const decision = resolveOutboxSettlement(request.result, sent, result);'), 'Outbox settlement must validate the exact sent operation before mutating local state');
assert.ok(app.includes('function settleOutboxResult(sent, result) {\\n  assertLegacyCloudSyncAllowed("la confirmación de operaciones pendientes");'), 'Legacy outbox settlement must fail closed while the encrypted family vault is active');
assert.ok(app.includes('buildRankSnapshot'), 'RANK must use the isolated competitive progression engine');
assert.ok(html.includes('>RANK</button>'), 'Primary navigation must expose RANK');
assert.ok(sw.includes('/rank-engine.mjs'), 'Service worker must cache the RANK engine');
assert.ok(sw.includes('/sync-remote-reconciliation.mjs'), 'Service worker must cache remote reconciliation policy');
assert.ok(sw.includes('/sync-outbox-settlement.mjs'), 'Service worker must cache outbox settlement policy');
assert.ok(fs.existsSync(path.join(root, 'firebase/RULES-TEST-MATRIX.md')));
const rankBoundaryNow = new Date('2026-12-21T12:00:00.000Z');
const rankBoundary = computeRankCompetitiveScore([
  { id: 'sunday', kind: 'ejercicio', createdAt: '2026-12-20T23:59:00.000Z', profileId: 'owner' },
  { id: 'monday', kind: 'ejercicio', createdAt: '2026-12-21T00:01:00.000Z', profileId: 'owner' },
  { id: 'other-profile', kind: 'ejercicio', createdAt: '2026-12-21T00:02:00.000Z', profileId: 'paty' },
  { id: 'future', kind: 'checkin', createdAt: '2099-12-21T00:00:00.000Z', profileId: 'owner' }
], { now: rankBoundaryNow, profileId: 'owner' });
assert.equal(rankBoundary.xp, 40, 'RANK global XP must include valid records across UTC days and exclude other profiles/future records');
assert.equal(rankBoundary.weeklyXp, 20, 'RANK weekly XP must begin Monday at 00:00 UTC');
assert.equal(rankBoundary.seasonId, getRankSeason(rankBoundaryNow).id, 'RANK server and client must share the same 28-day season identifier');
const seasonBoundary = getRankSeason(new Date('2026-02-02T00:00:00.000Z'));
assert.equal(seasonBoundary.startsAt, '2026-02-02', 'RANK season boundary must be inclusive at 00:00 UTC');
assert.equal(getRankSeason(new Date('2026-02-01T23:59:59.999Z')).id, 'season-1', 'RANK previous season must remain active until the UTC boundary');
assert.equal(seasonBoundary.id, 'season-2', 'RANK must advance the season exactly every 28 UTC days');

// Encrypted backup import must enqueue every imported snapshot item in one atomic repository batch.
let capturedVaultBatch = null;
const vaultStorage = new VaultStorageService({
  put: async () => {}, get: async () => undefined, getAll: async () => [],
  delete: async () => {}, clear: async () => {},
  applyBatch: async batch => { capturedVaultBatch = batch; return { puts: batch.puts.length, deletes: batch.deletes.length }; }
});
const importRecord = { id: 'import-record', profileId: 'owner', kind: 'nutricion', data: { food: 'avena' }, createdAt: '2026-12-19T08:00:00.000Z', updatedAt: '2026-12-19T08:00:00.000Z' };
const importPreference = { key: 'profile:owner:settings', value: { units: 'metric' }, updatedAt: '2026-12-19T08:00:00.000Z' };
const importResult = await vaultStorage.importBatch({ records: [importRecord], preferences: [importPreference], outbox: [
  { opId: 'record:import-record', entity: 'record', action: 'upsert', id: 'import-record', profileId: 'owner', payload: importRecord, updatedAt: importRecord.updatedAt },
  { opId: 'preference:profile:owner:settings', entity: 'preference', action: 'upsert', id: importPreference.key, profileId: 'owner', payload: importPreference, updatedAt: importPreference.updatedAt }
] });
assert.equal(importResult.puts, 4, 'Encrypted backup import must batch records, preferences and their outbox entries');
assert.equal(capturedVaultBatch.puts.filter(item => item.kind === 'records').length, 1);
assert.equal(capturedVaultBatch.puts.filter(item => item.kind === 'preferences').length, 1);
assert.equal(capturedVaultBatch.puts.filter(item => item.kind === 'outbox').length, 2);
await assert.rejects(vaultStorage.importBatch({ records: [importRecord, importRecord] }), /identificadores inválidos o duplicados/, 'Duplicate imported records must be rejected before mutation');
await assert.rejects(vaultStorage.importBatch({ records: [importRecord], outbox: [{ opId: 'record:undefined', entity: 'record', action: 'delete' }] }), /operación pendiente inválida/, 'Outbox operations without an explicit ID must be rejected');
await assert.rejects(vaultStorage.importBatch({ records: [importRecord], outbox: [{ opId: 'record:other', entity: 'record', action: 'upsert', id: 'other', payload: importRecord }] }), /no coincide con el identificador/, 'Outbox upserts whose payload belongs to another record must be rejected');
assert.ok(app.includes('await storage.importBatch({records:importedRecords,preferences,outbox:importedOutbox.map'), 'Encrypted restore route must call the atomic encrypted import implementation');

console.log('PASS: all local ES module imports, service-worker cache assets, HTML references, Firebase Rules path and deployment artifacts exist.');

assert.ok(app.includes('function bindRankIdentityControls()'), 'RANK must expose alias identity controls');
assert.ok(app.includes('setPref("rankSettings",{alias:alias.alias,updatedAt:new Date().toISOString()},profileId)'), 'RANK alias must be stored in the initiating profile scope');
assert.ok(app.includes('sanitizeRankAlias(input.value)'), 'RANK aliases must be validated before saving');
assert.ok(app.includes('La identidad competitiva se separa del nombre del perfil y del correo'), 'RANK public identity must not use real profile names or email');

const firestoreRules = fs.readFileSync(path.join(root, 'firebase/firestore.rules'), 'utf8');
assert.ok(firestoreRules.includes('match /rankAliases/{aliasKey}'), 'RANK public alias registry rules must exist');
assert.ok(firestoreRules.includes('match /users/{uid}/rankProfiles/{profileId}'), 'RANK private per-profile identity rules must exist');
assert.ok(firestoreRules.includes('getAfter(/databases/$(database)/documents/rankAliases/$(request.resource.data.aliasKey))'), 'RANK alias registration must be atomic');
assert.ok(firestoreRules.includes('request.resource.data.alias.lower() == aliasKey'), 'RANK alias uniqueness must be case-insensitive');
assert.ok(app.includes('async function publishRankAlias(alias,profileId)'), 'RANK must publish aliases through a Firestore transaction');
assert.ok(app.includes('transaction.set(identityRef') && app.includes('transaction.set(publicRef'), 'RANK must atomically save private identity and public alias');
assert.ok(app.includes('transaction.set(claimRef') && app.includes('transaction.set(publicRef'), 'RANK must atomically save private alias claim and public alias');
assert.ok(app.includes('rankAliasClaims'), 'RANK private alias claims must be stored separately from the public directory');
assert.ok(!/transaction\.set\(publicRef,\{[^}]*profileId/.test(app), 'RANK public aliases must not expose profileId');
assert.ok(firestoreRules.includes('match /users/{uid}/rankAliasClaims/{aliasKey}'), 'RANK private alias claims must have explicit rules');
assert.ok(firestoreRules.includes("request.resource.data.keys().hasOnly(['alias', 'aliasKey', 'ownerToken', 'createdAt'])"), 'RANK public alias schema must exclude profileId');
assert.ok(!firestoreRules.includes('allow read, write: if signedIn() && request.auth.uid == uid && activeMember(\'niumioax-main\');\n    }\n\n    // Everything else'), 'RANK rules must not rely on broad recursive user access');

assert.ok(app.includes('async function loadRankDirectory(profileId=activeProfileId)'), 'RANK must load the public alias directory');
assert.ok(app.includes('getDocs(collection(cloud,"rankAliases"))'), 'RANK directory must read only the public alias collection');
assert.ok(app.includes('Todos los perfiles participantes aparecen con su alias'), 'RANK directory must explain its alias-only visibility');

assert.ok(fs.existsSync(path.join(root, 'rank-worker/worker.js')), 'RANK score worker must exist');
assert.ok(fs.existsSync(path.join(root, 'rank-worker/README.md')), 'RANK score worker setup documentation must exist');
assert.ok(fs.existsSync(path.join(root, 'tests/rank-worker-runtime.mjs')), 'RANK worker runtime tests must exist');
const rankWorker = fs.readFileSync(path.join(root, 'rank-worker/worker.js'), 'utf8');
assert.ok(rankWorker.includes('verifyFirebaseToken') && rankWorker.includes('verifyActiveMembership'), 'RANK worker must verify Firebase identity and active membership');
assert.ok(rankWorker.includes('RANK_SCORES.put') && rankWorker.includes('rank-leaderboards'), 'RANK worker must store server-calculated scores and expose leaderboard reads');
assert.ok(!rankWorker.includes('FIREBASE_SERVICE_ACCOUNT') && !rankWorker.includes('private_key'), 'RANK worker must not require administrative service-account credentials');

assert.ok(app.includes('function normalizeRankWorkerUrl(value)'), 'RANK must validate its dedicated Worker endpoint');
assert.ok(app.includes('niumi-rank[0-9]*') && app.includes('workers\\.dev'), 'RANK endpoint must be restricted to the expected Cloudflare Worker host');
assert.ok(app.includes('async function callRankWorker(action,profileId)'), 'RANK UI must call the score worker with Firebase authentication');
assert.ok(app.includes('callRankWorker("rank-refresh",profileId)'), 'RANK must request server-side profile-scoped score refresh');
assert.ok(app.includes('callRankWorker("rank-leaderboards")'), 'RANK must load public period leaderboards from the worker');
assert.ok(app.includes('refreshResult?.cached'), 'RANK UI must distinguish a reused recent score from a full recalculation');
assert.ok(app.includes('callRankWorker("rank-invalidate",profileId)'), "RANK score cache must be invalidated after synced record changes");
assert.ok(app.includes("rankProfilesToInvalidate.add"), "RANK cache invalidation must be scoped to profiles with synced record operations");
assert.ok(app.includes("makeDeleteTombstone(id, updatedAt), profileId: activeProfileId"), "Legacy pendingDeletes tombstones must retain their active profile scope");
assert.ok(app.includes("rankProfilesToInvalidate.add(activeProfileId)"), "Legacy pendingDeletes must invalidate the active profile score cache");
assert.ok(app.includes('NIÚMI RANK remote cache invalidation:'), "Remote Firestore record changes must invalidate affected RANK score caches");
assert.ok(app.includes('await Promise.all(changes.map(async change =>'), "Remote record snapshot changes must be applied as a batch before RANK cache invalidation");
assert.ok(app.includes('callRankWorker("rank-invalidate", profileId)'), "Remote record changes must invalidate only their affected profile score");
assert.ok(app.includes('return removedProfileId;') && app.includes('const removedProfileId = await applyRemoteRemoval(change.doc.id)'), "Remote physical removals must retain the deleted record profile scope for RANK invalidation");
assert.ok(app.includes('db.transaction([STORE,OUTBOX],"readwrite")'), "Remote record reconciliation must atomically inspect local records and pending outbox operations");
assert.ok(app.includes('const pendingRequest=outbox.getAll(),localRequest=records.get(remote.id)'), "Remote upserts and tombstones must read the pending queue and local record in one IndexedDB transaction");
assert.ok(app.includes('async function applyRemotePreference(remote)'), 'Remote preference reconciliation must have an explicit guarded path');
assert.ok(app.includes('const tx=db.transaction([PREF,OUTBOX],"readwrite");'), 'Remote preferences must inspect and update local preference and outbox stores atomically');
assert.ok(app.includes('const localRequest=preferences.get(canonicalKey),outboxRequest=outbox.getAll();'), 'Remote preference reconciliation must read the current value and pending local edits in the same transaction');
assert.ok(app.includes('if(pending)return;') && app.includes('compareUpdatedAt(normalizedRemote,{updatedAt:localItem.updatedAt||""})>=0'), 'Remote preference updates must preserve pending local edits and apply only non-older remote versions');
assert.ok(app.includes('const pendingRequest=outbox.getAll(),localRequest=records.get(id)'), "Remote physical removals must read the pending queue and local record atomically");
assert.ok(app.includes("if(!shouldApplyRemoteRecord(remote,localRecord,pending,profileId))return;") && app.includes("if(!shouldApplyRemoteRemoval(localRecord,pending))return;"), "Remote reconciliation must preserve pending local edits and avoid deleting nonexistent local records");
assert.ok(app.includes('import { shouldApplyRemoteRecord, shouldApplyRemoteRemoval } from "./sync-remote-reconciliation.mjs";'), "Remote reconciliation decisions must use the independently tested policy module");
assert.ok(app.includes("shouldApplyRemoteRecord(remote,localRecord,pending,profileId)"), "Remote upsert and tombstone decisions must use the tested reconciliation policy");
assert.ok(app.includes("shouldApplyRemoteRemoval(localRecord,pending)"), "Remote physical removal decisions must use the tested reconciliation policy");
assert.ok(app.includes("if(syncBusy)throw new Error("), "RANK score refresh must wait for an active record synchronization to finish");
assert.ok(app.includes('op.entity==="record")'), "RANK score refresh must refuse to recalculate while profile record operations remain in the outbox");
assert.ok(app.includes("Conéctate a internet y sincroniza tus registros antes de actualizar RANK."), "RANK must explain that unsynced offline records cannot be included in a server score refresh");
assert.ok(app.includes('sin volver a leer tus registros'), 'RANK UI must explain cached refresh behavior');

assert.ok(app.includes('function renderRankCommunity(community)'), 'RANK must display aggregated community goals');
assert.ok(app.includes('rankCommunityGoals'), 'RANK community goals container must be present');
assert.ok(rankWorker.includes('community.weeklyGoal=5000') && rankWorker.includes('community.seasonGoal=25000'), 'RANK worker must calculate shared community XP milestones');
