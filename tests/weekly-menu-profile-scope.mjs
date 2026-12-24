import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../app.js", import.meta.url), "utf8");
const start = source.indexOf("async function initWeeklyMenu(){");
const end = source.indexOf("let routineDraft", start);
assert.ok(start >= 0 && end > start, "weekly menu initializer must remain discoverable");
const scope = source.slice(start, end);

assert.match(scope, /const profileId=activeProfileId,isCurrentProfile=\(\)=>profileId===activeProfileId;/,
  "weekly menu must capture the profile before its first await");
assert.doesNotMatch(scope, /allRecords\(\)/,
  "weekly menu must never read the currently active profile implicitly");
assert.doesNotMatch(scope, /getPref\(["'][^,"']+["']\)/,
  "weekly menu preferences must always specify the captured profile");
assert.doesNotMatch(scope, /setPref\(["'][^,]+["'],[^,;]+\)/,
  "weekly menu preference writes must always specify the captured profile");
assert.doesNotMatch(scope, /filterDuplicateWeeklyPlans\([^;\n]*activeProfileId/,
  "duplicate checks must use the captured profile");
assert.match(scope, /saveRecord\(\{id:crypto\.randomUUID\?crypto\.randomUUID\(\):String\(Date\.now\(\)\+Math\.random\(\)\),\.\.\.candidate,createdAt:now,updatedAt:now,source:"local"\},profileId\)/,
  "generated weekly plans must be saved to the captured profile");
assert.match(scope, /saveRecord\(\{id:nutritionId,kind:"nutricion",profileId,data:nutrition,createdAt:timestamp,updatedAt:timestamp,source:"planned-meal"\},profileId\)/,
  "consumption records must be saved to the captured profile");
assert.match(scope, /if\(!isCurrentProfile\(\)\)return;await setPref\("weeklyMenuPreferences"/,
  "preference writes must abort when the active profile changes");
assert.match(scope, /const boardRecords=await allRecords\(profileId\);if\(!isCurrentProfile\(\)\)return;/,
  "board rendering must discard stale profile reads");

console.log("Weekly menu profile-scope checks passed.");
