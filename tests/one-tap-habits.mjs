import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildOneTapToday, habitStreaks, existingOneTapNames,
  oneTapThreadSecondary, oneTapMarkup, normalizeOneTapDefinitions,
} from "../one-tap-habits.mjs";

const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// Miércoles 2026-12-23 19:00 local.
const now = new Date(2026, 11, 23, 19, 0);
const rec = (kind, name, day, extra = {}, profileId = "owner") => ({
  id: `${kind}-${name}-${day}-${Math.random()}`,
  kind, profileId,
  createdAt: new Date(2026, 11, day, 9).toISOString(),
  data: kind === "habitos"
    ? { habit: name, completed: "Sí", oneTap: true, definitionId: `habitos:${name.toLowerCase()}`, date: `2026-12-${String(day).padStart(2, "0")}` }
    : { product: name, oneTap: true, definitionId: `suplementos:${name.toLowerCase()}`, date: `2026-12-${String(day).padStart(2, "0")}` },
  ...extra,
});
const caminar = { id: "habitos:caminar", kind: "habitos", name: "Caminar", moment: "tarde", days: [0, 1, 2, 3, 4, 5, 6], since: "2026-12-15" };

// Racha con hueco: 20,21 hechos, 22 sin registro, hoy pendiente no castiga más.
let records = [rec("habitos", "Caminar", 20), rec("habitos", "Caminar", 21)];
let streaks = habitStreaks(caminar, records, { now });
assert.equal(streaks.current, 0, "hueco ayer corta la racha actual");
assert.equal(streaks.best, 2);

// Hoy pendiente no rompe: ayer y antier hechos.
records = [rec("habitos", "Caminar", 21), rec("habitos", "Caminar", 22)];
streaks = habitStreaks(caminar, records, { now });
assert.equal(streaks.current, 2);
assert.equal(streaks.doneToday, false);

// Duplicado mismo día no infla.
records = [rec("habitos", "Caminar", 22), rec("habitos", "Caminar", 22), rec("habitos", "Caminar", 23)];
streaks = habitStreaks(caminar, records, { now });
assert.equal(streaks.current, 2);
assert.equal(streaks.doneToday, true);

// Definición creada hoy: días anteriores no cuentan ni rompen.
const nueva = { ...caminar, since: "2026-12-23" };
streaks = habitStreaks(nueva, [rec("habitos", "Caminar", 23)], { now });
assert.equal(streaks.current, 1);
assert.equal(streaks.best, 1);

// Días programados: solo lunes/miércoles/viernes; martes sin registro no corta.
const gym = { id: "habitos:gym", kind: "habitos", name: "Gym", moment: "manana", days: [1, 3, 5], since: "2026-12-14" };
// 14 lun, 16 mié, 18 vie, 21 lun, 23 mié (hoy)
records = [14, 16, 18, 21].map((d) => rec("habitos", "Gym", d));
streaks = habitStreaks(gym, records, { now });
assert.equal(streaks.current, 4);

// Aislamiento por perfil.
records = [rec("habitos", "Caminar", 23, {}, "otra")];
streaks = habitStreaks(caminar, records, { profileId: "owner", now });
assert.equal(streaks.doneToday, false);
assert.equal(streaks.current, 0);

// Suplemento: registro viejo del producto no cuenta como toma; marca sí.
const creatina = { id: "suplementos:creatina", kind: "suplementos", name: "Creatina", moment: "manana", days: [0, 1, 2, 3, 4, 5, 6], since: "2026-12-20" };
const viejo = { id: "s1", kind: "suplementos", profileId: "owner", createdAt: new Date(2026, 11, 22, 9).toISOString(), data: { product: "Creatina", dose: "la de la etiqueta" } };
streaks = habitStreaks(creatina, [viejo], { now });
assert.equal(streaks.current, 0);
streaks = habitStreaks(creatina, [viejo, rec("suplementos", "Creatina", 22), rec("suplementos", "Creatina", 23)], { now });
assert.equal(streaks.current, 2);

// Hoy: pendiente a su hora entra al hilo como secundaria sin culpa.
const today = buildOneTapToday({ definitions: [caminar, creatina], records: [rec("suplementos", "Creatina", 23)], now });
assert.equal(today.items.length, 2);
assert.equal(today.duePending.length, 1);
assert.equal(today.duePending[0].name, "Caminar");
const secondary = oneTapThreadSecondary(today);
assert.match(secondary.action, /Caminar/);
assert.doesNotMatch(secondary.action, /fallaste|deberías|culpa/i);

// Antes de su hora no aparece en el hilo.
const temprano = buildOneTapToday({ definitions: [{ ...caminar, moment: "noche" }], records: [], now: new Date(2026, 11, 23, 10) });
assert.equal(oneTapThreadSecondary(temprano), null);

// Reutilizar nombres existentes, sin marcas de un toque ni otros perfiles.
const names = existingOneTapNames([
  { kind: "habitos", profileId: "owner", data: { habit: "Leer" } },
  { kind: "suplementos", profileId: "owner", data: { product: "Creatina" } },
  { kind: "habitos", profileId: "otra", data: { habit: "Ajeno" } },
  rec("habitos", "Caminar", 23),
], "owner");
assert.deepEqual(names.map((n) => n.name).sort(), ["Creatina", "Leer"]);

// Normalización defensiva.
assert.equal(normalizeOneTapDefinitions([{ name: "  " }, { name: "Leer", days: [9] }]).length, 1);
assert.deepEqual(normalizeOneTapDefinitions([{ name: "Leer", days: [9] }])[0].days, [0, 1, 2, 3, 4, 5, 6]);

// Markup accesible y escape.
const html = oneTapMarkup(buildOneTapToday({
  definitions: [{ ...caminar, name: "<script>Caminar</script>" }],
  records: [], now,
}), esc);
assert.match(html, /aria-pressed="false"/);
assert.doesNotMatch(html, /<script>/);
assert.match(html, /Sin avisos push/);

// Integración: chips en Registrar, 44px, precache offline.
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
assert.doesNotMatch(index, /id="oneTapToday"/, "one-tap habits UI is temporarily hidden from Inicio");
assert.match(app, /one-tap-habits\.mjs/);
assert.match(app, /oneTapThreadSecondary/);
assert.match(css, /\.one-tap-chip\{[^}]*min-height:44px/);
assert.match(sw, /one-tap-habits\.mjs/);

console.log("one-tap-habits: ok");
