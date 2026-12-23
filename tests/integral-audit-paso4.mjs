// Paso 4: auditoría integral con contraejemplos ejecutables.
// Compras/inventario, hábitos un toque, comparativa 4 semanas, hilo diario,
// perfiles/async/exportaciones y mapa muscular 7 días.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildSmartShoppingList } from "../smart-shopping-list.mjs";
import { inventoryAvailability, toComparableQuantity } from "../inventory-units.mjs";
import { reconcileShoppingItems, filterNewShoppingItems } from "../shopping-list-dedupe.mjs";
import { prepareShoppingReceipt } from "../shopping-receiving.mjs";
import { buildOneTapToday, habitStreaks, normalizeOneTapDefinitions } from "../one-tap-habits.mjs";
import { buildFourWeekComparison } from "../four-week-comparison.mjs";
import { buildDailyThread } from "../daily-thread.mjs";
import { buildMuscleMap } from "../muscle-map.mjs";
import { isCurrentProfileOutbox } from "../profile-isolation.mjs";

const now = new Date(2026, 11, 23, 13, 0, 0); // miércoles local
const plan = (ingredients, servings = 1, recipeServings = 1) => ([
  { id: "p1", kind: "plansemanal", profileId: "owner", data: { weekOf: "2026-12-21", day: "Lunes", meal: "Comida", recipeId: "r1", servings } },
  { id: "r1", kind: "recetas", profileId: "owner", data: { name: "Receta", servings: recipeServings, ingredients } },
]);
const inv = (id, data, extra = {}) => ({
  id, kind: "inventario", profileId: "owner", createdAt: "2026-12-20T10:00:00",
  data: { status: "Disponible", ...data }, ...extra,
});
const shopping = (ingredients, extra = [], servings, recipeServings) =>
  buildSmartShoppingList({ records: [...plan(ingredients, servings, recipeServings), ...extra], profileId: "owner", weekOf: "2026-12-21", now });

// --- Compras: sin costo registrado no hay precio $0 inventado ---
for (const cost of ["", undefined, 0, -50]) {
  const r = shopping([{ name: "quesillo", grams: 200 }], [inv("i1", { product: "quesillo", quantity: 100, unit: "g", cost })]);
  assert.equal(r.rows[0].estimatedCost, null, `costo ${String(cost)} no es precio`);
  assert.equal(r.budget.estimatedTotal, null);
}
// Cero registrado es existencia conocida: falta todo y entra a la lista.
{
  const r = shopping([{ name: "quesillo", grams: 200 }], [inv("i1", { product: "quesillo", quantity: 0, unit: "g" })]);
  assert.equal(r.rows[0].missing, 200);
  assert.equal(r.unverified.length, 0);
}
// Inventario fechado en el futuro no cubre; estado con minúsculas sí cuenta.
{
  const future = shopping([{ name: "quesillo", grams: 200 }],
    [inv("i1", { product: "quesillo", quantity: 500, unit: "g" }, { createdAt: "2027-01-01T10:00:00" })]);
  assert.equal(future.alreadyHave.length, 0, "stock futuro no cubre");
  assert.equal(future.unverified.length, 1);
  const lower = shopping([{ name: "quesillo", grams: 200 }],
    [inv("i1", { product: "quesillo", quantity: 500, unit: "g", status: " disponible " })]);
  assert.equal(lower.alreadyHave.length, 1);
  assert.equal(inventoryAvailability(inv("i", { product: "x", quantity: 1, unit: "g" }, { createdAt: "2027-01-01T00:00:00" }), now), "unknown");
}
// Densidad absurda no convierte un vaso en infinito; booleano no es cantidad.
{
  const r = shopping([{ name: "leche", grams: 200 }],
    [inv("i1", { product: "leche", quantity: 100, unit: "ml", densityGPerMl: 1e308 })]);
  assert.equal(r.alreadyHave.length, 0);
  assert.equal(toComparableQuantity({ quantity: true, unit: "kg" }).quantity, null);
  assert.equal(toComparableQuantity({ quantity: "1,5", unit: "kg" }).quantity, 1500);
}
// Texto de receta: coma decimal, fracción mixta, sin espacio, guion de lista.
{
  assert.equal(shopping("1,5 kg de quesillo").rows[0].needed, 1500);
  assert.equal(shopping("1 1/2 tazas de frijoles").rows[0].needed, 1.5);
  assert.equal(shopping("200g de quesillo").rows[0].needed, 200);
  assert.equal(shopping("- 200 g de quesillo").rows[0].needed, 200);
  assert.equal(shopping("1 taza y media de arroz").rows[0].needed, 1.5);
  assert.equal(shopping("media taza de arroz").rows[0].needed, 0.5);
  assert.equal(shopping("200 g de quesillo, 100 g de huevo").rows.length, 2, "coma de lista sí separa");
}
// Media porción escala; porciones absurdas quedan por verificar.
{
  assert.equal(shopping([{ name: "quesillo", grams: 200 }], [], 0.5, 1).rows[0].needed, 100);
  const absurd = shopping([{ name: "quesillo", grams: 200 }], [], 1e308, 1);
  assert.equal(absurd.rows.length, 0);
  assert.equal(absurd.unverified.length, 1);
}
// Receta de otro perfil sin kind no se usa; biblioteca sin perfil sí.
{
  const foreign = buildSmartShoppingList({
    records: [{ id: "p", kind: "plansemanal", profileId: "owner", data: { weekOf: "2026-12-21", day: "Lunes", meal: "Comida", recipeId: "rx", servings: 1 } }],
    recipes: [{ id: "rx", profileId: "otro", data: { name: "Ajena", servings: 1, ingredients: "200 g de quesillo" } }],
    profileId: "owner", weekOf: "2026-12-21", now,
  });
  assert.equal(foreign.rows.length, 0);
  const library = buildSmartShoppingList({
    records: [{ id: "p", kind: "plansemanal", profileId: "paty", data: { weekOf: "2026-12-21", day: "Lunes", meal: "Comida", recipeId: "smart:1", servings: 1 } }],
    recipes: [{ id: "smart:1", source: "niumi-library", data: { name: "Biblioteca", servings: 1, ingredients: [{ name: "quesillo", grams: 100 }] } }],
    profileId: "paty", weekOf: "2026-12-21", now,
  });
  assert.equal(library.rows[0].missing, 100);
}
// Reconciliación con alcance de perfil y duplicados previos actualizados.
{
  const existing = [
    { id: "a", kind: "listaCompras", profileId: "otro", data: { item: "Queso", quantity: "1", status: "Pendiente", originKey: "weekly-menu:2026-12-21", shoppingKey: "q|g" } },
    { id: "b", kind: "listaCompras", profileId: "owner", data: { item: "Queso", quantity: "100 g", status: "Pendiente", originKey: "weekly-menu:2026-12-21", shoppingKey: "q|g" } },
    { id: "c", kind: "listaCompras", profileId: "owner", data: { item: "Queso", quantity: "100 g", status: "Pendiente", originKey: "weekly-menu:2026-12-21", shoppingKey: "q|g" } },
  ];
  const r = reconcileShoppingItems(existing, [{ item: "Queso Oaxaca", quantity: "200 g", shoppingKey: "q|g" }], "weekly-menu:2026-12-21", "owner");
  assert.deepEqual(r.updates.map(u => u.id).sort(), ["b", "c"], "ajeno intacto, duplicados propios actualizados");
  assert.equal(r.updates[0].data.item, "Queso Oaxaca");
  assert.equal(filterNewShoppingItems(existing, [{ item: "Queso", shoppingKey: "q|g" }], "weekly-menu:2026-12-21", "paty").length, 1);
}
// Recepción: caducidad imposible/pasada, cantidad absurda, existencia ajena.
{
  const bought = { id: "s1", kind: "listaCompras", profileId: "owner", data: { item: "Leche", status: "Comprado" } };
  const base = { shoppingRecord: bought, quantity: 1, unit: "L", storage: "Refrigerador", now: now.toISOString() };
  assert.equal(prepareShoppingReceipt({ ...base, expiry: "2026-02-30" }).error, "RECEIVED_EXPIRY_INVALID");
  assert.equal(prepareShoppingReceipt({ ...base, expiry: "2020-01-01" }).error, "RECEIVED_EXPIRY_PAST");
  assert.equal(prepareShoppingReceipt({ ...base, quantity: "1e308", unit: "kg" }).error, "RECEIVED_QUANTITY_INVALID");
  const foreign = prepareShoppingReceipt({ ...base, inventoryRecords: [{ id: "shopping-receipt:s1", kind: "inventario", profileId: "otro", data: { receivedAt: "x" } }] });
  assert.equal(foreign.alreadyReceived, false, "recepción de otro perfil no vincula");
}

// --- Hábitos un toque ---
const def = { id: "habitos:caminar", kind: "habitos", name: "Caminar", days: [0, 1, 2, 3, 4, 5, 6], since: "2026-12-20", active: true, moment: "manana", time: "" };
const hrec = (id, date, created, data = {}) => ({
  id, kind: "habitos", profileId: "owner", createdAt: created,
  data: { habit: "Caminar", completed: "Sí", date, ...data },
});
{
  // Pre-marca: creada ayer fechada hoy no marca hoy.
  const pre = habitStreaks(def, [hrec("a", "2026-12-23", "2026-12-22T10:00:00")], { profileId: "owner", now });
  assert.equal(pre.doneToday, false);
  // Registro tardío de ayer sí cuenta ayer.
  const late = habitStreaks(def, [hrec("a", "2026-12-22", "2026-12-23T10:00:00")], { profileId: "owner", now });
  assert.equal(late.current, 1);
  // Sin since, la racha usa el historial.
  const legacy = habitStreaks({ ...def, since: null }, [
    hrec("a", "2026-12-22", "2026-12-22T10:00:00"), hrec("b", "2026-12-23", "2026-12-23T10:00:00"),
  ], { profileId: "owner", now });
  assert.equal(legacy.current, 2);
  // Mismo suplemento mañana y noche: dos definiciones y marcas separadas.
  const defs = normalizeOneTapDefinitions([
    { name: "Vitamina", kind: "suplementos", moment: "manana" },
    { name: "Vitamina", kind: "suplementos", moment: "noche" },
  ]);
  assert.equal(defs.length, 2);
  const morningMark = [{
    id: "m", kind: "suplementos", profileId: "owner", createdAt: "2026-12-23T08:00:00",
    data: { product: "Vitamina", oneTap: true, definitionId: defs[0].id, date: "2026-12-23" },
  }];
  const today = buildOneTapToday({ definitions: defs, records: morningMark, profileId: "owner", now });
  assert.equal(today.items.find(i => i.moment === "manana").done, true);
  assert.equal(today.items.find(i => i.moment === "noche").done, false, "la marca de la mañana no marca la noche");
}

// --- Comparativa 4 semanas ---
{
  const measure = (id, created, measureName, value, extra = {}) => ({
    id, kind: "progreso", profileId: "owner", createdAt: created, data: { measure: measureName, value, ...extra },
  });
  // «Peso muerto» no es peso corporal; «70,5» sí es peso; true no.
  const r = buildFourWeekComparison({ profileId: "owner", now, records: [
    measure("a", "2026-12-20T08:00:00", "Peso (kg)", "70,5", { date: "2026-12-20" }),
    measure("b", "2026-12-21T08:00:00", "Peso muerto (kg)", 140, { date: "2026-12-21" }),
    measure("c", "2026-12-22T08:00:00", "Peso (kg)", true, { date: "2026-12-22" }),
    measure("d", "2026-11-20T08:00:00", "Peso (kg)", 80, { date: "2026-11-20" }),
    measure("e", "2026-11-21T08:00:00", "Peso (kg)", 82, { date: "2026-11-21" }),
  ]});
  assert.equal(r.weight.currentN, 1);
  assert.equal(r.weight.status, "sin_datos_suficientes");
  // Dos pesajes la misma mañana no bastan para la mediana de la ventana.
  const sameDay = buildFourWeekComparison({ profileId: "owner", now, records: [
    measure("a", "2026-12-20T08:00:00", "Peso (kg)", 70, { date: "2026-12-20" }),
    measure("b", "2026-12-20T09:00:00", "Peso (kg)", 70, { date: "2026-12-20" }),
    measure("c", "2026-11-20T08:00:00", "Peso (kg)", 80, { date: "2026-11-20" }),
    measure("d", "2026-11-21T08:00:00", "Peso (kg)", 80, { date: "2026-11-21" }),
  ]});
  assert.equal(sameDay.weight.status, "sin_datos_suficientes");
  // Series legadas fraccionarias no cuentan; fuerza absurda tampoco.
  const sess = (id, created, data) => ({ id, kind: "ejercicio", profileId: "owner", createdAt: created, data });
  const frac = buildFourWeekComparison({ profileId: "owner", now, records: [
    sess("a", "2026-12-20T10:00:00", { exercises: [{ name: "Press de banca con barra", sets: 2.5, reps: 5, load: 50 }] }),
    sess("b", "2026-11-20T10:00:00", { exercises: [{ name: "Press de banca con barra", sets: 3, reps: 5, load: 40 }] }),
  ]});
  assert.equal(frac.training.status, "sin_datos_suficientes");
  const absurd = buildFourWeekComparison({ profileId: "owner", now, records: [
    sess("a", "2026-12-20T10:00:00", { exerciseSets: [{ exerciseId: "press-banca-barra", name: "Press de banca con barra", sets: [{ load: 1e308, reps: 0.5 }] }] }),
    sess("b", "2026-11-20T10:00:00", { exerciseSets: [{ exerciseId: "press-banca-barra", name: "Press de banca con barra", sets: [{ load: 50, reps: 5 }] }] }),
  ]});
  assert.equal(absurd.strength[0].status, "sin_datos_suficientes");
}

// --- Hilo diario ---
{
  const snapshot = { protein: { remaining: 50 }, meals: { count: 1 }, water: { consumed: 500 } };
  // Puente de glúteo y curl femoral ayer = pierna.
  for (const [exerciseId, name] of [["puente-gluteo", "Puente de glúteo"], ["curl-femoral-maquina", "Curl femoral en máquina"]]) {
    const t = buildDailyThread({ profileId: "owner", now, snapshot, records: [
      { id: "x", kind: "ejercicio", profileId: "owner", createdAt: "2026-12-22T10:00:00",
        data: { exerciseSets: [{ exerciseId, name, sets: [{ reps: 10 }] }] } },
    ]});
    assert.equal(t.context.legYesterday, true, name);
    assert.equal(t.primary.id, "pierna-proteina");
  }
  // Registro vacío y «hoy no pierna» no cuentan como entrenado/pierna.
  const empty = buildDailyThread({ profileId: "owner", now, snapshot, records: [
    { id: "s", kind: "sueno", profileId: "owner", createdAt: "2026-12-23T07:00:00", data: { hours: 4 } },
    { id: "e", kind: "ejercicio", profileId: "owner", createdAt: "2026-12-23T08:00:00", data: { activity: "", exerciseSets: [] } },
  ]});
  assert.equal(empty.context.trainedToday, false);
  assert.equal(empty.primary.id, "fatiga-sesion");
  const negated = buildDailyThread({ profileId: "owner", now, snapshot, records: [
    { id: "e", kind: "ejercicio", profileId: "owner", createdAt: "2026-12-23T08:00:00", data: { activity: "Caminata, hoy no pierna" } },
  ]});
  assert.equal(negated.context.legToday, false);
  // Snapshot ajeno/absurdo, wake imposible y fatiga fuera de escala se ignoran.
  const foreign = buildDailyThread({ profileId: "owner", now, records: [],
    snapshot: { profileId: "otro", protein: { remaining: 1e308 }, water: { remaining: 1e308, consumed: 0 }, meals: { count: 1 } } });
  assert.equal(foreign.context.proteinRemaining, null);
  assert.notEqual(foreign.primary.id, "proteina-pendiente");
  const wake = buildDailyThread({ profileId: "owner", now: new Date(2026, 11, 23, 21), snapshot, records:
    [0, 1, 2].map(i => ({ id: "s" + i, kind: "sueno", profileId: "owner",
      createdAt: new Date(2026, 11, 23 - i, 7).toISOString(), data: { hours: 8, wake: i ? "07:00" : "99:99" } })) });
  assert.equal(wake.context.wakeSpreadMinutes, null);
  const fatigue = buildDailyThread({ profileId: "owner", now, snapshot, records: [
    { id: "r", kind: "recuperacion", profileId: "owner", createdAt: "2026-12-23T07:00:00", data: { fatigue: 99, date: "2026-12-23" } },
  ]});
  assert.equal(fatigue.context.fatigue, null);
  // Sin datos + hidratación: registrar faltante aparece como secundaria.
  const missing = buildDailyThread({ profileId: "owner", now, records: [],
    snapshot: { water: { remaining: 1000, consumed: 0 }, meals: { count: 0 } } });
  assert.equal(missing.primary.id, "hidratacion-pendiente");
  assert.ok(missing.secondary.some(i => i.id === "registrar-faltante"));
  // now inválido no truena.
  assert.ok(buildDailyThread({ profileId: "owner", now: new Date("x"), records: [] }).primary);
}

// --- Mapa muscular ---
{
  const bench = { exerciseId: "press-banca-barra", name: "Press de banca con barra", sets: [{ reps: 10 }, { reps: 10 }] };
  const rec = (id, data, createdAt = "2026-12-23T10:00:00") =>
    ({ id, kind: "ejercicio", profileId: "owner", createdAt, data });
  const one = rec("a", { exerciseSets: [bench] });
  const dup = buildMuscleMap({ records: [one, { ...one }, { ...one, id: "b" }], profileId: "owner", now });
  assert.equal(dup.sessions, 1, "duplicado por id/contenido cuenta una vez");
  assert.equal(dup.groups.find(g => g.id === "pecho").sets, 2);
  const nullSet = buildMuscleMap({ records: [rec("a", { exerciseSets: [{ ...bench, sets: [null, { reps: 10 }] }] })], profileId: "owner", now });
  assert.equal(nullSet.groups.find(g => g.id === "pecho").sets, 1, "set nulo no truena ni cuenta");
  const legacy = buildMuscleMap({ records: [rec("a", { exercises: [{ name: "press de banca con barra", sets: 3, reps: 10 }] })], profileId: "owner", now });
  assert.equal(legacy.groups.find(g => g.id === "pecho").sets, 3, "nombre legado sin mayúsculas sí enlaza");
  const frac = buildMuscleMap({ records: [rec("a", { exercises: [{ name: "Press de banca con barra", sets: 2.5, reps: 10 }] })], profileId: "owner", now });
  assert.equal(frac.sessions, 0);
}

// --- Aislamiento: outbox con payload ajeno no entra en exportación ---
assert.equal(isCurrentProfileOutbox({ entity: "record", profileId: "owner", payload: { profileId: "otro" } }, "owner"), false);
assert.equal(isCurrentProfileOutbox({ entity: "preference", id: "profile:owner:x", payload: { key: "profile:otro:x" } }, "owner"), false);
assert.equal(isCurrentProfileOutbox({ entity: "record", profileId: "owner", payload: { profileId: "owner" } }, "owner"), true);

// --- Integración async en app.js (guardas presentes) ---
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
assert.match(app, /creatingSmartShopping/, "doble clic en crear lista no duplica");
assert.match(app, /oneTapToggleInProgress/, "doble toque no duplica marca");
assert.match(app, /reconcileShoppingItems\(current,candidates,originKey,profileId\)/);
assert.match(app, /reconcileShoppingItems\(records,candidates,originKey,profileId\)/);
assert.match(app, /allOutbox\(\)\)\.filter\(op=>isCurrentProfileOutbox\(op,exportProfileId/,
  "outbox de bóveda filtrado por perfil en exportación cifrada");
assert.doesNotMatch(app, /const outbox=vaultDescriptor\?await encryptedStorage\(\)\.allOutbox\(\):/,
  "ya no se exporta el outbox completo sin filtrar");
assert.match(app, /Ya está registrado a mano|ya está registrado a mano/);

console.log("integral-audit-paso4: PASS");
