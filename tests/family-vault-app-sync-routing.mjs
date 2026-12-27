import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../app.js", import.meta.url), "utf8");
const membershipStart = source.indexOf("async function refreshMembershipAndSync()");
const membershipEnd = source.indexOf("\nfunction authError", membershipStart);
assert.ok(membershipStart >= 0 && membershipEnd > membershipStart, "membership sync function must exist");
const membership = source.slice(membershipStart, membershipEnd);
const readyVaultBranch = membership.indexOf("vaultDescriptor&&vaultRuntime instanceof FamilyVaultRuntime&&vaultRuntime.state===\"ready\"");
const guardedSync = membership.indexOf("await syncAuthenticatedData(currentUser)", readyVaultBranch);
const legacySync = membership.indexOf("await mergeCloudData(currentUser)", readyVaultBranch);
assert.ok(readyVaultBranch >= 0, "ready Family Vault must have an explicit post-membership path");
assert.ok(guardedSync > readyVaultBranch, "unlock/recovery membership refresh must enter guarded sync");
assert.ok(legacySync < 0 || legacySync > guardedSync, "ready Family Vault must not reach legacy plaintext merge first");

const entryStart = source.indexOf("async function syncAuthenticatedData(");
const entryEnd = source.indexOf("\nasync function registerDevice", entryStart);
assert.ok(entryStart >= 0 && entryEnd > entryStart, "guarded sync entrypoint must exist");
const entry = source.slice(entryStart, entryEnd);
const vaultGuard = entry.indexOf("if(vaultDescriptor)");
const vaultTransport = entry.indexOf("runFamilyVaultSyncOnce()", vaultGuard);
const legacyFallback = entry.indexOf("return mergeCloudData(user)", vaultGuard);
assert.ok(vaultGuard >= 0 && vaultTransport > vaultGuard, "configured vault must use encrypted transport");
assert.ok(legacyFallback > vaultTransport, "legacy merge is only a fallback for non-vault accounts");

const retry = source.includes('queueMicrotask(() => syncAuthenticatedData(user).catch');
assert.equal(retry, true, "queued sync retries must preserve the guarded entrypoint");
assert.match(source, /const FAMILY_VAULT_SYNC_ENABLED=false;/, "production sync remains gated pending real-device validation");

console.log("NIÚMI Family Vault app unlock and guarded sync routing: PASS");
