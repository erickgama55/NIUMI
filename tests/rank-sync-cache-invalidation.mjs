import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
const remoteApply = app.slice(app.indexOf("async function applyRemoteRecord"), app.indexOf("async function applyRemotePreference"));
const outboxFlush = app.slice(app.indexOf("async function flushOutbox"), app.indexOf("async function syncPreferences"));
const cloudMerge = app.slice(app.indexOf("async function mergeCloudData"), app.indexOf("async function registerDevice"));

assert.match(remoteApply, /return profileId;/, "Remote record writes must report the affected profile");
assert.match(remoteApply, /return local\.profileId \|\| activeProfileId;/, "Remote removals must report the owning profile");
assert.match(remoteApply, /async function invalidateRankCache\(profileId\)/);
assert.match(remoteApply, /callRankWorker\("rank-invalidate", profileId\)/);
assert.match(remoteApply, /vaultDescriptor/, "Legacy invalidation must remain disabled while the encrypted vault is active");

assert.match(outboxFlush, /const rankProfilesToInvalidate = new Set\(\)/);
assert.match(outboxFlush, /await settleOutboxResult\(op, result\);[\s\S]*?if \(op\.entity === "record"\)/);
assert.match(outboxFlush, /Promise\.allSettled\(\[\.\.\.rankProfilesToInvalidate\]\.map\(invalidateRankCache\)\)/);
assert.match(outboxFlush, /op\.profileId \|\| op\.payload\?\.profileId \|\| activeProfileId/);
assert.match(outboxFlush, /const legacyDeletes = legacyProfilesArchive\\.length \\? \\[\\] : await getPref\\("pendingDeletes"\\)/);
assert.match(outboxFlush, /rankProfilesToInvalidate\\.add\\(activeProfileId\\)/, "Legacy pendingDeletes must invalidate the active profile score cache");
assert.match(outboxFlush, /putPrefLocal\\("pendingDeletes", \\[\\], new Date\\(\\)\\.toISOString\\(\\)\\)[\\s\\S]*?Promise\\.allSettled/, "Legacy deletions must be included before batched cache invalidation");

assert.match(cloudMerge, /cloudUnsub = onSnapshot[\s\S]*?await applyRemoteRemoval[\s\S]*?await applyRemoteRecord/);
assert.match(cloudMerge, /rankProfilesToInvalidate\.add\(profileId\)/);
assert.match(cloudMerge, /await Promise\.allSettled/);
assert.match(cloudMerge, /if \(vaultDescriptor\)/, "Cloud merge must preserve the encrypted-vault legacy-sync stop");

console.log("NIÚMI RANK sync cache invalidation: local outbox, remote snapshots, profile scope and vault guard: PASS");
