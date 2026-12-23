// UI de Entrenamiento: sesión de hoy sin saturar. Markup escapado con el
// esc() de la app, igual que scientific-ui.mjs. El registro de series se
// devuelve por callback; este módulo no toca almacenamiento ni perfiles.

import {
  EQUIPMENT, EQUIPMENT_PRESETS, SESSION_FOCUSES, TRAINING_PATTERNS,
  buildTrainingSession, getExercise, prescribeExercise, suggestLoad,
} from "./training-catalog.mjs";
import { scientificWhyMarkup } from "./scientific-ui.mjs";
import { buildDailyThread } from "./daily-thread.mjs";
import { buildMuscleMap, muscleMapMarkup } from "./muscle-map.mjs";

const GOALS = [
  ["salud", "Salud y constancia"],
  ["hipertrofia", "Hipertrofia"],
  ["fuerza", "Fuerza"],
  ["potencia", "Potencia"],
];
const LEVELS = [
  ["principiante", "Principiante"],
  ["intermedio", "Intermedio"],
  ["avanzado", "Avanzado"],
];

const options = (items, selected, esc) => items.map(([value, label]) =>
  `<option value="${esc(value)}"${value === selected ? " selected" : ""}>${esc(label)}</option>`).join("");

export function trainingTodayMarkup(esc) {
  return `<article class="module-card training-today" id="trainingToday">
    <h3>Sesión de hoy</h3>
    <p>Ejercicios según tu equipo y objetivo, con técnica plegada y peso sugerido desde tu historial. Nada se registra hasta que marques series hechas y guardes.</p>
    <div class="form-grid">
      <div class="field"><label for="trainingPreset">Equipo disponible</label>
        <select id="trainingPreset">${options(Object.values(EQUIPMENT_PRESETS).map((item) => [item.id, item.label]), "gimnasio", esc)}</select></div>
      <div class="field"><label for="trainingFocus">Sesión</label>
        <select id="trainingFocus">${options(Object.entries(SESSION_FOCUSES).map(([id, item]) => [id, item.label]), "cuerpo_completo", esc)}</select></div>
      <div class="field"><label for="trainingGoal">Objetivo</label>
        <select id="trainingGoal">${options(GOALS, "salud", esc)}</select></div>
      <div class="field"><label for="trainingLevel">Nivel</label>
        <select id="trainingLevel">${options(LEVELS, "principiante", esc)}</select></div>
    </div>
    <p class="notice warn" id="trainingInjuryNotice" role="status" hidden></p>
    <div id="trainingSessionHost" class="list-stack"><div class="empty-inline">Preparando tu sesión…</div></div>
    <div class="btn-row">
      <button class="btn btn-gold" id="trainingSaveSession" type="button">Guardar series hechas</button>
    </div>
    <p class="muted" id="trainingSessionStatus" role="status"></p>
    <details class="scientific-why"><summary>Catálogo y sustituciones</summary>
      <p>Cada ejercicio puede cambiarse por otro del mismo patrón que tu equipo permita, sin romper la sesión. La técnica es un recordatorio general: detén el ejercicio ante dolor agudo, mareo o síntomas de alarma.</p>
    </details>
  </article>`;
}

function setRows(item, esc) {
  const { exercise, prescription, suggestion } = item;
  return Array.from({ length: prescription.sets }, (_, index) => `
    <div class="training-set-row">
      <label class="training-set-done"><input type="checkbox" data-training-done aria-label="Serie ${index + 1} de ${esc(exercise.name)} hecha"> ${index + 1}</label>
      <label>Peso <input type="number" min="0" step="any" inputmode="decimal" data-training-load
        value="${suggestion.loadKg ?? ""}" placeholder="${exercise.loadType === "peso_corporal" ? "—" : "kg"}"
        aria-label="Peso serie ${index + 1} ${esc(exercise.name)} (${esc(exercise.loadLabel)})"></label>
      <label>Reps <input type="number" min="1" step="1" inputmode="numeric" data-training-reps
        value="${suggestion.targetReps ?? prescription.reps[0]}" aria-label="Repeticiones serie ${index + 1} ${esc(exercise.name)}"></label>
      <label>RIR <input type="number" min="0" max="10" step="1" inputmode="numeric" data-training-rir
        value="${prescription.rir[0]}" aria-label="Repeticiones en reserva serie ${index + 1} ${esc(exercise.name)}"></label>
    </div>`).join("");
}

function exerciseCard(item, index, esc) {
  const { exercise, prescription, suggestion, substitutions } = item;
  const loadLine = suggestion.loadKg != null
    ? `<b>${esc(suggestion.loadKg)} ${esc(exercise.loadLabel)}</b> sugeridos`
    : `<b>Sin peso inventado</b>`;
  const subOptions = [exercise.id, ...substitutions].map((id) => {
    const other = getExercise(id);
    return other ? `<option value="${esc(id)}"${id === exercise.id ? " selected" : ""}>${esc(other.name)}</option>` : "";
  }).join("");
  return `<section class="training-exercise" data-training-slot="${index}" data-exercise-id="${esc(exercise.id)}">
    <div class="training-exercise-head">
      <div><b>${esc(exercise.name)}</b>
      <small>${esc(TRAINING_PATTERNS[exercise.pattern])} · ${esc(exercise.primaryMuscles.join(", "))} · ${exercise.equipment.map((id) => esc(EQUIPMENT[id] || id)).join(" / ")}</small></div>
      <span class="pill">${prescription.sets} × ${prescription.reps[0]}–${prescription.reps[1]}</span>
    </div>
    <p>${loadLine} · objetivo ${suggestion.targetReps ?? prescription.reps[0]} reps · esfuerzo RIR ${prescription.rir[0]}–${prescription.rir[1]} · descanso ${prescription.restSeconds} s</p>
    <p class="muted">${esc(suggestion.message)}</p>
    <label class="training-substitute">Cambiar por mismo patrón
      <select data-training-substitute aria-label="Sustituir ${esc(exercise.name)}">${subOptions}</select></label>
    <details class="scientific-why"><summary>Técnica y errores comunes</summary>
      <ul>${exercise.technique.map((cue) => `<li>${esc(cue)}</li>`).join("")}</ul>
      <p><b>Rango:</b> ${esc(exercise.rangeOfMotion)}</p>
      <p><b>Evita:</b> ${exercise.commonMistakes.map(esc).join("; ")}.</p>
    </details>
    ${scientificWhyMarkup(prescription.ruleIds, esc)}
    <div class="training-sets">${setRows(item, esc)}</div>
  </section>`;
}

export function trainingSessionMarkup(session, esc, muscleMap = null) {
  if (!session.items.length) {
    return `<div class="empty-inline">Tu equipo declarado no permite armar esta sesión. Cambia el equipo disponible.</div>`;
  }
  const adjustment = session.items[0]?.prescription;
  const adjustmentNote = adjustment?.adjusted
    ? `<p class="muted">Sesión ajustada por el hilo de hoy (${esc(adjustment.adjustmentReason || "fatiga registrada")}): una serie menos o esfuerzo más conservador. Es gestión de fatiga, heurística declarada; puedes hacer la sesión completa si te sientes bien.</p>`
    : "";
  const map = muscleMap || buildMuscleMap({ goal: session.goal, level: session.level });
  return adjustmentNote + session.items.map((item, index) => exerciseCard(item, index, esc)).join("") +
    muscleMapMarkup(map, esc);
}

// Enlaza la sesión de hoy. Callbacks de la app: getSetup/saveSetup guardan la
// preferencia del perfil activo; getRecords devuelve solo sus registros;
// saveSession persiste el registro de ejercicio ya validado por perfil.
export function bindTrainingToday({ esc, getSetup, saveSetup, getRecords, saveSession, toast, profileId }) {
  const host = document.querySelector("#trainingSessionHost");
  if (!host || host.dataset.bound) return;
  host.dataset.bound = "1";
  const presetEl = document.querySelector("#trainingPreset");
  const focusEl = document.querySelector("#trainingFocus");
  const goalEl = document.querySelector("#trainingGoal");
  const levelEl = document.querySelector("#trainingLevel");
  const statusEl = document.querySelector("#trainingSessionStatus");
  const saveButton = document.querySelector("#trainingSaveSession");
  let session = null;

  const currentSetup = () => ({
    preset: presetEl.value, focus: focusEl.value, goal: goalEl.value, level: levelEl.value,
  });

  const render = async () => {
    const setup = currentSetup();
    const records = await getRecords();
    const thread = buildDailyThread({ records, profileId, goal: setup.goal });
    session = buildTrainingSession({
      setup: { preset: setup.preset }, focus: setup.focus,
      goal: setup.goal, level: setup.level, records, profileId,
      sessionAdjustment: thread.adjustments.session,
    });
    const muscleMap = buildMuscleMap({
      records, profileId, goal: setup.goal, level: setup.level,
    });
    host.innerHTML = trainingSessionMarkup(session, esc, muscleMap);
  };
  const bindSubstitutes = () => {
    host.querySelectorAll("[data-training-substitute]").forEach((select) => {
      if (select.dataset.bound) return;
      select.dataset.bound = "1";
      select.addEventListener("change", () => renderWithSubstitution(select));
    });
  };
  const renderWithSubstitution = async (select) => {
    const setup = currentSetup();
    const slot = Number(select.closest("[data-training-slot]")?.dataset.trainingSlot);
    const exercise = getExercise(select.value);
    if (!exercise || !session?.items[slot]) return;
    const records = await getRecords();
    const thread = buildDailyThread({ records, profileId, goal: setup.goal });
    const prescription = prescribeExercise(exercise, {
      goal: setup.goal, level: setup.level, sessionAdjustment: thread.adjustments.session,
    });
    const previous = session.items[slot];
    const items = [...session.items];
    items[slot] = Object.freeze({
      exercise, prescription,
      suggestion: suggestLoad(exercise, { records, profileId, prescription }),
      substitutions: Object.freeze([...new Set([previous.exercise.id, ...previous.substitutions])].filter((id) => id !== exercise.id)),
    });
    session = Object.freeze({ ...session, items: Object.freeze(items) });
    const muscleMap = buildMuscleMap({
      records, profileId, goal: setup.goal, level: setup.level,
    });
    host.innerHTML = trainingSessionMarkup(session, esc, muscleMap);
    bindSubstitutes();
  };

  const onSetupChange = async () => {
    await saveSetup(currentSetup());
    await render();
    bindSubstitutes();
  };
  [presetEl, focusEl, goalEl, levelEl].forEach((el) => el?.addEventListener("change", onSetupChange));

  saveButton?.addEventListener("click", async () => {
    if (!session) return;
    const exerciseSets = [];
    host.querySelectorAll("[data-training-slot]").forEach((card) => {
      const slot = Number(card.dataset.trainingSlot);
      const item = session.items[slot];
      if (!item) return;
      const sets = [];
      card.querySelectorAll(".training-set-row").forEach((row) => {
        if (!row.querySelector("[data-training-done]")?.checked) return;
        const loadRaw = row.querySelector("[data-training-load]")?.value;
        const reps = Number(row.querySelector("[data-training-reps]")?.value);
        const rirRaw = row.querySelector("[data-training-rir]")?.value;
        if (!Number.isFinite(reps) || reps <= 0) return;
        sets.push({
          load: loadRaw === "" || loadRaw == null ? null : Number(loadRaw),
          reps,
          rir: rirRaw === "" || rirRaw == null ? null : Number(rirRaw),
        });
      });
      if (sets.length) {
        exerciseSets.push({
          exerciseId: item.exercise.id, name: item.exercise.name,
          pattern: item.exercise.pattern, sets,
        });
      }
    });
    if (!exerciseSets.length) {
      if (statusEl) statusEl.textContent = "Marca al menos una serie hecha antes de guardar.";
      return;
    }
    saveButton.disabled = true;
    try {
      await saveSession({ session, exerciseSets });
      if (statusEl) statusEl.textContent = "Sesión guardada. La próxima sugerencia saldrá de estas series.";
      toast?.("Sesión de entrenamiento guardada.");
      await render();
      bindSubstitutes();
    } catch (error) {
      if (statusEl) statusEl.textContent = `No se pudo guardar: ${error.message}`;
    } finally {
      saveButton.disabled = false;
    }
  });

  (async () => {
    const saved = await getSetup();
    if (saved) {
      if (EQUIPMENT_PRESETS[saved.preset]) presetEl.value = saved.preset;
      if (SESSION_FOCUSES[saved.focus]) focusEl.value = saved.focus;
      if (GOALS.some(([value]) => value === saved.goal)) goalEl.value = saved.goal;
      if (LEVELS.some(([value]) => value === saved.level)) levelEl.value = saved.level;
    }
    await render();
    bindSubstitutes();
  })();
}
