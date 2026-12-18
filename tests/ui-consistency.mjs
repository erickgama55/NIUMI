import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const polish = fs.readFileSync(path.join(root, 'ui-polish.mjs'), 'utf8');
const polishCss = fs.readFileSync(path.join(root, 'ui-polish.css'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

const symbols = new Set([...html.matchAll(/<symbol id="i-([a-z0-9-]+)"/g)].map(match => match[1]));
const uses = [...html.matchAll(/<use href="#i-([a-z0-9-]+)"\s*\/>/g)].map(match => match[1]);
assert.ok(symbols.size >= 25, 'The shared icon sprite must define the complete icon family');
for (const icon of uses) assert.ok(symbols.has(icon), `Missing SVG symbol: ${icon}`);

const navItems = [...html.matchAll(/<button class="nav-item[^"]*" data-page="([^"]+)">([\s\S]*?)<\/button>/g)];
assert.ok(navItems.length >= 25, 'Sidebar navigation should retain its complete set of destinations');
for (const [, page, markup] of navItems) {
  assert.match(markup, /<svg class="nav-icon"/, `Sidebar item ${page} must use the shared SVG icon family`);
  assert.doesNotMatch(markup, /<use href="#i-grid"/, `Sidebar item ${page} should not use the generic grid icon`);
  assert.doesNotMatch(markup, /[\u{1F300}-\u{1FAFF}]/u, `Sidebar item ${page} must not contain emoji icons`);
}
assert.equal((html.match(/class="nav-icon"/g) || []).length, navItems.length, 'Each sidebar item must have exactly one SVG icon');
assert.equal((html.match(/class="mobile-icon"/g) || []).length, 5, 'Mobile navigation must use five consistent SVG icons');
assert.equal((html.match(/class="stat-icon"/g) || []).length, 4, 'Dashboard metric icons must use the shared icon family');
assert.equal((html.match(/class="quick-svg"/g) || []).length, 6, 'Quick actions must use consistent SVG icons');

assert.match(css, /\.nav-item \.nav-icon\{[^}]*width:19px[^}]*height:19px/s, 'Sidebar SVG icons must share dimensions');
assert.match(css, /@media\(max-width:700px\)/, 'Mobile layout rules must remain present');
assert.match(css, /prefers-reduced-motion:reduce/, 'Reduced-motion accessibility must remain supported');
assert.match(sw, /niumi-shell-v3\.3\.\d+-integral/, 'Service-worker cache must be versioned for this UI release');
assert.match(sw, /"\/styles\.css"/, 'Service worker must cache the updated stylesheet');
assert.match(html, /Versión 3.3 · evolución integral/, 'Sidebar version label must match the UI release');
assert.match(app, /function smartMealPlannerPanel\(\)/, 'Smart meal suggestions must appear in Recipes');
assert.match(app, /rankMealOptions/, 'Meal suggestions must use the macro-aware ranking engine');
assert.match(app, /mealWeeklyBudget/, 'Meal planning must persist the weekly food budget');
assert.match(app, /data-smart-eat/, 'Meal cards must allow explicit meal registration');
assert.match(sw, /"\/smart-meals\.mjs"/, 'Service worker must cache the smart meal catalog');
assert.match(css, /\.smart-meal-card/, 'Smart meal cards must have responsive styles');
assert.match(app, /let dashboardRefreshSequence=0;[\s\S]*?const refreshId=\+\+dashboardRefreshSequence,profileId=activeProfileId,now=new Date\(\)/, 'Dashboard refreshes must capture request order, profile and a consistent timestamp');
assert.match(app, /if\(refreshId!==dashboardRefreshSequence\|\|profileId!==activeProfileId\)return/, 'Outdated dashboard refreshes must not render over newer profile data');
assert.match(app, /Promise\.all\(\[[\s\S]*?getPref\("smartMealCostOverrides"\)/, 'Dashboard preferences must be loaded before rendering to avoid asynchronous stale writes');
assert.match(app, /function initQuickActions\(\)/, 'Universal quick registration must initialize');
assert.match(app, /await initQuickActions\(\)/, 'Quick registration must be initialized during app startup');
assert.match(app, /quickActionRecent/, 'Quick registration must expose recent records for reuse');
assert.match(app, /quickFavorites/, 'Quick registration favorites must be saved per active profile');
assert.match(app, /data-quick-repeat/, 'Recent records must be reusable from quick registration');
assert.match(css, /\.quick-action-fab/, 'Quick registration button must be styled');
assert.match(css, /\.quick-action-sheet/, 'Quick registration sheet must be styled responsively');

// Mobile navigation and quick-entry regression coverage.
assert.match(html, /id="sidebarBackdrop"/, 'Mobile navigation must provide an outside-tap backdrop');
assert.match(app, /document\.createElement\("button"\).*document\.body\.append\(backdrop\)/, "Opening the mobile sidebar must create a fresh backdrop node");
assert.match(app, /if\(!open\)backdrop\?\.remove\(\)/, "Closing the mobile sidebar must remove the backdrop node from the DOM");
assert.ok(app.includes('sidebar.style.setProperty("transform",open?"translateX(0)":"translateX(-105%)","important")'), "Mobile drawer must receive an explicit transform when opened or closed");
assert.ok(app.includes('sidebar.toggleAttribute("hidden",!open);sidebar.style.setProperty("display",open?"flex":"none","important")'), "Closed mobile sidebar must be removed from rendering, not merely translated offscreen");
assert.ok(app.includes("const wasOpen=sidebar.classList.contains(\"open\");const drawerMode=mobile||wasOpen||open"), "Closing an already-open drawer must not depend only on Safari media-query detection");
assert.ok(css.includes(".sidebar[hidden]{display:none!important;visibility:hidden!important;pointer-events:none!important}"), "Hidden sidebar must be forcibly absent and non-interactive");
assert.ok(app.includes('const path=typeof e.composedPath==="function"?e.composedPath():[];const nav=path.find(node=>node instanceof Element&&node.matches("#sidebar [data-page]"))'), "Sidebar navigation must resolve tapped SVG and nested elements through the composed event path");
assert.match(css, /\.sidebar-backdrop\[hidden\]\{display:none!important\}/, "A closed sidebar backdrop must never remain rendered");
assert.match(css, /backdrop-filter:none;-webkit-backdrop-filter:none/, "Mobile sidebar backdrop must avoid the iOS WebKit stale blur compositing bug");
assert.match(html, /aria-expanded="false"/, 'Mobile navigation controls must expose their closed state');
assert.ok(app.includes('function setSidebarOpen(open)'), 'Sidebar state must be managed through one consistent function');
assert.match(app, /if\(!open&&drawerMode\)\$\("#menuToggle"\)\?\.focus\(\{preventScroll:true\}\)/, 'Closing the mobile sidebar must restore focus to its menu button when drawer mode is active');
assert.match(app, /e\.key\s*===?\s*["']Escape["']/, 'Dialogs and mobile navigation must support Escape dismissal');
assert.match(app, /getClientRects\(\)\.length/, 'Quick-entry focus containment must ignore hidden controls');
assert.match(app, /if\(!items\.includes\(active\)\)/, 'Focus must return inside the quick-entry dialog when it starts outside');
assert.match(app, /active===first[\s\S]*active===last/, 'Quick-entry focus must wrap in both Tab directions');
assert.match(css, /\.quick-action-sheet \.field input,[\s\S]*font-size:16px/, 'Mobile quick-entry controls must prevent iOS automatic zoom');
assert.match(css, /scroll-padding-block:20px[\s\S]*scroll-margin-block:18px/, 'Mobile form fields must remain reachable while scrolling');
assert.match(css, /min-height:104px/, 'Mobile textareas must provide a usable typing area');

assert.match(app, /const quickActionRequiredFields=\{nutricion:\["food"\],hidratacion:\["amount"\],ejercicio:\["activity"\],sueno:\["hours"\],habitos:\["habit"\],progreso:\["measure","value"\],suplementos:\["product"\],medicamentos:\["medicine"\]\}/, 'Each quick-entry category must define its essential required fields');
assert.match(app, /control\.required=true;control\.setAttribute\("aria-required","true"\)/, 'Essential quick-entry fields must be enforced and announced accessibly');

const quickKinds = ['nutricion', 'hidratacion', 'ejercicio', 'sueno', 'habitos', 'progreso', 'suplementos', 'medicamentos'];
for (const kind of quickKinds) {
  assert.ok(app.includes('["' + kind + '"'), 'Quick registration must expose the ' + kind + ' shortcut');
  assert.ok(app.includes('\n' + kind + ':{icon:'), 'Quick registration must have a form configuration for ' + kind);
}
assert.match(app, /form\.addEventListener\(["']submit["'][\s\S]*?validateForm\(form\)[\s\S]*?saveRecord\(/, 'Quick-entry submission must preserve validation and the existing save pipeline');
assert.match(app, /const drafts=new Map\(\)/, 'Quick-entry forms must retain separate unsaved drafts by category');
assert.match(app, /const captureDraft=\(\)=>\{if\(currentKind&& !wrap\.hidden\)drafts\.set\(currentKind,Object\.fromEntries\(new FormData\(form\)\.entries\(\)\)\)\}/, 'Leaving a quick-entry form must preserve its entered values');
assert.match(app, /const restored=record\?\.data\|\|drafts\.get\(kind\)/, 'Reopening a quick-entry category must restore its draft unless repeating a saved record');
assert.match(app, /close\(\);drafts\.delete\(kind\);toast\("Registro guardado\."/,'A successfully saved quick-entry form must clear only its own draft after closing');
console.log('PASS: NIÚMI navigation, dashboard, shortcuts, mobile icons, responsive styles, focus containment and quick-entry forms are consistent.');

// The drawer has exactly one owner: app.js. ui-polish must not create a competing backdrop,
// mutate drawer state, or install a second set of navigation/keyboard listeners.
assert.doesNotMatch(polish, /getElementById\(["']sidebar["']\)|drawer-backdrop|drawerOpen\(|syncDrawer\(|closeDrawer\(|MutationObserver\(syncDrawer/, 'UI polish must not own or observe sidebar state');
assert.doesNotMatch(polishCss, /drawer-backdrop|drawer-open/, 'UI polish CSS must not define a second drawer backdrop or scroll-lock state');
assert.match(app, /function setSidebarOpen\(open\)/, 'app.js must remain the single owner of drawer open/close state');
assert.ok(app.includes('function navigate(key){') && app.includes('setSidebarOpen(false)'), 'Navigating to a section must close the drawer through the single owner');
