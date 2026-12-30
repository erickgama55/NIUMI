import { chromium } from "playwright";

const url = process.env.NIUMI_PREVIEW_URL || "https://niumi-language-full-preview.erickgm55.workers.dev/";
const pageErrors = [];
const failedResponses = [];
let browser;
let watchdog;
try {
  // A hard ceiling prevents a stalled navigation or browser process from consuming the whole CI job.
  watchdog = setTimeout(() => {
    console.error("MOBILE INTERACTION TEST WATCHDOG: browser test exceeded 120 seconds.");
    process.exit(2);
  }, 120000);
  browser = await chromium.launch({ headless: true, timeout: 15000 });
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true
  });
  page.setDefaultTimeout(10000);
  page.setDefaultNavigationTimeout(15000);
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("console", message => { if (message.type() === "error") pageErrors.push("console: " + message.text()); });
  page.on("requestfailed", request => failedResponses.push({ status: "requestfailed", url: request.url(), error: request.failure()?.errorText }));
  page.on("response", response => { if (response.status() >= 400) failedResponses.push({ status: response.status(), url: response.url() }); });

  console.log("Mobile browser navigation starting:", url);
  const response = await page.goto(url, { waitUntil: "commit", timeout: 15000 });
  console.log("Navigation committed:", JSON.stringify({
    status: response?.status() ?? null,
    contentType: response?.headers()?.["content-type"] ?? null,
    url: page.url()
  }));

  // Do not wait for load/DOMContentLoaded: a late or blocking resource must not hide the DOM diagnostics.
  await page.waitForTimeout(1500);
  const preflight = await page.evaluate(() => ({
    readyState: document.readyState,
    url: location.href,
    htmlLength: document.documentElement?.outerHTML?.length || 0,
    title: document.title,
    bodyText: document.body?.innerText?.slice(0, 500) || "",
    menuExists: !!document.querySelector("#menuToggle"),
    languageExists: !!document.querySelector("#languageToggle"),
    scripts: [...document.scripts].map(script => ({ src: script.src, type: script.type })),
    resources: performance.getEntriesByType("resource").slice(-30).map(entry => entry.name)
  }));
  console.log("Mobile navigation preflight:", JSON.stringify(preflight));
  if (!preflight.menuExists || !preflight.languageExists) {
    throw new Error("Required controls missing from rendered page; see preflight diagnostics.");
  }

  const state = await page.evaluate(() => {
    const b = document.querySelector("#menuToggle");
    const r = b.getBoundingClientRect();
    const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return {
      menuRect: { x: r.x, y: r.y, width: r.width, height: r.height },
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
