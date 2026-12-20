import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const rules = await readFile(new URL("../firebase/firestore.rules", import.meta.url), "utf8");
for (const fragment of [
  "function validFamilyEncryptedRecord(recordId)",
  "function validFamilyEncryptedPreference(preferenceId)",
  "NIUMI-FAMILY-DATA",
  "store', '') == 'records",
  "store', '') == 'preferences",
  "validFamilyEncryptedRecord(recordId)",
  "validFamilyEncryptedPreference(preferenceId)",
  "activeMember('niumioax-main')"
]) assert.ok(rules.includes(fragment), "Missing Firestore rule contract: " + fragment);
assert.ok(!rules.includes(".startsWith("), "Firestore Rules must use supported string predicates.");
console.log("NIÚMI Firestore encrypted-envelope rule contract: PASS (static contract only; emulator not run)");
