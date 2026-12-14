import assert from 'node:assert/strict';
import { isAllowedFitoEndpoint } from '../fito-endpoint-security.mjs';

assert.equal(isAllowedFitoEndpoint('https://niumi-fito.example.workers.dev'), true);
assert.equal(isAllowedFitoEndpoint('https://niumi-fito.example.workers.dev/'), true);
assert.equal(isAllowedFitoEndpoint('http://niumi-fito.example.workers.dev'), false);
assert.equal(isAllowedFitoEndpoint('https://niumi-fito.example.workers.dev.attacker.test'), false);
assert.equal(isAllowedFitoEndpoint('https://attacker-niumi-fito.example.workers.dev'), false);
assert.equal(isAllowedFitoEndpoint('https://niumi-fito.example.workers.dev.evil'), false);
assert.equal(isAllowedFitoEndpoint('https://user:pass@niumi-fito.example.workers.dev'), false);
assert.equal(isAllowedFitoEndpoint('https://niumi-fito.example.workers.dev:8443'), false);
assert.equal(isAllowedFitoEndpoint('https://niumi-fito.example.workers.dev/path'), false);
assert.equal(isAllowedFitoEndpoint('https://niumi-fito.example.workers.dev/?token=secret'), false);
assert.equal(isAllowedFitoEndpoint('not a url'), false);
console.log('PASS: Fito endpoint accepts only HTTPS niumi-fito workers.dev origins without credentials, ports, paths, queries or fragments.');
