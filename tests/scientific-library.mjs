import assert from "node:assert/strict";
import {
  SCIENTIFIC_SOURCES, SCIENTIFIC_RULES, EVIDENCE_LEVELS, SCIENTIFIC_DOMAINS,
  getScientificSource, explainRule, rulesForDomain,
  recommendScientificRules, primaryRuleForSurface,
} from "../scientific-library.mjs";
import { scientificWhyMarkup, curatedLibraryMarkup } from "../scientific-ui.mjs";

// Integridad de la biblioteca: ids únicos y fuentes reales verificables.
const sourceIds = SCIENTIFIC_SOURCES.map((item) => item.id);
assert.equal(new Set(sourceIds).size, sourceIds.length, "source ids must be unique");
for (const item of SCIENTIFIC_SOURCES) {
  assert.ok(item.citation && item.year >= 2000 && item.type && item.population && item.limitations,
    `source ${item.id} must declare citation, year, type, population and limitations`);
  assert.ok(item.doi ? /^10\.\d{4,9}\/\S+$/.test(item.doi) : /^https:\/\//.test(item.url),
    `source ${item.id} must carry a DOI or stable https URL`);
  assert.ok(item.url.startsWith("https://"), `source ${item.id} URL must be https`);
}

const ruleIds = SCIENTIFIC_RULES.map((item) => item.id);
assert.equal(new Set(ruleIds).size, ruleIds.length, "rule ids must be unique");
for (const item of SCIENTIFIC_RULES) {
  assert.ok(SCIENTIFIC_DOMAINS.includes(item.domain), `rule ${item.id} domain must be valid`);
  assert.ok(EVIDENCE_LEVELS.includes(item.evidence), `rule ${item.id} evidence level must be valid`);
  assert.ok(item.recommendation.length > 30 && item.caution.length > 20,
    `rule ${item.id} must explain itself and declare caution`);
  assert.ok(item.sourceIds.length >= 1, `rule ${item.id} must cite at least one source`);
  for (const sourceId of item.sourceIds) {
    assert.ok(getScientificSource(sourceId), `rule ${item.id} cites unknown source ${sourceId}`);
  }
  if (item.range.min != null && item.range.max != null) {
    assert.ok(item.range.min <= item.range.max, `rule ${item.id} range must be coherent`);
  }
  const explained = explainRule(item.id);
  assert.equal(explained.sources.length, item.sourceIds.length, `rule ${item.id} must explain with all its sources`);
}
for (const domain of SCIENTIFIC_DOMAINS) {
  assert.ok(rulesForDomain(domain).length >= 1, `domain ${domain} must have rules`);
}

// Honestidad: lo débil se declara débil, sin hora mágica de comer.
assert.equal(explainRule("sleep-meal-timing").rule.evidence, "baja");
assert.match(explainRule("nutrition-timing").rule.recommendation, /No hay una hora universal/);
assert.match(explainRule("training-effort-rir").rule.caution, /no un umbral demostrado/);

// Motor: reglas correctas por objetivo y contexto, ninguna sin fuente.
const strength = recommendScientificRules({ goal: "fuerza", weightKg: 80 });
assert.ok(strength.some((item) => item.ruleId === "training-strength-load"), "strength goal must surface load rule");
const protein = strength.find((item) => item.ruleId === "nutrition-protein-daily");
assert.match(protein.recommendation, /112–160 g\/día/, "protein range must personalize from weight");
const deficit = recommendScientificRules({ goal: "perdida_grasa", weightKg: 80 });
assert.match(deficit.find((item) => item.ruleId === "nutrition-protein-daily").recommendation, /184–248 g\/día/,
  "deficit protein range must use the trained-deficit range");
const noWeight = recommendScientificRules({ goal: "salud" });
assert.ok(!/\d+–\d+ g\/día/.test(noWeight.find((item) => item.ruleId === "nutrition-protein-daily").recommendation),
  "without weight the engine must not invent grams");
for (const item of [...strength, ...deficit, ...noWeight]) {
  assert.ok(item.sources.length >= 1 && item.sources.every((s) => s.url.startsWith("https://")),
    `recommendation ${item.ruleId} must always carry a verifiable source`);
}
assert.equal(primaryRuleForSurface("sueno").rule.id, "sleep-duration");
assert.equal(primaryRuleForSurface("hoy", { sleepHours: 5.5 }).rule.id, "sleep-duration");
assert.equal(primaryRuleForSurface("entrenamiento", { goal: "fuerza" }).rule.id, "training-strength-load");

// UI: un «Por qué» desplegable, escapado, con enlace seguro; vacío sin reglas.
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const why = scientificWhyMarkup(["nutrition-protein-daily"], esc);
assert.match(why, /<details class="scientific-why"><summary>Por qué ·/);
assert.match(why, /rel="noopener noreferrer"/);
assert.match(why, /10\.1186\/s12970-017-0177-8/);
assert.equal(scientificWhyMarkup([], esc), "");
assert.equal(scientificWhyMarkup(["no-existe"], esc), "");
const library = curatedLibraryMarkup(esc);
assert.match(library, /Biblioteca científica curada/);
assert.match(library, /no verificadas/);
for (const item of SCIENTIFIC_RULES) assert.ok(library.includes(esc(item.title)), `library must list ${item.id}`);

console.log("PASS: scientific library integrity, engine and why-markup");
