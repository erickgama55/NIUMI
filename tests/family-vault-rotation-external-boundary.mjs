import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
const backup = await readFile(new URL("../family-vault-backup.mjs", import.meta.url), "utf8");
const worker = await readFile(new URL("../fito-worker/worker.js", import.meta.url), "utf8");
const snapshot = await readFile(new URL("../family-vault-rotation-snapshot.mjs", import.meta.url), "utf8");

// With a vault configured, Fito must stay local and must not mutate remote
// preferences or consent. Its local history and memory remain profile-owned.
assert.match(app, /if\(vaultDescriptor\)return fitoLocalReply\(message\)/);
assert.match(app, /if\(vaultDescriptor\)throw new Error\("Fito IA remoto está pausado/);
assert.match(app, /if\(vaultDescriptor\)throw new Error\("El consentimiento remoto de Fito está pausado/);
assert.match(app, /async function fitoConversationHistory[\s\S]*allRecords\(\)[\s\S]*kind==="fitoDiario"/);
assert.match(app, /getPref\("fitoMemory"\)/);

// The remote Worker is a Firestore reader, not a versioned export adapter.
assert.match(worker, /async function loadFitoContext/);
assert.match(worker, /firestoreRequest\(queryUrl/);
assert.doesNotMatch(worker, /rotationSnapshot|exportSnapshot|snapshotRevision/i);

// Portable backup format currently contains only these payload domains.
// It must not be mistaken for a complete eight-domain Family Vault snapshot.
assert.match(backup, /familyAccessState: normalized\.state/);
assert.match(backup, /records: structuredClone\(records\)/);
assert.match(backup, /preferences: structuredClone\(preferences\)/);
assert.match(backup, /outbox: structuredClone\(outbox\)/);
assert.doesNotMatch(backup, /inboxCursors|vectorClocks|fito:/);

// Snapshot boundary refuses missing external backup/Fito manifests and does
// not accept an unversioned external snapshot.
assert.match(snapshot, /externalSnapshot\.revision/);
assert.match(snapshot, /Array\.isArray\(externalSnapshot\.backups\)/);
assert.match(snapshot, /Array\.isArray\(externalSnapshot\.fito\)/);

console.log("NIÚMI Family Vault external rotation boundary: PASS");
