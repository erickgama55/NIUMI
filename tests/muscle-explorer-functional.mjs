import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { chromium } from "playwright";

const root = resolve(process.cwd());
const mime = {".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json",".jsonc":"application/json",".svg":"image/svg+xml",".png":"image/png",".webmanifest":"application/manifest+json"};
const server = createServer(async (request, response) => {
  try {
    let pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
    if (pathname === "/") pathname = "/index.html";
    const file = resolve(root, "." + pathname);
    if (!(file === root || file.startsWith(root + sep))) { response.writeHead(403); response.end(); return; }
    const bytes = await readFile(file);
    response.writeHead(200, {"content-type": mime[extname(file)] || "application/octet-stream", "cache-control": "no-store"});
    response.end(bytes);
  } catch { response.writeHead(404); response.end("Not found"); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({headless: true});
  const context = await browser.newContext({
    viewport: {width: 390, height: 844},
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto(baseUrl, {waitUntil: "domcontentloaded"});
  await page.waitForSelector(".mobile-bar button", {state: "visible", timeout: 15000});

  const tapVisible = async selector => {
    await page.$eval(selector, el => el.scrollIntoView({block: "center"}));
    await page.waitForTimeout(350);
    await page.tap(selector);
  };

  // Entrenar (barra inferior) abre la sesión personalizada con explorador.
  await page.tap('.mobile-bar button[data-page="ejercicio"]');
  await page.waitForSelector("#muscleExplorer", {state: "visible", timeout: 15000});
  assert.match(await page.$eval("#muscleExplorerTitle", el => el.textContent), /Explorador muscular/);
  await page.waitForTimeout(700); // deja terminar la animación de entrada antes de medir targets

  // Zonas frente: targets >=44px y sin desbordamiento horizontal.
  const geometry = await page.evaluate(() => {
    const panel = document.querySelector('[data-explorer-view-panel="frente"]');
    const panelRect = panel.getBoundingClientRect();
    const image = panel.querySelector(".muscle-explorer-body-image");
    const zones = [...panel.querySelectorAll(".muscle-explorer-zone")]
      .map(el => { const r = el.getBoundingClientRect(); const dot = el.querySelector(".muscle-explorer-zone-dot").getBoundingClientRect();
        return {label: el.getAttribute("aria-label"), width: r.width, height: r.height, dotWidth: dot.width,
          inside: r.left >= panelRect.left - 1 && r.right <= panelRect.right + 1 && r.top >= panelRect.top - 1 && r.bottom <= panelRect.bottom + 1}; });
    return {zones, overflowX: document.documentElement.scrollWidth - innerWidth,
      imageLoaded: image.complete && image.naturalWidth > 0, imageSrc: image.getAttribute("src"),
      panelWidth: panelRect.width, panelHeight: panelRect.height, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight, panelBackground: getComputedStyle(panel).backgroundColor};
  });
  assert.equal(geometry.imageLoaded, true, `imagen frente cargada: ${JSON.stringify(geometry)}`);
  assert.match(geometry.imageSrc, /muscle-body-front\.svg$/);
  assert.ok(geometry.naturalHeight > geometry.naturalWidth * 2.4, `recorte sin fondo vertical: ${JSON.stringify(geometry)}`);
  assert.notEqual(geometry.panelBackground, "rgb(255, 255, 255)", "sin rectángulo blanco detrás del cuerpo");
  assert.ok(geometry.panelHeight > geometry.panelWidth * 2.2, "cuerpo completo en encuadre vertical móvil");
  assert.equal(geometry.zones.length, 6, "seis zonas de frente");
  for (const zone of geometry.zones) {
    assert.ok(zone.width >= 44 && zone.height >= 44, `${zone.label} target >=44px: ${JSON.stringify(zone)}`);
    assert.ok(zone.dotWidth <= 22, `${zone.label} marcador visual pequeño, no píldora: ${JSON.stringify(zone)}`);
    assert.ok(zone.inside, `${zone.label} dentro del cuerpo: ${JSON.stringify(zone)}`);
  }
  assert.ok(geometry.overflowX <= 1, `sin desbordamiento horizontal: ${geometry.overflowX}`);

  // Ninguna etiqueta (Hombro/Bíceps/Tríceps incluidas) puede cortarse:
  // su caja completa queda dentro del panel del explorador y del viewport.
  const assertLabelsInside = async view => {
    const labels = await page.evaluate(viewName => {
      const explorer = document.querySelector("#muscleExplorer").getBoundingClientRect();
      const panel = document.querySelector(`[data-explorer-view-panel="${viewName}"]`);
      return [...panel.querySelectorAll(".muscle-explorer-zone-label")].map(el => {
        const r = el.getBoundingClientRect();
        return {text: el.textContent.trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom,
          width: r.width, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
          explorerLeft: explorer.left, explorerRight: explorer.right, viewportWidth: innerWidth};
      });
    }, view);
    assert.equal(labels.length, 6, `seis etiquetas en ${view}`);
    for (const label of labels) {
      assert.ok(label.text.length > 0, `etiqueta con texto en ${view}`);
      assert.ok(label.left >= label.explorerLeft - 1 && label.right <= label.explorerRight + 1,
        `etiqueta ${label.text} completa dentro del panel (${view}): ${JSON.stringify(label)}`);
      assert.ok(label.left >= -1 && label.right <= label.viewportWidth + 1,
        `etiqueta ${label.text} completa dentro del viewport (${view}): ${JSON.stringify(label)}`);
      assert.ok(label.scrollWidth <= label.clientWidth + 1,
        `texto ${label.text} sin recorte interno (${view}): ${JSON.stringify(label)}`);
    }
    return labels;
  };
  await assertLabelsInside("frente");

  // Tocar pantorrilla: ficha científica + filtro sincronizado + ejercicios.
  await tapVisible('[data-explorer-view-panel="frente"] [data-explorer-group="pantorrilla"]');
  await page.waitForFunction(() => document.querySelector("#muscleExplorerDetail")?.textContent.includes("Sóleo predominio tipo I"), null, {timeout: 15000});
  const detail = await page.$eval("#muscleExplorerDetail", el => el.textContent);
  assert.match(detail, /Tipo de fibra/);
  assert.match(detail, /no tu porcentaje/);
  assert.match(detail, /series efectivas en 7 días/);
  assert.match(detail, /Dato con evidencia/);
  assert.equal(await page.$eval("#trainingMuscleFilter", el => el.value), "muscle:pantorrilla",
    "la zona sincroniza el desplegable existente");
  assert.equal(await page.$eval('[data-explorer-view-panel="frente"] [data-explorer-group="pantorrilla"]',
    el => el.getAttribute("aria-pressed")), "true", "zona activa marcada, no solo color");

  // Agregar a la sesión reutiliza el flujo existente. Se elige un ejercicio
  // que no esté ya en la sesión generada (si estuviera, el flujo responde
  // «ya está en la sesión» y no agregaría nada nuevo).
  await page.waitForSelector("[data-training-slot][data-exercise-id]", {state: "attached", timeout: 15000});
  const addableId = await page.evaluate(() => {
    const inSession = new Set([...document.querySelectorAll("[data-training-slot][data-exercise-id]")]
      .map(el => el.dataset.exerciseId));
    const candidate = [...document.querySelectorAll("#muscleExplorerDetail [data-explorer-add]")]
      .find(el => !inSession.has(el.dataset.explorerAdd));
    return candidate?.dataset.explorerAdd || null;
  });
  assert.ok(addableId, "hay un ejercicio de pantorrilla agregable que no está en la sesión");
  await tapVisible(`#muscleExplorerDetail [data-explorer-add="${addableId}"]`);
  await page.waitForFunction(() => document.querySelector("#trainingAddExerciseStatus")?.textContent.includes("añadido a la sesión"), null, {timeout: 15000});

  // Vista espalda y chip textual equivalente.
  await tapVisible('[data-explorer-view="espalda"]');
  assert.equal(await page.$eval('[data-explorer-view-panel="espalda"]', el => el.hidden), false);
  assert.equal(await page.$eval('[data-explorer-view-panel="frente"]', el => el.hidden), true);
  await page.waitForFunction(() => { const img = document.querySelector('[data-explorer-view-panel="espalda"] .muscle-explorer-body-image'); return img?.complete && img.naturalWidth > 0; }, null, {timeout: 15000});
  assert.match(await page.$eval('[data-explorer-view-panel="espalda"] .muscle-explorer-body-image', el => el.getAttribute("src")), /muscle-body-back\.svg$/);
  await assertLabelsInside("espalda");
  await tapVisible('.muscle-explorer-chips [data-explorer-group="gluteo"]');
  await page.waitForFunction(() => document.querySelector("#muscleExplorerDetail h5")?.textContent === "Glúteo", null, {timeout: 15000});

  // Articulación: ejercicios sin fingir fibra.
  await tapVisible('[data-explorer-joint="rodilla"]');
  await page.waitForFunction(() => document.querySelector("#muscleExplorerDetail")?.textContent.includes("no tiene tipo de fibra"), null, {timeout: 15000});

  // Barra inferior y FAB siguen sin solaparse.
  const layout = await page.evaluate(() => {
    const bar = document.querySelector(".mobile-bar").getBoundingClientRect();
    const fab = document.querySelector(".quick-action-fab")?.getBoundingClientRect();
    return {
      barLabels: [...document.querySelectorAll(".mobile-bar button")].map(b => b.textContent.trim()),
      fabGap: fab ? bar.top - fab.bottom : null,
      overflowX: document.documentElement.scrollWidth - innerWidth,
    };
  });
  assert.deepEqual(layout.barLabels, ["Hoy", "Comida", "Entrenar", "Salud"]);
  if (layout.fabGap !== null) assert.ok(layout.fabGap >= 8, `FAB no tapa la barra: ${JSON.stringify(layout)}`);
  assert.ok(layout.overflowX <= 1);

  assert.deepEqual(errors, [], `sin errores de página: ${errors.join(" | ")}`);
  console.log("PASS: muscle explorer functional (iPhone viewport, Chromium emulation)");
} finally {
  await browser?.close();
  server.close();
}
