// Flujo de entrenamiento en vivo: lógica pura, sin DOM.
//
// El temporizador se calcula siempre desde un timestamp de fin (endsAt),
// nunca contando ticks: si la app pasa a segundo plano o el teléfono se
// bloquea, al volver el tiempo restante sigue siendo correcto. Lo que este
// módulo NO puede prometer es un aviso con la pantalla bloqueada: eso lo
// declara la UI, no se esconde aquí.
//
// Descansos: la duración viene de la prescripción (training-catalog.mjs) y
// se acota al rango de la regla citada training-rest (61–180 s, evidencia
// baja, Singer 2024 / ACSM 2026 en scientific-library.mjs).

export const REST_MIN_SECONDS = 61;
export const REST_MAX_SECONDS = 180;

const toMs = (now) => {
  if (now instanceof Date) return now.getTime();
  const value = Number(now);
  return Number.isFinite(value) ? value : Date.now();
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Duración de descanso para una prescripción, acotada a 61–180 s.
// Sin dato válido se usa 90 s (el descanso por defecto de salud/hipertrofia
// en el catálogo), nunca un valor fuera del rango citado.
export function restSecondsForPrescription(prescription) {
  const raw = Number(prescription?.restSeconds);
  if (!Number.isFinite(raw) || raw <= 0) return 90;
  return clamp(Math.round(raw), REST_MIN_SECONDS, REST_MAX_SECONDS);
}

// Temporizador por timestamp. kind: "rest" (descanso) o "work" (serie
// isométrica en curso). label/nextLabel/suggestionText son texto ya listo
// para mostrar; sourceKey/slot/setIndex identifican la serie que lo originó
// (para cancelar al desmarcar y para escribir los segundos al terminar).
export function createLiveTimer({
  kind = "rest",
  durationSeconds,
  now = Date.now(),
  profileId = "owner",
  label = "",
  nextLabel = "",
  suggestionText = "",
  sourceKey = null,
  slot = null,
  setIndex = null,
} = {}) {
  const startMs = toMs(now);
  const rawDuration = Number(durationSeconds);
  const duration = Number.isFinite(rawDuration)
    ? Math.min(86400, Math.max(0, Math.round(rawDuration))) : 0;
  return Object.freeze({
    kind: kind === "work" ? "work" : "rest",
    profileId: String(profileId || "owner"),
    label: String(label || ""),
    nextLabel: String(nextLabel || ""),
    suggestionText: String(suggestionText || ""),
    sourceKey: sourceKey ?? null,
    slot: slot ?? null,
    setIndex: setIndex ?? null,
    durationSeconds: duration,
    startedAt: startMs,
    endsAt: startMs + duration * 1000,
    paused: false,
    pausedAt: null,
    pausedTotalMs: 0,
    remainingWhenPaused: null,
  });
}

// Segundos restantes recalculados desde endsAt: correcto tras segundo
// plano/bloqueo sin necesidad de ticks intermedios.
export function remainingSeconds(timer, now = Date.now()) {
  if (!timer) return 0;
  if (timer.paused) {
    return Math.max(0, Math.round(Number(timer.remainingWhenPaused) || 0));
  }
  return Math.max(0, Math.ceil((Number(timer.endsAt) - toMs(now)) / 1000));
}

export function isTimerFinished(timer, now = Date.now()) {
  return Boolean(timer) && !timer.paused && remainingSeconds(timer, now) <= 0;
}

// Fracción restante para el anillo de descanso/trabajo: 1 al inicio y 0 al
// terminar. Se deriva del mismo remainingSeconds() basado en endsAt, así el
// anillo también es correcto al volver de segundo plano sin contar ticks.
// Si la duración total es 0 o inválida devuelve 0 (anillo vacío), nunca NaN.
export function timerProgressFraction(timer, now = Date.now()) {
  const total = Number(timer?.durationSeconds) || 0;
  if (!timer || total <= 0) return 0;
  return clamp(remainingSeconds(timer, now) / total, 0, 1);
}

// Ajuste ±15 s (o cualquier delta): mueve endsAt, nunca baja de 0.
// En pausa ajusta el restante guardado.
export function adjustTimer(timer, deltaSeconds, now = Date.now()) {
  if (!timer) return timer;
  const nowMs = toMs(now);
  if (!timer.paused && remainingSeconds(timer, nowMs) <= 0) return timer;
  const delta = Math.round(Number(deltaSeconds) || 0);
  const remaining = Math.max(0, remainingSeconds(timer, nowMs) + delta);
  const durationSeconds = Math.max(remaining, (Number(timer.durationSeconds) || 0) + delta, 0);
  if (timer.paused) {
    return Object.freeze({ ...timer, durationSeconds, remainingWhenPaused: remaining });
  }
  return Object.freeze({ ...timer, durationSeconds, endsAt: nowMs + remaining * 1000 });
}

export function pauseTimer(timer, now = Date.now()) {
  if (!timer || timer.paused) return timer;
  const nowMs = toMs(now);
  if (remainingSeconds(timer, nowMs) <= 0) return timer;
  return Object.freeze({
    ...timer,
    paused: true,
    pausedAt: nowMs,
    remainingWhenPaused: remainingSeconds(timer, nowMs),
  });
}

export function resumeTimer(timer, now = Date.now()) {
  if (!timer || !timer.paused) return timer;
  const nowMs = toMs(now);
  const remaining = Math.max(0, Math.round(Number(timer.remainingWhenPaused) || 0));
  const pausedTotalMs = (Number(timer.pausedTotalMs) || 0) +
    (Number.isFinite(Number(timer.pausedAt)) ? Math.max(0, nowMs - Number(timer.pausedAt)) : 0);
  return Object.freeze({
    ...timer,
    paused: false,
    pausedAt: null,
    pausedTotalMs,
    remainingWhenPaused: null,
    endsAt: nowMs + remaining * 1000,
  });
}

// Segundos realmente transcurridos de trabajo (sin contar pausas), acotados
// a la duración planificada ajustada: si el teléfono estuvo bloqueado de
// más, no se inventan segundos de plancha que nadie sostuvo.
export function elapsedWorkSeconds(timer, now = Date.now()) {
  if (!timer) return 0;
  const nowMs = toMs(now);
  const pausedMs = (Number(timer.pausedTotalMs) || 0) +
    (timer.paused && Number.isFinite(Number(timer.pausedAt))
      ? Math.max(0, nowMs - Number(timer.pausedAt)) : 0);
  const wall = Math.max(0, (nowMs - Number(timer.startedAt) - pausedMs) / 1000);
  const cap = Math.max(0, Number(timer.durationSeconds) || 0);
  return Math.min(cap, Math.round(wall));
}

export function formatClock(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

// --- Superseries -----------------------------------------------------------
// Pares disjuntos de slots: un slot está en como máximo un par.

const normalizePairs = (pairs) => {
  const seen = new Set();
  const clean = [];
  for (const pair of pairs || []) {
    const a = Number(Array.isArray(pair) ? pair[0] : pair?.a);
    const b = Number(Array.isArray(pair) ? pair[1] : pair?.b);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a === b) continue;
    if (seen.has(a) || seen.has(b)) continue;
    seen.add(a); seen.add(b);
    clean.push([Math.min(a, b), Math.max(a, b)]);
  }
  return clean;
};

export function supersetPartner(pairs, slot) {
  for (const [a, b] of normalizePairs(pairs)) {
    if (a === slot) return b;
    if (b === slot) return a;
  }
  return null;
}

// Agrupa slotA con slotB. Si ese par ya existe, lo quita (desagrupar). Si
// alguno de los dos estaba en otro par, ese par se deshace y se reasigna:
// los pares siempre quedan disjuntos.
export function toggleSuperset(pairs, slotA, slotB) {
  const a = Number(slotA);
  const b = Number(slotB);
  const current = normalizePairs(pairs);
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a === b) return current;
  const pair = [Math.min(a, b), Math.max(a, b)];
  if (current.some(([x, y]) => x === pair[0] && y === pair[1])) {
    return current.filter(([x, y]) => !(x === pair[0] && y === pair[1]));
  }
  return [...current.filter(([x, y]) => x !== a && y !== a && x !== b && y !== b), pair];
}

export const stepKey = (slot, setIndex) => `${slot}:${setIndex}`;

const itemSlot = (item, index) => {
  const slot = Number(item?.slot);
  return Number.isInteger(slot) ? slot : index;
};
const itemSets = (item) => {
  const sets = Number(item?.prescription?.sets ?? item?.sets);
  return Number.isFinite(sets) && sets > 0 ? Math.min(100, Math.max(1, Math.floor(sets))) : 1;
};
const itemRest = (item) => restSecondsForPrescription(
  item?.prescription?.restSeconds != null ? item.prescription : item,
);

// Secuencia viva de pasos {slot, setIndex, restAfterSeconds, key}.
// Sin superserie: secuencial por ejercicio, descanso tras cada serie.
// En superserie: alterna A1, B1, descanso, A2, B2…; dentro de la ronda
// restAfter=0 y el descanso al completar la ronda es el mayor del par.
// El último paso global siempre lleva restAfterSeconds=0.
export function buildLiveSequence(items, pairs = []) {
  const seenSlots = new Set();
  const list = (items || []).map((item, index) => ({
    slot: itemSlot(item, index),
    sets: itemSets(item),
    restSeconds: itemRest(item),
  })).filter((item) => {
    // Un slot duplicado no genera claves repetidas ni pisa al primero.
    if (seenSlots.has(item.slot)) return false;
    seenSlots.add(item.slot);
    return true;
  });
  const bySlot = new Map(list.map((item) => [item.slot, item]));
  const cleanPairs = normalizePairs(pairs)
    .filter(([a, b]) => bySlot.has(a) && bySlot.has(b));
  const partnerOf = new Map();
  for (const [a, b] of cleanPairs) { partnerOf.set(a, b); partnerOf.set(b, a); }

  const steps = [];
  const emitted = new Set();
  const push = (slot, setIndex, restAfterSeconds) => {
    steps.push({ slot, setIndex, restAfterSeconds, key: stepKey(slot, setIndex) });
  };

  for (const item of list) {
    if (emitted.has(item.slot)) continue;
    const partnerSlot = partnerOf.get(item.slot);
    if (partnerSlot == null) {
      emitted.add(item.slot);
      for (let setIndex = 0; setIndex < item.sets; setIndex += 1) {
        push(item.slot, setIndex, item.restSeconds);
      }
      continue;
    }
    const partner = bySlot.get(partnerSlot);
    emitted.add(item.slot);
    emitted.add(partner.slot);
    const roundRest = Math.max(item.restSeconds, partner.restSeconds);
    const rounds = Math.max(item.sets, partner.sets);
    for (let setIndex = 0; setIndex < rounds; setIndex += 1) {
      const roundSteps = [];
      if (setIndex < item.sets) roundSteps.push(item.slot);
      if (setIndex < partner.sets) roundSteps.push(partner.slot);
      roundSteps.forEach((slot, position) => {
        push(slot, setIndex, position === roundSteps.length - 1 ? roundRest : 0);
      });
    }
  }
  if (steps.length) steps[steps.length - 1].restAfterSeconds = 0;
  return steps.map((step) => Object.freeze(step));
}

// Primer paso aún no marcado. doneKeys: Set o array de claves "slot:setIndex".
export function nextPendingStep(sequence, doneKeys) {
  const done = doneKeys instanceof Set ? doneKeys : new Set(doneKeys || []);
  return (sequence || []).find((step) => !done.has(step.key || stepKey(step.slot, step.setIndex))) || null;
}

// Serie actual de la sesión en vivo grande: el primer paso pendiente de la
// secuencia (en superserie alterna A1, B1, A2, B2…), con su posición en la
// secuencia y el total de series del ejercicio. Devuelve null si no queda
// ninguna serie por hacer.
export function currentLiveStep(items, pairs = [], doneKeys = []) {
  const sequence = buildLiveSequence(items, pairs);
  const step = nextPendingStep(sequence, doneKeys);
  if (!step) return null;
  const item = (items || []).find((candidate, index) => itemSlot(candidate, index) === step.slot);
  return Object.freeze({
    ...step,
    position: sequence.indexOf(step) + 1,
    totalSteps: sequence.length,
    totalSets: item ? itemSets(item) : step.setIndex + 1,
    partnerSlot: (() => {
      const partner = supersetPartner(pairs, step.slot);
      return partner != null && (items || []).some((candidate, index) => itemSlot(candidate, index) === partner)
        ? partner : null;
    })(),
  });
}

// --- Persistencia por perfil ----------------------------------------------
// La clave lleva el profileId y parseLiveTimer rechaza cualquier temporizador
// de otro perfil: nunca se muestra el descanso de otra persona.

export function liveTimerStorageKey(profileId) {
  return `niumi:training-live-timer:${encodeURIComponent(profileId || "owner")}`;
}

export function serializeLiveTimer(timer) {
  return timer ? JSON.stringify(timer) : null;
}

export function parseLiveTimer(json, profileId) {
  if (!json) return null;
  let raw;
  try {
    raw = typeof json === "string" ? JSON.parse(json) : json;
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  if (String(raw.profileId || "owner") !== String(profileId || "owner")) return null;
  if (!["rest", "work"].includes(raw.kind)) return null;
  if (!Number.isFinite(Number(raw.endsAt)) || !Number.isFinite(Number(raw.startedAt))) return null;
  if (!Number.isFinite(Number(raw.durationSeconds)) || Number(raw.durationSeconds) < 0) return null;
  return Object.freeze({
    kind: raw.kind,
    profileId: String(raw.profileId || "owner"),
    label: String(raw.label || ""),
    nextLabel: String(raw.nextLabel || ""),
    suggestionText: String(raw.suggestionText || ""),
    sourceKey: raw.sourceKey ?? null,
    slot: raw.slot ?? null,
    setIndex: raw.setIndex ?? null,
    durationSeconds: Math.min(86400, Math.round(Number(raw.durationSeconds))),
    startedAt: Number(raw.startedAt),
    // Un endsAt corrupto no crea un descanso más largo que su duración
    // (más las pausas acumuladas).
    endsAt: Math.min(Number(raw.endsAt),
      Number(raw.startedAt) + Math.min(86400, Math.round(Number(raw.durationSeconds))) * 1000
        + Math.max(0, Number(raw.pausedTotalMs) || 0)),
    paused: Boolean(raw.paused),
    pausedAt: Number.isFinite(Number(raw.pausedAt)) && raw.pausedAt != null ? Number(raw.pausedAt) : null,
    pausedTotalMs: Math.max(0, Number(raw.pausedTotalMs) || 0),
    remainingWhenPaused: raw.remainingWhenPaused == null
      ? null : Math.min(Math.min(86400, Math.round(Number(raw.durationSeconds))),
          Math.max(0, Math.round(Number(raw.remainingWhenPaused) || 0))),
  });
}
