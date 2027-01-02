// UI de Entrenamiento: sesión de hoy sin saturar. Markup escapado con el
// esc() de la app, igual que scientific-ui.mjs. El registro de series se
// devuelve por callback; este módulo no toca almacenamiento ni perfiles,
// salvo el temporizador en vivo, que vive en sessionStorage con clave por
// profileId (training-live.mjs) para sobrevivir a un bloqueo de pantalla
// sin mezclarse entre perfiles.
//
// Flujo en vivo: al marcar una serie hecha arranca el descanso de la
// prescripción (o avisa «sin descanso» dentro de una superserie) mostrando
// el siguiente paso y su peso sugerido/objetivo. El temporizador se
// recalcula desde su timestamp de fin, así que al volver de segundo plano
// el restante es correcto; el aviso sonoro/vibración solo puede sonar con
// la app abierta (se declara en la nota, no se promete pantalla bloqueada).

import {
  EQUIPMENT, EQUIPMENT_PRESETS, EXERCISE_CATALOG, MUSCLE_FILTER_GROUPS, SESSION_FOCUSES, TRAINING_PATTERNS, CAPACITY_LABELS,
  buildTrainingSession, getExercise, matchesJoint, matchesMuscleGroup, prescribeExercise, suggestLoad,
} from "./training-catalog.mjs";
import {
  adjustTimer, buildLiveSequence, createLiveTimer, currentLiveStep,
  elapsedWorkSeconds, formatClock, isTimerFinished, liveTimerStorageKey,
  nextPendingStep, parseLiveTimer, pauseTimer, remainingSeconds,
  resumeTimer, serializeLiveTimer, stepKey, supersetPartner,
  timerProgressFraction, toggleSuperset,
} from "./training-live.mjs";
import { scientificWhyMarkup } from "./scientific-ui.mjs";
import { dailyTrainingSessionId, localTrainingDateKey } from "./training-day-session.mjs";
import { buildDailyThread } from "./daily-thread.mjs";
import { buildMuscleMap, muscleMapMarkup } from "./muscle-map.mjs";
import { TRAINING_EXERCISE_IMAGES_1 } from "./training-exercise-images-1.mjs";
import { TRAINING_EXERCISE_IMAGES_2 } from "./training-exercise-images-2.mjs";
import { TRAINING_EXERCISE_IMAGES_3 } from "./training-exercise-images-3.mjs";

export const TRAINING_EXERCISE_IMAGES = Object.freeze({ ...TRAINING_EXERCISE_IMAGES_1, ...TRAINING_EXERCISE_IMAGES_2, ...TRAINING_EXERCISE_IMAGES_3 });

const difficultyLimitForLevel = (level) => ({ beginner: 1, principiante: 1, intermediate: 2, intermedio: 2, advanced: 3, avanzado: 3 }[level] || 1);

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

const isIsometric = (item) => item.exercise.measure === "seconds";

// RIR explicado en lenguaje llano: un principiante no tiene por qué saber
// la sigla. Visible al inicio de la sección; escala y fuente plegadas.
export function rirExplainerMarkup(esc) {
  return `<div class="training-rir-explainer">
    <p><b>RIR = repeticiones que te quedaban en reserva</b> al terminar la serie. RIR 3 = podías hacer 3 más con buena técnica; RIR 0 = no salía ni una más. No necesitas llegar al fallo.</p>
    <details class="scientific-why"><summary>¿Qué es RIR?</summary>
      <ul class="training-rir-scale">
        <li><b>RIR 0</b> — al fallo: no salía ni una repetición más.</li>
        <li><b>RIR 1</b> — muy duro: te quedaba 1.</li>
        <li><b>RIR 2</b> — duro: te quedaban 2.</li>
        <li><b>RIR 3</b> — moderado: te quedaban 3.</li>
        <li><b>RIR 4 o más</b> — fácil: te sobraban repeticiones.</li>
      </ul>
      <p>Se usa para ajustar el esfuerzo sin obligarte a fallar: terminar la serie sabiendo que aún podías unas pocas más, con buena técnica.</p>
      ${scientificWhyMarkup(["training-effort-rir"], esc)}
    </details>
  </div>`;
}

export function trainingTodayMarkup(esc) {
  return `<article class="module-card training-today" id="trainingToday">
    <h3>Sesión de hoy</h3>
    <p>Ejercicios según tu equipo y objetivo, con técnica plegada y peso sugerido desde tu historial. Nada se registra hasta que marques series hechas y guardes.</p>
    ${rirExplainerMarkup(esc)}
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
    <div id="trainingCurrentHost" class="training-current-host"></div>
    <div id="trainingLiveHost" class="training-live-host" aria-live="polite"></div>
    <p class="muted training-live-note">Temporizador en vivo: al marcar una serie hecha empieza tu descanso. En iPhone el aviso suena/vibra con la app abierta; si bloqueas el teléfono, al volver el tiempo restante estará correcto, pero no hay aviso en pantalla bloqueada.</p>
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
  return Array.from({ length: Math.max(prescription.sets, item.savedSets?.length || 0) }, (_, index) => {
    const saved = item.savedSets?.[index] || null;
    const done = `<div class="training-set-done"><span class="training-set-number">${index + 1}</span><input class="training-set-done-input" type="checkbox" data-training-done${saved ? " checked" : ""} aria-label="Serie ${index + 1} de ${esc(exercise.name)} hecha"><button class="btn btn-outline training-row-done" type="button" data-training-row-done aria-pressed="${saved ? "true" : "false"}">${saved ? "Hecha ✓" : "Marcar hecha"}</button></div>`;
    const rir = `<label>Te quedaban (RIR) <input type="number" min="0" max="10" step="1" inputmode="numeric" data-training-rir
        value="${saved?.rir ?? prescription.rir[0]}" aria-label="Repeticiones que te quedaban en reserva (RIR), serie ${index + 1} ${esc(exercise.name)}"></label>`;
    if (isIsometric(item)) {
      const target = suggestion.targetSeconds ?? prescription.seconds?.[0] ?? 20;
      return `
    <div class="training-set-row training-set-row-iso">
      ${done}
      <label>Segundos <input type="number" min="1" step="1" inputmode="numeric" data-training-seconds
        value="${saved?.seconds ?? target}" aria-label="Segundos serie ${index + 1} ${esc(exercise.name)}"></label>
      <button class="btn btn-outline training-live-start" type="button" data-training-live-start
        aria-label="Iniciar serie ${index + 1} de ${esc(exercise.name)} por tiempo">Iniciar</button>
      ${rir}
    </div>`;
    }
    const loadField = exercise.loadType === "peso_corporal"
      ? `<span class="training-load-note">Peso corporal</span><label>Carga adicional (kg) <input type="number" min="0" max="1000" step="any" inputmode="decimal" data-training-added-load value="${saved?.addedLoad ?? suggestion.addedLoadKg ?? ""}" placeholder="Opcional" aria-label="Carga adicional en kg, serie ${index + 1} ${esc(exercise.name)}"></label>`
      : exercise.loadType === "resistencia" || exercise.loadType === "asistencia"
        ? `<label>${esc(exercise.loadLabel)} <select data-training-resistance aria-label="${esc(exercise.loadLabel)} serie ${index + 1}"><option value="">Sin especificar</option>${(exercise.loadType === "asistencia" ? ["Alta","Media","Baja"] : ["Ligera","Media","Fuerte","Muy fuerte"]).map(value => `<option value="${value}"${(saved?.resistance ?? suggestion.resistance) === value ? " selected" : ""}>${value}</option>`).join("")}</select></label>`
        : `<label>${esc(exercise.loadLabel)} <input type="number" min="0" step="any" inputmode="decimal" data-training-load value="${saved?.load ?? suggestion.loadKg ?? ""}" placeholder="kg" aria-label="${esc(exercise.loadLabel)} serie ${index + 1} ${esc(exercise.name)}"></label>`;
    return `
    <div class="training-set-row">
      ${done}
      ${loadField}
      <label>Reps <input type="number" min="1" step="1" inputmode="numeric" data-training-reps
        value="${saved?.reps ?? suggestion.targetReps ?? prescription.reps[0]}" aria-label="Repeticiones serie ${index + 1} ${esc(exercise.name)}"></label>
      ${rir}
    </div>`;
  }).join("");
}

function exerciseCard(item, index, esc, total = 0) {
  const { exercise, prescription, suggestion, substitutions } = item;
  const iso = isIsometric(item);
  const loadLine = suggestion.loadKg != null
    ? `<b>${esc(suggestion.loadKg)} ${esc(exercise.loadLabel)}</b> sugeridos`
    : `<b>Sin peso inventado</b>`;
  const dose = iso
    ? `${prescription.sets} × ${prescription.seconds[0]}–${prescription.seconds[1]} s`
    : `${prescription.sets} × ${prescription.reps[0]}–${prescription.reps[1]}`;
  const objective = iso
    ? `objetivo ${suggestion.targetSeconds ?? prescription.seconds[0]} segundos`
    : `objetivo ${suggestion.targetReps ?? prescription.reps[0]} reps`;
  const subOptions = [exercise.id, ...substitutions].map((id) => {
    const other = getExercise(id);
    return other ? `<option value="${esc(id)}"${id === exercise.id ? " selected" : ""}>${esc(other.name)}</option>` : "";
  }).join("");
  const hasNext = index < total - 1;
  const exerciseImage = TRAINING_EXERCISE_IMAGES[exercise.imageKey || exercise.id];
  const imageMarkup = exerciseImage ? `<img class="training-exercise-image" src="${exerciseImage}" alt="Ilustración de ${esc(exercise.name)}" loading="lazy" width="72" height="62">` : "";
  const status = item.plannedData?.status === "completed" ? "Completado" : "Planificado";
  const statusMarkup = item.plannedData ? `<span class="pill training-plan-status">${status}</span>` : "";
  const actualSummary = item.plannedData?.actualSummary;
  const summaryMarkup = actualSummary ? `<p class="training-actual-summary"><b>Registro desde Agenda:</b> ${actualSummary.sets != null ? `${esc(actualSummary.sets)} series` : "series sin cantidad especificada"}${actualSummary.reps ? ` · Reps: ${esc(actualSummary.reps)}` : ""}${actualSummary.seconds != null ? ` · Tiempo: ${esc(actualSummary.seconds)} s` : ""}${actualSummary.load != null ? ` · ${esc(actualSummary.loadLabel || "Carga")}: ${esc(actualSummary.load)} kg` : ""}${actualSummary.addedLoad != null ? ` · Carga adicional: ${esc(actualSummary.addedLoad)} kg` : ""}${actualSummary.resistance ? ` · ${esc(actualSummary.loadLabel || "Resistencia")}: ${esc(actualSummary.resistance)}` : ""}. Resumen agregado; no equivale al detalle de cada serie.</p>` : "";
  return `<section class="training-exercise" data-training-slot="${index}" data-exercise-id="${esc(exercise.id)}">
    <div class="training-exercise-head">
      ${imageMarkup}<div><b>${esc(exercise.name)}</b> <span class="pill training-superset-badge" data-training-superset-badge hidden>Superserie</span>
      <small>${esc(TRAINING_PATTERNS[exercise.pattern])} · ${esc(exercise.primaryMuscles.join(", "))} · ${exercise.equipment.map((id) => esc(EQUIPMENT[id] || id)).join(" / ")}</small></div>
      <span class="pill">${dose}</span>${statusMarkup}
    </div>
    <p>${loadLine} · ${objective} · deja ${prescription.rir[0]}–${prescription.rir[1]} en reserva (RIR ${prescription.rir[0]}–${prescription.rir[1]}) · descanso ${prescription.restSeconds} s</p>
    <p class="muted">${esc(suggestion.message)}</p>
    <div class="btn-row training-superset-row">
      <button class="btn btn-outline training-superset-btn" type="button" data-training-superset
        aria-pressed="false"${hasNext ? "" : " hidden"}>Superserie con el siguiente</button>
    </div>
    <div class="training-card-replacement">
      <button class="btn btn-outline training-card-change" type="button" data-card-change aria-expanded="false">Cambiar ejercicio</button>
      <div class="training-card-choices" data-card-choices hidden aria-label="Alternativas para ${esc(exercise.name)}"></div>
      <label class="training-substitute training-substitute-legacy">Cambiar por mismo patrón
        <select data-training-substitute aria-label="Sustituir ${esc(exercise.name)}">${subOptions}</select></label>
    </div>
    <details class="scientific-why"><summary>Técnica y errores comunes</summary>
      <ul>${exercise.technique.map((cue) => `<li>${esc(cue)}</li>`).join("")}</ul>
      <p><b>Rango:</b> ${esc(exercise.rangeOfMotion)}</p>
      <p><b>Evita:</b> ${exercise.commonMistakes.map(esc).join("; ")}.</p>
    </details>
    ${scientificWhyMarkup(prescription.ruleIds, esc)}
    ${summaryMarkup}<div class="training-sets">${setRows(item, esc)}</div>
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
  return adjustmentNote + session.items.map((item, index) =>
    exerciseCard(item, index, esc, session.items.length)).join("") +
    muscleMapMarkup(map, esc);
}

// Texto de objetivo/peso sugerido de un paso, para el descanso y el aviso
// final («A por: X · peso sugerido/objetivo»).
function suggestionTextFor(item) {
  if (!item) return "";
  const { exercise, prescription, suggestion } = item;
  if (isIsometric(item)) {
    return `objetivo ${suggestion.targetSeconds ?? prescription.seconds?.[0] ?? 20} segundos`;
  }
  const target = `objetivo ${suggestion.targetReps ?? prescription.reps[0]} reps`;
  return suggestion.loadKg != null
    ? `${suggestion.loadKg} ${exercise.loadLabel} sugeridos · ${target}`
    : target;
}

// Enlaza la sesión de hoy. Callbacks de la app: getSetup/saveSetup guardan la
// preferencia del perfil activo; getRecords devuelve solo sus registros;
// saveSession persiste el registro de ejercicio ya validado por perfil.
export function bindTrainingToday({ esc, getSetup, saveSetup, getRecords, saveSession, savePlan, toast, profileId }) {
  const host = document.querySelector("#trainingSessionHost");
  if (!host || host.dataset.bound) return;
  host.dataset.bound = "1";
  const liveHost = document.querySelector("#trainingLiveHost");
  const currentHost = document.querySelector("#trainingCurrentHost");
  const presetEl = document.querySelector("#trainingPreset");
  const focusEl = document.querySelector("#trainingFocus");
  const goalEl = document.querySelector("#trainingGoal");
  const levelEl = document.querySelector("#trainingLevel");
  const statusEl = document.querySelector("#trainingSessionStatus");
  const saveButton = document.querySelector("#trainingSaveSession");
  const muscleFilterEl = document.querySelector("#trainingMuscleFilter");
  const exercisePickerEl = document.querySelector("#trainingExercisePicker");
  const addExerciseButton = document.querySelector("#trainingAddExercise");
  const addExerciseStatus = document.querySelector("#trainingAddExerciseStatus");
  const manualSetsEl = document.querySelector("#trainingManualSets");
  let manualRepsEl = document.querySelector("#trainingManualReps");
  const manualPrescriptionEl = document.querySelector("#trainingManualPrescription");
  const manualLoadHintEl = document.querySelector("#trainingManualLoadHint");
  let session = null;
  // Estado en vivo de esta sesión enlazada: superseries en memoria y un
  // único temporizador (descanso o trabajo isométrico) persistido por perfil.
  let supersetPairs = [];
  let liveTimer = null;
  // Generación de render: una respuesta lenta (sustitución/setup) nunca
  // pisa la sesión más reciente.
  let renderGeneration = 0;
  let tickId = null;
  let audioCtx = null;

  const storageKey = liveTimerStorageKey(profileId);
  const persistTimer = () => {
    try {
      if (liveTimer) sessionStorage.setItem(storageKey, serializeLiveTimer(liveTimer));
      else sessionStorage.removeItem(storageKey);
    } catch { /* sessionStorage puede no estar disponible; el timer sigue en memoria */ }
  };

  const currentSetup = () => ({
    preset: presetEl.value, focus: focusEl.value, goal: goalEl.value, level: levelEl.value,
  });

  // --- Aviso al terminar: beep corto + vibración, solo con la app abierta.
  // El AudioContext se crea/reanuda tras un gesto del usuario (marcar serie
  // o tocar Iniciar), como exige iOS.
  const ensureAudio = () => {
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      if (!audioCtx) audioCtx = new Ctor();
      if (audioCtx.state === "suspended") audioCtx.resume();
    } catch { /* sin audio: el aviso visual sigue */ }
  };
  const announceFinish = () => {
    try {
      if (audioCtx) {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.001, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.25, audioCtx.currentTime + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.35);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.4);
      }
    } catch { /* beep opcional */ }
    try { navigator.vibrate?.([200, 100, 200]); } catch { /* vibración opcional */ }
  };

  // --- Render del temporizador / mensajes en vivo.
  const stopTicking = () => {
    if (tickId != null) { clearInterval(tickId); tickId = null; }
  };
  const showLiveMessage = (text, { finished = false } = {}) => {
    stopTicking();
    if (liveHost) {
      liveHost.innerHTML = `<div class="training-live training-live-message${finished ? " training-live-finished" : ""}" role="status">${finished ? `<p class="training-live-finished-mark" aria-hidden="true">✓</p>` : ""}<p>${esc(text)}</p></div>`;
    }
  };
  const clearLive = () => {
    stopTicking();
    liveTimer = null;
    persistTimer();
    if (liveHost) liveHost.innerHTML = "";
  };

  const renderLiveTimer = () => {
    if (!liveHost || !liveTimer) return;
    const remaining = remainingSeconds(liveTimer, Date.now());
    const isRest = liveTimer.kind === "rest";
    const kindLabel = isRest ? "Descanso" : "Trabajo";
    const nextLine = liveTimer.nextLabel
      ? `<p class="training-live-next">${isRest ? "Siguiente" : "Objetivo"}: ${esc(liveTimer.nextLabel)}${liveTimer.suggestionText ? ` · ${esc(liveTimer.suggestionText)}` : ""}</p>`
      : "";
    const fraction = timerProgressFraction(liveTimer, Date.now());
    const circumference = 2 * Math.PI * 84;
    liveHost.innerHTML = `<div class="training-live training-live-big training-live-${liveTimer.kind}">
      <p class="training-live-label">${esc(liveTimer.label || kindLabel)}${liveTimer.paused ? " · Pausado" : ""}</p>
      <div class="training-live-ring-wrap">
        <svg class="training-live-ring" viewBox="0 0 200 200" aria-hidden="true" focusable="false">
          <circle class="training-live-ring-track" cx="100" cy="100" r="84"></circle>
          <circle class="training-live-ring-progress" cx="100" cy="100" r="84"
            data-live-ring data-circumference="${circumference.toFixed(2)}"
            stroke-dasharray="${circumference.toFixed(2)}"
            stroke-dashoffset="${(circumference * (1 - fraction)).toFixed(2)}"></circle>
        </svg>
        <p class="training-live-clock" role="timer" aria-live="off" data-live-clock
          aria-label="Quedan ${remaining} segundos de ${kindLabel.toLowerCase()}">${formatClock(remaining)}</p>
      </div>
      ${nextLine}
      <div class="training-live-actions">
        <button class="btn btn-outline" type="button" data-live-action="minus" aria-label="Restar 15 segundos">−15 s</button>
        <button class="btn btn-outline" type="button" data-live-action="plus" aria-label="Sumar 15 segundos">+15 s</button>
        <button class="btn btn-outline" type="button" data-live-action="${liveTimer.paused ? "resume" : "pause"}">${liveTimer.paused ? "Reanudar" : "Pausar"}</button>
        <button class="btn btn-outline" type="button" data-live-action="${isRest ? "skip" : "stop"}">${isRest ? "Saltar" : "Detener"}</button>
      </div>
    </div>`;
  };

  const tick = () => {
    // Si la vista se re-renderizó (p. ej. cambio de perfil), este enlace ya
    // no manda: su temporizador queda en sessionStorage bajo su perfil.
    if (host.isConnected === false) { stopTicking(); return; }
    if (!liveTimer || liveTimer.paused) return;
    if (isTimerFinished(liveTimer, Date.now())) {
      finishTimer({ natural: true });
      return;
    }
    // Solo se actualiza el reloj: re-renderizar cada segundo robaría el foco.
    const clock = liveHost?.querySelector("[data-live-clock]");
    if (clock) {
      const remaining = remainingSeconds(liveTimer, Date.now());
      clock.textContent = formatClock(remaining);
      clock.setAttribute("aria-label",
        `Quedan ${remaining} segundos de ${liveTimer.kind === "rest" ? "descanso" : "trabajo"}`);
      const ring = liveHost?.querySelector("[data-live-ring]");
      if (ring) {
        const circumference = Number(ring.dataset.circumference) || 0;
        ring.style.strokeDashoffset =
          String(circumference * (1 - timerProgressFraction(liveTimer, Date.now())));
      }
    } else {
      renderLiveTimer();
    }
  };
  const startTicking = () => {
    stopTicking();
    tickId = setInterval(tick, 250);
  };
  const setTimer = (timer) => {
    liveTimer = timer;
    persistTimer();
    renderLiveTimer();
    startTicking();
  };

  // Al volver a primer plano se recalcula desde endsAt (sin contar ticks
  // perdidos): si venció mientras tanto, termina ahora con aviso.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && liveTimer && !liveTimer.paused) tick();
  });

  // --- Secuencia viva según superseries y series marcadas en el DOM.
  const doneKeys = () => {
    const keys = new Set();
    host.querySelectorAll("[data-training-slot]").forEach((card) => {
      const slot = Number(card.dataset.trainingSlot);
      card.querySelectorAll(".training-set-row").forEach((row, setIndex) => {
        if (row.querySelector("[data-training-done]")?.checked) keys.add(stepKey(slot, setIndex));
      });
    });
    return keys;
  };
  const stepLabel = (step) => {
    const item = session?.items[step.slot];
    return item ? `${item.exercise.name} · serie ${step.setIndex + 1}` : `Serie ${step.setIndex + 1}`;
  };

  // Serie actual grande: se deriva de la secuencia viva (en superserie
  // alterna) y de las series marcadas en el DOM. Sus controles de pulgar
  // escriben en los mismos inputs de la fila, así guardar no cambia.
  const currentRow = (step) => host
    .querySelector(`[data-training-slot="${step.slot}"]`)
    ?.querySelectorAll(".training-set-row")[step.setIndex] || null;
  const renderCurrentSet = () => {
    if (!currentHost || !session) return;
    const step = currentLiveStep(session.items, supersetPairs, doneKeys());
    if (!step) {
      currentHost.innerHTML = `<div class="training-current training-current-complete">
        <p class="training-current-eyebrow">Sesión</p>
        <p class="training-current-name">Todas las series están marcadas</p>
        <p class="training-current-target">Guárdalas cuando quieras con el botón de abajo.</p>
      </div>`;
      return;
    }
    const item = session.items[step.slot];
    const row = currentRow(step);
    const iso = isIsometric(item);
    const resting = liveTimer?.kind === "rest";
    const loadValue = row?.querySelector("[data-training-load]")?.value || row?.querySelector("[data-training-added-load]")?.value;
    const repsValue = row?.querySelector("[data-training-reps]")?.value;
    const secondsValue = row?.querySelector("[data-training-seconds]")?.value;
    const rirValue = row?.querySelector("[data-training-rir]")?.value;
    const target = iso
      ? `${esc(secondsValue || item.suggestion.targetSeconds || item.prescription.seconds[0])} segundos`
      : `${loadValue ? `${esc(loadValue)} ${item.exercise.loadType === "peso_corporal" ? "kg adicionales" : esc(item.exercise.loadLabel)} · ` : ""}${esc(repsValue || item.suggestion.targetReps || item.prescription.reps[0])} reps`;
    const partner = step.partnerSlot != null ? session.items[step.partnerSlot] : null;
    const supersetLine = partner
      ? `<p class="training-current-superset">Superserie con ${esc(partner.exercise.name)}: sin descanso entre ejercicios, descanso al completar la ronda.</p>`
      : "";
    const stepper = (field, label, stepSize) => `<div class="training-current-stepper">
        <span>${label}</span>
        <button type="button" data-current-adjust="${field}" data-current-delta="${-stepSize}" aria-label="Bajar ${label.toLowerCase()}">−</button>
        <button type="button" data-current-adjust="${field}" data-current-delta="${stepSize}" aria-label="Subir ${label.toLowerCase()}">+</button>
      </div>`;
    currentHost.innerHTML = `<div class="training-current" data-current-slot="${step.slot}" data-current-set="${step.setIndex}">
      <p class="training-current-eyebrow">${resting ? "Siguiente serie" : "Serie actual"} · ${step.position} de ${step.totalSteps} pasos</p>
      <p class="training-current-name">${esc(item.exercise.name)}</p>
      <button class="btn btn-outline training-current-change" type="button" data-current-change aria-expanded="false">Cambiar ejercicio</button>
      <div class="training-current-choices" data-current-choices hidden>
        ${EXERCISE_CATALOG.filter(candidate => candidate.id !== item.exercise.id && candidate.pattern === item.exercise.pattern && (candidate.difficulty ?? 2) <= Math.min(difficultyLimitForLevel(currentSetup().level), item.exercise.difficulty ?? 2) && candidate.equipment.some(tag => (EQUIPMENT_PRESETS[currentSetup().preset]?.equipment || []).includes(tag))).map(candidate => {
          const image = TRAINING_EXERCISE_IMAGES[candidate.imageKey || candidate.id];
          return `<button type="button" class="training-current-choice" data-current-substitute="${esc(candidate.id)}">${image ? `<img src="${image}" alt="" loading="lazy" width="48" height="48">` : ""}<span><b>${esc(candidate.name)}</b><small>${esc(candidate.equipment.map(tag => EQUIPMENT[tag] || tag).join(" / "))}</small></span></button>`;
        }).join("") || "<p class=\"muted\">No hay alternativas compatibles con este equipo.</p>"}
      </div>
      ${(session.archivedExerciseSets || []).length ? `<p class="training-current-archive-note">${(session.archivedExerciseSets || []).reduce((sum, archived) => sum + (archived.sets?.length || 0), 0)} series anteriores de ejercicios sustituidos se conservarán al guardar.</p>` : ""}
      <p class="training-current-set">Serie ${step.setIndex + 1} de ${step.totalSets}</p>
      <p class="training-current-target">${target}${rirValue !== "" && rirValue != null ? ` · deja ${esc(rirValue)} en reserva (RIR ${esc(rirValue)})` : ""}</p>
      ${supersetLine}
      <div class="training-current-steppers">
        ${iso ? stepper("seconds", "Segundos", 5) : `${stepper(item.exercise.loadType === "peso_corporal" ? "added-load" : "load", item.exercise.loadType === "peso_corporal" ? "Carga adicional" : "Peso", 2.5)}${stepper("reps", "Reps", 1)}`}
        ${stepper("rir", "Te quedaban (RIR)", 1)}
      </div>
      ${iso
        ? `<button class="btn btn-gold training-current-done" type="button" data-current-start>Iniciar serie por tiempo</button>`
        : `<button class="btn btn-gold training-current-done" type="button" data-current-done>Marcar serie hecha</button>`}
    </div>`;
  };

  // Tras completar una serie: descanso, «sin descanso» en superserie, o fin.
  const afterSetDone = (slot, setIndex) => {
    if (!session) return;
    const sequence = buildLiveSequence(session.items, supersetPairs);
    const currentIndex = sequence.findIndex((step) => step.key === stepKey(slot, setIndex));
    const current = sequence[currentIndex];
    const done = doneKeys();
    const after = currentIndex >= 0 ? sequence.slice(currentIndex + 1) : sequence;
    const next = nextPendingStep(after, done) || nextPendingStep(sequence, done);
    if (!next) {
      clearLive();
      showLiveMessage("Sesión completa: todas las series están marcadas. Guárdalas cuando quieras.", { finished: true });
      return;
    }
    if (current && current.restAfterSeconds <= 0) {
      clearLive();
      showLiveMessage(`Sin descanso: sigue con ${stepLabel(next)} · ${suggestionTextFor(session.items[next.slot])}`);
      return;
    }
    const duration = current?.restAfterSeconds
      || session.items[slot]?.prescription.restSeconds || 90;
    setTimer(createLiveTimer({
      kind: "rest",
      durationSeconds: duration,
      now: Date.now(),
      profileId,
      label: "Descanso",
      nextLabel: stepLabel(next),
      suggestionText: suggestionTextFor(session.items[next.slot]),
      sourceKey: stepKey(slot, setIndex),
      slot, setIndex,
    }));
  };

  function finishTimer({ natural = false, skipped = false } = {}) {
    const timer = liveTimer;
    if (!timer) return;
    stopTicking();
    liveTimer = null;
    persistTimer();
    if (natural) announceFinish();
    if (timer.kind === "work") {
      // Escribe los segundos reales, marca la serie hecha y sigue el flujo
      // (descanso o sin descanso según la secuencia).
      const actual = natural ? timer.durationSeconds : elapsedWorkSeconds(timer, Date.now());
      const card = host.querySelector(`[data-training-slot="${timer.slot}"]`);
      const row = card?.querySelectorAll(".training-set-row")[timer.setIndex];
      if (row && timer.slot != null && timer.setIndex != null) {
        const secondsInput = row.querySelector("[data-training-seconds]");
        if (secondsInput) secondsInput.value = String(actual);
        const doneBox = row.querySelector("[data-training-done]");
        if (doneBox) doneBox.checked = true;
        afterSetDone(timer.slot, timer.setIndex);
        renderCurrentSet();
      } else {
        showLiveMessage(`Trabajo terminado: ${actual} segundos. Marca la serie hecha para registrarla.`, { finished: true });
      }
      return;
    }
    const nextText = timer.nextLabel
      ? `A por: ${timer.nextLabel}${timer.suggestionText ? ` · ${timer.suggestionText}` : ""}`
      : "A por la siguiente serie.";
    showLiveMessage(skipped ? nextText : `Descanso terminado. ${nextText}`, { finished: !skipped });
    renderCurrentSet();
  }

  // Botones del temporizador (delegación: el host se re-renderiza).
  liveHost?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-live-action]");
    if (!button || !liveTimer) return;
    const action = button.dataset.liveAction;
    ensureAudio();
    if (action === "minus" || action === "plus") {
      liveTimer = adjustTimer(liveTimer, action === "minus" ? -15 : 15, Date.now());
      persistTimer();
      if (!liveTimer.paused && remainingSeconds(liveTimer, Date.now()) <= 0) {
        finishTimer({ natural: true });
      } else {
        renderLiveTimer();
      }
    } else if (action === "pause") {
      liveTimer = pauseTimer(liveTimer, Date.now());
      persistTimer();
      renderLiveTimer();
    } else if (action === "resume") {
      liveTimer = resumeTimer(liveTimer, Date.now());
      persistTimer();
      renderLiveTimer();
      startTicking();
    } else if (action === "skip") {
      finishTimer({ skipped: true });
    } else if (action === "stop") {
      finishTimer({});
    }
    renderCurrentSet();
  });

  // --- Superseries: agrupar/desagrupar sin re-renderizar la sesión, para no
  // perder series marcadas; solo se actualizan badges y botones en el DOM.
  const updateSupersetDom = () => {
    const total = session?.items.length || 0;
    host.querySelectorAll("[data-training-slot]").forEach((card) => {
      const slot = Number(card.dataset.trainingSlot);
      const partner = supersetPartner(supersetPairs, slot);
      const badge = card.querySelector("[data-training-superset-badge]");
      if (badge) badge.hidden = partner == null;
      const button = card.querySelector("[data-training-superset]");
      if (!button) return;
      if (partner != null) {
        button.hidden = false;
        button.textContent = "Desagrupar superserie";
        button.setAttribute("aria-pressed", "true");
      } else if (slot < total - 1) {
        button.hidden = false;
        button.textContent = "Superserie con el siguiente";
        button.setAttribute("aria-pressed", "false");
      } else {
        button.hidden = true;
        button.setAttribute("aria-pressed", "false");
      }
    });
  };

  // Controles de pulgar de la serie actual grande.
  currentHost?.addEventListener("click", (event) => {
    if (!session) return;
    const changeButton = event.target.closest("[data-current-change]");
    if (changeButton) {
      const panel = currentHost.querySelector("[data-current-choices]");
      const open = panel?.hidden ?? true;
      if (panel) panel.hidden = !open;
      changeButton.setAttribute("aria-expanded", String(open));
      changeButton.textContent = open ? "Cerrar alternativas" : "Cambiar ejercicio";
      return;
    }
    const substituteButton = event.target.closest("[data-current-substitute]");
    if (substituteButton) {
      const step = currentLiveStep(session.items, supersetPairs, doneKeys());
      if (!step) return;
      const select = {
        value: substituteButton.dataset.currentSubstitute,
        closest: (selector) => selector === "[data-training-slot]" ? { dataset: { trainingSlot: String(step.slot) } } : null,
      };
      renderWithSubstitution(select);
      return;
    }
    const step = currentLiveStep(session.items, supersetPairs, doneKeys());
    if (!step) return;
    const row = currentRow(step);
    if (!row) return;
    const adjust = event.target.closest("[data-current-adjust]");
    if (adjust) {
      const field = adjust.dataset.currentAdjust;
      const input = row.querySelector(`[data-training-${field}]`);
      if (!input) return;
      const delta = Number(adjust.dataset.currentDelta) || 0;
      const current = Number(input.value);
      const base = Number.isFinite(current) ? current : 0;
      const min = field === "rir" || field === "load" ? 0 : 1;
      const max = field === "rir" ? 10 : Infinity;
      input.value = String(Math.min(max, Math.max(min, Math.round((base + delta) * 10) / 10)));
      renderCurrentSet();
      return;
    }
    if (event.target.closest("[data-current-start]")) {
      row.querySelector("[data-training-live-start]")?.click();
      return;
    }
    if (event.target.closest("[data-current-done]")) {
      const box = row.querySelector("[data-training-done]");
      if (box && !box.checked) {
        box.checked = true;
        ensureAudio();
        afterSetDone(step.slot, step.setIndex);
        renderCurrentSet();
      }
    }
  });

  host.addEventListener("click", (event) => {
    const rowDoneButton = event.target.closest("[data-training-row-done]");
    if (rowDoneButton) {
      const row = rowDoneButton.closest(".training-set-row");
      const checkbox = row?.querySelector("[data-training-done]");
      if (checkbox) {
        checkbox.checked = !checkbox.checked;
        checkbox.dispatchEvent(new Event("change", { bubbles: true }));
      }
      return;
    }
    const supersetButton = event.target.closest("[data-training-superset]");
    if (supersetButton && session) {
      const slot = Number(supersetButton.closest("[data-training-slot]")?.dataset.trainingSlot);
      const partner = supersetPartner(supersetPairs, slot);
      if (partner != null) {
        supersetPairs = toggleSuperset(supersetPairs, slot, partner);
      } else if (slot < session.items.length - 1) {
        supersetPairs = toggleSuperset(supersetPairs, slot, slot + 1);
      }
      updateSupersetDom();
      renderCurrentSet();
      return;
    }
    const startButton = event.target.closest("[data-training-live-start]");
    if (startButton && session) {
      const card = startButton.closest("[data-training-slot]");
      const slot = Number(card?.dataset.trainingSlot);
      const rows = [...(card?.querySelectorAll(".training-set-row") || [])];
      const row = startButton.closest(".training-set-row");
      const setIndex = rows.indexOf(row);
      const item = session.items[slot];
      const seconds = Math.round(Number(row?.querySelector("[data-training-seconds]")?.value));
      if (!item || setIndex < 0 || !Number.isFinite(seconds) || seconds <= 0 || seconds > 3600) {
        if (statusEl) statusEl.textContent = "Pon los segundos de la serie (1 a 3600) antes de iniciar.";
        return;
      }
      ensureAudio();
      setTimer(createLiveTimer({
        kind: "work",
        durationSeconds: seconds,
        now: Date.now(),
        profileId,
        label: `Trabajo · ${item.exercise.name} · serie ${setIndex + 1}`,
        nextLabel: `${seconds} segundos`,
        suggestionText: "detén la serie cuando pierdas la posición",
        sourceKey: stepKey(slot, setIndex),
        slot, setIndex,
      }));
    }
  });

  // Marcar/desmarcar serie hecha dispara (o cancela) el descanso.
  host.addEventListener("change", (event) => {
    const box = event.target.closest?.("[data-training-done]");
    if (!box || !session) return;
    const card = box.closest("[data-training-slot]");
    const slot = Number(card?.dataset.trainingSlot);
    const rows = [...(card?.querySelectorAll(".training-set-row") || [])];
    const setIndex = rows.indexOf(box.closest(".training-set-row"));
    if (setIndex < 0) return;
    const rowButton = box.closest(".training-set-row")?.querySelector("[data-training-row-done]");
    if (rowButton) {
      rowButton.textContent = box.checked ? "Hecha ✓" : "Marcar hecha";
      rowButton.setAttribute("aria-pressed", String(box.checked));
      rowButton.classList.toggle("is-complete", box.checked);
    }
    if (!box.checked) {
      if (liveTimer?.sourceKey === stepKey(slot, setIndex)) clearLive();
      renderCurrentSet();
      return;
    }
    ensureAudio();
    afterSetDone(slot, setIndex);
    renderCurrentSet();
  });

  const renderSessionCards = (records = []) => {
    if (!session) return;
    const muscleMap = buildMuscleMap({
      records, profileId, goal: session.goal, level: session.level,
    });
    host.innerHTML = trainingSessionMarkup(session, esc, muscleMap);
    updateSupersetDom();
    renderCurrentSet();
    bindSubstitutes();
  };

  const matchesForFilter = (filter) => EXERCISE_CATALOG.filter(exercise => {
    if (!filter) return exercise.primaryCapacity !== "cardio";
    const [kind, value] = filter.split(":");
    if (kind === "type") return exercise.trainingType === value || exercise.primaryCapacity === value;
    if (kind === "capacity") return exercise.primaryCapacity === value;
    if (exercise.primaryCapacity === "cardio") return false;
    if (kind === "muscle") return matchesMuscleGroup(exercise, value);
    if (kind === "joint") return matchesJoint(exercise, value);
    return false;
  }).sort((a,b)=>a.name.localeCompare(b.name,"es"));
  const muscleNames = [...new Set([...EXERCISE_CATALOG.flatMap(exercise => [...exercise.primaryMuscles, ...exercise.secondaryMuscles]), ...Object.keys(MUSCLE_FILTER_GROUPS)])].sort((a,b)=>a.localeCompare(b,"es"));
  if (muscleFilterEl && !muscleFilterEl.dataset.optionsReady) {
    const muscleOptions = muscleNames.map(name => ({value:"muscle:"+name.toLocaleLowerCase("es"),label:name})).filter(option => matchesForFilter(option.value).length > 0);
    const jointOptions = Object.keys(jointTargets).map(name => ({value:"joint:"+name,label:name.charAt(0).toUpperCase()+name.slice(1)})).filter(option => matchesForFilter(option.value).length > 0);
    const capacityOptions = [...new Set(EXERCISE_CATALOG.map(exercise => exercise.primaryCapacity))].filter(value => value !== "cardio").map(value => ({ value: "capacity:" + value, label: CAPACITY_LABELS[value] || value })).sort((a,b)=>a.label.localeCompare(b.label,"es"));
    muscleFilterEl.innerHTML = '<option value="">Todas las categorías (excepto cardio)</option><optgroup label="Capacidad principal">' + capacityOptions.map(option => '<option value="' + esc(option.value) + '">' + esc(option.label) + '</option>').join("") + '</optgroup><optgroup label="Grupos musculares">' + muscleOptions.map(option => '<option value="' + esc(option.value) + '">' + esc(option.label) + '</option>').join("") + '</optgroup><optgroup label="Articulaciones">' + jointOptions.map(option => '<option value="' + esc(option.value) + '">' + esc(option.label) + '</option>').join("") + '</optgroup><optgroup label="Condición cardiovascular"><option value="capacity:cardio">Ejercicios cardiovasculares</option></optgroup>';
    muscleFilterEl.dataset.optionsReady = "1";
  }
  const syncFilterControl = () => {
    const control = document.querySelector("#trainingMuscleFilterControl");
    const trigger = control?.querySelector(".training-filter-trigger");
    const panel = control?.querySelector(".training-filter-options");
    if (!trigger || !panel || !muscleFilterEl) return;
    const selected = muscleFilterEl.selectedOptions[0];
    const label = selected?.textContent || "Todas las categorías (excepto cardio)";
    trigger.firstChild.textContent = label + " ";
    panel.innerHTML = [...muscleFilterEl.children].map(group => {
      if (group.tagName === "OPTGROUP") {
        return '<div class="training-filter-group"><span>' + esc(group.label) + '</span>' +
          [...group.children].map(option => '<button type="button" class="training-filter-option" role="option" aria-selected="' + (option.value === muscleFilterEl.value) + '" data-filter-value="' + esc(option.value) + '">' + esc(option.textContent) + '</button>').join("") + '</div>';
      }
      if (group.tagName === "OPTION") return '<button type="button" class="training-filter-option" role="option" aria-selected="' + (group.value === muscleFilterEl.value) + '" data-filter-value="' + esc(group.value) + '">' + esc(group.textContent) + '</button>';
      return "";
    }).join("");
  };
  const closeMuscleFilter = () => {
    const control = document.querySelector("#trainingMuscleFilterControl");
    const trigger = control?.querySelector(".training-filter-trigger");
    const panel = control?.querySelector(".training-filter-options");
    if (!control || !trigger || !panel) return;
    panel.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
  };
  syncFilterControl();
  const muscleFilterControl = document.querySelector("#trainingMuscleFilterControl");
  const muscleFilterTrigger = document.querySelector("#trainingMuscleFilterTrigger");
  const muscleFilterPanel = document.querySelector("#trainingMuscleFilterOptions");
  if (muscleFilterTrigger && muscleFilterPanel && !muscleFilterTrigger.dataset.bound) {
    muscleFilterTrigger.dataset.bound = "1";
    muscleFilterTrigger.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      const opening = muscleFilterPanel.hidden;
      muscleFilterPanel.hidden = !opening;
      muscleFilterTrigger.setAttribute("aria-expanded", String(opening));
    });
    muscleFilterPanel.addEventListener("click", event => {
      const target = event.target instanceof Element ? event.target : event.target?.parentElement;
      const option = target?.closest?.("[data-filter-value]");
      if (!option || !muscleFilterEl) return;
      event.preventDefault();
      event.stopPropagation();
      muscleFilterEl.value = option.dataset.filterValue;
      muscleFilterEl.dispatchEvent(new Event("change", { bubbles: true }));
      closeMuscleFilter();
      muscleFilterTrigger.focus();
    });
    document.addEventListener("click", event => {
      const target = event.target instanceof Element ? event.target : event.target?.parentElement;
      if (muscleFilterControl && !muscleFilterControl.contains(target)) closeMuscleFilter();
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape") closeMuscleFilter();
    });
  }
  const refreshExercisePicker = () => {
    if (!exercisePickerEl) return;
    const filter = muscleFilterEl?.value || "";
    const selected = exercisePickerEl.value;
    const matches = matchesForFilter(filter);
    exercisePickerEl.innerHTML = '<option value="">Selecciona un ejercicio (' + matches.length + ')</option>' + matches.map(exercise => '<option value="' + esc(exercise.id) + '">' + esc(exercise.name) + ' · ' + esc(TRAINING_PATTERNS[exercise.pattern] || exercise.pattern) + '</option>').join("");
    if (matches.some(exercise => exercise.id === selected)) exercisePickerEl.value = selected;
    if (addExerciseButton) addExerciseButton.disabled = !exercisePickerEl.value;
  };
  muscleFilterEl?.addEventListener("change", () => { syncFilterControl(); refreshExercisePicker(); });
  refreshExercisePicker();
  const renderManualLoadField = () => {
    const exercise = getExercise(exercisePickerEl?.value);
    if (!manualPrescriptionEl || !manualLoadHintEl) return;
    manualPrescriptionEl.querySelector("[data-manual-load]")?.remove();
    manualPrescriptionEl.querySelector("[data-manual-added-load]")?.remove();
    manualPrescriptionEl.querySelector("[data-manual-resistance]")?.remove();
    if (!exercise) {
      manualLoadHintEl.textContent = "Selecciona un ejercicio para configurar su carga.";
      return;
    }
    if (exercise.measure === "seconds") {
      if (manualRepsEl) manualRepsEl.closest("label").innerHTML = '<span>Tiempo (segundos)</span><input id="trainingManualReps" type="number" min="1" max="3600" step="1" value="30" inputmode="numeric">';
      manualRepsEl = document.querySelector("#trainingManualReps");
    } else if (manualRepsEl && manualRepsEl.closest("label").textContent.includes("Tiempo")) {
      manualRepsEl.closest("label").innerHTML = '<span>Repeticiones</span><input id="trainingManualReps" type="number" min="1" max="1000" step="1" value="10" inputmode="numeric">';
      manualRepsEl = document.querySelector("#trainingManualReps");
    }
    if (exercise.loadType === "externa") {
      manualLoadHintEl.insertAdjacentHTML("beforebegin", '<label class="field" data-manual-load><span>' + esc(exercise.loadLabel) + '</span><input id="trainingManualLoad" type="number" min="0" max="1000" step="any" inputmode="decimal" placeholder="Opcional"></label>');
      manualLoadHintEl.textContent = "Indica la carga si ya la conoces; puedes dejarla vacía.";
    } else if (exercise.loadType === "resistencia" || exercise.loadType === "asistencia") {
      const label = exercise.loadType === "asistencia" ? "Nivel de asistencia" : "Nivel de resistencia";
      const values = exercise.loadType === "asistencia" ? ["Alta","Media","Baja"] : ["Ligera","Media","Fuerte","Muy fuerte"];
      manualLoadHintEl.insertAdjacentHTML("beforebegin", '<label class="field" data-manual-resistance><span>' + label + '</span><select id="trainingManualResistance"><option value="">Sin especificar</option>' + values.map(value => '<option>' + value + '</option>').join("") + '</select></label>');
      manualLoadHintEl.textContent = "Este ejercicio se registra por nivel, no en kilogramos.";
    } else if (exercise.loadType === "peso_corporal" && exercise.measure !== "seconds") {
      manualLoadHintEl.insertAdjacentHTML("beforebegin", '<label class="field" data-manual-added-load><span>Carga adicional (kg)</span><input id="trainingManualAddedLoad" type="number" min="0" max="1000" step="any" inputmode="decimal" placeholder="Opcional"></label>');
      manualLoadHintEl.textContent = "Déjalo vacío si solo usarás tu peso corporal; úsalo para dominadas o fondos lastrados.";
    } else {
      manualLoadHintEl.textContent = "Este ejercicio no requiere carga externa.";
    }
  };
  exercisePickerEl?.addEventListener("change", () => {
    if (addExerciseButton) addExerciseButton.disabled = !exercisePickerEl.value;
    renderManualLoadField();
  });
  addExerciseButton?.addEventListener("click", async () => {
    const exercise = getExercise(exercisePickerEl?.value);
    if (!exercise || !session) return;
    if (session.items.some((item) => item.exercise.id === exercise.id)) {
      if (addExerciseStatus) addExerciseStatus.textContent = "Ese ejercicio ya está en la sesión.";
      return;
    }
    addExerciseButton.disabled = true;
    try {
      const records = await getRecords();
      const setup = currentSetup();
      const thread = buildDailyThread({ records, profileId, goal: setup.goal });
      const basePrescription = prescribeExercise(exercise, {
        goal: setup.goal, level: setup.level, sessionAdjustment: thread.adjustments.session,
      });
      const sets = Number(manualSetsEl?.value);
      const target = Number(manualRepsEl?.value);
      const loadRaw = document.querySelector("#trainingManualLoad")?.value ?? "";
      const addedLoadRaw = document.querySelector("#trainingManualAddedLoad")?.value ?? "";
      const addedLoad = addedLoadRaw === "" ? null : Number(addedLoadRaw);
      const load = loadRaw === "" ? null : Number(loadRaw);
      const resistance = document.querySelector("#trainingManualResistance")?.value || null;
      if (!Number.isInteger(sets) || sets < 1 || sets > 30) throw new Error("Indica entre 1 y 30 series.");
      if (!Number.isInteger(target) || target < 1 || target > (exercise.measure === "seconds" ? 3600 : 1000)) throw new Error(exercise.measure === "seconds" ? "Indica un tiempo válido en segundos." : "Indica entre 1 y 1000 repeticiones.");
      if (loadRaw !== "" && (!Number.isFinite(load) || load < 0 || load > 1000)) throw new Error("La carga debe estar entre 0 y 1000.");
      if (addedLoadRaw !== "" && (!Number.isFinite(addedLoad) || addedLoad < 0 || addedLoad > 1000)) throw new Error("La carga adicional debe estar entre 0 y 1000 kg.");
      const prescription = Object.freeze({
        ...basePrescription, sets,
        ...(exercise.measure === "seconds" ? { seconds: [target, target] } : { reps: [target, target] }),
      });
      const suggested = suggestLoad(exercise, { records, profileId, prescription });
      const suggestion = Object.freeze({ ...suggested, ...(load !== null ? { loadKg: load } : {}), ...(addedLoad !== null ? { addedLoadKg: addedLoad } : {}), ...(resistance ? { resistance } : {}) });
      const item = Object.freeze({
        exercise, prescription, suggestion,
        substitutions: Object.freeze([]),
      });
      const nextSession = Object.freeze({
        ...session,
        items: Object.freeze([...session.items, item]),
      });
      if (typeof savePlan === "function") await savePlan({ exercise, prescription, session: nextSession });
      session = nextSession;
      if (addExerciseStatus) addExerciseStatus.textContent = `${exercise.name} añadido a la sesión de hoy. Queda planificado; no cuenta como realizado hasta guardar sus series hechas.`;
      renderSessionCards(records);
      if (exercisePickerEl) exercisePickerEl.value = "";
      if (manualSetsEl) manualSetsEl.value = "3";
      if (manualRepsEl) manualRepsEl.value = "10";
      renderManualLoadField();
      if (addExerciseButton) addExerciseButton.disabled = true;
    } catch (error) {
      if (addExerciseStatus) addExerciseStatus.textContent = `No se pudo agregar: ${error.message}`;
      if (addExerciseButton) addExerciseButton.disabled = false;
    }
  });

  const render = async ({ resetLive = false } = {}) => {
    const generation = ++renderGeneration;
    if (resetLive) {
      supersetPairs = [];
      clearLive();
    }
    const setup = currentSetup();
    const records = await getRecords();
    if (generation !== renderGeneration) return;
    const thread = buildDailyThread({ records, profileId, goal: setup.goal });
    session = buildTrainingSession({
      setup: { preset: setup.preset }, focus: setup.focus,
      goal: setup.goal, level: setup.level, records, profileId,
      sessionAdjustment: thread.adjustments.session,
    });
    const today = localTrainingDateKey(new Date());
    const dailyPlan = records.find(record => record?.kind === "training-session" && record.profileId === profileId && record.id === dailyTrainingSessionId(profileId, today));
    const plannedRows = dailyPlan?.data?.plannedExercises || [];
    const restorePlannedItem = (item, planned) => {
      const prescription = Object.freeze({
        ...item.prescription,
        ...(Number.isInteger(Number(planned.plannedSets)) && Number(planned.plannedSets) > 0 ? { sets: Number(planned.plannedSets) } : {}),
        ...(item.exercise.measure === "seconds" && Number.isFinite(Number(planned.plannedSeconds)) && Number(planned.plannedSeconds) > 0 ? { seconds: [Number(planned.plannedSeconds), Number(planned.plannedSeconds)] } : {}),
        ...(item.exercise.measure !== "seconds" && Number.isFinite(Number(planned.plannedReps)) && Number(planned.plannedReps) > 0 ? { reps: [Number(planned.plannedReps), Number(planned.plannedReps)] } : {}),
      });
      const suggested = item.suggestion || suggestLoad(item.exercise, { records, profileId, prescription });
      const suggestion = Object.freeze({
        ...suggested,
        ...(planned.plannedLoad != null ? { loadKg: Number(planned.plannedLoad) } : {}),
        ...(planned.plannedAddedLoad != null ? { addedLoadKg: Number(planned.plannedAddedLoad) } : {}),
        ...(planned.plannedResistance ? { resistance: planned.plannedResistance } : {}),
      });
      return Object.freeze({ ...item, prescription, suggestion, plannedData: planned, savedSets: Array.isArray(planned.sets) ? planned.sets : [] });
    };
    const restoredItems = session.items.map(item => {
      const planned = plannedRows.find(row => row.exerciseId === item.exercise.id);
      return planned ? restorePlannedItem(item, planned) : item;
    });
    for (const planned of plannedRows) {
      const exercise = getExercise(planned.exerciseId);
      if (!exercise || restoredItems.some(item => item.exercise.id === exercise.id)) continue;
      const prescription = prescribeExercise(exercise, { goal: setup.goal, level: setup.level, sessionAdjustment: thread.adjustments.session });
      restoredItems.push(restorePlannedItem({ exercise, prescription, suggestion: suggestLoad(exercise, { records, profileId, prescription }), substitutions: Object.freeze([]) }, planned));
    }
    session = Object.freeze({ ...session, items: Object.freeze(restoredItems) });
    renderSessionCards(records);
  };
  host.addEventListener("click", (event) => {
    const toggle = event.target.closest("[data-card-change]");
    if (toggle) {
      const card = toggle.closest("[data-training-slot]");
      const panel = card?.querySelector("[data-card-choices]");
      if (!card || !panel) return;
      const opening = panel.hidden;
      if (opening && !panel.dataset.ready) {
        const slot = Number(card.dataset.trainingSlot);
        const current = session?.items[slot]?.exercise;
        const available = new Set(EQUIPMENT_PRESETS[currentSetup().preset]?.equipment || []);
        const alternatives = EXERCISE_CATALOG.filter(candidate =>
          candidate.id !== current?.id &&
          candidate.pattern === current?.pattern &&
          (candidate.difficulty ?? 2) <= Math.min(difficultyLimitForLevel(currentSetup().level), current?.difficulty ?? 2) &&
          candidate.equipment.some(tag => available.has(tag))
        );
        panel.innerHTML = alternatives.length ? alternatives.map(candidate => {
          const image = TRAINING_EXERCISE_IMAGES[candidate.imageKey || candidate.id];
          return `<button type="button" class="training-card-choice" data-card-substitute="${esc(candidate.id)}">
            ${image ? `<img src="${image}" alt="" loading="lazy" width="52" height="52">` : ""}
            <span><b>${esc(candidate.name)}</b><small>${esc(candidate.equipment.map(tag => EQUIPMENT[tag] || tag).join(" / "))}</small></span>
          </button>`;
        }).join("") : '<p class="muted">No hay alternativas compatibles con el equipo configurado.</p>';
        panel.dataset.ready = "1";
      }
      panel.hidden = !opening;
      toggle.setAttribute("aria-expanded", String(opening));
      toggle.textContent = opening ? "Cerrar alternativas" : "Cambiar ejercicio";
      return;
    }
    const choice = event.target.closest("[data-card-substitute]");
    if (choice) {
      const card = choice.closest("[data-training-slot]");
      const select = {
        value: choice.dataset.cardSubstitute,
        closest: (selector) => selector === "[data-training-slot]" ? card : null,
      };
      renderWithSubstitution(select);
    }
  });

  const bindSubstitutes = () => {
    host.querySelectorAll("[data-training-substitute]").forEach((select) => {
      if (select.dataset.bound) return;
      select.dataset.bound = "1";
      select.addEventListener("change", () => renderWithSubstitution(select));
    });
  };
  const renderWithSubstitution = async (select) => {
    const generation = ++renderGeneration;
    if (liveTimer) { stopTicking(); liveTimer = null; persistTimer(); }
    const setup = currentSetup();
    const slot = Number(select.closest("[data-training-slot]")?.dataset.trainingSlot);
    const exercise = getExercise(select.value);
    if (!exercise || !session?.items[slot]) return;
    const records = await getRecords();
    if (generation !== renderGeneration) return;
    const thread = buildDailyThread({ records, profileId, goal: setup.goal });
    const prescription = prescribeExercise(exercise, {
      goal: setup.goal, level: setup.level, sessionAdjustment: thread.adjustments.session,
    });
    const previous = session.items[slot];
    const previousCard = host.querySelector(`[data-training-slot="${slot}"]`);
    const completedSets = [...(previousCard?.querySelectorAll(".training-set-row") || [])].flatMap((row) => {
      if (!row.querySelector("[data-training-done]")?.checked) return [];
      const rirRaw = row.querySelector("[data-training-rir]")?.value;
      const rir = rirRaw === "" || rirRaw == null ? null : Number(rirRaw);
      if (isIsometric(previous)) {
        const seconds = Number(row.querySelector("[data-training-seconds]")?.value);
        return Number.isInteger(seconds) && seconds > 0 ? [{ load: null, reps: null, seconds, rir }] : [];
      }
      const reps = Number(row.querySelector("[data-training-reps]")?.value);
      const loadRaw = row.querySelector("[data-training-load]")?.value;
      const addedLoadRaw = row.querySelector("[data-training-added-load]")?.value;
      const resistance = row.querySelector("[data-training-resistance]")?.value || null;
      const load = loadRaw === "" || loadRaw == null ? null : Number(loadRaw);
      const addedLoad = addedLoadRaw === "" || addedLoadRaw == null ? null : Number(addedLoadRaw);
      return Number.isInteger(reps) && reps > 0 ? [{ load, addedLoad, resistance, loadType: previous.exercise.loadType, loadLabel: previous.exercise.loadLabel, reps, rir }] : [];
    });
    const archivedExerciseSets = completedSets.length
      ? [...(session.archivedExerciseSets || []), {
          exerciseId: previous.exercise.id, name: previous.exercise.name, pattern: previous.exercise.pattern,
          loadType: previous.exercise.loadType, loadLabel: previous.exercise.loadLabel, sets: completedSets,
          replacedBy: exercise.id,
        }]
      : (session.archivedExerciseSets || []);
    const items = [...session.items];
    items[slot] = Object.freeze({
      exercise, prescription,
      suggestion: suggestLoad(exercise, { records, profileId, prescription }),
      substitutions: Object.freeze([...new Set([previous.exercise.id, ...previous.substitutions])].filter((id) => id !== exercise.id)),
      savedSets: Object.freeze([]),
    });
    session = Object.freeze({ ...session, archivedExerciseSets: Object.freeze(archivedExerciseSets), items: Object.freeze(items) });
    const muscleMap = buildMuscleMap({
      records, profileId, goal: setup.goal, level: setup.level,
    });
    host.innerHTML = trainingSessionMarkup(session, esc, muscleMap);
    updateSupersetDom();
    renderCurrentSet();
    bindSubstitutes();
  };

  const onSetupChange = async () => {
    await saveSetup(currentSetup());
    await render({ resetLive: true });
    bindSubstitutes();
  };
  [presetEl, focusEl, goalEl, levelEl].forEach((el) => el?.addEventListener("change", onSetupChange));

  saveButton?.addEventListener("click", async () => {
    if (!session) return;
    const exerciseSets = [...(session.archivedExerciseSets || [])];
    let invalidSet = null;
    host.querySelectorAll("[data-training-slot]").forEach((card) => {
      const slot = Number(card.dataset.trainingSlot);
      const item = session.items[slot];
      if (!item) return;
      const sets = [];
      card.querySelectorAll(".training-set-row").forEach((row, rowIndex) => {
        if (!row.querySelector("[data-training-done]")?.checked) return;
        const rirRaw = row.querySelector("[data-training-rir]")?.value;
        const rir = rirRaw === "" || rirRaw == null ? null : Number(rirRaw);
        // Valores imposibles no se guardan ni se descartan en silencio:
        // reps enteras, RIR entero 0–10, peso 0–1000, segundos 1–3600.
        if (rir !== null && (!Number.isInteger(rir) || rir < 0 || rir > 10)) {
          invalidSet = invalidSet || `${item.exercise.name} serie ${rowIndex + 1}: «Te quedaban (RIR)» debe ser un entero de 0 a 10.`;
          return;
        }
        if (isIsometric(item)) {
          const seconds = Number(row.querySelector("[data-training-seconds]")?.value);
          if (!Number.isInteger(seconds) || seconds <= 0 || seconds > 3600) {
            invalidSet = invalidSet || `${item.exercise.name} serie ${rowIndex + 1}: los segundos deben ser un entero de 1 a 3600.`;
            return;
          }
          sets.push({ load: null, reps: null, seconds, rir });
          return;
        }
        const loadRaw = row.querySelector("[data-training-load]")?.value;
        const load = loadRaw === "" || loadRaw == null ? null : Number(loadRaw);
        const resistance = row.querySelector("[data-training-resistance]")?.value || null;
        const addedLoadRaw = row.querySelector("[data-training-added-load]")?.value;
        const addedLoad = addedLoadRaw === "" || addedLoadRaw == null ? null : Number(addedLoadRaw);
        const reps = Number(row.querySelector("[data-training-reps]")?.value);
        if (!Number.isInteger(reps) || reps <= 0 || reps > 1000) {
          invalidSet = invalidSet || `${item.exercise.name} serie ${rowIndex + 1}: las repeticiones deben ser un entero mayor que 0.`;
          return;
        }
        if (load !== null && (!Number.isFinite(load) || load < 0 || load > 1000)) {
          invalidSet = invalidSet || `${item.exercise.name} serie ${rowIndex + 1}: el peso debe estar entre 0 y 1000.`;
          return;
        }
        if (addedLoad !== null && (!Number.isFinite(addedLoad) || addedLoad < 0 || addedLoad > 1000)) {
          invalidSet = invalidSet || `${item.exercise.name} serie ${rowIndex + 1}: la carga adicional debe estar entre 0 y 1000 kg.`;
          return;
        }
        sets.push({ load, addedLoad: item.exercise.loadType === "peso_corporal" ? addedLoad : null, resistance, loadType: item.exercise.loadType, loadLabel: item.exercise.loadLabel, reps, rir });
      });
      if (sets.length) {
        const partner = supersetPartner(supersetPairs, slot);
        exerciseSets.push({
          exerciseId: item.exercise.id, name: item.exercise.name,
          pattern: item.exercise.pattern, loadType: item.exercise.loadType, loadLabel: item.exercise.loadLabel, sets,
          ...(partner != null && session.items[partner]
            ? { supersetWith: session.items[partner].exercise.name } : {}),
        });
      }
    });
    if (invalidSet) {
      if (statusEl) statusEl.textContent = invalidSet + " No se guardó nada.";
      return;
    }
    if (!exerciseSets.length) {
      if (statusEl) statusEl.textContent = "Marca al menos una serie hecha antes de guardar.";
      return;
    }
    saveButton.disabled = true;
    try {
      await saveSession({ session, exerciseSets });
      if (statusEl) statusEl.textContent = "Sesión guardada. La próxima sugerencia saldrá de estas series.";
      toast?.("Sesión de entrenamiento guardada.");
      // Si el re-render falla, la sesión ya se guardó: no decir que falló
      // el guardado ni invitar a duplicarla.
      try {
        await render({ resetLive: true });
        bindSubstitutes();
      } catch { /* la sesión guardada manda */ }
    } catch (error) {
      if (statusEl) statusEl.textContent = `No se pudo guardar: ${error.message}`;
    } finally {
      saveButton.disabled = false;
    }
  });

  // Restaura el temporizador de ESTE perfil si quedó uno en sessionStorage
  // (p. ej. tras bloquear el teléfono y recargar). El de otro perfil se
  // rechaza en parseLiveTimer y nunca se muestra. Si ya venció, se muestra
  // el descanso terminado en vez de un reloj en cero.
  const restoreTimer = () => {
    let raw = null;
    try { raw = sessionStorage.getItem(storageKey); } catch { raw = null; }
    const restored = parseLiveTimer(raw, profileId);
    if (!restored) return;
    if (isTimerFinished(restored, Date.now())) {
      if (restored.kind === "work") {
        // Venció sin la app delante: no se marca la serie por el usuario,
        // porque no sabemos si sostuvo la posición.
        liveTimer = null;
        persistTimer();
        showLiveMessage("El temporizador de trabajo terminó mientras no estabas. Marca la serie hecha solo si la completaste, con los segundos reales.");
        return;
      }
      liveTimer = restored;
      finishTimer({});
      return;
    }
    liveTimer = restored;
    renderLiveTimer();
    renderCurrentSet();
    if (!restored.paused) startTicking();
  };

  (async () => {
    const saved = await getSetup();
    if (saved) {
      if (EQUIPMENT_PRESETS[saved.preset]) presetEl.value = saved.preset;
      if (SESSION_FOCUSES[saved.focus]) focusEl.value = saved.focus;
      if (GOALS.some(([value]) => value === saved.goal)) goalEl.value = saved.goal;
      if (LEVELS.some(([value]) => value === saved.level)) levelEl.value = saved.level;
    }
    refreshExercisePicker();
    await render();
    bindSubstitutes();
    restoreTimer();
  })();
}
