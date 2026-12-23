// NIÚMI · Hilo diario: sueño, comida y entrenamiento como un solo sistema.
//
// Función pura y determinista sobre registros del perfil activo. Devuelve una
// recomendación principal y máximo dos secundarias, cada una con acción
// concreta, porqué, regla(s) del motor científico y nivel de evidencia.
// Nada aquí cambia metas guardadas ni registra consumo: propone, no impone.
// Donde el ajuste es gestión de fatiga/adherencia y no causalidad demostrada
// (p. ej. una noche corta), la recomendación lo declara como heurística.

import { explainRule } from "./scientific-library.mjs";
import { getExercise, weeklyMuscleVolume } from "./training-catalog.mjs";

const n = (value) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim().replace(",", ".");
  return text !== "" && Number.isFinite(Number(text)) ? Number(text) : null;
};
const normalize = (value) => String(value ?? "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-MX");
const dayKey = (value) => {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null
    : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
// Nombres reales del catálogo normalizados: glúteo e isquiosurales incluidos
// (puente de glúteo y curl femoral también son pierna).
const LEG_MUSCLES = new Set(["cuadriceps", "isquiosurales", "isquiotibiales", "gluteo", "gluteos", "pantorrilla", "gemelos", "aductores"]);
const LEG_TEXT = /pierna|sentadilla|peso muerto|prensa|zancada|desplante|hip thrust|puente de gluteo|curl femoral|gemelo|pantorrilla/;
const LEG_NEGATED = /\b(no|sin)\b[^.]{0,20}\bpierna\b/;

function scopedRecords(records, profileId, nowMs) {
  return (records || []).filter((record) => {
    if ((record?.profileId || "owner") !== profileId) return false;
    const at = Date.parse(record?.createdAt || "");
    return Number.isFinite(at) && at <= nowMs;
  });
}

function sleepContext(scoped, nowMs) {
  const rows = scoped
    .filter((r) => r.kind === "sueno" && n(r.data?.hours) !== null && n(r.data.hours) >= 0 && n(r.data.hours) <= 24)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const last = rows[0] || null;
  const fresh = last && nowMs - Date.parse(last.createdAt) <= 36 * 3600000;
  // Regularidad: dispersión de la hora de despertar en 7 días (≥3 registros).
  const wakeByDay = new Map();
  for (const r of rows.filter((row) => nowMs - Date.parse(row.createdAt) <= 7 * 86400000)) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(r.data?.wake || "").trim());
    if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) continue;
    const key = dayKey(r.createdAt);
    if (key && !wakeByDay.has(key)) wakeByDay.set(key, Number(match[1]) * 60 + Number(match[2]));
  }
  const wakes = [...wakeByDay.values()];
  const wakeSpreadMinutes = wakes.length >= 3 ? Math.max(...wakes) - Math.min(...wakes) : null;
  return {
    hours: fresh ? n(last.data.hours) : null,
    quality: fresh && n(last.data?.quality) >= 1 && n(last.data?.quality) <= 5 ? n(last.data.quality) : null,
    wakeSpreadMinutes,
    records7d: rows.filter((r) => nowMs - Date.parse(r.createdAt) <= 7 * 86400000).length,
  };
}

function trainingContext(scoped, profileId, now, todayKey) {
  const yesterday = new Date(now); yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = dayKey(yesterday);
  let trainedToday = false, legYesterday = false, legToday = false, lastAt = null;
  for (const record of scoped) {
    if (record.kind !== "ejercicio") continue;
    const key = dayKey(record.createdAt);
    if (!key) continue;
    const at = Date.parse(record.createdAt);
    const detailed = Array.isArray(record.data?.exerciseSets) ? record.data.exerciseSets : [];
    const performedDetailed = detailed.filter((entry) => entry && typeof entry === "object"
      && (Array.isArray(entry.sets) ? entry.sets : []).some((set) =>
        (Number.isInteger(n(set?.reps)) && n(set?.reps) > 0)
        || (n(set?.seconds) > 0 && n(set?.seconds) <= 86400)));
    const legacy = Array.isArray(record.data?.exercises) ? record.data.exercises : [];
    const performedLegacy = legacy.filter((entry) => Number.isInteger(n(entry?.sets)) && n(entry?.sets) > 0);
    const activity = normalize(record.data?.activity);
    // Un registro vacío no es «ya entrenaste»; «hoy no pierna» no es pierna.
    const performed = performedDetailed.length > 0 || performedLegacy.length > 0
      || (n(record.data?.sets) > 0) || (n(record.data?.duration) > 0) || activity !== "";
    if (!performed) continue;
    if (lastAt === null || at > lastAt) lastAt = at;
    const isLeg = performedDetailed.some((entry) => {
      const exercise = getExercise(entry.exerciseId);
      return exercise?.primaryMuscles.some((muscle) => LEG_MUSCLES.has(normalize(muscle)))
        || LEG_TEXT.test(normalize(entry.name));
    }) || performedLegacy.some((entry) => LEG_TEXT.test(normalize(entry?.name)))
      || (LEG_TEXT.test(activity) && !LEG_NEGATED.test(activity));
    if (key === todayKey) { trainedToday = true; if (isLeg) legToday = true; }
    if (key === yesterdayKey && isLeg) legYesterday = true;
  }
  return {
    trainedToday, legYesterday, legToday, lastAt,
    weeklyVolume: weeklyMuscleVolume({ records: scoped, profileId, now }).recorded,
  };
}

function recoveryContext(scoped, nowMs) {
  const todayKey = dayKey(new Date(nowMs));
  const yesterday = new Date(nowMs); yesterday.setDate(yesterday.getDate() - 1);
  const rows = scoped
    .filter((r) => {
      if (r.kind !== "recuperacion" || nowMs - Date.parse(r.createdAt) > 36 * 3600000) return false;
      // Fecha declarada vieja/futura no es la recuperación de hoy.
      const declared = String(r.data?.date || "").trim();
      return !/^\d{4}-\d{2}-\d{2}$/.test(declared)
        || declared === todayKey || declared === dayKey(yesterday);
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const last = rows[0] || null;
  const scale = (value) => {
    const parsed = n(value);
    return parsed !== null && parsed >= 1 && parsed <= 10 ? parsed : null;
  };
  return {
    fatigue: last ? scale(last.data?.fatigue) : null,
    soreness: last ? scale(last.data?.soreness) : null,
  };
}

const EVIDENCE_ORDER = { alta: 3, moderada: 2, baja: 1 };

function recommendation({ id, priority, title, action, why, ruleIds, page, button, heuristic = false }) {
  const explained = ruleIds.map(explainRule).filter(Boolean);
  if (!explained.length) return null; // ninguna recomendación sin fuente
  const evidence = explained
    .map((item) => item.rule.evidence)
    .sort((a, b) => EVIDENCE_ORDER[a] - EVIDENCE_ORDER[b])[0];
  return Object.freeze({
    id, priority, title, action, why, page, button, heuristic,
    ruleIds: Object.freeze(explained.map((item) => item.rule.id)),
    evidence,
    sources: Object.freeze(explained.flatMap((item) => item.sources)),
  });
}

/**
 * Contexto: registros del perfil, snapshot diario ya calculado (proteína,
 * calorías, agua), objetivo y hora. Sin datos suficientes recomienda
 * registrar lo que falta; nunca inventa valores ni cambia metas.
 */
export function buildDailyThread({ records = [], profileId = "owner", snapshot = null, goal = "salud", now = new Date() } = {}) {
  const parsedNow = now instanceof Date ? now : new Date(now);
  const current = Number.isFinite(parsedNow.getTime()) ? parsedNow : new Date();
  const nowMs = current.getTime();
  const todayKey = dayKey(current);
  const scoped = scopedRecords(records, profileId, nowMs);
  const sleep = sleepContext(scoped, nowMs);
  const training = trainingContext(scoped, profileId, current, todayKey);
  const recovery = recoveryContext(scoped, nowMs);
  const hour = current.getHours();
  // Snapshot de otro perfil o con valores absurdos no alimenta el hilo.
  const usableSnapshot = snapshot && (!snapshot.profileId
    || String(snapshot.profileId) === String(profileId)) ? snapshot : null;
  const bounded = (value, max) => {
    const parsed = n(value);
    return parsed !== null && Math.abs(parsed) <= max ? parsed : null;
  };
  const proteinRemaining = bounded(usableSnapshot?.protein?.remaining, 10000);
  const caloriesRemaining = bounded(usableSnapshot?.calories?.remaining, 100000);
  const waterRemaining = bounded(usableSnapshot?.water?.remaining, 100000);
  const waterConsumed = bounded(usableSnapshot?.water?.consumed, 100000);
  const rawMealCount = n(usableSnapshot?.meals?.count);
  const mealCount = rawMealCount !== null && Number.isInteger(rawMealCount) && rawMealCount >= 0
    ? Math.min(rawMealCount, 100) : 0;

  const shortSleep = sleep.hours !== null && sleep.hours < 6;
  const lowSleep = sleep.hours !== null && sleep.hours >= 6 && sleep.hours < 7;
  const highFatigue = (recovery.fatigue !== null && recovery.fatigue >= 7)
    || (recovery.soreness !== null && recovery.soreness >= 7);
  const sessionAdjustment = (shortSleep || highFatigue)
    ? Object.freeze({ setDelta: -1, rirDelta: 1, reason: "sueño corto o fatiga alta registrados", heuristic: true })
    : lowSleep
      ? Object.freeze({ setDelta: 0, rirDelta: 1, reason: "sueño por debajo de 7 h", heuristic: true })
      : Object.freeze({ setDelta: 0, rirDelta: 0, reason: null, heuristic: false });

  const candidates = [];
  const add = (item) => { const rec = recommendation(item); if (rec) candidates.push(rec); };

  if ((shortSleep || highFatigue) && !training.trainedToday) {
    add({
      id: "fatiga-sesion", priority: 100,
      title: "Hoy ajusta la sesión, no la abandones por obligación",
      action: "Si entrenas, mantén la técnica y baja una serie por ejercicio o deja 1 repetición más en reserva; movilidad suave también cuenta.",
      why: `${sleep.hours !== null ? `Dormiste ${sleep.hours} h` : "Tu fatiga registrada es alta"}. Una noche mala no obliga a cancelar: es gestión de fatiga y adherencia, heurística práctica declarada, no causalidad demostrada.`,
      ruleIds: ["sleep-duration", "training-effort-rir"], page: "ejercicio", button: "Ver sesión ajustada", heuristic: true,
    });
  } else if (lowSleep && !training.trainedToday) {
    add({
      id: "sueno-bajo-sesion", priority: 70,
      title: "Sueño corto: esfuerzo un punto más conservador",
      action: "Entrena como estaba, pero termina las series con 1 repetición más en reserva y cuida la proteína del día.",
      why: `Dormiste ${sleep.hours} h, bajo el rango práctico de 7–9 h. El ajuste de esfuerzo es heurística de fatiga, no una orden médica.`,
      ruleIds: ["sleep-duration", "training-effort-rir"], page: "ejercicio", button: "Ver sesión de hoy", heuristic: true,
    });
  }

  if ((training.legYesterday || training.legToday) && proteinRemaining !== null && proteinRemaining >= 20) {
    add({
      id: "pierna-proteina", priority: 90,
      title: "Tras pierna, la siguiente comida prioriza proteína",
      action: `Busca una comida con 20–40 g de proteína${caloriesRemaining !== null && caloriesRemaining > 0 ? " y carbohidrato dentro de tus calorías restantes" : ""}; te faltan ${Math.round(proteinRemaining)} g para tu meta.`,
      why: "Entrenaste pierna y la proteína del día aún no llega a tu meta. Importa el total diario y repartirlo; no hay ventana mágica de minutos.",
      ruleIds: ["nutrition-protein-meal", "nutrition-carbs-load", "nutrition-timing"], page: "recetas", button: "Ver ideas de comida",
    });
  } else if (proteinRemaining !== null && proteinRemaining >= 25 && mealCount > 0) {
    add({
      id: "proteina-pendiente", priority: 85,
      title: `Te faltan ${Math.round(proteinRemaining)} g de proteína`,
      action: "La siguiente comida puede aportar 20–40 g de proteína para acercarte a tu meta sin forzar el resto del día.",
      why: "La distribución en comidas ayuda a llegar al total diario; el total manda sobre el horario exacto.",
      ruleIds: ["nutrition-protein-daily", "nutrition-protein-meal"], page: "recetas", button: "Ver ideas de comida",
    });
  }

  if (waterRemaining !== null && waterRemaining >= 500 && hour >= 12) {
    add({
      id: "hidratacion-pendiente", priority: 80,
      title: "Hidratación atrasada para tu referencia",
      action: `Toma un vaso grande ahora (250–500 ml) y sigue a sorbos; te faltan ${Math.round(waterRemaining)} ml de tu referencia personal. Sin forzar líquidos de golpe.`,
      why: "Tu registro de hoy va por debajo de tu referencia. La referencia es agua total orientativa: sed, calor y sudor mandan.",
      ruleIds: ["hydration-daily", "hydration-exercise"], page: "hidratacion", button: "Registrar hidratación",
    });
  }

  if (hour >= 20 && (sleep.wakeSpreadMinutes !== null && sleep.wakeSpreadMinutes >= 90)) {
    add({
      id: "cierre-regularidad", priority: 60,
      title: "Cierre del día: horario de sueño consistente",
      action: "Apunta a acostarte y despertar a una hora parecida a la de tus días regulares; mañana registra cómo dormiste.",
      why: `Tu hora de despertar varió ${Math.round(sleep.wakeSpreadMinutes / 60 * 10) / 10} h esta semana. La regularidad se asocia con mejores desenlaces; es asociación observacional, no castigo por un día distinto.`,
      ruleIds: ["sleep-regularity", "sleep-duration"], page: "sueno", button: "Ver sueño",
    });
  } else if (hour >= 20 && waterRemaining !== null && waterRemaining >= 250) {
    add({
      id: "cierre-hidratacion", priority: 55,
      title: "Cierre del día: un vaso más, sin excederte",
      action: `Te faltan ${Math.round(waterRemaining)} ml de tu referencia; un vaso ahora y listo, sin beber de más justo antes de dormir si te despierta.`,
      why: "Cerrar cerca de tu referencia sin sobrebeber; la evidencia no fija una cantidad exacta nocturna.",
      ruleIds: ["hydration-daily"], page: "hidratacion", button: "Registrar hidratación", heuristic: true,
    });
  }

  const missing = [];
  if (sleep.hours === null) missing.push("sueño de anoche");
  if (mealCount === 0) missing.push("una comida de hoy");
  if (waterConsumed === null) missing.push("hidratación de hoy");
  if (missing.length >= 2) {
    add({
      id: "registrar-faltante", priority: candidates.length ? 65 : 95,
      title: "Registra lo que falta para conectar tu día",
      action: `Aún no hay registro de ${missing.join(" ni ")}. Sin esos datos NIÚMI no inventa valores: registra uno y el hilo se arma solo.`,
      why: "Las recomendaciones salen de tus registros reales y de reglas con fuente; sin datos, lo honesto es pedir el dato.",
      ruleIds: ["sleep-duration", "nutrition-protein-daily", "hydration-daily"], page: "checkin", button: "Registrar ahora",
    });
  }

  if (!candidates.length) {
    add({
      id: "dia-en-camino", priority: 10,
      title: training.trainedToday ? "Día en camino: cierra con sueño regular" : "Día en camino",
      action: training.trainedToday
        ? "Ya entrenaste hoy. Completa tu proteína si falta y apunta a dormir 7–9 h a tu hora habitual."
        : "Sin pendientes claros en sueño, comida e hidratación. Mantén el plan y registra lo que hagas.",
      why: "Con los datos de hoy no aparece un ajuste prioritario; la constancia semanal pesa más que un día perfecto.",
      ruleIds: ["sleep-duration", "training-frequency"], page: "checkin", button: "Hacer revisión diaria",
    });
  }

  const sorted = candidates.sort((a, b) => b.priority - a.priority);
  return Object.freeze({
    profileId,
    generatedAt: current.toISOString(),
    goal,
    context: Object.freeze({
      sleepHours: sleep.hours, sleepQuality: sleep.quality,
      wakeSpreadMinutes: sleep.wakeSpreadMinutes,
      trainedToday: training.trainedToday, legYesterday: training.legYesterday, legToday: training.legToday,
      weeklyVolume: training.weeklyVolume,
      proteinRemaining, caloriesRemaining, waterRemaining, mealCount,
      fatigue: recovery.fatigue,
    }),
    primary: sorted[0],
    secondary: Object.freeze(sorted.slice(1, 3)),
    adjustments: Object.freeze({
      session: sessionAdjustment,
      nextMeal: Object.freeze({
        prioritizeProtein: proteinRemaining !== null && proteinRemaining >= 20,
        proteinGrams: proteinRemaining !== null && proteinRemaining >= 20
          ? Math.min(40, Math.max(20, Math.round(proteinRemaining))) : null,
        afterLegDay: training.legYesterday || training.legToday,
      }),
    }),
    note: "Sugerencias, no órdenes médicas: ninguna meta guardada se cambia en silencio.",
  });
}
