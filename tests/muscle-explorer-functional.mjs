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

  // Zonas frente: targets >=44px y sin desbordamiento horizontal.
  const geometry = await page.evaluate(() => {
    const zones = [...document.querySelectorAll('[data-explorer-view-panel="frente"] .muscle-explorer-zone')]
      .map(el => { const r = el.getBoundingClientRect(); return {label: el.getAttribute("aria-label"), width: r.width, height: r.height}; });
    return {zones, overflowX: document.documentElement.scrollWidth - innerWidth};
  });
  assert.equal(geometry.zones.length, 6, "seis zonas de frente");
  for (const zone of geometry.zones) {
    assert.ok(zone.width >= 44 && zone.height >= 44, `${zone.label} target >=44px: ${JSON.stringify(zone)}`);
  }
  assert.ok(geometry.overflowX <= 1, `sin desbordamiento horizontal: ${geometry.overflowX}`);

  assert.deepEqual(errors, [], `sin errores de página: ${errors.join(" | ")}`);
  console.log("PASS: muscle explorer functional stage0 (diagnostic)");
} finally {
  await browser?.close();
  server.close();
}
