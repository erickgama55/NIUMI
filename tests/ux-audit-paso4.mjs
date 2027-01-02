import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import vm from "node:vm";

// Paso 4 · Auditoría UX (verificable sin dispositivo real).
// Contraejemplos estáticos y ejecutables: historial/foco, PWA/offline,
// barra móvil, contraste, estados de error y tema sin destello.

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const index = read("index.html");
const app = read("app.js");
const sw = read("sw.js");
const css = read("styles.css") + "\n" + read("ui-polish.css");
const manifest = JSON.parse(read("manifest.json"));

// --- Navegación e historial: atrás debe volver al módulo anterior ---
assert.match(app, /function navigate\(key,\{historyMode="push",moveFocus=true,collapseSidebar=false\}=\{\}\)/,
  "navigate debe distinguir empuje de historial, popstate y refresco");
assert.match(app, /history\.pushState\(\{niumiPage:key\}/, "navigate empuja estado por módulo");
assert.match(app, /addEventListener\("popstate"/, "popstate restaura el módulo anterior");
assert.match(app, /navigate\(key,\{historyMode:"none"\}\)/, "popstate no vuelve a empujar");
assert.match(app, /refreshCurrentPage\(\)\{[^}]*navigate\(key,\{historyMode:"none",moveFocus:false\}\)/,
  "refrescar la página no crea entradas de historial ni roba el foco");
assert.doesNotMatch(app, /pushState\(\{niumiPage:key\},"",location\.pathname\+location\.search\)/,
  "el token de invitación no debe copiarse a cada entrada de historial");

// --- Foco: al cambiar de módulo el foco va al contenido, no queda en un
// botón del drawer ya oculto; el skip-link apunta a un destino enfocable ---
assert.match(index, /<div class="content" id="content" tabindex="-1">/,
  "#content debe ser enfocable para skip-link y navegación");
assert.match(app, /\$\("#content"\)\?\.focus\(\{preventScroll:true\}\)/,
  "navigate mueve el foco al contenido");

// --- Cuenta: con sesión iniciada el correo está deshabilitado; enfocar un
// control deshabilitado deja el foco fuera del diálogo modal ---
assert.match(app, /querySelector\('#authEmail:not\(\[disabled\]\)'\)/,
  "showAccount enfoca el primer control habilitado");
assert.match(app, /if\(!items\.includes\(document\.activeElement\)\)\{e\.preventDefault\(\);\(e\.shiftKey\?last:first\)\.focus\(\)\}/,
  "la trampa de foco de cuenta recupera el foco si quedó fuera");

// --- Historial de registros: error visible con reintento y sin carreras ---
assert.match(app, /data-retry-history/, "loadHistory ofrece reintento ante error");
assert.match(app, /historyLoadTokens/, "loadHistory descarta respuestas viejas");
assert.match(app, /aria-busy/, "loadHistory anuncia carga");

// --- PWA / manifest / iconos ---
assert.equal(manifest.display, "standalone");
assert.equal(manifest.lang, "es-MX");
for (const icon of manifest.icons) {
  const path = icon.src.split("?")[0].replace(/^\//, "");
  assert.ok(existsSync(new URL("../" + path, import.meta.url)), `icono existe: ${path}`);
}
assert.match(index, /name="mobile-web-app-capable" content="yes"/);
assert.match(index, /name="apple-mobile-web-app-capable" content="yes"/);
assert.match(index, /name="apple-mobile-web-app-status-bar-style"/);
assert.match(index, /viewport-fit=cover/);

// Tema guardado aplicado antes de pintar (sin destello claro en oscuro):
// el script va antes de las hojas de estilo.
const themeScriptAt = index.indexOf("niumi-ui-theme");
assert.ok(themeScriptAt > -1 && themeScriptAt < index.indexOf("/styles.css"),
  "el tema se aplica antes de cargar CSS");

// --- Precache: todo el grafo de imports alcanzable está precacheado ---
const precache = [...sw.matchAll(/"(\/[^"]*)"/g)].map((m) => m[1]);
const seen = new Set();
const queue = ["app.js", "ui-polish.mjs"];
while (queue.length) {
  const file = queue.pop();
  if (seen.has(file)) continue;
  seen.add(file);
  for (const m of read(file).matchAll(/(?:from\s*|import\s*\(?\s*)["'](\.\/[^"']+)["']/g)) {
    const dep = m[1].slice(2).split("?")[0];
    if (/\.(mjs|js)$/.test(dep)) queue.push(dep);
  }
}
for (const file of seen) assert.ok(precache.includes("/" + file), `precache incluye ${file}`);
for (const file of precache) {
  if (file === "/") continue;
  assert.ok(existsSync(new URL(".." + file, import.meta.url)), `precache existe en disco: ${file}`);
}

// --- Service worker ejecutable: offline no devuelve HTML por un icono con
// query ni por un recurso no precacheado; la navegación sí abre la app ---
async function dispatchFetch(url, mode) {
  const handlers = {};
  const cached = new Map(precache.map((p) => [p, new Response("cached:" + p)]));
  const sandbox = {
    URL, Response, console,
    fetch: () => Promise.reject(new Error("offline")),
    caches: {
      open: async () => ({ addAll: async () => {}, put: async () => {} }),
      keys: async () => [],
      delete: async () => true,
      match: async (key) => cached.get(typeof key === "string" ? key : new URL(key.url).pathname),
    },
    self: null,
  };
  sandbox.self = {
    location: { origin: "https://niumi.test" },
    addEventListener: (name, fn) => { handlers[name] = fn; },
    skipWaiting: () => {},
    clients: { claim: () => {} },
  };
  vm.createContext(sandbox);
  vm.runInContext(sw, sandbox);
  let responded;
  handlers.fetch({
    request: { method: "GET", url, mode },
    respondWith: (p) => { responded = p; },
  });
  return responded ? await responded : null;
}
const iconOffline = await dispatchFetch("https://niumi.test/assets/niumi-icon.svg?v=brand-3", "no-cors");
assert.equal(await iconOffline.text(), "cached:/assets/niumi-icon.svg",
  "icono precacheado con query se sirve de caché offline, no el HTML");
const assetOffline = await dispatchFetch("https://niumi.test/no-precacheado.mjs", "cors");
assert.equal(assetOffline.status, 504,
  "recurso no precacheado offline responde 504, no HTML que rompe el MIME");
const navOffline = await dispatchFetch("https://niumi.test/", "navigate");
assert.equal(await navOffline.text(), "cached:/", "la navegación offline abre la app");

// --- Navegación móvil: conservar cuatro destinos y retirar solo «Más» ---
assert.match(index, /<nav class="mobile-bar" aria-label="Navegación móvil">/,
  "la barra inferior móvil se conserva");
for (const destination of ['data-page="inicio"', 'data-page="nutricion"', 'data-page="ejercicio"', 'data-page="hidratacion"']) {
  assert.ok(index.includes(destination), `la barra inferior conserva ${destination}`);
}
const mobileNavStart = index.indexOf('<nav class="mobile-bar" aria-label="Navegación móvil">');
const mobileNavEnd = index.indexOf("</nav>", mobileNavStart);
const mobileNavMarkup = mobileNavStart >= 0 && mobileNavEnd >= 0
  ? index.slice(mobileNavStart, mobileNavEnd + 6) : "";
assert.ok(mobileNavMarkup, "la barra inferior móvil existe");
assert.doesNotMatch(mobileNavMarkup, /id="mobileMenu"|>Más<|Abrir más opciones/,
  "solo se elimina el botón Más de la barra inferior, no las secciones del menú lateral");
assert.ok(app.includes("navigate(nav.dataset.page,{collapseSidebar:true})"),
  "seleccionar una opción del lateral pliega el menú");
assert.ok(app.includes('event.preventDefault();event.stopPropagation();const hub=summary.closest(".nav-hub")'),
  "tocar el encabezado de una sección la abre sin navegar ni plegar el menú");
const contentPad = [...css.matchAll(/\.content\{[^}]*padding-bottom:([^;}]+)/g)].pop()?.[1] || "";
assert.match(contentPad, /150px/, "el contenido conserva espacio inferior suficiente para controles flotantes y safe-area");
function lastRule(selectorPattern, property) {
  const matches = [...css.matchAll(new RegExp(selectorPattern + "\\{([^}]*)\\}", "g"))]
    .map((m) => m[1])
    .filter((body) => !property || body.includes(property + ":"));
  return matches.length ? matches[matches.length - 1] : "";
}
function luminance(hex) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const eyebrow = lastRule(':root:not\\(\\[data-theme="dark"\\]\\) \\.eyebrow');
const eyebrowColor = eyebrow.match(/color:(#[0-9a-f]{6})/i)?.[1];
assert.ok(eyebrowColor && contrast(eyebrowColor, "#f3f8f5") >= 4.5,
  `eyebrow con contraste AA en claro (${eyebrowColor})`);

// --- Formularios: controles numéricos con teclado decimal y etiquetas ---
assert.match(app, /type==="number"\?'step="any" inputmode="decimal"'/,
  "campos numéricos piden teclado decimal");
assert.match(css, /@media\(pointer:coarse\)\{[^}]*font-size:16px!important/,
  "sin zoom iOS al enfocar controles táctiles");
assert.match(css, /env\(safe-area-inset-bottom\)/, "safe-area inferior presente");
assert.match(css, /100dvh/, "dvh presente para Safari");

// --- Family Vault: rotación individual de clave desde administración ---
assert.match(app, /id="rotateLocalProfileDataKey"/,
  "administración familiar ofrece el formulario de rotación individual");
assert.match(app, /id="familyRotateDataKeyProfile"/,
  "la rotación individual permite seleccionar el perfil integrante");
assert.match(app, /rotateProfileDataEncryptionKey\(\{profileId,masterPin\}\)/,
  "la interfaz invoca el runtime con el perfil y PIN maestro");
assert.match(app, /activeProfileId!=="owner"/,
  "la rotación individual exige la sesión del perfil principal");
assert.match(app, /familyRuntime\|\|!profiles\.length/,
  "el control individual solo se muestra con perfiles familiares activos");
assert.match(app, /respaldo familiar reciente/i,
  "la confirmación advierte que conviene disponer de un respaldo reciente");

console.log("ux-audit-paso4: OK");
