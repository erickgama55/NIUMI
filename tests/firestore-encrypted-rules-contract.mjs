import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const rules = await readFile(new URL("../firebase/firestore.rules", import.meta.url), "utf8");
assert.match(rules, /function validFamilyEncryptedRecord\(recordId\)/);
assert.match(rules, /function validFamilyEncryptedPreference\(preferenceId\)/);
assert.match(rules, /packet\.get\(\x27application\x27, '\x27\) == 'NIUMI-FAMILY-DATA'/);
assert.match(rules, /packet\.get\(\x27store\x27, '\x27\) == 'records'/);
assert.match(rules, /packet\.get\(\x27store\x27, '\x27\) == 'preferences'/);
assert.match(rules, /allow create, update: if signedIn\(\) && request\.auth\.uid == uid/);
assert.match(rules, /validFamilyEncryptedRecord\(recordId\)/);
assert.match(rules, /validFamilyEncryptedPreference\(preferenceId\)/);
assert.match(rules, /allow read: if signedIn\(\) && request\.auth\.uid == uid && activeMember\(\x27niumioax-main\x27\);/);
console.log("NIÚMI Firestore encrypted-envelope rule contract: PASS (static contract only; emulator not run)");
