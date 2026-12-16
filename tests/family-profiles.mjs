import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import {
  createFamilyAccessState, addFamilyProfile, authenticateFamilyProfile,
  authenticateFamilyAdmin, resetFamilyProfilePin, verifyPinCredential
} from "../family-profiles.mjs";

globalThis.crypto ||= webcrypto;
const now = Date.parse("2026-12-16T12:00:00.000Z");
let state = await createFamilyAccessState("135790");
assert.equal(state.profiles.length, 0);
state = await addFamilyProfile(state, { name: "Paty", pin: "246810" });
const paty = state.profiles[0];
assert.notEqual(paty.pin.hash, "246810");
assert.equal(await verifyPinCredential("246810", paty.pin), true);
assert.equal(await verifyPinCredential("000000", paty.pin), false);

let attempt = await authenticateFamilyProfile(state, paty.id, "000000", now);
assert.equal(attempt.authenticated, false);
state = attempt.state;
for (let i = 0; i < 4; i++) {
  attempt = await authenticateFamilyProfile(state, paty.id, "000000", now);
  state = attempt.state;
}
assert.equal(attempt.reason, "invalid");
attempt = await authenticateFamilyProfile(state, paty.id, "246810", now);
assert.equal(attempt.reason, "locked");
assert.ok(attempt.retryAt);

let admin = await authenticateFamilyAdmin(state, "135790", now);
assert.equal(admin.authenticated, true);
const reset = await resetFamilyProfilePin(state, paty.id, "135790", "112233", now);
assert.equal(reset.reset, true);
attempt = await authenticateFamilyProfile(reset.state, paty.id, "112233", now);
assert.equal(attempt.authenticated, true);

const denied = await resetFamilyProfilePin(state, paty.id, "999999", "112233", now);
assert.equal(denied.reset, false);
assert.equal(denied.reason, "invalid");
await assert.rejects(() => addFamilyProfile(state, { name: "X", pin: "123" }));
console.log("PASS: family profile PIN and lockout checks");
