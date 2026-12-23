// Markup del motor científico: línea «Por qué» desplegable y biblioteca
// curada. Sin DOM propio: devuelve strings escapados con el esc() de la app,
// igual que assessment-ui.mjs. Una recomendación por tarjeta, detalle plegado.

import { SCIENTIFIC_LIBRARY_VERSION, SCIENTIFIC_RULES, SCIENTIFIC_SOURCES, explainRule } from "./scientific-library.mjs";

const evidenceLabel = { alta: "Evidencia alta", moderada: "Evidencia moderada", baja: "Evidencia baja o mixta" };
const domainLabel = { entrenamiento: "Entrenamiento", nutricion: "Nutrición", sueno: "Sueño", hidratacion: "Hidratación", habitos: "Hábitos" };

function sourceLink(source, esc) {
  const label = source.doi ? `DOI ${source.doi}` : "Fuente oficial";
  return `<a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
}

function ruleBody(explained, esc) {
  const { rule, sources } = explained;
  const range = rule.range && rule.range.unit
    ? `<p><b>Rango:</b> ${rule.range.min != null ? esc(rule.range.min) : ""}${rule.range.min != null && rule.range.max != null ? "–" : ""}${rule.range.max != null ? esc(rule.range.max) : ""} ${esc(rule.range.unit)}</p>`
    : "";
  return `<p>${esc(rule.recommendation)}</p>${range}` +
    `<p><b>${esc(evidenceLabel[rule.evidence] || rule.evidence)}.</b> ${esc(rule.caution)}</p>` +
    sources.map((item) => `<p class="muted">${esc(item.citation)}<br>Población: ${esc(item.population)}. Limitaciones: ${esc(item.limitations)} ${sourceLink(item, esc)}</p>`).join("");
}

// Un solo «Por qué · fuente» desplegable por tarjeta, cerrado por defecto.
export function scientificWhyMarkup(ruleIds, esc) {
  const ids = (Array.isArray(ruleIds) ? ruleIds : [ruleIds]).filter(Boolean);
  const explained = ids.map(explainRule).filter(Boolean);
  if (!explained.length) return "";
  const first = explained[0];
  const summary = `Por qué · ${first.sources[0] ? first.sources[0].citation.split(".")[0] : "fuente"} · ${evidenceLabel[first.rule.evidence] || first.rule.evidence}`;
  return `<details class="scientific-why"><summary>${esc(summary)}</summary>` +
    explained.map((item) => `<div class="scientific-why-rule"><b>${esc(item.rule.title)}</b>${ruleBody(item, esc)}</div>`).join("") +
    `</details>`;
}

// Biblioteca curada de solo lectura para la página Fuentes. El registro
// personal del usuario vive debajo, distinguido como no verificado.
export function curatedLibraryMarkup(esc) {
  const domains = [...new Set(SCIENTIFIC_RULES.map((item) => item.domain))];
  const sections = domains.map((domain) => {
    const rules = SCIENTIFIC_RULES.filter((item) => item.domain === domain);
    return `<h4>${esc(domainLabel[domain] || domain)}</h4>` + rules.map((item) =>
      `<details class="scientific-why"><summary>${esc(item.title)} · ${esc(evidenceLabel[item.evidence] || item.evidence)}</summary>${ruleBody(explainRule(item.id), esc)}</details>`
    ).join("");
  }).join("");
  return `<article class="module-card"><h3>Biblioteca científica curada</h3>` +
    `<p>Reglas que NIÚMI usa para recomendar, cada una con su fuente verificable, población, limitaciones y nivel de evidencia. Versión ${esc(SCIENTIFIC_LIBRARY_VERSION)} · ${SCIENTIFIC_SOURCES.length} fuentes · ${SCIENTIFIC_RULES.length} reglas. Cuando la evidencia es débil o mixta, se declara; no se inventan referencias ni umbrales.</p>` +
    sections +
    `<p class="muted">Debajo puedes guardar tus propias fuentes personales; esas quedan marcadas como declaradas por ti y no verificadas, separadas de esta biblioteca curada.</p></article>`;
}
