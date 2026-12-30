import { chromium } from "playwright";

const url = process.env.NIUMI_PREVIEW_URL || "https://niumi-language-full-preview.erickgm55.workers.dev/";
const pageErrors = [];
const failedResponses = [];
let browser;
let watchdog;
try {
  watchdog = setTimeout(() => {
    console.error("MOBILE INTERACTION TEST WATCHDOG: browser test exceeded 90 seconds.");
    process.exit(2);
  }, 90000);

  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  const htmlResponse = await response.text();
  console.log("Preview document fetched:", JSON.stringify({
    status: response.status,
    contentType: response.headers.get("content-type"),
    bytes: Buffer.byteLength(htmlResponse),
    hasMenuMarkup: htmlResponse.includes('id="menuToggle"'),
    hasContentRoot: htmlResponse.includes('id="content"')
  }));
  if (!response.ok) throw new Error("Preview returned HTTP " + response.status);
  if (!htmlResponse.includes('id="menuToggle"')) throw new Error("Fetched HTML is missing #menuToggle markup.");

  browser = await chromium.launch({ headless: true, timeout: 12000 });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block"
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.setDefaultNavigationTimeout(12000);
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("console", message => { if (message.type() === "error") pageErrors.push("console: " + message.text()); });
  page.on("requestfailed", request => failedResponses.push({ status: "requestfailed", url: request.url(), error: request.failure()?.errorText }));
  page.on("response", item => { if (item.status() >= 400) failedResponses.push({ status: item.status(), url: item.url() }); });

  await page.route("**/*", async route => {
    const request = route.request();
    if (request.isNavigationRequest() && new URL(request.url()).origin === new URL(url).origin) {
      console.log("Fulfil preview navigation:", request.url());
      await route.fulfill({
        status: response.status,
        headers: { "content-type": response.headers.get("content-type") || "text/html; charset=utf-8" },
        body: htmlResponse
      });
      console.log("Preview navigation fulfilled.");
      return;
    }
    await route.continue();
  });

  console.log("Loading fetched HTML at the real preview origin in mobile Chromium.");
  await page.goto(url, { waitUntil: "commit", timeout: 12000 });
  console.log("Navigation commit completed:", page.url());
  await page.waitForSelector("#menuToggle", { state: "attached", timeout: 8000 });
  await page.waitForTimeout(2500);
  const modulePreflight = await page.evaluate(() => ({
    readyState: document.readyState,
    topActionsExists: !!document.querySelector(".top-actions"),
    topActionsChildren: [...(document.querySelector(".top-actions")?.children || [])].map(node => ({
      tag: node.tagName, id: node.id, className: String(node.className), text: node.textContent?.trim().slice(0, 60)
    })),
    languageExists: !!document.querySelector("#languageToggle"),
    scripts: [...document.scripts].map(script => ({ src: script.src, type: script.type })),
    moduleResources: performance.getEntriesByType("resource")
      .filter(entry => /\.(mjs|js)(?:\?|$)/.test(entry.name))
      .map(entry => ({ name: entry.name, duration: Math.round(entry.duration), transferSize: entry.transferSize }))
  }));
  console.log("Module initialization preflight:", JSON.stringify(modulePreflight));
  await page.waitForSelector("#languageToggle", { state: "attached", timeout: 8000 });

  const state = await page.evaluate(() => {
    const b = document.querySelector("#menuToggle");
    const r = b.getBoundingClientRect();
    const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return {
      readyState: document.readyState,
      htmlLength: document.documentElement.outerHTML.length,
      menuExists: !!b,
      languageExists: !!document.querySelector("#languageToggle"),
      menuHit: e ? { tag: e.tagName, id: e.id, className: String(e.className) } : null,
      overlays: [...document.querySelectorAll(".sidebar-backdrop,.quick-action-backdrop,.account-overlay,.vault-privacy-shield,.family-gate")]
        .map(node => ({
          id: node.id, className: node.className, hidden: node.hidden,
          display: getComputedStyle(node).display,
          pointerEvents: getComputedStyle(node).pointerEvents,
          zIndex: getComputedStyle(node).zIndex
        }))
    };
  });
  console.log("Initial mobile state:", JSON.stringify(state));

  await page.locator("#menuToggle").tap();
  await page.waitForFunction(() => document.querySelector("#sidebar")?.classList.contains("open"), null, { timeout: 5000 });
  console.log("PASS: menu receives touch and opens drawer.");
  await page.locator("#sidebarBackdrop").tap({ force: true });
  await page.waitForFunction(() => !document.querySelector("#sidebar")?.classList.contains("open"), null, { timeout: 5000 });
  const before = await page.locator("html").getAttribute("lang");
  await page.locator("#languageToggle").tap();
  await page.waitForFunction(old => document.documentElement.lang !== old, before, { timeout: 5000 });
  console.log("PASS: language control receives touch and changes language.");

  if (pageErrors.length) throw new Error("Browser JavaScript errors: " + pageErrors.join(" | "));
  if (failedResponses.length) throw new Error("Failed HTTP resources: " + JSON.stringify(failedResponses));
  console.log("PASS: mobile browser interaction smoke test completed.");
} catch (error) {
  console.error("MOBILE INTERACTION TEST FAILED:", error?.stack || error);
  console.error("Page errors:", JSON.stringify(pageErrors));
  console.error("Failed responses:", JSON.stringify(failedResponses));
  process.exitCode = 1;
} finally {
  if (watchdog) clearTimeout(watchdog);
  if (browser) await browser.close().catch(error => console.error("Browser close warning:", error.message));
}
