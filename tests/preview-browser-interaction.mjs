import { chromium } from "playwright";

const url = process.env.NIUMI_PREVIEW_URL || "https://niumi-language-full-preview.erickgm55.workers.dev/";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const pageErrors = [];
const failedResponses = [];
page.on("pageerror", error => pageErrors.push(error.message));
page.on("console", message => { if (message.type() === "error") pageErrors.push("console: " + message.text()); });
page.on("requestfailed", request => failedResponses.push({ status: "requestfailed", url: request.url(), error: request.failure()?.errorText }));
page.on("response", response => { if (response.status() >= 400) failedResponses.push({ status: response.status(), url: response.url() }); });
try {
  await page.goto(url, { waitUntil: "commit", timeout: 60000 });
  await page.waitForLoadState("domcontentloaded", { timeout: 10000 }).catch(() => console.warn("DOMContentLoaded did not fire; continuing to test interactive controls."));
  await page.waitForTimeout(3000);
  const preflight = await page.evaluate(() => ({
    readyState: document.readyState,
    url: location.href,
    htmlLength: document.documentElement?.outerHTML?.length || 0,
    title: document.title,
    bodyText: document.body?.innerText?.slice(0, 500) || "",
    menuExists: !!document.querySelector("#menuToggle"),
    languageExists: !!document.querySelector("#languageToggle"),
    scripts: [...document.scripts].map(script => ({src:script.src,type:script.type,ready:script.readyState||null})),
    resources: performance.getEntriesByType("resource").slice(-30).map(entry => entry.name)
  })).catch(error => ({ evaluationError: error.message }));
  console.log("Mobile navigation preflight:", JSON.stringify(preflight));
  await page.waitForSelector("#menuToggle", { state: "attached", timeout: 10000 });
  await page.waitForSelector("#languageToggle", { state: "attached", timeout: 10000 });
  await page.waitForTimeout(5000);
  const state = await page.evaluate(() => ({
    readyState: document.readyState,
    appBound: !!window.__NIUMI_APP_BOUND__,
    menuExists: !!document.querySelector("#menuToggle"),
    languageExists: !!document.querySelector("#languageToggle"),
    menuRect: (() => { const r = document.querySelector("#menuToggle")?.getBoundingClientRect(); return r ? { x:r.x,y:r.y,width:r.width,height:r.height } : null; })(),
    menuHit: (() => { const b=document.querySelector("#menuToggle"); if(!b)return null; const r=b.getBoundingClientRect(); const e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2); return e ? {tag:e.tagName,id:e.id,className:String(e.className)} : null; })(),
    overlays: [...document.querySelectorAll(".sidebar-backdrop,.quick-action-backdrop,.account-overlay,.vault-privacy-shield,.family-gate")].map(e=>({id:e.id,className:e.className,hidden:e.hidden,display:getComputedStyle(e).display,pointerEvents:getComputedStyle(e).pointerEvents,zIndex:getComputedStyle(e).zIndex}))
  }));
  console.log("Initial mobile state:", JSON.stringify(state));
  if (!state.menuExists || !state.languageExists) throw new Error("Required controls missing from rendered page.");
  await page.locator("#menuToggle").tap();
  await page.waitForFunction(() => document.querySelector("#sidebar")?.classList.contains("open"), { timeout: 3000 });
  console.log("PASS: menu receives touch and opens drawer.");
  await page.locator("#sidebarBackdrop").tap({ force: true });
  await page.waitForFunction(() => !document.querySelector("#sidebar")?.classList.contains("open"), { timeout: 3000 });
  const before = await page.locator("html").getAttribute("lang");
  await page.locator("#languageToggle").tap();
  await page.waitForFunction(old => document.documentElement.lang !== old, before, { timeout: 3000 });
  console.log("PASS: language control receives touch and changes language.");
  if (pageErrors.length) throw new Error("Browser JavaScript errors: " + pageErrors.join(" | "));
  if (failedResponses.length) throw new Error("Failed HTTP resources: " + JSON.stringify(failedResponses));
  console.log("PASS: mobile browser interaction smoke test completed.");
} catch (error) {
  console.error("MOBILE INTERACTION TEST FAILED:", error.message);
  console.error("Page errors:", JSON.stringify(pageErrors));
  console.error("Failed responses:", JSON.stringify(failedResponses));
  throw error;
} finally {
  await browser.close();
}
