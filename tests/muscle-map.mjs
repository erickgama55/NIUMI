import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildMuscleMap, muscleMapMarkup, muscleMapTarget, MUSCLE_GROUPS } from "../muscle-map.mjs";
import { buildTrainingSession } from "../training-catalog.mjs";
import { trainingSessionMarkup } from "../training-ui.mjs";

const esc = (value) => String(value).replace(/[&<>"]/g, (ch) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
const NOW = new Date("2026-12-23T12:00:00.000Z");
const daysAgo = (days) => new Date(NOW.getTime() - days * 86400000).toISOString();
const record = (exerciseId, name, setCount, { profileId = "owner", at = daysAgo(1) } = {}) => ({
  id: `${exerciseId}-${at}-${profileId}`, kind: "ejercicio", profileId, createdAt: at,
  data: {
    exerciseSets: [{
      exerciseId, name,
      sets: Array.from({ length: setCount }, () => ({ load: 50, reps: 10, rir: 2 })),
    }],
  },
});
const group = (map, id) => map.groups.find((item) => item.id === id);

// Cálculo: directo 1, indirecto 0.5, y dos músculos del mismo grupo no suman
// doble (remo: dorsal + espalda media = espalda 1 por serie, no 2).
const basic = buildMuscleMap({
  now: NOW, goal: "hipertrofia", level: "intermedio",
  records: [
    record("press-banca-barra", "Press de banca con barra", 4),
    record("remo-barra", "Remo con barra", 3),
  ],
});
assert.equal(group(basic, "pecho").sets, 4, "primary counts full sets");
assert.equal(group(basic, "triceps").sets, 2, "secondary counts half sets");
assert.equal(group(basic, "hombro").sets, 3.5, "hombro anterior/posterior fold into hombro at 0.5");
assert.equal(group(basic, "espalda").sets, 3, "dorsal + espalda media must not double-count");
assert.equal(group(basic, "biceps").sets, 1.5);
assert.equal(basic.sessions, 2);
assert.equal(basic.empty, false);
assert.equal(MUSCLE_GROUPS.length, 10);

// Ventana: día 7 dentro, día 8 fuera, futuro fuera.
const windowed = buildMuscleMap({
  now: NOW,
  records: [
    record("press-banca-barra", "Press de banca con barra", 2, { at: daysAgo(6.9) }),
    record("press-banca-barra", "Press de banca con barra", 5, { at: daysAgo(8) }),
    record("press-banca-barra", "Press de banca con barra", 5, { at: daysAgo(-1) }),
  ],
});
assert.equal(group(windowed, "pecho").sets, 2, "day 8 and future must be excluded");

// Equilibrio según objetivo/nivel: el mismo volumen lee distinto.
const chestHeavy = [
  record("press-banca-barra", "Press de banca con barra", 12),
  record("sentadilla-barra", "Sentadilla con barra", 12),
];
const hypertrophy = buildMuscleMap({ now: NOW, records: chestHeavy, goal: "hipertrofia", level: "intermedio" });
assert.equal(group(hypertrophy, "pecho").status, "en_rango", "12 sets is in the 10-20 hypertrophy range");
assert.equal(group(hypertrophy, "pantorrilla").status, "sin_trabajo");
assert.match(hypertrophy.balance, /flojos esta semana/);
assert.match(hypertrophy.balance, /entre otros/,
  "balance summary should disclose that additional low-volume groups exist beyond the three named groups");
const health = buildMuscleMap({ now: NOW, records: chestHeavy, goal: "salud", level: "principiante" });
assert.equal(group(health, "pecho").status, "en_rango", "12 sets tops the health beginner range");
const beginnerHypertrophy = buildMuscleMap({
  now: NOW, goal: "hipertrofia", level: "principiante",
  records: [record("press-banca-barra", "Press de banca con barra", 7)],
});
assert.equal(group(beginnerHypertrophy, "pecho").status, "en_rango",
  "beginner floor scales below the cited 10 as declared heuristic");
assert.deepEqual({ ...muscleMapTarget("hipertrofia", "intermedio") },
  { min: 10, max: 20, goal: "hipertrofia", level: "intermedio" });
const tooMuch = buildMuscleMap({
  now: NOW, goal: "hipertrofia", level: "intermedio",
  records: [record("press-banca-barra", "Press de banca con barra", 24)],
});
assert.equal(group(tooMuch, "pecho").status, "alto");
assert.match(tooMuch.balance, /va alto/);
assert.ok(hypertrophy.ruleIds.includes("training-hypertrophy-volume"));

// Vacío honesto: sin registros no se inventa trabajo.
const empty = buildMuscleMap({ now: NOW, records: [] });
assert.equal(empty.empty, true);
assert.equal(empty.totalSets, 0);
assert.ok(empty.groups.every((item) => item.sets === 0 && item.status === "sin_trabajo"));
assert.match(empty.balance, /Aún sin series registradas/);
assert.match(empty.balance, /no estimamos trabajo que no registraste/);

// Aislamiento por perfil: lo de otro perfil no llena mi mapa.
const isolated = buildMuscleMap({
  now: NOW, profileId: "owner",
  records: [record("press-banca-barra", "Press de banca con barra", 10, { profileId: "otro-perfil" })],
});
assert.equal(isolated.empty, true, "another profile's training must not leak");
assert.equal(group(isolated, "pecho").sets, 0);

// Tras registrar una sesión, el mapa refleja el cambio.
const before = buildMuscleMap({ now: NOW, records: [] });
const after = buildMuscleMap({
  now: NOW,
  records: [record("elevacion-talones-maquina", "Elevación de talones en máquina", 3, { at: NOW.toISOString() })],
});
assert.equal(group(before, "pantorrilla").sets, 0);
assert.equal(group(after, "pantorrilla").sets, 3, "new session must show in the map");

// Markup accesible: no solo color — valores y estado en texto, SVG decorativo,
// por qué con fuente, y vive dentro de la sesión (sin sección nueva).
const markup = muscleMapMarkup(hypertrophy, esc);
assert.match(markup, /Mapa muscular · últimos 7 días/);
assert.match(markup, /aria-hidden="true"/, "schematic SVG must be decorative");
assert.match(markup, /Pecho<\/span>[\s\S]*?<b>12<\/b> series · En rango/);
assert.match(markup, /Pantorrilla<\/span>[\s\S]*?<b>0<\/b> series · Sin trabajo/);
assert.match(markup, /Por qué ·/, "must carry cited why");
assert.match(markup, /heurística práctica/, "scaling must be declared");
const session = buildTrainingSession({
  setup: { preset: "gimnasio" }, focus: "cuerpo_completo", goal: "hipertrofia", level: "intermedio",
});
const sessionMarkup = trainingSessionMarkup(session, esc, hypertrophy);
assert.match(sessionMarkup, /Mapa muscular · últimos 7 días/,
  "map must render inside Ejercicio session, not a new nav section");
assert.match(sessionMarkup, /Sesión|Press|Sentadilla/);

// Integración: el panel de Progreso usa solo el mapa unificado de 10 grupos.
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
assert.doesNotMatch(app, /trainingMuscleMapMarkup/, "legacy 9-group map must not remain in app integration");
assert.equal((app.match(/muscleMapVisualMarkup\(records,activeProfileId/g) || []).length, 1,
  "exercise progress must render the unified map exactly once");

// Precache offline incluye el módulo nuevo.
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
assert.match(sw, /\/muscle-map\.mjs/, "service worker must precache muscle-map");

console.log("muscle-map ok");
