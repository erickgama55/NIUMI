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


const transportStart = source.indexOf("async function runFamilyVaultSyncOnce()");
const transportEnd = source.indexOf("\nasync function restoreOwnerScopedRoutingIfActive", transportStart);
assert.ok(transportStart >= 0 && transportEnd > transportStart, "owner transport function must exist");
const transport = source.slice(transportStart, transportEnd);
const disabledGate = transport.indexOf("if(!FAMILY_VAULT_SYNC_ENABLED)");
const disabledReturn = transport.indexOf('return {status:"disabled",uploaded:0,downloaded:0,applied:0,productionSyncActivated:false};');
const firstSideEffect = transport.indexOf("await vaultRuntime.assertOwnerIdentity");
assert.ok(disabledGate >= 0 && disabledReturn > disabledGate, "disabled owner transport must return an explicit fail-closed result");
assert.ok(firstSideEffect < 0 || disabledReturn < firstSideEffect, "disabled owner transport must stop before identity checks, Firebase initialization, or network access");
assert.ok(!transport.includes("mergeCloudData"), "disabled Family Vault transport must never fall back to plaintext cloud merge");
assert.ok(entry.includes('setCloudStatus(result.status==="disabled"'), "the UI must disclose that encrypted transport remains disabled");

const retry = source.includes('queueMicrotask(() => syncAuthenticatedData(user).catch');
assert.equal(retry, true, "queued sync retries must preserve the guarded entrypoint");
assert.match(source, /const FAMILY_VAULT_SYNC_ENABLED=false;/, "production sync remains gated pending real-device validation");


const recipientOpenStart = source.indexOf('$("#familyRecipientOpenProfile")?.addEventListener("click"');
const recipientOpenEnd = source.indexOf('$("#familyRecipientCloseProfile")?.addEventListener("click"', recipientOpenStart);
assert.ok(recipientOpenStart >= 0 && recipientOpenEnd > recipientOpenStart, "recipient shared-profile open handler must exist");
const recipientOpen = source.slice(recipientOpenStart, recipientOpenEnd);
assert.match(recipientOpen, /activeRecipientStorageContext\.activate/, "recipient profile must be activated only after explicit open");
assert.match(recipientOpen, /await syncAuthenticatedData\(currentUser\)/, "opening an accepted recipient profile must enter the guarded sync route");
assert.match(source, /enabled:FAMILY_VAULT_SYNC_ENABLED/, "recipient transport must inherit the global fail-closed production gate");

const recipientSyncStart = source.indexOf("async function syncActiveRecipientProfile()");
const recipientSyncEnd = source.indexOf("\nfunction bindConnectivity", recipientSyncStart);
assert.ok(recipientSyncStart >= 0 && recipientSyncEnd > recipientSyncStart, "recipient sync function must exist");
const recipientSync = source.slice(recipientSyncStart, recipientSyncEnd);
const recipientDisabledGate = recipientSync.indexOf("if(!FAMILY_VAULT_SYNC_ENABLED)");
const recipientDisabledReturn = recipientSync.indexOf('return {status:"disabled",uploaded:0,downloaded:0,applied:0,productionSyncActivated:false};');
const recipientFirebaseInit = recipientSync.indexOf("await initializeFirebase()");
assert.ok(recipientDisabledGate >= 0 && recipientDisabledReturn > recipientDisabledGate, "disabled recipient transport must return an explicit fail-closed result");
assert.ok(recipientFirebaseInit < 0 || recipientDisabledReturn < recipientFirebaseInit, "disabled recipient sync must stop before Firebase initialization");



const migrationControlsStart = source.indexOf("async function bindFamilyOwnerMigration()");
const migrationControlsEnd = source.indexOf("\nasync function bindFamilyOwnerMigration", migrationControlsStart + 1);
assert.ok(migrationControlsStart >= 0 && migrationControlsEnd > migrationControlsStart, "owner-scoped migration controls must exist");
const migrationControls = source.slice(migrationControlsStart, migrationControlsEnd);
assert.ok(migrationControls.includes("createFamilyVaultOwnerScopedMigration("), "the app must use the authenticated runtime migration coordinator");
assert.ok(migrationControls.includes("await migration.stageAndVerify()"), "the preparation action must stage and verify the seven datasets");
assert.ok(migrationControls.includes('result.status!=="verified"'), "the app must reject an incomplete migration result");
assert.ok(migrationControls.includes("runtime.activateOwnerScopedCutover("), "activation must use the runtime's authenticated atomic cutover");
assert.ok(migrationControls.includes("runtime.enableOwnerScopedRouting("), "successful activation must validate and enable owner-scoped local routing");
assert.ok(migrationControls.indexOf('if(result.status!=="verified"') < migrationControls.indexOf("activate.disabled=false"), "activation must remain unavailable until staging is verified");
assert.ok(migrationControls.includes('currentMembership?.role!=="admin"'), "both preparation and activation must require an active administrator membership");

console.log("NIÚMI Family Vault app owner/recipient guarded sync routing: PASS");
