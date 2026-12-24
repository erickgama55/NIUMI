// Mapa muscular de los últimos 7 días.
//
// Cálculo puro sobre registros del perfil activo: series efectivas por grupo
// (directo 1, indirecto 0.5, cuantificación fraccionaria de Pelland 2025 vía
// la regla training-hypertrophy-volume). Sin registros no se inventa trabajo:
// estado vacío honesto. Los rangos por objetivo/nivel son una escala práctica
// declarada sobre esa regla, no un óptimo demostrado ni promesa de resultados.

import { EXERCISE_CATALOG, getExercise } from "./training-catalog.mjs";
import { scientificWhyMarkup } from "./scientific-ui.mjs";

export const MUSCLE_GROUPS = Object.freeze([
  { id: "pecho", label: "Pecho", muscles: ["pectoral", "pectoral superior"] },
  { id: "espalda", label: "Espalda", muscles: ["dorsal", "espalda media", "espalda baja"] },
  { id: "hombro", label: "Hombro", muscles: ["hombro", "hombro anterior", "hombro lateral", "hombro posterior"] },
  { id: "biceps", label: "Bíceps", muscles: ["bíceps"] },
  { id: "triceps", label: "Tríceps", muscles: ["tríceps"] },
  { id: "cuadriceps", label: "Cuádriceps", muscles: ["cuádriceps"] },
  { id: "isquiosurales", label: "Isquiosurales", muscles: ["isquiosurales"] },
  { id: "gluteo", label: "Glúteo", muscles: ["glúteo"] },
  { id: "pantorrilla", label: "Pantorrilla", muscles: ["pantorrilla"] },
  { id: "core", label: "Core", muscles: ["core"] },
].map((group) => Object.freeze({ ...group, muscles: Object.freeze(group.muscles) })));

const GROUP_BY_MUSCLE = new Map();
for (const group of MUSCLE_GROUPS) {
  for (const muscle of group.muscles) GROUP_BY_MUSCLE.set(muscle, group.id);
}

// Rango orientativo de series efectivas/semana por grupo. Hipertrofia
// intermedio/avanzado usa el piso de la regla citada (10–20); principiante y
// los demás objetivos escalan ese piso como heurística práctica declarada
// (menos volumen para sostener técnica y adherencia), no como umbral probado.
const TARGETS = Object.freeze({
  hipertrofia: { principiante: [6, 16], intermedio: [10, 20], avanzado: [10, 20] },
  fuerza: { principiante: [4, 12], intermedio: [6, 16], avanzado: [6, 16] },
  potencia: { principiante: [3, 10], intermedio: [4, 12], avanzado: [4, 12] },
  salud: { principiante: [4, 12], intermedio: [4, 14], avanzado: [6, 16] },
});

export function muscleMapTarget(goal = "salud", level = "principiante") {
  const byLevel = TARGETS[goal] || TARGETS.salud;
  const [min, max] = byLevel[level] || byLevel.principiante;
  return Object.freeze({ min, max, goal: TARGETS[goal] ? goal : "salud", level: byLevel[level] ? level : "principiante" });
}

const STATUS = Object.freeze({
  sin_trabajo: "Sin trabajo",
  bajo: "Bajo",
  en_rango: "En rango",
  alto: "Alto",
});

function statusFor(sets, target) {
  if (!(sets > 0)) return "sin_trabajo";
  if (sets < target.min) return "bajo";
  if (sets > target.max) return "alto";
  return "en_rango";
}

// Peso por grupo dentro de un ejercicio: si dos músculos del mismo grupo
// aparecen (dorsal + espalda media), cuenta el mayor, no la suma.
function groupWeights(exercise) {
  const weights = new Map();
  const add = (muscles, weight) => {
    for (const muscle of muscles || []) {
      const groupId = GROUP_BY_MUSCLE.get(muscle);
      if (!groupId) continue;
      weights.set(groupId, Math.max(weights.get(groupId) || 0, weight));
    }
  };
  add(exercise.primaryMuscles, 1);
  add(exercise.secondaryMuscles, 0.5);
  return weights;
}

const normalizeName = (value) => String(value || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("es-MX").replace(/\s+/g, " ");
const EXERCISE_BY_NAME = new Map(EXERCISE_CATALOG.map((item) => [normalizeName(item.name), item]));
const exerciseByName = (name) => EXERCISE_BY_NAME.get(normalizeName(name)) || null;
const intIn = (value, min, max) => {
  const parsed = typeof value === "boolean" ? null : Number(value);
  return Number.isFinite(parsed) && Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : null;
};

export function buildMuscleMap({ records = [], profileId = "owner", goal = "salud", level = "principiante", now = new Date() } = {}) {
  const end = now instanceof Date ? now.getTime() : Date.parse(now);
  const endMs = Number.isFinite(end) ? end : Date.now();
  const startMs = endMs - 7 * 86400000;
  const target = muscleMapTarget(goal, level);
  const totals = new Map(MUSCLE_GROUPS.map((group) => [group.id, 0]));
  let sessions = 0;
  let lastSessionAt = null;

  const addExercise = (exercise, setCount) => {
    if (!exercise || !(setCount > 0)) return false;
    let counted = false;
    for (const [groupId, weight] of groupWeights(exercise)) {
      totals.set(groupId, totals.get(groupId) + setCount * weight);
      counted = true;
    }
    return counted;
  };

  const seenIds = new Set(), seenContent = new Set();
  for (const record of records || []) {
    if (record?.kind !== "ejercicio") continue;
    // Perfil antes de deduplicar: un id ajeno no bloquea la sesión propia.
    if ((record.profileId || "owner") !== profileId) continue;
    // Duplicado por id o por contenido exacto (reintento de sync) cuenta una vez.
    const recordId = String(record.id ?? "").trim();
    if (recordId) {
      if (seenIds.has(recordId)) continue;
      seenIds.add(recordId);
    }
    let fingerprint = "";
    try {
      fingerprint = [record.profileId || "owner", record.createdAt, JSON.stringify(record.data || {})].join("|");
    } catch { fingerprint = ""; }
    if (fingerprint) {
      if (seenContent.has(fingerprint)) continue;
      seenContent.add(fingerprint);
    }
    const at = Date.parse(record.createdAt);
    // Ventana de 7 días: el día 8 queda fuera y el futuro no cuenta.
    if (!Number.isFinite(at) || at < startMs || at > endMs) continue;
    let counted = false;
    const detailed = Array.isArray(record.data?.exerciseSets) ? record.data.exerciseSets : [];
    if (detailed.length) {
      for (const entry of detailed) {
        if (!entry || typeof entry !== "object") continue;
        // La serie isométrica (segundos) también cuenta en el mapa.
        const sets = (Array.isArray(entry.sets) ? entry.sets : []).filter((set) =>
          intIn(set?.reps, 1, 1000) !== null
          || (Number(set?.seconds) > 0 && Number(set?.seconds) <= 86400 && typeof set?.seconds !== "boolean")).length;
        counted = addExercise(getExercise(entry.exerciseId) || exerciseByName(entry.name), sets) || counted;
      }
    } else if (Array.isArray(record.data?.exercises)) {
      for (const entry of record.data.exercises) {
        if (!entry || typeof entry !== "object") continue;
        // reps puede venir como "30s" en isométricos legados: cuenta igual.
        const reps = Number.parseFloat(entry.reps);
        if (Number.isFinite(reps) && reps <= 0) continue;
        // Series legadas enteras y acotadas: 2.5 o 1e308 no son series.
        counted = addExercise(exerciseByName(entry.name), intIn(entry.sets, 1, 100) || 0) || counted;
      }
    }
    if (counted) {
      sessions += 1;
      if (lastSessionAt === null || at > lastSessionAt) lastSessionAt = at;
    }
  }

  const groups = MUSCLE_GROUPS.map((group, index) => {
    const sets = Math.round((totals.get(group.id) || 0) * 2) / 2;
    const status = statusFor(sets, target);
    return Object.freeze({
      id: group.id, label: group.label, index, sets,
      status, statusLabel: STATUS[status],
    });
  });
  const totalSets = groups.reduce((sum, group) => sum + group.sets, 0);
  const empty = sessions === 0 || totalSets === 0;

  const low = groups
    .filter((group) => group.status === "sin_trabajo" || group.status === "bajo")
    .sort((a, b) => a.sets - b.sets || a.index - b.index);
  const high = groups.filter((group) => group.status === "alto");

  let balance;
  if (empty) {
    balance = "Aún sin series registradas en los últimos 7 días. Registra una sesión y el mapa se llena solo; no estimamos trabajo que no registraste.";
  } else if (low.length) {
    const names = low.slice(0, 3).map((group) => group.label.toLowerCase());
    const listed = names.length > 1
      ? `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`
      : names[0];
    balance = `${listed.charAt(0).toUpperCase()}${listed.slice(1)} flojos esta semana` +
      `${low.length > 3 ? ", entre otros" : ""} (bajo el rango de ${target.min}–${target.max} series efectivas para tu objetivo y nivel).`;
    if (high.length) {
      balance += ` ${high.map((group) => group.label).join(", ")} va alto: más volumen no siempre suma, vigila recuperación.`;
    }
  } else if (high.length) {
    balance = `Ningún grupo flojo esta semana; ${high.map((group) => group.label.toLowerCase()).join(", ")} va alto: más volumen no siempre suma, vigila recuperación.`;
  } else {
    balance = "Equilibrio en rango esta semana para tu objetivo y nivel.";
  }

  return Object.freeze({
    groups: Object.freeze(groups),
    target,
    sessions,
    totalSets,
    empty,
    balance,
    windowStart: new Date(startMs).toISOString(),
    windowEnd: new Date(endMs).toISOString(),
    lastSessionAt: lastSessionAt === null ? null : new Date(lastSessionAt).toISOString(),
    ruleIds: Object.freeze(["training-hypertrophy-volume", "training-frequency"]),
    note: "Series efectivas de los últimos 7 días: directo cuenta 1 e indirecto 0.5. El rango por objetivo y nivel escala el piso de la regla citada como heurística práctica, no es un óptimo demostrado.",
  });
}

const formatSets = (sets) => Number.isInteger(sets) ? String(sets) : sets.toFixed(1).replace(".", ",");

// Silueta esquemática frente/espalda. Es decorativa (aria-hidden): la lista
// textual de abajo lleva los mismos datos con valores y estado.
function bodySvg(map, esc) {
  const statusOf = (id) => map.groups.find((group) => group.id === id)?.status || "sin_trabajo";
  const zone = (id, shape) => shape.replace("ZONE", `muscle-zone muscle-${statusOf(id)}`);
  const front = [
    zone("hombro", `<ellipse class="ZONE" cx="34" cy="42" rx="10" ry="8"/><ellipse class="ZONE" cx="76" cy="42" rx="10" ry="8"/>`),
    zone("pecho", `<rect class="ZONE" x="40" y="40" width="30" height="18" rx="7"/>`),
    zone("biceps", `<rect class="ZONE" x="26" y="50" width="9" height="24" rx="4"/><rect class="ZONE" x="75" y="50" width="9" height="24" rx="4"/>`),
    zone("core", `<rect class="ZONE" x="44" y="60" width="22" height="24" rx="6"/>`),
    zone("cuadriceps", `<rect class="ZONE" x="39" y="88" width="13" height="38" rx="6"/><rect class="ZONE" x="58" y="88" width="13" height="38" rx="6"/>`),
    zone("pantorrilla", `<rect class="ZONE" x="41" y="130" width="10" height="28" rx="5"/><rect class="ZONE" x="59" y="130" width="10" height="28" rx="5"/>`),
  ].join("");
  const back = [
    zone("hombro", `<ellipse class="ZONE" cx="144" cy="42" rx="10" ry="8"/><ellipse class="ZONE" cx="186" cy="42" rx="10" ry="8"/>`),
    zone("espalda", `<rect class="ZONE" x="150" y="40" width="30" height="34" rx="8"/>`),
    zone("triceps", `<rect class="ZONE" x="136" y="50" width="9" height="24" rx="4"/><rect class="ZONE" x="185" y="50" width="9" height="24" rx="4"/>`),
    zone("gluteo", `<rect class="ZONE" x="150" y="76" width="30" height="16" rx="7"/>`),
    zone("isquiosurales", `<rect class="ZONE" x="149" y="94" width="13" height="34" rx="6"/><rect class="ZONE" x="168" y="94" width="13" height="34" rx="6"/>`),
    zone("pantorrilla", `<rect class="ZONE" x="151" y="132" width="10" height="26" rx="5"/><rect class="ZONE" x="169" y="132" width="10" height="26" rx="5"/>`),
  ].join("");
  return `<svg class="muscle-map-svg" viewBox="0 0 220 176" aria-hidden="true" focusable="false">
    <circle class="muscle-head" cx="55" cy="22" r="11"/><circle class="muscle-head" cx="165" cy="22" r="11"/>
    ${front}${back}
    <text class="muscle-svg-label" x="55" y="172" text-anchor="middle">${esc("Frente")}</text>
    <text class="muscle-svg-label" x="165" y="172" text-anchor="middle">${esc("Espalda")}</text>
  </svg>`;
}

export function muscleMapMarkup(map, esc) {
  const rows = map.groups.map((group) => {
    const width = Math.min(100, Math.round((group.sets / map.target.max) * 100));
    return `<li class="muscle-map-row muscle-${esc(group.status)}">
      <span class="muscle-map-name">${esc(group.label)}</span>
      <span class="muscle-map-bar" aria-hidden="true"><i style="width:${width}%"></i></span>
      <span class="muscle-map-value"><b>${esc(formatSets(group.sets))}</b> series · ${esc(group.statusLabel)}</span>
    </li>`;
  }).join("");
  return `<section class="muscle-map" aria-labelledby="muscleMapTitle">
    <h4 id="muscleMapTitle">Mapa muscular · últimos 7 días</h4>
    <p class="muscle-map-balance" role="status">${esc(map.balance)}</p>
    ${bodySvg(map, esc)}
    <ul class="muscle-map-list" aria-label="Series efectivas por grupo muscular en los últimos 7 días">${rows}</ul>
    <p class="muted">${esc(map.note)} Rango orientativo actual: ${esc(map.target.min)}–${esc(map.target.max)} series efectivas por grupo.</p>
    ${scientificWhyMarkup(map.ruleIds, esc)}
  </section>`;
}
