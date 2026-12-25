import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const readme = read("README.md");
const deployment = read("DEPLOYMENT.md");
const html = read("index.html");
const sw = read("sw.js");
const audit = read("docs/AUDITORIA-INTEGRAL-2026-12-25.md");

assert.ok(html.includes("versión 3.3.0"), "The app's declared UI version must remain explicit.");
assert.ok(sw.includes("niumi-shell-v3.3.50-integral-paso3-paso4"),
  "The service-worker cache identifier must remain independently versioned.");
assert.ok(!readme.includes("# NIÚMI 3.2.3") && !readme.includes("# NIÚMI 3.2.5"),
  "README must not present historical headings as the current release.");
assert.ok(!deployment.includes("# Despliegue y actualización de NIÚMI 3.2.5"),
  "Deployment guide must not present 3.2.5 as current.");
assert.ok(deployment.includes("release aprobado"), "Deployment must require the approved release.");
for (const area of ["Línea base y arquitectura", "Versiones y documentación", "Nutrición y entrenamiento",
  "Aislamiento de perfiles", "Inventario, recetas y menú semanal", "Experiencia móvil / Safari",
  "Consolidación", "Validación automatizada"]) {
  assert.ok(audit.includes(area), `Audit is missing point: ${area}`);
}
assert.ok(audit.includes("no se puede afirmar que Family Vault haya completado"),
  "The report must not overstate Family Vault migration readiness.");
console.log("PASS: documentation version claims and eight-point audit evidence are consistent.");
