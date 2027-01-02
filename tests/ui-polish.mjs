import fs from "node:fs";
import assert from "node:assert/strict";
const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
const css=fs.readFileSync(new URL("../ui-polish.css",import.meta.url),"utf8");
const js=fs.readFileSync(new URL("../ui-polish.mjs",import.meta.url),"utf8");
const sw=fs.readFileSync(new URL("../sw.js",import.meta.url),"utf8");
const logo=fs.readFileSync(new URL("../assets/niumi-icon.svg",import.meta.url),"utf8");
assert.ok(html.includes('/ui-polish.css'));
assert.ok(html.includes('/ui-polish.mjs'));
assert.match(html, /<img src="\/assets\/niumi-icon\.svg(?:\?v=[^"]+)?"/, "The brand image must use the canonical NIÚMI SVG, including its cache-busting version");
assert.ok(css.includes(':root[data-theme="dark"]'));
assert.ok(!css.includes(".drawer-backdrop") && !css.includes("body.drawer-open"),"UI polish must not define a second drawer backdrop or scroll lock.");
assert.ok(css.includes('prefers-reduced-motion:reduce'));
assert.ok(css.includes('@keyframes niumiPageIn'));
assert.ok(js.includes('localStorage.getItem(themeKey)'));
assert.ok(js.includes('localStorage.setItem(themeKey,next)'));
assert.ok(!/sidebar|drawer|syncDrawer|closeDrawer/i.test(js),"UI polish must not own sidebar state or install duplicate drawer listeners.");
const app=fs.readFileSync(new URL("../app.js",import.meta.url),"utf8");
assert.ok(app.includes("function setSidebarOpen(open)"),"app.js must be the single owner of drawer state.");
assert.ok(app.includes("function handleSidebarKeydown(event)")&&app.includes('event.key==="Escape"')&&app.includes("setSidebarOpen(false)"),"The single drawer controller must retain Escape dismissal.");

assert.ok(sw.includes('"/ui-polish.css","/ui-polish.mjs"'));
assert.ok(logo.includes('linearGradient') && logo.includes('NIÚMI'));
console.log("NIÚMI UI polish: theme persistence, single drawer ownership, reduced-motion transitions, offline assets and logo: PASS");


assert.ok(app.includes("sidebarOpener=active?.matches?.(\"#menuToggle\")?active:$(\"#menuToggle\")")&&app.includes("if(target?.isConnected&&!target.disabled)target.focus({preventScroll:true})"),"Closing the drawer must return focus to its remaining trigger.");
assert.ok(css.includes("@media(max-width:700px)"),"Mobile styling must remain responsive.");
