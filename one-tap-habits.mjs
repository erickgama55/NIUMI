// NIÚMI · Hábitos y suplementos de un toque.
//
// Solo registra lo que la persona ya decidió hacer/tomar: no recomienda
// suplementos ni dosis. Las definiciones son del perfil; las marcas viven
// como registros normales de Hábitos/Suplementos. Un día sin registro no se
// afirma como fallo: la racha solo cuenta días programados desde que la
// definición existe, y hoy pendiente todavía no rompe la racha.

export const ONE_TAP_MOMENTS = {
  manana: { label: "Mañana", hour: 8 },
  mediodia: { label: "Mediodía", hour: 13 },
  tarde: { label: "Tarde", hour: 18 },
  noche: { label: "Noche", hour: 21 },
};

const normalize = (value) => String(value ?? "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase("es-MX").trim().replace(/\s+/g, " ");

export const dateKey = (value) => {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null
    : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const parseKey = (key) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""));
  if (!match) return null;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return dateKey(d) === key ? d : null;
};

const addDays = (date, days) => {
  const d = new Date(date); d.setDate(d.getDate() + days); return d;
};

export function normalizeOneTapDefinitions(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const name = String(item?.name || "").trim().slice(0, 80);
    const kind = item?.kind === "suplementos" ? "suplementos" : "habitos";
    if (!name) continue;
    let id = String(item?.id || `${kind}:${normalize(name)}`).slice(0, 120);
    const moment0 = ONE_TAP_MOMENTS[item?.moment] ? item.moment : "manana";
    if (seen.has(id)) {
      // Mismo suplemento mañana y noche son dos definiciones, no un duplicado.
      const alt = `${id}:${moment0}`.slice(0, 120);
      if (seen.has(alt)) continue;
      id = alt;
    }
    seen.add(id);
    const days = [...new Set((Array.isArray(item?.days) ? item.days : [0, 1, 2, 3, 4, 5, 6])
      .map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))].sort();
    const moment = ONE_TAP_MOMENTS[item?.moment] ? item.moment : "manana";
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(item?.time || "")) ? item.time : "";
    out.push({
      id, kind, name, moment, time,
      days: days.length ? days : [0, 1, 2, 3, 4, 5, 6],
      since: parseKey(item?.since) ? item.since : null,
      active: item?.active !== false,
    });
  }
  return out;
}

// Nombres que la persona ya registró, para reutilizarlos como definición sin
// que la app sugiera productos nuevos.
export function existingOneTapNames(records, profileId) {
  const found = new Map();
  for (const record of records || []) {
    if ((record?.profileId || "owner") !== profileId) continue;
    if (record?.data?.oneTap) continue;
    const kind = record.kind;
    if (kind !== "habitos" && kind !== "suplementos") continue;
    const name = String(kind === "habitos" ? record.data?.habit : record.data?.product || "").trim();
    if (!name) continue;
    const key = `${kind}:${normalize(name)}`;
    if (!found.has(key)) found.set(key, { kind, name });
  }
  return [...found.values()];
}

function completionDates(definition, records, profileId, nowMs, todayKey = null) {
  const dates = new Set();
  for (const record of records || []) {
    if ((record?.profileId || "owner") !== profileId) continue;
    if (record.kind !== definition.kind) continue;
    const at = Date.parse(record.createdAt || "");
    if (!Number.isFinite(at) || at > nowMs) continue;
    const data = record.data || {};
    // Marca de un toque manda por definición: la de la mañana no marca la
    // de la noche aunque compartan nombre. El nombre solo enlaza registros
    // manuales sin definitionId.
    const byId = data.oneTap && data.definitionId === definition.id;
    const recordName = definition.kind === "habitos" ? data.habit : data.product;
    const byName = !(data.oneTap && data.definitionId)
      && normalize(recordName) === normalize(definition.name);
    if (!byId && !byName) continue;
    // En suplementos, un registro viejo describe el producto, no una toma:
    // solo cuentan las marcas de un toque. En hábitos cuenta «Sí» registrado.
    if (definition.kind === "suplementos" && !data.oneTap) continue;
    if (definition.kind === "habitos" && !data.oneTap && normalize(data.completed) !== "si") continue;
    const createdKey = dateKey(record.createdAt);
    const key = parseKey(data.date) ? data.date : createdKey;
    // Fecha declarada futura o posterior a la creación no marca por
    // anticipado; registrar tarde un día pasado sí cuenta ese día.
    if (key && key <= createdKey && (!todayKey || key <= todayKey)) dates.add(key);
  }
  return dates;
}

export function habitStreaks(definition, records, { profileId = "owner", now = new Date() } = {}) {
  const nowDate = now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date();
  const today = new Date(nowDate); today.setHours(0, 0, 0, 0);
  const todayKey = dateKey(today);
  const done = completionDates(definition, records, profileId, nowDate.getTime(), todayKey);
  // Sin «since» (definición heredada) la racha arranca en la primera marca,
  // no hoy: si no, el historial desaparece de la racha.
  const earliest = [...done].sort()[0];
  const since = parseKey(definition.since) || (earliest ? parseKey(earliest) : today);
  const scheduled = (date) => definition.days.includes(date.getDay()) && date >= since && date <= today;

  // Mejor racha: recorridos de días programados consecutivos hechos.
  let best = 0, run = 0;
  for (let d = new Date(since); d <= today; d = addDays(d, 1)) {
    if (!scheduled(d)) continue;
    if (done.has(dateKey(d))) { run += 1; best = Math.max(best, run); }
    else if (dateKey(d) !== todayKey) run = 0; // hoy pendiente no castiga
  }
  // Racha actual: hacia atrás; hoy pendiente se salta, un hueco programado corta.
  let current = 0;
  for (let d = new Date(today); d >= since; d = addDays(d, -1)) {
    if (!scheduled(d)) continue;
    if (done.has(dateKey(d))) current += 1;
    else if (dateKey(d) === todayKey) continue;
    else break;
  }
  return { current, best: Math.max(best, current), doneToday: done.has(todayKey), doneDates: done };
}

export function buildOneTapToday({ definitions, records, profileId = "owner", now = new Date() } = {}) {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) now = new Date();
  const defs = normalizeOneTapDefinitions(definitions).filter((def) => def.active);
  const todayKey = dateKey(now);
  const items = defs
    .filter((def) => def.days.includes(now.getDay()) && (!def.since || def.since <= todayKey))
    .map((def) => {
      const streaks = habitStreaks(def, records, { profileId, now });
      const dueHour = def.time ? Number(def.time.slice(0, 2)) + Number(def.time.slice(3)) / 60
        : ONE_TAP_MOMENTS[def.moment].hour;
      const due = now.getHours() + now.getMinutes() / 60 >= dueHour;
      return {
        ...def,
        done: streaks.doneToday,
        currentStreak: streaks.current,
        bestStreak: streaks.best,
        due,
        whenLabel: def.time || ONE_TAP_MOMENTS[def.moment].label,
      };
    })
    .sort((a, b) => Number(a.done) - Number(b.done) || a.whenLabel.localeCompare(b.whenLabel) || a.name.localeCompare(b.name, "es"));
  return {
    items,
    pending: items.filter((item) => !item.done),
    // Para el hilo: pendiente ya a su hora, sin culpa y sin desplazar lo demás.
    duePending: items.filter((item) => !item.done && item.due),
  };
}

export function oneTapThreadSecondary(today) {
  const due = today?.duePending || [];
  if (!due.length) return null;
  const names = due.slice(0, 3).map((item) => item.name).join(", ");
  return {
    title: "De un toque, cuando puedas",
    action: `Sigue pendiente lo que tú definiste para esta hora: ${names}. Márcalo en Registrar si ya lo hiciste; si hoy no toca, déjalo así.`,
  };
}

export function oneTapMarkup(today, esc) {
  const items = today?.items || [];
  if (!items.length) {
    return `<div class="empty-state"><b>Sin hábitos definidos todavía</b><p>Define tus hábitos y los suplementos que ya decidiste tomar, y márcalos aquí con un toque. NIÚMI no recomienda productos ni dosis.</p><button class="btn btn-gold" type="button" data-open="habitos">Definir mis hábitos</button></div>`;
  }
  const chips = items.map((item) => {
    const streak = item.currentStreak > 1 ? ` · racha ${item.currentStreak}` : item.currentStreak === 1 ? " · racha 1" : "";
    const best = item.bestStreak > item.currentStreak ? ` · mejor ${item.bestStreak}` : "";
    return `<button type="button" class="one-tap-chip${item.done ? " is-done" : ""}" data-one-tap="${esc(item.id)}" aria-pressed="${item.done}" aria-label="${esc(item.name)}, ${item.done ? "hecho hoy; tocar para desmarcar" : "pendiente hoy; tocar para marcar"}">
      <span class="one-tap-check" aria-hidden="true">${item.done ? "✓" : "○"}</span>
      <span class="one-tap-name">${esc(item.name)}</span>
      <small>${esc(item.whenLabel)}${streak}${best}</small>
    </button>`;
  }).join("");
  return `<div class="one-tap-chips" role="group" aria-label="Hábitos y suplementos de hoy">${chips}</div>
  <p class="one-tap-note">Toca para marcar; toca de nuevo para desmarcar con confirmación. Sin avisos push: en iPhone una web app no puede prometerlos, así que esto se ve al abrir NIÚMI.</p>`;
}
