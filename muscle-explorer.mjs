// Explorador muscular interactivo de NIÚMI.
//
// Cuerpo neón frente/espalda aportado por Erick: tocar una zona abre su ficha científica
// corta y los ejercicios del catálogo NIÚMI que el equipo del perfil
// permite. No copia contenido ni vídeos de MuscleWiki ni de terceros.
//
// Honestidad de la ficha: la proporción de fibras varía mucho entre
// personas y dentro del propio músculo; la barra es un esquema cualitativo
// del predominio descrito en la literatura, no el porcentaje de nadie.
// Ningún músculo es 100 % de un tipo y el tipo de fibra no determina por
// sí solo las repeticiones: ambos tipos se reclutan y crecen en rangos
// amplios de carga cuando el esfuerzo se acerca al fallo.

import {
  EQUIPMENT, EXERCISE_CATALOG, JOINT_FILTERS, equipmentForSetup,
  exerciseFitsEquipment, getExercise, matchesJoint, matchesMuscleGroup,
  prescribeExercise,
} from "./training-catalog.mjs";
import { MUSCLE_GROUPS, buildMuscleMap } from "./muscle-map.mjs";
import { scientificWhyMarkup } from "./scientific-ui.mjs";

export const MUSCLE_EXPLORER_SOURCES = Object.freeze([
  Object.freeze({
    id: "johnson-1973",
    citation: "Johnson MA, Polgar J, Weightman D, Appleton D. Data on the distribution of fibre types in thirty-six human muscles: an autopsy study. J Neurol Sci. 1973;18(1):111-129.",
    doi: "10.1016/0022-510X(73)90023-3",
    url: "https://doi.org/10.1016/0022-510X(73)90023-3",
    limitations: "Estudio de autopsia clásico con pocos sujetos y muestreo por sitios: sirve para predominio cualitativo, no para tu porcentaje personal.",
  }),
  Object.freeze({
    id: "schoenfeld-calf-2020",
    citation: "Schoenfeld BJ et al. Do the anatomical and physiological properties of a muscle determine its adaptive response to different loading protocols? Physiol Rep. 2020;8(9):e14427.",
    doi: "10.14814/phy2.14427",
    url: "https://doi.org/10.14814/phy2.14427",
    limitations: "26 hombres jóvenes no entrenados, 8 semanas, solo pantorrilla: carga ligera y pesada hipertrofiaron parecido en sóleo y gastrocnemio.",
  }),
  Object.freeze({
    id: "rockenfeller-2024",
    citation: "Rockenfeller R, Günther M, Clemente CJ, Dick TJM. Rethinking the physiological cross-sectional area of skeletal muscle reveals the mechanical advantage of pennation. R Soc Open Sci. 2024;11:240037.",
    doi: "10.1098/rsos.240037",
    url: "https://doi.org/10.1098/rsos.240037",
    limitations: "Modelos geométricos con datos de miembro inferior: explica arquitectura y fuerza, no prescribe entrenamiento.",
  }),
]);

// Barra cualitativa [tipo I, IIa, IIx] en % de ancho visual. Solo el
// predominio está apoyado; los anchos exactos son esquema, y la UI lo dice.
const group = (id, view, filter, fiberLabel, fiberBar, fn, fact, factLevel, care) =>
  Object.freeze({ id, view, filter, fiberLabel, fiberBar: Object.freeze(fiberBar), function: fn, fact, factLevel, care });

export const MUSCLE_EXPLORER_GROUPS = Object.freeze([
  group("pecho", "frente", "muscle:pecho", "Mixto, sin predominio extremo", [45, 40, 15],
    "Empuja cosas lejos de ti: flexiones, press y empujes del día a día.",
    "El pectoral es pennado: sus fibras van en ángulo y empaquetan más material contráctil en el mismo volumen, lo que favorece producir fuerza.",
    "moderada", "Si el hombro molesta al bajar, acorta el recorrido o cambia el ángulo antes de subir carga."),
  group("espalda", "espalda", "muscle:espalda", "Mixto; la zona baja postural tiende a tipo I", [50, 38, 12],
    "Tira de cosas hacia ti y mantiene el tronco erguido: dorsal, espalda media y zona baja trabajan en equipo.",
    "No es un solo músculo: el dorsal tira del brazo y los extensores sostienen la postura todo el día, por eso su mezcla de fibras no es uniforme.",
    "moderada", "Distingue fatiga muscular de dolor articular o irradiado; ante lo segundo, detén y valora."),
  group("hombro", "ambos", "muscle:hombro", "Mixto", [45, 42, 13],
    "Levanta y rota el brazo en casi todas direcciones; tres porciones (anterior, lateral y posterior) se reparten el trabajo.",
    "El deltoides cambia de tarea según el ángulo del brazo: por eso un solo ejercicio no lo cubre todo y conviene variar direcciones.",
    "moderada", "El hombro tolera mal el ego: técnica y rango cómodo antes que carga, sobre todo sobre la cabeza."),
  group("biceps", "frente", "muscle:bíceps", "Mixto, con buena presencia de fibras rápidas", [42, 42, 16],
    "Flexiona el codo y ayuda a girar el antebrazo; trabaja en casi todo jalón.",
    "El bíceps cruza dos articulaciones (hombro y codo): cambiar la posición del hombro cambia su longitud y el estímulo del curl.",
    "moderada", "Si el codo o el tendón frontal molestan, reduce carga y evita estirar con impulso."),
  group("triceps", "espalda", "muscle:tríceps", "Mixto, tiende a fibras rápidas", [38, 45, 17],
    "Extiende el codo: es el motor de empujes y fondos, más grande que el bíceps.",
    "Su cabeza larga cruza el hombro, así que las extensiones sobre la cabeza la estiran más que los jalones de polea.",
    "moderada", "Bloquea suave sin golpear el codo; dolor en la punta del codo pide bajar carga o cambiar variante."),
  group("core", "frente", "muscle:core", "Mixto con papel postural de tipo I", [55, 35, 10],
    "Estabiliza tronco y pelvis para que brazos y piernas empujen desde una base firme.",
    "Su trabajo principal no es «hacer abdominales»: es resistir movimiento mientras respiras y te mueves.",
    "moderada", "Detén la serie cuando pierdas la posición; más segundos con mala forma no suman."),
  group("gluteo", "espalda", "muscle:glúteos", "Mixto", [45, 42, 13],
    "Extiende la cadera: levantarte, subir escaleras, correr y empujar la pelvis al frente.",
    "Es de los músculos más grandes del cuerpo y su arquitectura pennada le da mucha capacidad de fuerza para su tamaño.",
    "moderada", "Si la zona lumbar se lleva el trabajo, reduce carga y busca sentir el glúteo antes de progresar."),
  group("cuadriceps", "frente", "muscle:cuádriceps", "Mixto y muy variable entre personas", [45, 42, 13],
    "Extiende la rodilla: sentadilla, zancada, subir y bajar escaleras.",
    "El recto femoral cruza cadera y rodilla; por eso sentadilla y extensión de rodilla no lo estimulan igual.",
    "moderada", "Rodillas en dirección de los pies y profundidad que controles; dolor articular no es «buena quemazón»."),
  group("isquiosurales", "espalda", "muscle:isquiosurales", "Mixto, con presencia importante de fibras rápidas", [40, 44, 16],
    "Flexiona la rodilla y extiende la cadera: bisagra, peso muerto y correr.",
    "Trabajan en dos articulaciones a la vez; entrenarlos solo en curl o solo en bisagra deja parte del estímulo fuera.",
    "moderada", "Progresa la bisagra con espalda neutra; el tirón brusco en frío es mala idea."),
  group("pantorrilla", "ambos", "muscle:pantorrilla", "Sóleo predominio tipo I (~70–80 % en estudios clásicos); gastrocnemio mixto", [65, 27, 8],
    "El sóleo te mantiene de pie y camina contigo; el gastrocnemio empuja al saltar, correr y despegar el talón.",
    "Con la rodilla flexionada el gastrocnemio pierde ventaja y trabaja más el sóleo; con rodilla extendida manda más el gastrocnemio. Y en un estudio de 8 semanas, carga ligera y pesada hicieron crecer parecido a ambos.",
    "moderada", "Pausa en estiramiento sin rebotar; el tendón de Aquiles agradece progresión gradual."),
]);

export const MUSCLE_EXPLORER_JOINTS = Object.freeze(
  Object.keys(JOINT_FILTERS).map((id) => Object.freeze({
    id, label: id.charAt(0).toUpperCase() + id.slice(1), filter: `joint:${id}`,
  })),
);

const GROUP_BY_ID = new Map(MUSCLE_EXPLORER_GROUPS.map((item) => [item.id, item]));
export const explorerGroup = (id) => GROUP_BY_ID.get(id) || null;

export function explorerExercises(selection, { preset = "gimnasio", goal = "salud", level = "principiante", limit = 6 } = {}) {
  if (!selection) return Object.freeze([]);
  const available = equipmentForSetup({ preset });
  const isJoint = selection.startsWith("joint:");
  const value = selection.slice(selection.indexOf(":") + 1);
  const matches = EXERCISE_CATALOG.filter((exercise) => {
    if (exercise.primaryCapacity === "cardio") return false;
    if (!exerciseFitsEquipment(exercise, available)) return false;
    return isJoint ? matchesJoint(exercise, value) : matchesMuscleGroup(exercise, value);
  });
  const primaryScore = (exercise) => {
    const names = exercise.primaryMuscles.map((name) => name.toLocaleLowerCase("es"));
    if (isJoint) return 0;
    return names.some((name) => matchesMuscleGroup({ primaryMuscles: [name], secondaryMuscles: [] }, value)) ? 0 : 1;
  };
  return Object.freeze(matches
    .sort((a, b) => primaryScore(a) - primaryScore(b)
      || (a.difficulty || 2) - (b.difficulty || 2)
      || a.name.localeCompare(b.name, "es"))
    .slice(0, limit)
    .map((exercise) => Object.freeze({
      exercise,
      prescription: prescribeExercise(exercise, { goal, level }),
    })));
}

// Estado personal del grupo: series efectivas 7 días desde el mapa ya
// existente, última vez y mejor serie registrada del perfil. Sin datos se
// dice sin datos; nunca se inventa trabajo ni se mezcla otro perfil.
export function explorerPersonalState(groupId, { records = [], profileId = "owner", goal = "salud", level = "principiante", now = new Date() } = {}) {
  const map = buildMuscleMap({ records, profileId, goal, level, now });
  const mapGroup = map.groups.find((item) => item.id === groupId) || null;
  const muscles = new Set((MUSCLE_GROUPS.find((item) => item.id === groupId)?.muscles || [])
    .map((name) => name.toLocaleLowerCase("es")));
  let lastAt = null;
  let best = null;
  for (const record of records || []) {
    if (record?.kind !== "ejercicio") continue;
    if ((record.profileId || "owner") !== profileId) continue;
    const at = Date.parse(record.createdAt);
    if (!Number.isFinite(at) || at > now.getTime()) continue;
    for (const entry of record.data?.exerciseSets || []) {
      const exercise = getExercise(entry?.exerciseId);
      if (!exercise) continue;
      const hits = [...exercise.primaryMuscles, ...exercise.secondaryMuscles]
        .some((name) => muscles.has(name.toLocaleLowerCase("es")));
      if (!hits) continue;
      if (lastAt === null || at > lastAt) lastAt = at;
      for (const set of entry.sets || []) {
        const load = Number(set?.load);
        const reps = Number(set?.reps);
        if (!(load > 0) || !(reps > 0)) continue;
        const score = load * reps;
        if (!best || score > best.score) {
          best = { score, load, reps, exerciseName: exercise.name, at };
        }
      }
    }
  }
  return Object.freeze({
    sets7d: mapGroup ? mapGroup.sets : null,
    statusLabel: mapGroup ? mapGroup.statusLabel : null,
    target: map.target,
    lastAt: lastAt === null ? null : new Date(lastAt).toISOString(),
    best: best ? Object.freeze({ load: best.load, reps: best.reps, exerciseName: best.exerciseName }) : null,
  });
}

// Coordenadas sobre las imágenes neón sin fondo frente/espalda de Erick:
// [grupo, left%, top%, lado de la etiqueta]. El botón táctil mide >=44px,
// pero el marcador visual es un punto pequeño para no tapar la anatomía.
const ZONES = Object.freeze({
  frente: Object.freeze([
    ["hombro", 22, 19.5, "left"], ["pecho", 44, 24, "right"],
    ["biceps", 19, 32, "left"], ["core", 44, 37, "right"],
    ["cuadriceps", 41, 60, "right"], ["pantorrilla", 41, 80, "right"],
  ]),
  espalda: Object.freeze([
    ["hombro", 22, 20, "left"], ["espalda", 44, 31, "right"],
    ["triceps", 20, 33, "left"], ["gluteo", 42, 48.5, "right"],
    ["isquiosurales", 41, 61, "right"], ["pantorrilla", 41, 76, "right"],
  ]),
});
export const MUSCLE_EXPLORER_BODY_IMAGES = Object.freeze({
  frente: "/assets/muscle-body-front.svg",
  espalda: "/assets/muscle-body-back.svg",
});

export function muscleExplorerMarkup(esc) {
  const chips = MUSCLE_EXPLORER_GROUPS.map((item) =>
    `<button type="button" class="muscle-explorer-chip" data-explorer-group="${esc(item.id)}" aria-pressed="false">${esc(MUSCLE_GROUPS.find((g) => g.id === item.id)?.label || item.id)}</button>`).join("");
  const joints = MUSCLE_EXPLORER_JOINTS.map((item) =>
    `<button type="button" class="muscle-explorer-chip muscle-explorer-chip-joint" data-explorer-joint="${esc(item.id)}" aria-pressed="false">${esc(item.label)}</button>`).join("");
  const body = (view) => `<div class="muscle-explorer-body" data-explorer-view-panel="${view}"${view === "espalda" ? " hidden" : ""} role="group" aria-label="Cuerpo ${view}: toca un músculo">
      <img class="muscle-explorer-body-image" src="${MUSCLE_EXPLORER_BODY_IMAGES[view]}" alt="" aria-hidden="true" draggable="false">
      ${ZONES[view].map(([id, left, top, side]) => {
        const label = MUSCLE_GROUPS.find((g) => g.id === id)?.label || id;
        return `<button type="button" class="muscle-explorer-zone" style="left:${left}%;top:${top}%" data-explorer-group="${esc(id)}" data-label-side="${side}" aria-pressed="false" aria-label="Explorar ${esc(label)}"><span class="muscle-explorer-zone-dot" aria-hidden="true"></span><span class="muscle-explorer-zone-label">${esc(label)}</span></button>`;
      }).join("")}
    </div>`;
  return `<section class="muscle-explorer" id="muscleExplorer" aria-labelledby="muscleExplorerTitle">
    <h4 id="muscleExplorerTitle">Explorador muscular</h4>
    <p class="muted">Toca un músculo en el cuerpo o en la lista: ficha científica corta y ejercicios de tu catálogo según tu equipo.</p>
    <div class="muscle-explorer-view-toggle" role="group" aria-label="Vista del cuerpo">
      <button type="button" class="btn btn-outline" data-explorer-view="frente" aria-pressed="true">Frente</button>
      <button type="button" class="btn btn-outline" data-explorer-view="espalda" aria-pressed="false">Espalda</button>
    </div>
    ${body("frente")}${body("espalda")}
    <div class="muscle-explorer-chips" role="group" aria-label="Grupos musculares">${chips}</div>
    <p class="muted muscle-explorer-joints-label">O por articulación:</p>
    <div class="muscle-explorer-chips" role="group" aria-label="Articulaciones">${joints}</div>
    <div id="muscleExplorerDetail" class="muscle-explorer-detail" aria-live="polite">
      <p class="muted">Elige un músculo para ver su ficha y ejercicios.</p>
    </div>
  </section>`;
}

function fiberBarMarkup(item, esc) {
  const [i, iia, iix] = item.fiberBar;
  return `<div class="muscle-explorer-fiber" role="img" aria-label="Tipo de fibra: ${esc(item.fiberLabel)}. Esquema cualitativo, no tu porcentaje personal.">
      <span class="fiber-i" style="width:${i}%"></span><span class="fiber-iia" style="width:${iia}%"></span><span class="fiber-iix" style="width:${iix}%"></span>
    </div>
    <p class="muscle-explorer-fiber-legend"><span>Tipo I · resistencia</span><span>IIa · mixta</span><span>IIx · potencia</span></p>
    <p><b>Tipo de fibra:</b> ${esc(item.fiberLabel)}. La barra es un esquema del predominio descrito, no tu porcentaje: varía mucho entre personas y ningún músculo es de un solo tipo. El tipo de fibra no fija tus repeticiones; ambos tipos crecen en rangos amplios si te acercas al fallo con buena técnica.</p>`;
}

export function muscleExplorerDetailMarkup(selection, context, esc) {
  const { records = [], profileId = "owner", goal = "salud", level = "principiante", preset = "gimnasio", now = new Date() } = context || {};
  const isJoint = String(selection || "").startsWith("joint:");
  const id = String(selection || "").slice(String(selection || "").indexOf(":") + 1);
  const item = isJoint ? null : explorerGroup(id);
  const label = isJoint
    ? `Articulación: ${id.charAt(0).toUpperCase()}${id.slice(1)}`
    : (MUSCLE_GROUPS.find((g) => g.id === id)?.label || id);
  const exercises = explorerExercises(isJoint ? selection : item?.filter, { preset, goal, level });
  const dose = (prescription) => prescription.measure === "seconds"
    ? `${prescription.sets} × ${prescription.seconds[0]}–${prescription.seconds[1]} s`
    : `${prescription.sets} × ${prescription.reps[0]}–${prescription.reps[1]}`;
  const cards = exercises.length ? exercises.map(({ exercise, prescription }) => `
    <article class="muscle-explorer-exercise">
      <div class="muscle-explorer-exercise-head"><b>${esc(exercise.name)}</b><span class="pill">${esc(dose(prescription))}</span></div>
      <small>${exercise.equipment.map((eq) => esc(EQUIPMENT[eq] || eq)).join(" / ")} · deja ${prescription.rir[0]}–${prescription.rir[1]} en reserva (RIR ${prescription.rir[0]}–${prescription.rir[1]})</small>
      <p>${esc(exercise.technique[0] || "")}</p>
      <details class="scientific-why"><summary>Técnica y errores comunes</summary>
        <ul>${exercise.technique.map((cue) => `<li>${esc(cue)}</li>`).join("")}</ul>
        <p><b>Evita:</b> ${exercise.commonMistakes.map(esc).join("; ")}.</p>
      </details>
      <button type="button" class="btn btn-outline" data-explorer-add="${esc(exercise.id)}">Agregar a la sesión</button>
    </article>`).join("")
    : `<p class="muted">Tu equipo declarado no permite ejercicios de esta zona en el catálogo. Cambia el equipo disponible arriba.</p>`;

  if (isJoint) {
    return `<h5>${esc(label)}</h5>
      <p>Ejercicios del catálogo que cargan esta articulación, filtrados por tu equipo. Una articulación no tiene tipo de fibra: la ficha de fibra vive en cada músculo.</p>
      <p><b>Cuidado:</b> progresa carga gradual y detén ante dolor agudo, inestabilidad o síntomas de alarma; esto no diagnostica.</p>
      <div class="muscle-explorer-exercises">${cards}</div>`;
  }
  if (!item) return `<p class="muted">Elige un músculo para ver su ficha y ejercicios.</p>`;

  const personal = explorerPersonalState(id, { records, profileId, goal, level, now });
  const lastText = personal.lastAt
    ? `última vez ${new Date(personal.lastAt).toLocaleDateString("es-MX", { day: "numeric", month: "short" })}`
    : "sin registro todavía";
  const bestText = personal.best
    ? `mejor serie registrada ${personal.best.load} kg × ${personal.best.reps} en ${personal.best.exerciseName}`
    : "sin serie con carga registrada";
  const sources = MUSCLE_EXPLORER_SOURCES.map((source) =>
    `<li><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.citation)}</a> <small>DOI ${esc(source.doi)} · ${esc(source.limitations)}</small></li>`).join("");
  return `<h5>${esc(label)}</h5>
    ${fiberBarMarkup(item, esc)}
    <p><b>Para qué sirve:</b> ${esc(item.function)}</p>
    <p><b>Cómo responde:</b> apunta a ${esc(personal.target.min)}–${esc(personal.target.max)} series efectivas por semana para tu objetivo y nivel, repartidas en 2 o más días, terminando la mayoría con 1–3 repeticiones en reserva.</p>
    <p><b>Tu estado:</b> ${esc(String(personal.sets7d ?? 0).replace(".", ","))} series efectivas en 7 días (${esc(personal.statusLabel || "Sin trabajo")}) · ${esc(lastText)} · ${esc(bestText)}.</p>
    <p><b>Dato con evidencia (${esc(item.factLevel)}):</b> ${esc(item.fact)}</p>
    <p><b>Cuidado:</b> ${esc(item.care)}</p>
    ${scientificWhyMarkup(["training-hypertrophy-volume", "training-frequency", "training-effort-rir"], esc)}
    <details class="scientific-why"><summary>Fuentes de fibra y arquitectura</summary><ul>${sources}</ul></details>
    <h6>Ejercicios para tu equipo</h6>
    <div class="muscle-explorer-exercises">${cards}</div>`;
}

// Enlaza el explorador dentro de la sesión personalizada. onSelectFilter
// sincroniza el desplegable existente; onAddExercise reutiliza el flujo
// Agregar a la sesión ya validado. getContext lee perfil/equipo/objetivo.
export function bindMuscleExplorer({ esc, getContext, onSelectFilter, onAddExercise }) {
  const manual = document.querySelector(".training-manual-add");
  if (!manual || manual.querySelector("#muscleExplorer")) return;
  const host = document.createElement("div");
  host.innerHTML = muscleExplorerMarkup(esc);
  const filterField = manual.querySelector(".training-filter-field");
  if (filterField) manual.insertBefore(host.firstElementChild, filterField);
  else manual.append(host.firstElementChild);
  const root = manual.querySelector("#muscleExplorer");
  const detail = root.querySelector("#muscleExplorerDetail");
  let selection = null;

  const paintPressed = () => {
    root.querySelectorAll("[data-explorer-group]").forEach((button) => {
      const active = selection === `group:${button.dataset.explorerGroup}`;
      button.setAttribute("aria-pressed", String(active));
      button.classList.toggle("is-active", active);
    });
    root.querySelectorAll("[data-explorer-joint]").forEach((button) => {
      const active = selection === `joint:${button.dataset.explorerJoint}`;
      button.setAttribute("aria-pressed", String(active));
      button.classList.toggle("is-active", active);
    });
  };
  const select = async (next, filterValue) => {
    selection = next;
    paintPressed();
    onSelectFilter?.(filterValue);
    const context = await getContext();
    detail.innerHTML = muscleExplorerDetailMarkup(
      next.startsWith("joint:") ? next : next.slice("group:".length), context, esc);
  };
  root.addEventListener("click", (event) => {
    const viewButton = event.target.closest("[data-explorer-view]");
    if (viewButton) {
      const view = viewButton.dataset.explorerView;
      root.querySelectorAll("[data-explorer-view]").forEach((button) =>
        button.setAttribute("aria-pressed", String(button === viewButton)));
      root.querySelectorAll("[data-explorer-view-panel]").forEach((panel) => {
        panel.hidden = panel.dataset.explorerViewPanel !== view;
      });
      return;
    }
    const addButton = event.target.closest("[data-explorer-add]");
    if (addButton) { onAddExercise?.(addButton.dataset.explorerAdd); return; }
    const groupButton = event.target.closest("[data-explorer-group]");
    if (groupButton) {
      const item = explorerGroup(groupButton.dataset.explorerGroup);
      if (item) select(`group:${item.id}`, item.filter);
      return;
    }
    const jointButton = event.target.closest("[data-explorer-joint]");
    if (jointButton) select(`joint:${jointButton.dataset.explorerJoint}`, `joint:${jointButton.dataset.explorerJoint}`);
  });
}
