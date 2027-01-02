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
  await page.waitForFunction(() => document.body.classList.contains("sidebar-collapsed"), null, {timeout: 15000});

  const tapVisible = async selector => {
    await page.$eval(selector, el => el.scrollIntoView({block: "center"}));
    await page.waitForTimeout(350);
    await page.tap(selector);
  };
  const bar = await page.$$eval(".mobile-bar button", bs => bs.map(b => b.textContent.trim()));
  assert.deepEqual(bar, ["Hoy", "Comida", "Entrenar", "Salud"], "bottom bar keeps four destinations, no Más");
  assert.equal(await page.$eval(".mobile-bar", el => getComputedStyle(el).display), "flex");

  // 1. Folded: tap section icon/header expands sidebar and opens that section.
  await tapVisible('[data-hub="entrenar"] > summary');
  await page.waitForFunction(() => !document.body.classList.contains("sidebar-collapsed"));
  assert.equal(await page.$eval('[data-hub="entrenar"]', el => el.open), true, "Entrenar opens");
  assert.equal(await page.$eval('[data-hub="salud"]', el => el.open), false);

  // 2. Tap another header: switch section without folding.
  await tapVisible('[data-hub="salud"] > summary');
  assert.equal(await page.evaluate(() => document.body.classList.contains("sidebar-collapsed")), false, "header tap must not fold");
  assert.equal(await page.$eval('[data-hub="salud"]', el => el.open), true, "Salud opens");
  assert.equal(await page.$eval('[data-hub="entrenar"]', el => el.open), false, "Entrenar closes (accordion)");
  assert.equal(await page.evaluate(() => {
    const fab = document.querySelector(".quick-action-fab");
    return !fab || getComputedStyle(fab).display === "none";
  }), true, "FAB stays hidden while the sidebar drawer is open");

  // 3. Tap inner option: navigate, then fold; active section preserved.
  await tapVisible('[data-hub="salud"] [data-page="hidratacion"]');
  await page.waitForFunction(() => document.querySelector("#pageTitle")?.textContent === "Hidratación");
  await page.waitForFunction(() => document.body.classList.contains("sidebar-collapsed"));
  assert.equal(await page.$eval('[data-hub="salud"]', el => el.classList.contains("has-active")), true, "active hub preserved");
  assert.deepEqual(await page.$$eval('.mobile-bar [aria-current="page"]', bs => bs.map(b => b.textContent.trim())), ["Salud"]);

  // Bottom bar still works and stays visible without horizontal overflow.
  await page.tap('.mobile-bar button[data-page="nutricion"]');
  await page.waitForFunction(() => document.querySelector("#pageTitle")?.textContent !== "Hidratación");
  const layout = await page.evaluate(() => {
    const r = document.querySelector(".mobile-bar").getBoundingClientRect();
    return {overflowX: document.documentElement.scrollWidth - innerWidth, barBottom: r.bottom, innerHeight, labels: [...document.querySelectorAll(".mobile-bar button span")].map(s => s.scrollWidth <= s.clientWidth + 1)};
  });
  assert.ok(layout.overflowX <= 1, `no horizontal overflow: ${layout.overflowX}`);
  assert.ok(Math.abs(layout.barBottom - layout.innerHeight) <= 1, "bottom bar anchored to viewport bottom");
  assert.ok(layout.labels.every(Boolean), "bottom labels not clipped");

  // Floating register must clear the whole bottom bar, especially Salud,
  // and must not intercept the tap on that destination.
  await page.waitForSelector(".quick-action-fab", {state: "visible", timeout: 15000});
  const fabLayout = await page.evaluate(() => {
    const fab = document.querySelector(".quick-action-fab").getBoundingClientRect();
    const bar = document.querySelector(".mobile-bar").getBoundingClientRect();
    const salud = document.querySelector('.mobile-bar button[data-page="hidratacion"]');
    const saludRect = salud.getBoundingClientRect();
    const hit = document.elementFromPoint(saludRect.left + saludRect.width / 2, saludRect.top + saludRect.height / 2);
    const overlaps = !(fab.bottom <= bar.top || fab.top >= bar.bottom || fab.right <= bar.left || fab.left >= bar.right);
    return {
      fab: {top: fab.top, bottom: fab.bottom, left: fab.left, right: fab.right},
      bar: {top: bar.top, bottom: bar.bottom},
      salud: {top: saludRect.top, bottom: saludRect.bottom, left: saludRect.left, right: saludRect.right},
      gap: bar.top - fab.bottom,
      overlaps,
      hitIsSalud: hit === salud || salud.contains(hit),
      contentPaddingBottom: parseFloat(getComputedStyle(document.querySelector(".content")).paddingBottom)
    };
  });
  assert.equal(fabLayout.overlaps, false, `FAB must not overlap bottom bar: ${JSON.stringify(fabLayout)}`);
  assert.ok(fabLayout.gap >= 8, `FAB must keep a safe gap above bottom bar: ${JSON.stringify(fabLayout)}`);
  assert.equal(fabLayout.hitIsSalud, true, `Salud center must be tappable, not covered by FAB: ${JSON.stringify(fabLayout)}`);
  assert.ok(fabLayout.contentPaddingBottom >= 140, `final content needs clearance for bar + FAB: ${JSON.stringify(fabLayout)}`);
  await page.tap('.mobile-bar button[data-page="hidratacion"]');
  await page.waitForFunction(() => document.querySelector("#pageTitle")?.textContent === "Hidratación");
  assert.deepEqual(await page.$$eval('.mobile-bar [aria-current="page"]', bs => bs.map(b => b.textContent.trim())), ["Salud"]);

  // Menu button accessibility contract.
  const toggle = await page.$eval("#menuToggle", el => ({label: el.getAttribute("aria-label"), controls: el.getAttribute("aria-controls"), expanded: el.getAttribute("aria-expanded")}));
  assert.equal(toggle.controls, "sidebar");
  assert.ok(toggle.label && toggle.expanded !== null);

  assert.deepEqual(errors, [], `no page errors: ${errors.join(" | ")}`);
  console.log("PASS: mobile menu navigation functional (iPhone viewport, Chromium emulation)");
} finally {
  await browser?.close();
  server.close();
}
