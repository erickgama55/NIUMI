// Comparativa descriptiva de 4 semanas contra las 4 anteriores.
//
// Cálculo puro sobre registros del perfil activo. No estima datos faltantes,
// no compara contra cero cuando una ventana no tiene registros suficientes y
// no atribuye causalidad: describe lo registrado en dos ventanas locales de
// 28 días cada una (la actual incluye hoy, por lo que hoy va parcial).

import { EXERCISE_CATALOG, getExercise } from "./training-catalog.mjs";

const DAY_MS = 86400000;
// El valor de progreso es texto libre: «70,5» es válido, true no es 1 kg.
const number = (value) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim().replace(",", ".");
  return text !== "" && Number.isFinite(Number(text)) ? Number(text) : null;
};
const intIn = (value, min, max) => {
  const parsed = number(value);
  return parsed !== null && Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : null;
};
const round1 = (value) => Math.round(value * 10) / 10;
const normalize = (value) => String(value || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

function localMidnight(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
function addLocalDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}
function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function parseDateOnly(value) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return dateKey(date) === match[0] ? date : null;
}

// Fecha efectiva local del registro. En mediciones manda data.date (el día
// que la persona dice que se midió); si no, createdAt. Un registro creado en
// el futuro o con fecha efectiva futura no entra en ninguna ventana.
function effectiveLocalDate(record, now) {
  const created = Date.parse(record?.createdAt || "");
  if (Number.isFinite(created) && created > now.getTime()) return null;
  const declared = parseDateOnly(record?.data?.date);
  if (declared) {
    if (declared > localMidnight(now)) return null;
    // Fecha declarada posterior al día de creación: pre-registro, no medición.
    if (Number.isFinite(created) && declared > localMidnight(new Date(created))) return null;
    return declared;
  }
  if (!Number.isFinite(created)) return null;
  return localMidnight(new Date(created));
}

function dedupe(records) {
  const seenIds = new Set();
  const seenContent = new Set();
  return (records || []).filter((record) => {
    if (!record || typeof record !== "object") return false;
    const id = String(record.id ?? "").trim();
    if (id) {
      if (seenIds.has(id)) return false;
      seenIds.add(id);
    }
    // Reintentos de sincronización con otro id pero mismo contenido y momento
    // tampoco inflan sesiones, series ni n de mediciones.
    let fingerprint = "";
    try {
      fingerprint = [record.kind, record.profileId || "owner", record.createdAt,
        JSON.stringify(record.data || {})].join("|");
    } catch { fingerprint = ""; }
    if (fingerprint) {
      if (seenContent.has(fingerprint)) return false;
      seenContent.add(fingerprint);
    }
    return true;
  });
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function change(current, previous) {
  if (current === null || previous === null) return { delta: null, percent: null, direction: "sin_datos" };
  const delta = round1(current - previous);
  return {
    delta,
    percent: previous !== 0 ? round1(((current - previous) / Math.abs(previous)) * 100) : null,
    direction: delta > 0 ? "sube" : delta < 0 ? "baja" : "igual",
  };
}

const exerciseByName = (name) => EXERCISE_CATALOG.find((item) => item.name === name) || null;

// Series realizadas de un registro: detalle por serie si existe; si no, el
// formato legado exercises[]; si no, el campo sets del registro genérico.
function performedSets(record) {
  const detailed = Array.isArray(record.data?.exerciseSets) ? record.data.exerciseSets : [];
  if (detailed.length) {
    let total = 0;
    let known = false;
    for (const entry of detailed) {
      if (!entry || typeof entry !== "object") continue;
      const sets = (Array.isArray(entry?.sets) ? entry.sets : []).filter((set) =>
        intIn(set?.reps, 1, 1000) !== null
        || (number(set?.seconds) > 0 && number(set?.seconds) <= 86400)).length;
      if (sets > 0) known = true;
      total += sets;
    }
    return { sets: total, known };
  }
  if (Array.isArray(record.data?.exercises) && record.data.exercises.length) {
    let total = 0;
    let known = false;
    for (const entry of record.data.exercises) {
      const sets = intIn(entry?.sets, 1, 100);
      const reps = Number.parseFloat(entry?.reps);
      if (sets !== null && (!Number.isFinite(reps) || reps > 0)) {
        total += sets;
        known = true;
      }
    }
    return { sets: total, known };
  }
  const sets = intIn(record.data?.sets, 1, 100);
  return sets !== null ? { sets, known: true } : { sets: 0, known: false };
}

function trainingWindow(records) {
  let sets = 0;
  let sessionsWithSets = 0;
  for (const record of records) {
    const performed = performedSets(record);
    sets += performed.sets;
    if (performed.known) sessionsWithSets += 1;
  }
  return { sessions: records.length, sets, sessionsWithSets };
}

// Fuerza comparable: ejercicios principales compuestos con carga externa y
// serie registrada (carga + repeticiones) en AMBAS ventanas. La serie de
// referencia es la de mayor carga; en empate, la de más repeticiones. No se
// estima 1RM ni se mezclan variantes distintas del mismo patrón.
function strengthByExercise(records) {
  const byExercise = new Map();
  for (const record of records) {
    const detailed = Array.isArray(record.data?.exerciseSets) ? record.data.exerciseSets : [];
    const entries = detailed.length ? detailed
      : (Array.isArray(record.data?.exercises) ? record.data.exercises.map((entry) => ({
          exerciseId: null,
          name: entry?.name,
          // Series legadas enteras y acotadas: sets=1e9 no asigna un arreglo.
          sets: Array.from({ length: intIn(entry?.sets, 1, 100) || 0 }, () => ({
            load: entry?.load, reps: entry?.reps,
          })),
        })) : []);
    for (const entry of entries) {
      if (!entry || typeof entry !== "object") continue;
      const exercise = getExercise(entry.exerciseId) || exerciseByName(entry.name);
      if (!exercise || !exercise.compound || exercise.loadType === "peso_corporal" || exercise.measure === "seconds") continue;
      for (const set of Array.isArray(entry.sets) ? entry.sets : []) {
        const load = number(set?.load);
        const reps = intIn(set?.reps, 1, 1000);
        if (!(load > 0) || load > 2000 || reps === null) continue;
        const current = byExercise.get(exercise.id);
        const candidate = { exerciseId: exercise.id, name: exercise.name, loadKg: load, reps, sets: (current?.sets || 0) + 1 };
        if (!current || load > current.loadKg || (load === current.loadKg && reps > current.reps)) {
          candidate.sets = (current?.sets || 0) + 1;
          byExercise.set(exercise.id, candidate);
        } else {
          current.sets += 1;
        }
      }
    }
  }
  return byExercise;
}

// Peso siempre en kg: lb explícito se convierte; unidad desconocida excluye
// el registro en vez de leerlo como kg. Sin unidad se conserva la lectura
// histórica de la medida «Peso (kg)».
function weightKg(record) {
  const value = number(record.data?.value);
  if (value === null || value <= 0) return null;
  const rawUnit = String(record.data?.unit || "").trim()
    || String(record.data?.measure || "").match(/\(([^)]+)\)/)?.[1] || "";
  const unit = normalize(rawUnit);
  let kg = null;
  if (!unit || ["kg", "kilo", "kilos", "kilogramo", "kilogramos"].includes(unit)) kg = value;
  else if (["lb", "lbs", "libra", "libras", "pound", "pounds"].includes(unit)) kg = value * 0.45359237;
  return kg !== null && kg <= 1000 ? kg : null;
}

function waistCm(record) {
  const value = number(record.data?.value);
  if (value === null || value <= 0) return null;
  const rawUnit = String(record.data?.unit || "").trim()
    || String(record.data?.measure || "").match(/\(([^)]+)\)/)?.[1] || "";
  const unit = normalize(rawUnit);
  let cm = null;
  if (!unit || ["cm", "centimetro", "centimetros"].includes(unit)) cm = value;
  else if (["in", "pulgada", "pulgadas", "inch", "inches"].includes(unit)) cm = value * 2.54;
  else if (["m", "metro", "metros"].includes(unit)) cm = value * 100;
  return cm !== null && cm <= 500 ? cm : null;
}

function bodyMetric(currentRows, previousRows, unit) {
  const currentValues = currentRows.map((row) => row.value);
  const previousValues = previousRows.map((row) => row.value);
  // Dos pesajes la misma mañana no son dos mediciones de la ventana:
  // se exigen al menos 2 días distintos por ventana.
  const enough = new Set(currentRows.map((row) => row.day)).size >= 2
    && new Set(previousRows.map((row) => row.day)).size >= 2;
  const current = enough ? round1(median(currentValues)) : null;
  const previous = enough ? round1(median(previousValues)) : null;
  return {
    status: enough ? "comparable" : "sin_datos_suficientes",
    current, previous, unit,
    currentN: currentValues.length, previousN: previousValues.length,
    ...change(current, previous),
    method: "Mediana de las mediciones de cada ventana; se necesitan mediciones en al menos 2 días distintos por ventana para no comparar contra un solo pesaje o una sola cinta.",
  };
}

export function normalizeComparisonGoal(goal) {
  const value = normalize(goal);
  if (["fat_loss", "perder grasa", "perder grasa conservando musculo"].includes(value)) return "fat_loss";
  if (["muscle_gain", "ganar masa muscular"].includes(value)) return "muscle_gain";
  if (["maintenance", "mantener peso y mejorar habitos"].includes(value)) return "maintenance";
  if (["recomposition", "recomposicion corporal"].includes(value)) return "recomposition";
  return null;
}

function reading({ training, strength, weight, waist, goal }) {
  const parts = [];
  if (training.status === "comparable") {
    parts.push(training.sets.direction === "igual"
      ? `registraste las mismas series efectivas que en las 4 semanas anteriores (${training.sets.current})`
      : `registraste ${Math.abs(training.sets.delta)} series efectivas ${training.sets.direction === "sube" ? "más" : "menos"} que en las 4 semanas anteriores`);
  }
  const comparableStrength = strength.filter((item) => item.status === "comparable");
  if (comparableStrength.length) {
    const up = comparableStrength.filter((item) => item.load.direction === "sube").length;
    const down = comparableStrength.filter((item) => item.load.direction === "baja").length;
    if (up && !down) parts.push(`la serie de mayor carga subió en ${up} ejercicio${up === 1 ? "" : "s"} principal${up === 1 ? "" : "es"} comparable${up === 1 ? "" : "s"}`);
    else if (down && !up) parts.push(`la serie de mayor carga bajó en ${down} ejercicio${down === 1 ? "" : "s"} principal${down === 1 ? "" : "es"} comparable${down === 1 ? "" : "s"}`);
    else if (up || down) parts.push("la carga de referencia se movió en direcciones distintas según el ejercicio");
    else parts.push("la carga de referencia se mantuvo en los ejercicios principales comparables");
  }
  for (const [metric, label] of [[weight, "la mediana de peso"], [waist, "la mediana de cintura"]]) {
    if (metric.status !== "comparable" || metric.direction === "igual") continue;
    let sentence = `${label} ${metric.direction === "sube" ? "subió" : "bajó"} ${Math.abs(metric.delta)} ${metric.unit}`;
    // Dirección neutra: solo se relaciona con el objetivo si la persona lo
    // declaró, y como compatibilidad descriptiva, nunca como causa ni logro.
    if (goal === "fat_loss" && metric.direction === "baja") sentence += ", dirección compatible con tu objetivo declarado de perder grasa";
    else if (goal === "muscle_gain" && metric === weight && metric.direction === "sube") sentence += ", dirección compatible con tu objetivo declarado de ganar masa muscular";
    else if (goal === "maintenance") sentence += "; con tu objetivo declarado de mantener, lo relevante es la magnitud, no solo la dirección";
    parts.push(sentence);
  }
  if (!parts.length) {
    return "Aún no hay datos suficientes en ambas ventanas para comparar sin inventar. Registra sesiones y mediciones repetidas y esta lectura se llena sola.";
  }
  const joined = parts.length > 1 ? `${parts.slice(0, -1).join("; ")} y ${parts.at(-1)}` : parts[0];
  return `En estas 4 semanas ${joined}. Es una descripción de lo registrado, no una causa ni una calificación: faltan contexto, adherencia y todo lo que no registraste.`;
}

export function buildFourWeekComparison({ records = [], profileId = "owner", goal = null, now = new Date() } = {}) {
  const end = now instanceof Date ? now : new Date(now);
  const validNow = Number.isFinite(end.getTime()) ? end : new Date();
  const today = localMidnight(validNow);
  const currentStart = addLocalDays(today, -27);
  const previousStart = addLocalDays(today, -55);
  const currentEnd = addLocalDays(today, 1); // exclusivo; hoy va parcial

  const scoped = dedupe(records)
    .filter((record) => (record.profileId || "owner") === profileId)
    .map((record) => ({ record, date: effectiveLocalDate(record, validNow) }))
    .filter(({ date }) => date && date >= previousStart && date < currentEnd);
  const currentRows = scoped.filter(({ date }) => date >= currentStart).map(({ record }) => record);
  const previousRows = scoped.filter(({ date }) => date < currentStart).map(({ record }) => record);

  const currentTrainingRows = currentRows.filter((record) => record.kind === "ejercicio");
  const previousTrainingRows = previousRows.filter((record) => record.kind === "ejercicio");
  const currentTraining = trainingWindow(currentTrainingRows);
  const previousTraining = trainingWindow(previousTrainingRows);
  const trainingComparable = currentTraining.sessionsWithSets >= 1 && previousTraining.sessionsWithSets >= 1;
  const training = {
    status: trainingComparable ? "comparable" : "sin_datos_suficientes",
    sessions: {
      current: trainingComparable ? currentTraining.sessions : null,
      previous: trainingComparable ? previousTraining.sessions : null,
      currentN: currentTraining.sessions, previousN: previousTraining.sessions,
      ...change(trainingComparable ? currentTraining.sessions : null,
        trainingComparable ? previousTraining.sessions : null),
    },
    sets: {
      current: trainingComparable ? currentTraining.sets : null,
      previous: trainingComparable ? previousTraining.sets : null,
      currentN: currentTraining.sessionsWithSets, previousN: previousTraining.sessionsWithSets,
      ...change(trainingComparable ? currentTraining.sets : null,
        trainingComparable ? previousTraining.sets : null),
    },
    method: "Series efectivas = series registradas con repeticiones o segundos (detalle por serie, formato legado o campo de series). Se necesita al menos una sesión con series en cada ventana; una ventana sin registros no se compara contra cero.",
  };

  const currentStrength = strengthByExercise(currentTrainingRows);
  const previousStrength = strengthByExercise(previousTrainingRows);
  const strengthIds = [...new Set([...currentStrength.keys(), ...previousStrength.keys()])];
  const strength = strengthIds.map((id) => {
    const current = currentStrength.get(id) || null;
    const previous = previousStrength.get(id) || null;
    const comparable = Boolean(current && previous);
    return {
      exerciseId: id,
      name: (current || previous).name,
      status: comparable ? "comparable" : "sin_datos_suficientes",
      current: comparable ? { loadKg: current.loadKg, reps: current.reps } : null,
      previous: comparable ? { loadKg: previous.loadKg, reps: previous.reps } : null,
      currentN: current?.sets || 0,
      previousN: previous?.sets || 0,
      load: change(comparable ? current.loadKg : null, comparable ? previous.loadKg : null),
      repsDelta: comparable ? current.reps - previous.reps : null,
    };
  }).sort((a, b) =>
    (b.status === "comparable") - (a.status === "comparable")
    || (b.currentN + b.previousN) - (a.currentN + a.previousN)
    || a.name.localeCompare(b.name, "es")).slice(0, 4);

  const datedRows = (from, to) => scoped
    .filter(({ date }) => date >= from && date < to)
    .map(({ record, date }) => ({ record, day: dateKey(date) }));
  const measurements = (rows, pattern, convert) => rows
    .filter(({ record }) => record.kind === "progreso" && pattern.test(normalize(record.data?.measure)))
    .map(({ record, day }) => ({ value: convert(record), day }))
    .filter((row) => row.value !== null);
  // «Peso muerto (kg)» es un levantamiento, no peso corporal.
  const weight = bodyMetric(
    measurements(datedRows(currentStart, currentEnd), /^peso( corporal)?\s*(\(|$)/, weightKg),
    measurements(datedRows(previousStart, currentStart), /^peso( corporal)?\s*(\(|$)/, weightKg), "kg");
  const waist = bodyMetric(
    measurements(datedRows(currentStart, currentEnd), /^cintura(\s|\(|$)/, waistCm),
    measurements(datedRows(previousStart, currentStart), /^cintura(\s|\(|$)/, waistCm), "cm");

  const normalizedGoal = normalizeComparisonGoal(goal);
  return Object.freeze({
    windows: Object.freeze({
      current: Object.freeze({ from: dateKey(currentStart), to: dateKey(today), days: 28 }),
      previous: Object.freeze({ from: dateKey(previousStart), to: dateKey(addLocalDays(currentStart, -1)), days: 28 }),
      note: "Ventanas locales de 28 días cada una; la actual incluye hoy y por eso hoy va parcial.",
    }),
    training: Object.freeze(training),
    strength: Object.freeze(strength),
    weight: Object.freeze(weight),
    waist: Object.freeze(waist),
    goal: normalizedGoal,
    reading: reading({ training, strength, weight, waist, goal: normalizedGoal }),
    note: "Comparación descriptiva de registros. Subir o bajar no es bueno ni malo sin tu objetivo y contexto; los datos faltantes no se estiman y nada aquí atribuye causas.",
  });
}

const fmt = (value) => value === null || value === undefined ? "—"
  : String(round1(value)).replace(".", ",");
const signed = (value) => value === null || value === undefined ? "—"
  : `${value > 0 ? "+" : ""}${fmt(value)}`;
const directionLabel = { sube: "sube", baja: "baja", igual: "igual", sin_datos: "sin datos" };

function metricCard({ title, metric, unit, detail, action }) {
  if (metric.status !== "comparable") {
    return `<li class="four-week-card four-week-empty">
      <h4>${title}</h4>
      <p><b>Sin datos suficientes</b> para comparar: n=${metric.currentN} en estas 4 semanas y n=${metric.previousN} en las anteriores.</p>
      <p class="muted">${detail}</p>
      ${action || ""}
    </li>`;
  }
  const percent = metric.percent === null ? "" : ` (${signed(metric.percent)} %)`;
  return `<li class="four-week-card">
    <h4>${title}</h4>
    <p class="four-week-values"><b>${fmt(metric.current)} ${unit}</b> ahora · ${fmt(metric.previous)} ${unit} antes</p>
    <p>Cambio: <b>${signed(metric.delta)} ${unit}${percent}</b> · ${directionLabel[metric.direction]} · n=${metric.currentN} / n=${metric.previousN}</p>
    <p class="muted">${detail}</p>
  </li>`;
}

export function fourWeekComparisonMarkup(comparison, esc) {
  const { windows, training, strength, weight, waist } = comparison;
  const cards = [];
  if (training.status === "comparable") {
    cards.push(metricCard({
      title: "Volumen de entrenamiento · series efectivas",
      metric: { status: "comparable", ...training.sets },
      unit: "series",
      detail: `Sesiones registradas: ${training.sessions.current} ahora · ${training.sessions.previous} antes (cambio ${signed(training.sessions.delta)}). ${training.method}`,
    }));
  } else {
    cards.push(metricCard({
      title: "Volumen de entrenamiento · series efectivas",
      metric: { status: "sin_datos_suficientes", currentN: training.sets.currentN, previousN: training.sets.previousN },
      unit: "series",
      detail: training.method,
      action: `<button class="btn btn-gold" type="button" data-open="ejercicio">Registrar entrenamiento</button>`,
    }));
  }
  if (!strength.length) {
    cards.push(`<li class="four-week-card four-week-empty">
      <h4>Fuerza en ejercicios principales</h4>
      <p><b>Sin datos suficientes</b>: aún no hay series con carga y repeticiones en ejercicios principales compuestos.</p>
      <p class="muted">Solo se compara el mismo ejercicio con historial en ambas ventanas; la referencia es la serie de mayor carga y, en empate, la de más repeticiones. No se estima 1RM.</p>
      <button class="btn btn-gold" type="button" data-open="ejercicio">Registrar series con carga</button>
    </li>`);
  } else {
    for (const item of strength) {
      if (item.status !== "comparable") {
        cards.push(`<li class="four-week-card four-week-empty">
          <h4>Fuerza · ${esc(item.name)}</h4>
          <p><b>Sin datos suficientes</b> en ambas ventanas: n=${item.currentN} series ahora y n=${item.previousN} antes.</p>
          <p class="muted">No se compara contra cero ni contra otra variante.</p>
        </li>`);
      } else {
        const percent = item.load.percent === null ? "" : ` (${signed(item.load.percent)} %)`;
        cards.push(`<li class="four-week-card">
          <h4>Fuerza · ${esc(item.name)}</h4>
          <p class="four-week-values"><b>${fmt(item.current.loadKg)} kg × ${item.current.reps}</b> ahora · ${fmt(item.previous.loadKg)} kg × ${item.previous.reps} antes</p>
          <p>Cambio de carga: <b>${signed(item.load.delta)} kg${percent}</b> · ${directionLabel[item.load.direction]} · repeticiones ${signed(item.repsDelta)} · n=${item.currentN} / n=${item.previousN} series</p>
          <p class="muted">Serie de mayor carga de cada ventana (empate: más repeticiones). No es un 1RM estimado.</p>
        </li>`);
      }
    }
  }
  cards.push(metricCard({
    title: "Peso corporal · mediana", metric: weight, unit: "kg", detail: weight.method, action: `<button class="btn btn-gold" type="button" data-focus-form>Registrar peso</button>`,
  }));
  cards.push(metricCard({
    title: "Cintura · mediana", metric: waist, unit: "cm", detail: waist.method, action: `<button class="btn btn-gold" type="button" data-focus-form>Registrar cintura</button>`,
  }));

  return `<section class="four-week" aria-labelledby="fourWeekTitle">
    <h3 id="fourWeekTitle">Últimas 4 semanas contra las 4 anteriores</h3>
    <p class="muted">${esc(windows.current.from)} a ${esc(windows.current.to)} contra ${esc(windows.previous.from)} a ${esc(windows.previous.to)}. ${esc(windows.note)}</p>
    <p class="four-week-reading" role="status">${esc(comparison.reading)}</p>
    <ul class="four-week-list" aria-label="Comparativa de las últimas 4 semanas contra las 4 anteriores">${cards.join("")}</ul>
    <p class="muted">${esc(comparison.note)}</p>
  </section>`;
}
