import assert from "node:assert/strict";
import { resolveFirebaseRuntimeConfig } from "../firebase-runtime-config.mjs";

const previewHosts = [
  "f7bb3adf-niumi-app.erickgm55.workers.dev",
  "f036766b-niumi-app.erickgm55.workers.dev",
  "ABCDEF12-niumi-app.erickgm55.workers.dev"
];
for (const hostname of previewHosts) {
  const config = resolveFirebaseRuntimeConfig(hostname);
  assert.equal(config.projectId, "niumi-familyvault-test", `Preview must use test Firebase: ${hostname}`);
  assert.notEqual(config.projectId, "niumioax");
}
for (const hostname of ["niumi.app", "www.niumi.app", "localhost", "example.com"]) {
  assert.equal(resolveFirebaseRuntimeConfig(hostname).projectId, "niumioax", `Non-preview route must preserve production config: ${hostname}`);
}
assert.throws(() => resolveFirebaseRuntimeConfig("f7bb3adf-not-niumi.erickgm55.workers.dev"), /Firebase bloqueado/);
console.log("PASS: Cloudflare preview hostnames use isolated Firebase test project; non-preview routing is preserved.");
