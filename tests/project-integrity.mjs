import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { computeRankCompetitiveScore, getRankSeason } from '../rank-engine.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const vaultOwnership = fs.readFileSync(path.join(root, 'vault-pending-ownership.mjs'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const rules = JSON.parse(fs.readFileSync(path.join(root, 'firebase.json'), 'utf8'));
const firebaseRuntimeConfig = fs.readFileSync(path.join(root, 'firebase-runtime-config.mjs'), 'utf8');
const familyVaultRuntime = fs.readFileSync(path.join(root, 'family-vault-runtime.mjs'), 'utf8');
assert.ok(app.includes('resolveFirebaseRuntimeConfig(location.hostname)'), 'Firebase config must be selected through the hostname safety gate');
assert.ok(firebaseRuntimeConfig.includes('niumioax.firebaseapp.com'), 'Production Firebase config must remain explicitly isolated');
assert.ok(firebaseRuntimeConfig.includes('projectId: \"niumi-familyvault-test\"'), 'Preview Firebase config must target the dedicated test project');
assert.ok(firebaseRuntimeConfig.includes('workers\\.dev') && firebaseRuntimeConfig.includes('niumi-app'), 'Only Cloudflare preview hostnames for the NIUMI app may use test Firebase');
assert.ok(firebaseRuntimeConfig.includes('return PRODUCTION_CONFIG'), 'Non-preview hosts must preserve the existing production Firebase route');
assert.ok(app.includes('const activeRecipientStorageContext=createFamilyVaultActiveStorageContext()'), 'App must maintain one explicit recipient storage context');
assert.ok(app.includes('activeRecipientStorageContext.resolve(grant.profileId).saveRecord'), 'Shared-profile writes must route only through recipient-scoped encrypted storage');
assert.ok(app.includes('activeRecipientStorageContext.resolve(grant.profileId).allRecords()'), 'Shared-profile reads must route only through recipient-scoped encrypted storage');
assert.ok(app.includes('activeRecipientStorageContext.resolve(grant.profileId).getPreference'), 'Shared-profile preference reads must route only through recipient-scoped encrypted storage');
assert.ok(app.includes('activeRecipientStorageContext.resolve(grant.profileId).setPreference'), 'Shared-profile preference writes must route only through recipient-scoped encrypted storage');
assert.ok(app.includes('activeRecipientStorageContext.assertOwner("autorizar otro perfil")'), 'Owner grant issuance must be blocked while a recipient profile is open');
assert.ok(app.includes('clearFamilyVaultRecipientContextAndRestoreLocalProfile({context:activeRecipientStorageContext'), 'Account changes and vault locks must clear the active recipient context');
assert.ok(app.includes('const FAMILY_VAULT_SYNC_ENABLED=false'), 'Family Vault cloud synchronization must remain disabled in this staged rollout');
assert.ok(app.includes('function encryptedStorage(){if(!vaultDescriptor)return null;if(!vaultRuntime)throw new Error') && app.includes('return vaultRuntime.getStorage();'), 'All normal encrypted app storage access must resolve through the runtime active-storage router');
assert.ok(app.includes('runtime.enableOwnerScopedRouting({authenticatedUid:uid,assertAuthenticatedContext:assertContext})'), 'Owner-scoped routing must be explicitly enabled only after authenticated cutover');
assert.ok(app.includes('async function restoreOwnerScopedRoutingIfActive(runtime)') && app.includes('await restoreOwnerScopedRoutingIfActive(runtime);'), 'An already-active owner namespace must restore its local route after unlock');
assert.ok(app.includes('await vaultRuntime.unlockProfile({familyVaultKey:vaultSessionKey,profileId,pin,authenticatedUid:currentUser?.uid});') && app.includes('activeProfileId=profileId;\n          await restoreOwnerScopedRoutingIfActive(vaultRuntime);'), 'Profile switching must revalidate and restore the owner-scoped route for the newly unlocked profile');
assert.ok(app.includes('await runtime.enableOwnerScopedRouting({authenticatedUid:uid,assertAuthenticatedContext:assertContext});') && app.includes('await runtime.rollbackOwnerScopedRestore('), 'Restore activation and rollback must use the authenticated runtime path, not direct UI storage writes');
assert.ok(familyVaultRuntime.includes('await storage.allRecords()') && familyVaultRuntime.includes('await storage.allPreferences()') && familyVaultRuntime.includes('await storage.allOutbox()'), 'Owner-scoped routing must authenticate all domain datasets before switching the active storage facade');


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
assert.ok(app.includes('buildRankSnapshot'), 'RANK must use the isolated competitive progression engine');
assert.ok(html.includes('>RANK</button>'), 'Primary navigation must expose RANK');
assert.ok(sw.includes('/rank-engine.mjs'), 'Service worker must cache the RANK engine');
assert.ok(fs.existsSync(path.join(root, 'firebase/RULES-TEST-MATRIX.md')));

// Rescued from PR #153: RANK UTC/Monday/season boundaries.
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

assert.ok(app.includes('rank-score-updated'), 'RANK leaderboard rows must show the last score-update timestamp');
assert.ok(app.includes('Espera a que termine la sincronización antes de actualizar tu puntuación RANK'), 'RANK refresh must wait for active sync');
assert.ok(app.includes('Tienes registros pendientes de sincronizar'), 'RANK refresh must refuse to score unsynced records');

console.log('PASS: all local ES module imports, service-worker cache assets, HTML references, Firebase Rules path and deployment artifacts exist.');

assert.ok(app.includes('function bindRankIdentityControls()'), 'RANK must expose alias identity controls');
assert.ok(app.includes('setPref("rankSettings",{alias:alias.alias,updatedAt:new Date().toISOString()},profileId)'), 'RANK alias must be stored in the initiating profile scope');
assert.ok(app.includes('sanitizeRankAlias(input.value)'), 'RANK aliases must be validated before saving');
assert.ok(app.includes('La identidad competitiva se separa del nombre del perfil y del correo'), 'RANK public identity must not use real profile names or email');

const firestoreRules = fs.readFileSync(path.join(root, 'firebase/firestore.rules'), 'utf8');
assert.ok(firestoreRules.includes('match /rankAliases/{aliasKey}'), 'RANK public alias registry rules must exist');
assert.ok(firestoreRules.includes('match /users/{uid}/rankProfiles/{profileId}'), 'RANK private per-profile identity rules must exist');
assert.ok(firestoreRules.includes('existsAfter(/databases/$(database)/documents/rankAliases/$(aliasKey)/privateOwners/owner)'), 'RANK alias registration must create a canonical private ownership record');
assert.ok(firestoreRules.includes('request.resource.data.alias.lower() == aliasKey'), 'RANK alias uniqueness must be case-insensitive');
assert.ok(firestoreRules.includes("&& !exists(/databases/$(database)/documents/rankAliases/$(aliasKey))"), 'RANK private claim creation must reject already-public legacy aliases');
assert.ok(firestoreRules.includes("resource.data.keys().hasAll(['ownerToken', 'profileId'])"), 'RANK legacy cleanup must be restricted to exposed credential documents');
assert.ok(app.includes('La recuperación del alias requiere una migración asistida.'), 'RANK legacy aliases must fail closed pending verified migration');
assert.ok(app.includes('async function publishRankAlias(alias,profileId)'), 'RANK must publish aliases through the staged Firestore flow');
assert.ok(app.includes('setDoc(identityRef') && app.includes('setDoc(ownerRef') && app.includes('setDoc(publicRef'), 'RANK must save private identity, private ownership and public alias in stages');
assert.ok(firestoreRules.includes("request.resource.data.keys().hasOnly(['alias', 'aliasKey', 'createdAt'])"), 'RANK public aliases must expose display fields only');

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

assert.ok(app.includes('function renderRankCommunity(community)'), 'RANK must display aggregated community goals');
assert.ok(app.includes('rankCommunityGoals'), 'RANK community goals container must be present');
assert.ok(rankWorker.includes('community.weeklyGoal=5000') && rankWorker.includes('community.seasonGoal=25000'), 'RANK worker must calculate shared community XP milestones');
