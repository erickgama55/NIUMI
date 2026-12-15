import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

assert.match(app, /id="appleHealthFile"/, 'Apple Health file input must exist');
assert.match(app, /id="appleHealthPreview"/, 'Apple Health preview must exist');
assert.match(app, /id="appleHealthImport"/, 'Apple Health import button must exist');
assert.match(app, /\$\("#appleHealthFile"\)\?\.addEventListener\("change"/, 'file selection event must be wired');
assert.match(app, /\$\("#appleHealthImport"\)\?\.addEventListener\("click"/, 'import click event must be wired');

const start = app.indexOf('async function commitAppleHealthImport(){');
const end = app.indexOf('\nfunction bindPage(', start);
assert.ok(start >= 0 && end > start, 'commitAppleHealthImport function must be present');
const commit = app.slice(start, end);
assert.match(commit, /await getRecord\(record\.id\)[\s\S]*?await saveRecord\(record\)/, 'existing deterministic IDs must be checked before saving');
assert.match(commit, /catch\(error\)[\s\S]*?Importación interrumpida/, 'interrupted import must explain how to retry');
assert.match(commit, /finally\s*\{\s*if\(button\)button\.disabled=pendingAppleHealthRecords\.length===0;/, 'button must be re-enabled when pending records remain');
assert.ok(commit.indexOf('pendingAppleHealthRecords=[]') < commit.indexOf('catch(error)'), 'pending records must only be cleared after a complete import');

console.log('PASS: Apple Health UI controls are rendered and wired; interrupted imports retain pending records and re-enable retry.');
