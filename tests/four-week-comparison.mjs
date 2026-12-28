import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildFourWeekComparison, fourWeekComparisonMarkup } from "../four-week-comparison.mjs";

const esc = (value) => String(value).replace(/[&<>"]/g, (ch) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
// Mediodía local: las ventanas son días locales, no bloques UTC de 24 h.
const NOW = new Date(2026, 11, 23, 12, 0, 0);
const daysAgo = (days, hour = 10) => {
  const date = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - days, hour);
  return date.toISOString();
};
const dateOnlyDaysAgo = (days) => {
  const date = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
let sequence = 0;
const session = (days, sets, { profileId = "owner", load = 60, reps = 8, id = null } = {}) => ({
  id: id || `session-${sequence += 1}`,
  kind: "ejercicio", profileId, createdAt: daysAgo(days),
  data: {
    exerciseSets: [{
      exerciseId: "press-banca-barra", name: "Press de banca con barra",
      sets: Array.from({ length: sets }, () => ({ load, reps, rir: 2 })),
    }],
  },
});
const measure = (days, measureName, value, { profileId = "owner", unit = "", id = null } = {}) => ({
  id: id || `measure-${sequence += 1}`,
  kind: "progreso", profileId, createdAt: daysAgo(days, 8),
  data: { measure: measureName, value, unit, date: dateOnlyDaysAgo(days) },
});

// Ventanas exactas 28/28 locales: hoy y hace 27 días = actual; hace 28 y 55 =
// anterior; hace 56 y mañana quedan fuera.
const windowed = buildFourWeekComparison({
  now: NOW,
  records: [
    session(0, 2), session(27, 3), session(28, 4), session(55, 5),
    session(56, 20), session(-1, 20),
  ],
});
assert.equal(windowed.windows.current.days, 28);
assert.equal(windowed.windows.previous.days, 28);
assert.equal(windowed.training.sets.current, 5, "today and day -27 are current window");
assert.equal(windowed.training.sets.previous, 9, "day -28 and day -55 are previous window");
assert.equal(windowed.training.sessions.current, 2);
assert.equal(windowed.training.sessions.previous, 2);
assert.equal(windowed.training.sets.delta, -4);
assert.equal(windowed.training.sets.direction, "baja");

// Volumen, fuerza, peso y cintura comparables con n y medianas.
const full = buildFourWeekComparison({
  now: NOW, goal: "Perder grasa",
  records: [
    session(2, 4, { load: 62.5, reps: 6 }), session(9, 4, { load: 60, reps: 10 }),
    session(35, 3, { load: 60, reps: 8 }), session(42, 3, { load: 57.5, reps: 10 }),
    measure(1, "Peso (kg)", 89), measure(8, "Peso (kg)", 90), measure(15, "Peso (kg)", 110),
    measure(30, "Peso (kg)", 91), measure(37, "Peso (kg)", 92),
    measure(1, "Cintura (cm)", 88), measure(10, "Cintura (cm)", 89),
    measure(31, "Cintura (cm)", 90), measure(40, "Cintura (cm)", 91),
  ],
});
assert.equal(full.training.sets.current, 8);
assert.equal(full.training.sets.previous, 6);
assert.equal(full.training.sets.percent, 33.3);
const bench = full.strength.find((item) => item.exerciseId === "press-banca-barra");
assert.equal(bench.status, "comparable");
assert.deepEqual(bench.current, { loadKg: 62.5, reps: 6 }, "best set = highest load");
assert.deepEqual(bench.previous, { loadKg: 60, reps: 8 });
assert.equal(bench.load.delta, 2.5);
assert.equal(bench.repsDelta, -2);
assert.equal(bench.currentN, 8);
assert.equal(full.weight.current, 90, "median ignores one noisy 110 kg reading");
assert.equal(full.weight.previous, 91.5);
assert.equal(full.weight.currentN, 3);
assert.equal(full.waist.current, 88.5);
assert.equal(full.waist.previous, 90.5);
assert.match(full.reading, /series efectivas más/);
assert.match(full.reading, /compatible con tu objetivo declarado de perder grasa/);
assert.match(full.reading, /no una causa ni una calificación/);

// Sin objetivo declarado, bajar peso se describe neutro, sin «bueno».
const neutral = buildFourWeekComparison({
  now: NOW,
  records: [
    measure(1, "Peso (kg)", 89), measure(8, "Peso (kg)", 90),
    measure(30, "Peso (kg)", 91), measure(37, "Peso (kg)", 92),
  ],
});
assert.match(neutral.reading, /mediana de peso bajó/);
assert.doesNotMatch(neutral.reading, /compatible|bueno|malo|logro/);

// Falta de datos: no se compara contra cero ni contra un solo pesaje.
const sparse = buildFourWeekComparison({
  now: NOW,
  records: [session(2, 4), measure(1, "Peso (kg)", 90), measure(30, "Peso (kg)", 91), measure(37, "Peso (kg)", 92)],
});
assert.equal(sparse.training.status, "sin_datos_suficientes");
assert.equal(sparse.training.sets.current, null, "current volume must not compare against an empty previous window");
assert.equal(sparse.weight.status, "sin_datos_suficientes", "one current weigh-in is not a median comparison");
assert.equal(sparse.weight.current, null);
assert.equal(sparse.weight.currentN, 1);
assert.equal(sparse.strength[0].status, "sin_datos_suficientes", "strength needs history in both windows");
assert.match(sparse.reading, /no hay datos suficientes/i);

const empty = buildFourWeekComparison({ now: NOW, records: [] });
assert.equal(empty.training.status, "sin_datos_suficientes");
assert.equal(empty.strength.length, 0);
assert.match(empty.reading, /sin inventar/);

// Duplicados (mismo id o mismo contenido) y futuros no inflan.
const duplicate = session(2, 4, { id: "dup-1" });
const deduped = buildFourWeekComparison({
  now: NOW,
  records: [
    duplicate, { ...duplicate }, { ...duplicate, id: "dup-2" },
    session(35, 4), session(-2, 30),
    { ...measure(1, "Peso (kg)", 90), data: { measure: "Peso (kg)", value: 90, date: dateOnlyDaysAgo(-1) } },
  ],
});
assert.equal(deduped.training.sets.current, 4, "duplicate sessions count once");
assert.equal(deduped.training.sessions.current, 1);
assert.equal(deduped.weight.currentN, 0, "future-dated measurement excluded");

// Aislamiento por perfil.
const isolated = buildFourWeekComparison({
  now: NOW, profileId: "owner",
  records: [
    session(2, 10, { profileId: "otro" }), session(35, 10, { profileId: "otro" }),
    measure(1, "Peso (kg)", 70, { profileId: "otro" }), measure(8, "Peso (kg)", 71, { profileId: "otro" }),
    measure(30, "Peso (kg)", 72, { profileId: "otro" }), measure(37, "Peso (kg)", 73, { profileId: "otro" }),
  ],
});
assert.equal(isolated.training.status, "sin_datos_suficientes", "another profile must not leak");
assert.equal(isolated.weight.currentN, 0);

// Unidades: lb se convierte a kg; unidad desconocida se excluye, no se lee
// como kg. Cintura en pulgadas se convierte a cm.
const units = buildFourWeekComparison({
  now: NOW,
  records: [
    measure(1, "Peso", 198, { unit: "lb" }), measure(8, "Peso", 90, { unit: "kg" }),
    measure(30, "Peso", 92, { unit: "kg" }), measure(37, "Peso", 12, { unit: "stone" }),
    measure(1, "Cintura", 35, { unit: "in" }), measure(8, "Cintura", 89, { unit: "cm" }),
    measure(30, "Cintura", 90, { unit: "cm" }), measure(37, "Cintura", 91, { unit: "cm" }),
  ],
});
assert.equal(units.weight.currentN, 2);
assert.equal(units.weight.previousN, 1, "unknown unit excluded instead of read as kg");
assert.equal(units.weight.status, "sin_datos_suficientes");
assert.equal(units.waist.current, 89, "35 in = 88.9 cm; median with 89 cm rounds to 89");

// Markup accesible: tarjetas con valores, n, dirección en texto y estado de
// datos insuficientes; vive en Mi evolución, sin sección nueva.
const markup = fourWeekComparisonMarkup(full, esc);
assert.match(markup, /Periodo actual: 26\/11\/2026 al 23\/12\/2026\./, "muestra el rango real del periodo actual");
assert.match(markup, /aria-labelledby="fourWeekTitle"/, "comparativa conserva encabezado accesible");
assert.match(markup, /62,5 kg × 6/);
assert.match(markup, /n=8 \/ n=6 series/);
assert.match(markup, /Mediana de las mediciones/);
assert.match(markup, /sube|baja/);
const sparseMarkup = fourWeekComparisonMarkup(sparse, esc);
assert.match(sparseMarkup, /Sin datos suficientes/);
assert.match(sparseMarkup, /no se compara contra cero/i);
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
assert.match(app, /progressFourWeek/, "comparison renders inside Mi evolución");
assert.match(app, /buildFourWeekComparison\(\{records:all,profileId,goal\}\)/);
assert.match(app, /profileId!==activeProfileId/, "async profile guard present");
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
assert.match(sw, /four-week-comparison\.mjs/, "module precached for offline use");

console.log("PASS: comparativa 4 semanas — ventanas 28/28, volumen, fuerza comparable, medianas con n, sin datos suficientes, duplicados/futuros, aislamiento y markup accesible.");
