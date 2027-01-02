import assert from "node:assert/strict";
import {
  MUSCLE_EXPLORER_GROUPS, MUSCLE_EXPLORER_JOINTS, MUSCLE_EXPLORER_SOURCES,
  explorerExercises, explorerPersonalState, muscleExplorerDetailMarkup,
  muscleExplorerMarkup,
} from "../muscle-explorer.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

// Zonas completas y articulaciones del catálogo.
assert.deepEqual(MUSCLE_EXPLORER_GROUPS.map((g) => g.id),
  ["pecho", "espalda", "hombro", "biceps", "triceps", "core", "gluteo", "cuadriceps", "isquiosurales", "pantorrilla"]);
assert.ok(MUSCLE_EXPLORER_JOINTS.some((j) => j.id === "rodilla"));
for (const source of MUSCLE_EXPLORER_SOURCES) {
  assert.match(source.doi, /^10\./, `${source.id} DOI real`);
  assert.ok(source.limitations.length > 20, `${source.id} declara limitaciones`);
}
for (const group of MUSCLE_EXPLORER_GROUPS) {
  assert.equal(group.fiberBar.reduce((a, b) => a + b, 0), 100, `${group.id} barra suma 100`);
  assert.ok(group.function && group.fact && group.care, `${group.id} ficha completa`);
}

// Markup accesible: frente/espalda, botones con etiqueta y lista textual.
const markup = muscleExplorerMarkup(esc);
assert.match(markup, /Explorador muscular/);
assert.match(markup, /data-explorer-view="frente" aria-pressed="true"/);
assert.match(markup, /data-explorer-view="espalda" aria-pressed="false"/);
assert.match(markup, /aria-label="Explorar Pantorrilla"/);
assert.match(markup, /aria-label="Grupos musculares"/);
assert.match(markup, /aria-label="Articulaciones"/);
assert.match(markup, /src="\/assets\/muscle-body-front\.svg"/, "cuerpo frente aportado por Erick");
assert.match(markup, /src="\/assets\/muscle-body-back\.svg"/, "cuerpo espalda aportado por Erick");
assert.doesNotMatch(markup, /muscle-explorer-silhouette/, "sin monito esquemático");
assert.match(markup, /muscle-explorer-zone-dot/, "marcadores pequeños sobre la anatomía");
assert.match(markup, /data-label-side=/, "etiquetas laterales que no tapan el músculo");

// Ejercicios filtrados por equipo: peso corporal no ofrece máquinas.
const gymCalf = explorerExercises("muscle:pantorrilla", { preset: "gimnasio" });
assert.ok(gymCalf.length > 0 && gymCalf.length <= 6);
const bodyweightCalf = explorerExercises("muscle:pantorrilla", { preset: "peso_corporal" });
assert.ok(bodyweightCalf.length > 0);
assert.ok(bodyweightCalf.every(({ exercise }) => exercise.equipment.includes("peso_corporal")),
  "filtro de equipo respeta peso corporal");
assert.ok(bodyweightCalf.every(({ prescription }) => prescription.sets > 0 && prescription.rir[0] >= 1),
  "prescripción con series y RIR");
const knee = explorerExercises("joint:rodilla", { preset: "gimnasio" });
assert.ok(knee.length > 0, "articulación rodilla tiene ejercicios");

// Estado personal: 7 días, última vez, mejor serie y aislamiento de perfil.
const now = new Date("2027-01-02T12:00:00Z");
const records = [
  { id: "a", kind: "ejercicio", profileId: "erick", createdAt: "2027-01-01T12:00:00Z",
    data: { exerciseSets: [{ exerciseId: "elevacion-talones-maquina", sets: [{ load: 60, reps: 12 }, { load: 60, reps: 10 }] }] } },
  { id: "b", kind: "ejercicio", profileId: "paty", createdAt: "2027-01-01T12:00:00Z",
    data: { exerciseSets: [{ exerciseId: "elevacion-talones-maquina", sets: [{ load: 200, reps: 20 }] }] } },
  { id: "c", kind: "ejercicio", profileId: "erick", createdAt: "2026-12-20T12:00:00Z",
    data: { exerciseSets: [{ exerciseId: "elevacion-talones-maquina", sets: [{ load: 80, reps: 8 }] }] } },
];
const state = explorerPersonalState("pantorrilla", { records, profileId: "erick", goal: "salud", level: "principiante", now });
assert.equal(state.sets7d, 2, "solo series del perfil en 7 días");
assert.equal(state.best.load, 60, "mejor serie por carga×reps del perfil, no la de Paty");
assert.ok(state.lastAt.startsWith("2027-01-01"));
const empty = explorerPersonalState("pecho", { records: [], profileId: "erick", now });
assert.equal(empty.sets7d, 0);
assert.equal(empty.best, null, "sin datos no se inventa mejor serie");

// Ficha pantorrilla completa y honesta.
const detail = muscleExplorerDetailMarkup("pantorrilla",
  { records, profileId: "erick", goal: "salud", level: "principiante", preset: "gimnasio", now }, esc);
assert.match(detail, /Pantorrilla/);
assert.match(detail, /Sóleo predominio tipo I/);
assert.match(detail, /esquema del predominio descrito, no tu porcentaje/);
assert.match(detail, /no fija tus repeticiones/);
assert.match(detail, /rodilla flexionada/);
assert.match(detail, /2 series efectivas en 7 días/);
assert.match(detail, /mejor serie registrada 60 kg × 12/);
assert.match(detail, /Dato con evidencia \(moderada\)/);
assert.match(detail, /10\.1016\/0022-510X\(73\)90023-3/);
assert.match(detail, /data-explorer-add=/);
assert.match(detail, /Agregar a la sesión/);

// Articulación: sin fingir tipo de fibra.
const jointDetail = muscleExplorerDetailMarkup("joint:rodilla",
  { records: [], profileId: "erick", preset: "gimnasio", now }, esc);
assert.match(jointDetail, /Articulación: Rodilla/);
assert.match(jointDetail, /no tiene tipo de fibra/);

console.log("PASS: muscle explorer (ficha científica, equipo, estado personal, aislamiento)");
