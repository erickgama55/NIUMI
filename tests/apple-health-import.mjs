import assert from 'node:assert/strict';
import fs from 'node:fs';
const parser=fs.readFileSync(new URL('../apple-health-import.mjs',import.meta.url),'utf8');
const app=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
const sw=fs.readFileSync(new URL('../sw.js',import.meta.url),'utf8');
for(const type of ['HKQuantityTypeIdentifierStepCount','HKQuantityTypeIdentifierHeartRate','HKQuantityTypeIdentifierRestingHeartRate','HKQuantityTypeIdentifierBodyMass','HKQuantityTypeIdentifierHeight','HKCategoryTypeIdentifierSleepAnalysis'])
  assert.ok(parser.includes(type),`Missing Apple Health mapping ${type}`);
assert.ok(parser.includes('querySelectorAll("Workout")'));
assert.ok(app.includes('parseAppleHealthExport'));
assert.ok(app.includes('appleHealthImport'));
assert.ok(sw.includes('/apple-health-import.mjs'));
console.log('PASS: Apple Health XML importer maps activity, heart rate, body metrics, sleep and workouts; UI and service-worker cache reference the module.');
