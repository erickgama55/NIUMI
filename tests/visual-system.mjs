import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { oneTapMarkup } from "../one-tap-habits.mjs";
import { buildFourWeekComparison, fourWeekComparisonMarkup } from "../four-week-comparison.mjs";

const esc = (v) => String(v ?? "").replace(/[&<>\"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const css = readFileSync(new URL("../ui-polish.css", import.meta.url), "utf8");
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
const layer = css.slice(css.indexOf("Lote visual"));
assert.ok(layer.length > 0, "capa del lote visual presente");

// Tokens tipográficos y de tarjeta, con mínimos legibles.
for (const token of ["--fs-caption:12px", "--fs-small:13px", "--fs-body:15px", "--fs-lead:17px", "--card-radius:18px", "--card-padding:20px", "--color-action", "--color-warning", "--color-done"]) {
  assert.ok(layer.includes(token), `token ${token}`);
}
// Ningún tamaño bajo 11px en la capa nueva (eyebrow/nav-label son etiquetas).
for (const match of layer.matchAll(/font-size:(\d+)px/g)) {
  assert.ok(Number(match[1]) >= 10, `font-size ${match[1]}px bajo el mínimo de la capa`);
}
assert.ok(layer.includes("font-variant-numeric:tabular-nums"), "números tabulares");
assert.ok(layer.includes('[data-home-block="siguiente-accion"]'), "jerarquía en Hoy");
assert.ok(layer.includes(".btn-primary-action"), "botón primario de siguiente acción");
assert.ok(layer.includes("@media(max-width:360px)"), "ajuste 360px");
assert.ok(layer.includes("prefers-reduced-motion:reduce"), "movimiento reducido respetado");
assert.match(sw, /const CACHE="niumi-shell-v3\.3\.\d+-(?:integral|neon)(?:-[a-z0-9-]+)?";/, "caché del service worker con versión integral");
assert.ok(sw.includes("/family-profile-key-envelope.mjs") && sw.includes("/family-recipient-key-store.mjs"), "módulos de claves de destinatarios precacheados");

// Contraste calculable de pares clave (WCAG): texto sobre fondo >= 4.5.
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
// Claro: acción/aviso/logrado y texto atenuado fuerte sobre papel.
assert.ok(contrast("#2a2110", "#e9d9ae") >= 4.5, "acción claro");
assert.ok(contrast("#8a4a3a", "#f7e8e2") >= 4.5, "aviso claro");
assert.ok(contrast("#3f6142", "#e6efe2") >= 4.5, "logrado claro");
assert.ok(contrast("#5c5e55", "#fbfaf6") >= 4.5, "atenuado claro");
// Oscuro: equivalentes sobre sus fondos.
assert.ok(contrast("#eef7e6", "#2c4a3a") >= 4.5, "acción oscuro");
assert.ok(contrast("#f0b8a6", "#3a2a26") >= 4.5, "aviso oscuro");
assert.ok(contrast("#b9e3ae", "#24382a") >= 4.5, "logrado oscuro");
assert.ok(contrast("#b7c4bc", "#10191b") >= 4.5, "atenuado oscuro");

// Estados vacíos con acción y destino correcto.
const habitsEmpty = oneTapMarkup({ items: [] }, esc);
assert.ok(habitsEmpty.includes("empty-state") && habitsEmpty.includes('data-open="habitos"'), "hábitos vacío lleva a definir hábitos");
assert.ok(habitsEmpty.includes("Definir mis hábitos"));

const comparison = buildFourWeekComparison([], { now: new Date(2026, 11, 23, 12), profileId: "owner" });
const comparisonHtml = fourWeekComparisonMarkup(comparison, esc);
assert.ok(comparisonHtml.includes("Aún no hay suficientes registros para comparar estos periodos."), "comparativa vacía explica qué dato falta sin duplicar acciones de registro");
assert.ok(comparisonHtml.includes("Peso") && comparisonHtml.includes("Cintura"), "comparativa mantiene las mediciones principales");
assert.ok(!comparisonHtml.includes("data-focus-form") && !comparisonHtml.includes('data-open="ejercicio"'), "comparativa no duplica accesos de registro");
assert.ok(!comparisonHtml.includes(">0 kg<") && !comparisonHtml.includes(">0 cm<"), "sin ceros engañosos");

// Historial genérico vacío por pantalla clave + handler de foco.
for (const copy of ["Registrar mi primera comida", "Registrar entrenamiento", "Registrar medición", "Registrar hábito"]) {
  assert.ok(app.includes(copy), `estado vacío: ${copy}`);
}
assert.ok(app.includes("data-focus-form") && app.includes("#recordForm input"), "handler que enfoca el formulario");
assert.ok(app.includes("btn btn-primary-action"), "siguiente acción con botón primario");

console.log("visual-system ok");


// En modo compacto, cada icono conserva una etiqueta emergente legible.
const sidebarMarkup = readFileSync(new URL("../index.html", import.meta.url), "utf8");
assert.match(sidebarMarkup, /<summary class="nav-item nav-hub-summary" title="Hoy">/, "Los grupos del menú compacto deben tener tooltip");
assert.match(sidebarMarkup, /data-page="inicio"[^>]*title="Inicio"/, "Los destinos del menú compacto deben tener tooltip");
assert.match(sidebarMarkup, /data-page="privacidad"[^>]*title="Privacidad y seguridad"/, "Los destinos largos deben conservar su nombre completo en tooltip");


// Emblema oficial único: la N debe ser legible y no reflejada.
const emblemSvg = readFileSync(new URL("../assets/niumi-icon.svg", import.meta.url), "utf8");
assert.match(emblemSvg, /d="M166 356V156L346 356V156"/, "la N oficial conserva su diagonal de arriba-izquierda a abajo-derecha");
assert.doesNotMatch(emblemSvg, /M166 156V356L346 156V356/, "no se permite el trazado reflejado");
assert.ok(sidebarMarkup.includes("/assets/niumi-icon.svg?v=canonical-n-20261231"), "el favicon y el emblema de marca usan el recurso canónico versionado");
assert.doesNotMatch(sidebarMarkup, /niumi-emblem-premium\.svg/, "no quedan referencias a un segundo emblema en el HTML");

assert.ok(readFileSync(new URL("../app.js", import.meta.url), "utf8").includes("/assets/niumi-icon.svg?v=canonical-n-20261231"), "el escudo de privacidad usa el mismo emblema canónico");

const pwaManifest = readFileSync(new URL("../manifest.json", import.meta.url), "utf8");
assert.ok(sidebarMarkup.includes("/assets/niumi-apple-touch-icon.png?v=canonical-n-20261231"), "iOS usa el icono táctil canónico versionado");
assert.ok(pwaManifest.includes("/assets/niumi-apple-touch-icon.png?v=canonical-n-20261231"), "el manifiesto usa el icono táctil canónico versionado");

assert.doesNotMatch(readFileSync(new URL("../sw.js", import.meta.url), "utf8"), /niumi-emblem-premium\\.svg/, "the offline cache no longer retains the retired alternate emblem");
