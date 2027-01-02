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

const navItems = [...html.matchAll(/<button class="nav-item[^"]*" data-page="([^"]+)"[^>]*>([\s\S]*?)<\/button>/g)];
assert.ok(navItems.length >= 25, 'Sidebar navigation should retain its complete set of destinations');
for (const [, page, markup] of navItems) {
  assert.match(markup, /<svg class="nav-icon"/, `Sidebar item ${page} must use the shared SVG icon family`);
  assert.doesNotMatch(markup, /<use href="#i-grid"/, `Sidebar item ${page} should not use the generic grid icon`);
  assert.doesNotMatch(markup, /[\u{1F300}-\u{1FAFF}]/u, `Sidebar item ${page} must not contain emoji icons`);
}
assert.equal((html.match(/class="nav-icon"/g) || []).length, navItems.length + 5, 'Each sidebar item and hub summary must have exactly one SVG icon, including the two training subgroups');
const mobileNavStart = html.indexOf('<nav class="mobile-bar" aria-label="Navegación móvil">');
const mobileNavEnd = html.indexOf("</nav>", mobileNavStart);
const mobileNav = mobileNavStart >= 0 && mobileNavEnd >= 0 ? html.slice(mobileNavStart, mobileNavEnd + 6) : "";
assert.ok(mobileNav, "The four-destination bottom navigation must remain available");
for (const destination of ['data-page="inicio"', 'data-page="nutricion"', 'data-page="ejercicio"', 'data-page="hidratacion"']) {
  assert.ok(mobileNav.includes(destination), `The bottom navigation must retain ${destination}`);
}
assert.doesNotMatch(mobileNav, /id="mobileMenu"|>Más<|Abrir más opciones/, "Only the Más button is removed from the bottom navigation");
assert.match(html, /id="menuToggle"[^>]*aria-controls="sidebar"[^>]*aria-expanded="false"/, 'The top menu trigger must remain the single mobile drawer opener');
assert.equal((html.match(/class="stat-icon"/g) || []).length, 0, 'Inicio podado ya no duplica tarjetas de métricas');
assert.equal((html.match(/class="quick-svg"/g) || []).length, 0, 'Inicio must not duplicate the universal floating registration action');
assert.match(html, /data-home-block="bienestar-emocional"[\s\S]*?id="trainingReadinessForm"/, 'Inicio must show the daily training-readiness check-in connected to emotional wellbeing');
assert.doesNotMatch(html, /data-home-block="habitos-hoy"|id="oneTapToday"/, 'The retired habits quick-entry block must not remain on Inicio');
assert.match(app, /function renderTrainingReadiness\(records,profileId,today\)/, 'Daily training-readiness check-in must be rendered from the active profile records');
assert.match(app, /trainingReadinessDate/, 'Training readiness must be stored with its date');
assert.doesNotMatch(html, /data-page="agenda"|data-page="objetivos"/, 'Agenda and Objectives are not standalone family navigation destinations');

assert.match(css, /\.nav-item \.nav-icon\{[^}]*width:19px[^}]*height:19px/s, 'Sidebar SVG icons must share dimensions');
assert.match(css, /@media\(max-width:700px\)/, 'Mobile layout rules must remain present');
assert.match(css, /prefers-reduced-motion:reduce/, 'Reduced-motion accessibility must remain supported');
assert.match(sw, /niumi-shell-v3\.3\.\d+-(?:integral|neon)(?:-[a-z0-9-]+)?/, "Service-worker cache must be versioned for this UI release");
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
assert.match(css, /\.menu-toggle\{display:block\}/, 'The top menu trigger must remain visible on mobile');
assert.match(css, /\.quick-action-close\{[^}]*width:44px;height:44px/, 'Quick-entry close control must meet the 44px touch target');
assert.match(css, /\.quick-action-back\{[^}]*min-height:44px/, 'Quick-entry back control must meet the 44px touch target');
assert.match(css, /\.quick-action-favorite-chip\{[^}]*min-height:44px/, 'Quick-entry favorite controls must meet the 44px touch target');
assert.match(css, /\.quick-action-recent-item\{[^}]*min-height:48px/, 'Quick-entry recent-record controls must meet the 48px touch target');
assert.match(app, /<h2 id="quickActionTitle" tabindex="-1">/, 'The quick-entry dialog heading must be programmatically focusable');
assert.match(app, /const showHome=async\(returnFocus=false\)=>\{[\s\S]*?if\(returnFocus\)\$\("#quickActionTitle"\)\.focus\(\{preventScroll:true\}\)/, 'Returning to quick-entry categories must move focus out of the hidden form');
assert.match(app, /\$\("#quickActionBack"\)\.addEventListener\("click",\(\)=>showHome\(true\)\)/, 'The back control must restore focus to the visible category heading');

// Recipe builder is refreshed after saving records; its controls must not accumulate listeners.
assert.match(app, /const bindOnce=\(element,event,handler\)=>\{if\(!element\)return;const key=\`recipe\$\{event\}Bound\`;if\(element\.dataset\[key\]==="1"\)return;element\.dataset\[key\]="1";element\.addEventListener\(event,handler\)\}/, 'Recipe builder must guard repeated event bindings on persistent controls');
assert.equal((app.match(/bindOnce\(\$\("#recipeSave"\),"click",/g)||[]).length, 1, 'Recipe save must use the guarded binding helper');
assert.equal((app.match(/bindOnce\(\$\("#recipeAddIngredient"\),"click",/g)||[]).length, 1, 'Recipe ingredient action must use the guarded binding helper');
assert.match(app, /let weeklyShoppingSyncInProgress=false;[\s\S]*?if\(weeklyShoppingSyncInProgress\|\|!isCurrentProfile\(\)\)return;[\s\S]*?finally\{weeklyShoppingSyncInProgress=false;\}/, 'Weekly shopping synchronization must reject overlapping submissions and always release its lock');
assert.match(app, /let recipeShoppingSyncInProgress=false;[\s\S]*?if\(recipeShoppingSyncInProgress\|\|!isCurrentProfile\(\)\)return;[\s\S]*?button\.disabled=true;[\s\S]*?finally\{recipeShoppingSyncInProgress=false;if\(button\)button\.disabled=false;\}/, 'Recipe-to-shopping synchronization must disable duplicate submissions and restore the control after completion');
assert.match(app, /recipeDraft\.push\(\{name:r\.data\.food\|\|"Alimento"[\s\S]*?cost:scaled\.cost\}\);draw\(\)\}\);/, 'Adding a recipe ingredient must immediately redraw the ingredient list and nutrition totals');

// Dynamic page controls must bind once per rendered page, not again after saving records.
assert.equal(app.includes('loadProgressTrend'), false, 'Progress must not call the nonexistent loadProgressTrend');
assert.equal((app.match(/\$\("#showExerciseTrend"\)\?\.addEventListener\("click",loadExerciseTrend\)/g)||[]).length, 0, 'Exercise trend button must not register a second direct listener');
assert.match(app, /const trendButton=\$\("#showExerciseTrend"\);[\s\S]*?trendButton\.addEventListener\("click",loadExerciseTrend\)/, 'Exercise trend button must bind through its guarded page initializer');

// Mobile navigation and quick-entry regression coverage.
assert.match(html, /id="sidebarBackdrop"[^>]*hidden/, 'Mobile navigation must provide one initially hidden, persistent backdrop node');
assert.equal((html.match(/id="sidebarBackdrop"/g)||[]).length,1,'The document must contain exactly one sidebar backdrop');
assert.match(app,/function setSidebarOpen\(open\)\{[\s\S]*?const keepCompactRail=mobile&&document\.body\.classList\.contains\("sidebar-collapsed"\);[\s\S]*?sidebar\.hidden=!open&&!keepCompactRail;[\s\S]*?if\(backdrop\)backdrop\.hidden=!open;/,"The drawer must retain the compact rail when closed while toggling its backdrop");
assert.doesNotMatch(app,/document\.createElement\("button"\).*sidebar-backdrop|backdrop\?\.remove\(\)/,'The drawer must not dynamically replace or remove its backdrop node');
assert.doesNotMatch(app,/sidebar\.style\.setProperty\("(?:display|visibility|pointer-events|transform)"/,'Drawer visibility must not depend on competing inline style overrides');
assert.match(css,/\.sidebar\[hidden\]\{display:none!important\}/,'A closed sidebar must be absent from layout');
assert.match(css,/\.sidebar\[hidden\]\{[^}]*visibility:hidden!important;pointer-events:none!important\}/,'A closed sidebar must be hidden and non-interactive');
assert.match(css,/\.sidebar-backdrop\[hidden\][^}]*display:none!important/,'A closed backdrop must be absent from rendering');
assert.match(css,/\.sidebar\.open\{animation:niumi-drawer-enter \.28s cubic-bezier\(\.22,\.8,\.25,1\) both\}/,'Drawer entrance must replay on every open-class activation');
assert.match(css,/\.sidebar-backdrop:not\(\[hidden\]\)\{display:block;animation:niumi-backdrop-enter \.22s ease both\}/,'Backdrop fade must replay on each visible state');
assert.match(css,/@keyframes niumi-drawer-enter[\s\S]*?from\{transform:translateX\(-105%\)\}[\s\S]*?to\{transform:translateX\(0\)\}/,'Drawer entrance keyframes must slide from off-canvas to its open position');
assert.match(css,/@media\(prefers-reduced-motion:reduce\)[\s\S]*?animation:none!important/,'Drawer animation must respect reduced-motion preferences');
assert.doesNotMatch(css,/@starting-style|allow-discrete/,'Drawer animation must not depend on discrete display transitions unsupported by some Safari versions');
assert.ok(app.includes('const path=typeof e.composedPath==="function"?e.composedPath():[];const nav=path.find(node=>node instanceof Element&&node.matches("#sidebar [data-page]"))'),'Sidebar navigation must resolve tapped SVG and nested elements through the composed event path');
assert.match(html,/aria-expanded="false"/,'Mobile navigation controls must expose their closed state');
assert.ok(app.includes('function setSidebarOpen(open)'), 'Sidebar state must be managed through one consistent function');
assert.match(app,/function navigate\(key,\{historyMode="push",moveFocus=true,collapseSidebar=false\}=\{\}\)\{[^]*?if\(!labels\[key\]\)key="inicio";[^]*?setSidebarOpen\(false\);/,'Navigation must remain available during account initialization and close the drawer synchronously before rendering the selected section');
assert.match(app,/function navigate\(key,\{historyMode="push",moveFocus=true,collapseSidebar=false\}=\{\}\)\{[^]*?if\(window\.matchMedia\("\(max-width:700px\)"\)\.matches&&collapseSidebar\)\{document\.body\.classList\.add\("sidebar-collapsed"\)/,'Selecting a destination inside a mobile hub must collapse the sidebar');
assert.match(app,/const compactMobile=window\.matchMedia\("\(max-width:700px\)"\)\.matches&&document\.body\.classList\.contains\("sidebar-collapsed"\);if\(compactMobile\)hub\.open=false;else if\(on\)hub\.open=true/,"Selecting a page must close the expanded hub in compact mobile navigation");
assert.ok(app.includes('function handleSidebarKeydown(event)')&&app.includes('event.key==="Escape"')&&app.includes('setSidebarOpen(false)'), 'Mobile navigation must support Escape dismissal through its keyboard controller');
assert.ok(app.includes('sidebarOpener=active?.matches?.("#menuToggle")?active:$("#menuToggle")'), 'Opening the drawer must remember the remaining invoking control for focus restoration');
assert.ok(app.includes('(first||sidebar).focus({preventScroll:true})'), 'Opening the drawer must move focus into its navigation controls');
assert.ok(app.includes('if(event.key!=="Tab")return;')&&app.includes('event.shiftKey&&active===first')&&app.includes('!event.shiftKey&&active===last'), 'Tab and Shift+Tab must remain contained inside the open drawer');
assert.ok(app.includes('document.addEventListener("keydown",handleSidebarKeydown)'), 'The drawer keyboard controller must be registered');
assert.ok(html.includes('id="sidebar" role="navigation" aria-label="Navegación principal" tabindex="-1"'), 'The navigation landmark must have an accessible role, name and fallback focus target');
assert.ok(html.includes('id="sidebar" role="navigation" aria-label="Navegación principal"'), 'The sidebar must expose a named navigation landmark');
assert.ok(app.includes('button.setAttribute("aria-label",open?"Cerrar menú":"Abrir menú")') && !app.includes('Cerrar más opciones'), 'The single drawer trigger must announce its current action to screen readers');
assert.match(css,/\.sidebar :is\(a,button,summary\):focus-visible/, 'Keyboard focus must remain visibly indicated in the drawer');
assert.match(app, /const quickActionRequiredFields=\{nutricion:\["food"\],hidratacion:\["amount"\],ejercicio:\["activity"\],sueno:\["hours"\],progreso:\["measure","value"\],suplementos:\["product"\]\}/, 'Each visible quick-entry category must define its essential required fields');
assert.match(app, /control\.required=true;control\.setAttribute\("aria-required","true"\)/, 'Essential quick-entry fields must be enforced and announced accessibly');

const quickKinds = ['nutricion', 'hidratacion', 'ejercicio', 'sueno', 'progreso', 'suplementos'];
for (const kind of quickKinds) {
  assert.ok(app.includes('["' + kind + '"'), 'Quick registration must expose the ' + kind + ' shortcut');
  assert.ok(app.includes('\n' + kind + ':{icon:'), 'Quick registration must have a form configuration for ' + kind);
}
assert.match(app, /form\.addEventListener\(["']submit["'][\s\S]*?validateForm\(form\)[\s\S]*?saveRecord\(/, 'Quick-entry submission must preserve validation and the existing save pipeline');
assert.match(app, /const drafts=new Map\(\)/, 'Quick-entry forms must retain separate unsaved drafts by category');
assert.match(app,/const captureDraft=\(\)=>\{if\(currentKind&& !wrap\.hidden\)drafts\.set\(activeProfileId\+":"\+currentKind,Object\.fromEntries\(new FormData\(form\)\.entries\(\)\)\)\}/,'Leaving a quick-entry form must preserve its entered values per profile');
assert.match(app,/const restored=record\?\.data\|\|drafts\.get\(activeProfileId\+":"\+kind\)/,'Reopening a quick-entry category must restore its per-profile draft unless repeating a saved record');
assert.match(app,/close\(\);drafts\.delete\(activeProfileId\+":"\+kind\);toast\("Registro guardado\."/,'A successfully saved quick-entry form must clear only its own per-profile draft after closing');
assert.match(app, /if\(wasPending&&reset\.dataset\.busy!=="1"\)setFeedback\("Cambio cancelado\."\)/, "A failed family PIN reset must preserve its actual error instead of overwriting it with a cancellation message");
assert.match(app, /function sameOutboxOperation\(current, sent\)/, 'Outbox acknowledgements must verify the exact operation snapshot that was sent');
assert.match(app, /current\.updatedAt === sent\.updatedAt[\s\S]*?JSON\.stringify\(current\.payload \?\? null\) === JSON\.stringify\(sent\.payload \?\? null\)/, 'Outbox identity must include the update timestamp and payload');
assert.match(app, /function settleOutboxResult\(sent, result\)[\s\S]*?db\.transaction\(stores, "readwrite"\)[\s\S]*?outbox\.get\(sent\.opId\)[\s\S]*?if \(!sameOutboxOperation\(request\.result, sent\)\) return[\s\S]*?outbox\.delete\(sent\.opId\)/, 'Applying a remote result and deleting its outbox item must be atomic and conditional');
assert.match(app, /await settleOutboxResult\(op, result\)/, 'The sync loop must settle acknowledgements through the conditional atomic transaction');
assert.ok(app.indexOf("function init(){")<app.indexOf("bindGlobal();",app.indexOf("function init(){"))&&app.indexOf("bindGlobal();",app.indexOf("function init(){"))<app.indexOf("await initQuickActions()",app.indexOf("function init(){")), 'Global touch and navigation listeners must be installed before startup tasks can delay or fail');
assert.match(app,/try\{await initQuickActions\(\)\}catch\(error\)\{console\.error\("NIÚMI quick actions:",error\)\}/,'Quick-action initialization failure must not prevent the rest of the app from starting');
assert.ok(html.includes('niumiStartupDiagnostic') && html.indexOf('niumiStartupDiagnostic')<html.indexOf('type="module" src="/app.js"'), 'Preview startup diagnostics must be installed before the main module');
assert.ok(app.includes('window.dispatchEvent(new Event("niumi:app-bound"))'), 'The main app must confirm global event binding before asynchronous startup tasks');
console.log('PASS: NIÚMI navigation, dashboard, shortcuts, mobile icons, responsive styles, focus containment and quick-entry forms are consistent.');

// The drawer has exactly one owner: app.js. ui-polish must not create a competing backdrop,
// mutate drawer state, or install a second set of navigation/keyboard listeners.
assert.doesNotMatch(polish, /getElementById\(["']sidebar["']\)|drawer-backdrop|drawerOpen\(|syncDrawer\(|closeDrawer\(|MutationObserver\(syncDrawer/, 'UI polish must not own or observe sidebar state');
assert.doesNotMatch(polishCss, /drawer-backdrop|drawer-open/, 'UI polish CSS must not define a second drawer backdrop or scroll-lock state');
assert.match(app, /function setSidebarOpen\(open\)/, 'app.js must remain the single owner of drawer open/close state');
assert.ok(app.includes('function navigate(key,{historyMode="push",moveFocus=true,collapseSidebar=false}={}){') && app.includes('setSidebarOpen(false)'), 'Navigating to a section must close the drawer through the single owner');
assert.doesNotMatch(app, /(?<!\$)\$\("(?:#sidebar )?\.nav-hub"\)\.forEach/, 'Hub collections must use $$ (querySelectorAll); $ returns one element and .forEach on it throws before opening a section or navigating');
assert.match(app, /\$\$\("#sidebar \.nav-hub"\)\.forEach\(item=>\{item\.open=item===hub\}\)/, 'Tapping a hub header must open exactly that section');
assert.match(app, /if\(document\.body\.classList\.contains\("sidebar-collapsed"\)\)\{document\.body\.classList\.remove\("sidebar-collapsed"\)/, 'Tapping a section icon while folded must expand the sidebar');
assert.match(app, /setSidebarOpen\(true\)\}\$\$\("#sidebar \.nav-hub"\)/, 'Expanding the folded rail on mobile must also open the drawer, otherwise it stays off-canvas');


// Consolidated mobile hardening: prevent viewport overflow, iOS input zoom,
// and inaccessible/tiny controls in dynamically rendered modules.
assert.match(polishCss,/html,body\{max-width:100%;overflow-x:clip\}/,'Mobile pages must not create horizontal viewport scrolling');
assert.match(polishCss,/#dynamicPage \.field input,[\s\S]*?min-height:48px[\s\S]*?font-size:16px/,'Dynamic form controls must avoid iOS zoom and provide touch-friendly sizing');
assert.match(polishCss,/#dynamicPage \.btn-row[\s\S]*?grid-template-columns:minmax\(0,1fr\)/,'Dynamic form actions must stack into full-width controls on mobile');
assert.match(fs.readFileSync(path.join(root, 'neon-color-accents.css'), 'utf8'), /\.mobile-bar button\{[^}]*min-height:58px/, 'The restored bottom navigation must keep touch-friendly mobile button styling');
assert.match(polishCss,/\.account-card\{width:min\(100%,430px\);max-height:calc\(100dvh/,'Account dialogs must remain scrollable within the mobile visual viewport');
assert.match(polishCss,/\.table-wrap\{max-width:100%;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch\}/,'Wide data tables must scroll within their own container on touch devices');
assert.match(polishCss,/:where\(button,a,input,select,textarea,\[tabindex\]\):focus-visible/,'Interactive controls must retain a consistent visible keyboard focus');
console.log('PASS: consolidated mobile layout hardening, iOS form sizing, dialogs, tables and focus styles.');


// UI/UX phase 1: tactile controls, visible focus, reduced motion and neon color tokens.
const micro = fs.readFileSync(path.join(root, 'ui-microinteractions.css'), 'utf8');
const accents = fs.readFileSync(path.join(root, 'neon-color-accents.css'), 'utf8');
assert.ok(html.includes('href="/ui-microinteractions.css"'), 'Microinteraction stylesheet must be linked by the app shell');
assert.ok(html.includes('href="/neon-color-accents.css"'), 'Neon accent stylesheet must be linked by the app shell');
assert.ok(sw.includes('"/ui-microinteractions.css"') && sw.includes('"/neon-color-accents.css"'), 'New UI styles must be included in the offline shell cache');
assert.match(micro, /touch-action:manipulation/, 'Tap targets must use responsive touch behavior');
assert.match(micro, /:focus-visible/, 'Microinteractions must preserve visible keyboard focus');
assert.match(micro, /prefers-reduced-motion:reduce/, 'Motion must respect reduced-motion preferences');
assert.match(accents, /--neon-magenta:/, 'The neon accent palette must include magenta');
assert.match(accents, /--neon-orange:/, 'The neon accent palette must include orange');
assert.match(accents, /--neon-blue:/, 'The neon accent palette must include blue');
assert.match(accents, /--neon-teal:/, 'The neon accent palette must include teal');


// Training visual: the unified 10-group engine owns classification and markup.
assert.doesNotMatch(app, /trainingMuscleMapMarkup/, 'Legacy 9-group muscle map must not be present in the app shell');
assert.match(app, /import \{ buildMuscleMap, muscleMapMarkup \} from "\.\/muscle-map\.mjs"/, 'Training insights must use the unified muscle-map engine');
assert.match(app, /muscleMapVisualMarkup\(records,activeProfileId,new Date\(\),trainingSetup\)/, 'Weekly muscle map must be included in training insights with active profile setup');
assert.match(accents, /\.muscle-map-neon/, 'Weekly muscle map must receive the visual treatment');


// Screenshot audit: daily-review surfaces must remain legible in dark mode,
// and the mobile quick action must clear the fixed navigation/safe area.
assert.match(accents + fs.readFileSync(path.join(root, 'neon-theme.css'), 'utf8'), /daily-review-area[\s\S]*?background:linear-gradient\(145deg,#19243a,#121d31\)!important/, 'Daily review cards need dark-theme surfaces');
assert.match(fs.readFileSync(path.join(root, 'neon-theme.css'), 'utf8'), /quick-action-fab[\s\S]*?bottom:calc\(88px \+ env\(safe-area-inset-bottom\)\)!important/, 'Floating register must clear the 76px bottom navigation, safe area, and a 12px gap');
assert.ok(sw.includes("niumi-shell-v3.3.81-neon-collapsed-rail-polish"), "The offline cache must refresh for the Planet Fitness exercise library release");


// Empty toast messages must not leave a blank floating surface over mobile UI.
const toastSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
assert.match(toastSource, /if\(!text\)\{el\.textContent="";el\.classList\.remove\("show"\);return\}/, 'Empty toast messages must be hidden');
assert.match(fs.readFileSync(path.join(root, 'styles.css'), 'utf8'), /\.toast:empty\{display:none!important\}/, 'Empty toast surfaces must not cover mobile controls');


// Daily review must remain read-only and reuse the single Home readiness response.
const dailyReviewSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
assert.match(dailyReviewSource, /Tu disposición para entrenar se toma de la pregunta breve de Inicio/);
assert.doesNotMatch(dailyReviewSource, /id="dailyReviewMood"|id="saveDailyReview"|Guardar revisión del día/);
assert.match(fs.readFileSync(path.join(root, 'daily-review.mjs'), 'utf8'), /kind==="mental"&&String\(record\.data\?\.trainingReadinessDate/);
assert.match(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), /Tu respuesta aparece en Revisión diaria/);


// The native date input must never exceed the daily-review card on narrow screens.
const neonTheme = fs.readFileSync(path.join(root, 'neon-theme.css'), 'utf8');
assert.match(neonTheme, /\.daily-review-toolbar \.field input\[type="date"\][\s\S]*?width:100%[\s\S]*?min-width:0[\s\S]*?max-width:100%[\s\S]*?box-sizing:border-box/, 'Daily review date input must fit its parent on mobile');
assert.match(neonTheme, /\.daily-review-toolbar > \.field\{flex:1 1 240px;\}/, 'Date field must flex within the daily review toolbar');
assert.match(sw, /niumi-shell-v3\.3\.\d+-neon-[a-z0-9-]+/, "Offline shell cache is versioned for the current release");

 
// Exercise page progressive disclosure keeps the main training flow visible
// and groups secondary tools without removing their functional targets.
const exerciseHub = app.slice(app.indexOf('function exerciseInsights(historyForm=""){'), app.indexOf('\nfunction bindHydrationSweeteningFields'));
assert.match(exerciseHub,/training-hub-nav/);
for (const id of ['trainingRoutineBuilder','trainingProgress','trainingRecovery','trainingHistory']) assert.ok(exerciseHub.includes('id="'+id+'"'),'Missing training hub section '+id);
assert.match(exerciseHub,/trainingTodayMarkup\(esc\)/,'The existing live training workflow remains mounted');
assert.match(exerciseHub,/id="exerciseSummary"/,'Progress target remains available to its renderer');
assert.match(exerciseHub,/id="exerciseRecoveryInsights"/,'Recovery target remains available to its renderer');
assert.match(exerciseHub,/id="trainingHistory"[\s\S]*?\$\{historyForm\}/,'Exercise logging form must live inside the History disclosure');
assert.match(app,/key==="ejercicio"\?"":form/,'Exercise form must not render a duplicate outside History');
assert.match(fs.readFileSync(path.join(root,'neon-theme.css'),'utf8'),/\.training-hub-section>summary/,'Training sections have compact disclosure styling');
assert.match(sw, /niumi-shell-v3\.3\.\d+-neon-[a-z0-9-]+/, "Offline shell cache is versioned for the current release");
console.log('PASS: exercise hub progressive disclosure and retained render targets.');

// Training section links must be handled before the generic [data-page] router.
const globalClickSource = app.slice(app.indexOf('function bindGlobal()'), app.indexOf('\nfunction setCloudStatus'));
assert.ok(globalClickSource.indexOf('.training-hub-nav a[href^=') < globalClickSource.indexOf('const page=e.target.closest("[data-page]")'), 'Training anchors must be intercepted before generic page navigation');
assert.match(globalClickSource, /sectionLink[\s\S]*?e\.stopImmediatePropagation\(\)[\s\S]*?target\.scrollIntoView/,'Training links must scroll within the current page without triggering the global router');
console.log('PASS: training section links stay within Exercise.');

// Today's training is collapsed by default to shorten the mobile page and can be opened from its summary.
assert.match(exerciseHub, /<details class="module-card training-hub-section training-hub-primary" id="trainingTodayDisclosure">/);
assert.match(exerciseHub, /<summary>[\s\S]*?<b>Sesión de hoy<\/b>[\s\S]*?training-hub-chevron/);
assert.match(exerciseHub, /<section id="trainingToday" class="training-hub-primary-content">[\s\S]*?trainingTodayMarkup\(esc\)/);
assert.doesNotMatch(exerciseHub.match(/<details class="module-card training-hub-section training-hub-primary"[\s\S]*?<\/details>/)?.[0]||"", /<details[^>]*\bopen\b/, "Session starts collapsed");
console.log("PASS: today\'s training section is collapsible and starts compact.");
assert.ok(
  app.includes('if(tile.dataset.quickKind==="ejercicio"){') &&
  app.includes('navigate("ejercicio")') &&
  app.includes('querySelector("#trainingExerciseSearch")'),
  "quick exercise action must navigate directly to the manual exercise picker instead of opening the legacy individual-entry form"
);
console.log("PASS: quick exercise registration opens the manual training picker.");
assert.match(exerciseHub, /id="trainingDailyHistory"/, "Exercise progress must expose the daily session history region");
assert.match(app, /const days=\(summary\.dailySessions\|\|\[\]\)\.slice\(0,14\)/, "Daily history must render consolidated sessions from the active profile");
assert.match(app, /day\.completedSetCount/, "Daily history must display explicitly recorded completed sets");
console.log("PASS: daily training history is connected to the progress view.");



// The visible initial screen is Inicio, so its sidebar item must be activated on boot.
const initSource = app.slice(app.indexOf('async function init(){'));
assert.ok(initSource.indexOf('bindGlobal();') < initSource.indexOf('navigate("inicio",{historyMode:"none",moveFocus:false});'), 'Initial navigation state must be applied after global navigation handlers are bound');
assert.match(initSource, /navigate\("inicio",\{historyMode:"none",moveFocus:false\}\)/, 'Inicio must be marked active on initial load without adding browser history or moving focus');
console.log('PASS: Inicio active state is synchronized on initial app load.');


// Sidebar refinement: compact drawer, clearable search, active module and no bottom-nav overlap.
assert.match(html, /id="moduleSearchClear"[^>]*aria-label="Borrar búsqueda"/);
assert.match(app, /clear\?\.addEventListener\("click"/);
assert.match(css, /\.sidebar\{width:min\(360px,80vw\);max-width:360px/);
assert.doesNotMatch(css, /\.mobile-bar/, 'Bottom-navigation styling lives in the neon accents layer, not duplicated in styles.css');
assert.match(css, /\.nav-hub>\.nav-item\.active\{position:relative;background:linear-gradient\(100deg,#34265d,#24213f\)/);
assert.match(css, /\.nav-hub\[data-hub="entrenar"\]>summary/, "Training hub uses its actual data-hub key and neon gradient");
assert.match(sw, /niumi-shell-v3\.3\.\d+-neon-[a-z0-9-]+/, "Offline shell cache is versioned for the current release");
console.log("PASS: compact sidebar, search clear, selected state and mobile overlay.");


// Compact icon rail must retain the neon identity and all navigation destinations.

assert.match(html, /id="sidebarCollapseToggle"[^>]*aria-label="Contraer menú"/, "Desktop sidebar must expose an accessible collapse control");
assert.match(app, /niumi-sidebar-collapsed/, "Collapsed sidebar preference must persist locally");
assert.match(app, /body\.classList\.toggle\("sidebar-collapsed"/, "Sidebar collapse must be applied through one body state");
assert.ok(app.includes('event.preventDefault();event.stopPropagation();const hub=summary.closest(".nav-hub")') && app.includes('item.open=item===hub'), "Tapping a hub header must expand that section without navigating or collapsing the sidebar");
assert.match(css, /body\.sidebar-collapsed \.sidebar\{width:84px/, "Collapsed sidebar must become a compact icon rail");
assert.match(css, /body\.sidebar-collapsed \.main\{margin-left:84px/, "Main content must reclaim space when sidebar is collapsed");
assert.match(css, /body\.sidebar-collapsed \.nav-hub>\.nav-item\{justify-content:center/, "Collapsed navigation must keep destination icons centered");
assert.match(css, /@media\(max-width:700px\)[\s\S]*?\.sidebar-collapse-toggle\{display:grid/, "Collapse control must remain available on mobile");
assert.match(css, /body\.sidebar-collapsed \.sidebar \.nav-hub\[open\]>.nav-item\{display:flex/, "Compact mobile groups must expose destinations when opened");
console.log("PASS: persistent neon compact sidebar mode and responsive layout.");

assert.match(css, /@media\(max-width:700px\)[\s\S]*?body\.sidebar-collapsed \.sidebar \.brand-copy,[\s\S]*?display:none!important/, "Compact mobile mode must hide the brand text and search field");
assert.match(css, /body\.sidebar-collapsed \.sidebar \.nav-hub>summary\.nav-hub-summary\{display:flex;justify-content:center[\s\S]*?font-size:0/, "Compact mobile mode must show icon-only hub summaries");
assert.match(css, /body\.sidebar-collapsed \.sidebar \.nav-hub\[open\]>.nav-item\{display:flex/, "Tapping an icon in compact mobile mode must reveal its destinations");

assert.match(app, /const readCollapsedPreference=\(\)=>\{try\{const saved=localStorage\.getItem\("niumi-sidebar-collapsed-v2"\);return saved===null\?window\.matchMedia\("\(max-width:700px\)"\)\.matches:saved==="1"/, "First-time mobile visitors must start with the compact icon rail unless they explicitly saved expanded mode");

const trainingUi = fs.readFileSync(path.join(root, 'training-ui.mjs'), 'utf8');
assert.match(app, /id="trainingMuscleFilter"/, 'Manual exercise filter must expose the native iOS select');
assert.match(app, /class="training-filter-native"/, 'Manual exercise filter must use the themed native select');
assert.doesNotMatch(app, /trainingMuscleFilterControl|trainingMuscleFilterOptions/, 'Manual exercise filter must not retain the non-responsive custom panel');
assert.ok(css.includes('-webkit-appearance:menulist'), 'iOS must retain native select interaction');
assert.ok(trainingUi.includes('muscleFilterEl?.addEventListener("change", refreshExercisePicker)'), 'Native filter changes must refresh the exercise catalog');
assert.doesNotMatch(trainingUi, /\bjointTargets\b/, 'Manual filter must not reference the undefined jointTargets (it threw before populating options, leaving a one-option select iOS would not open)');
assert.match(trainingUi, /JOINT_FILTERS/, 'Manual filter joint options must come from the exported JOINT_FILTERS catalog');
assert.match(app, /<label for="trainingMuscleFilter">Grupo muscular o articulación<\/label>/, 'Manual filter label must be associated by for/id, not wrap the native select');
assert.match(app, /<label for="trainingExercisePicker">Ejercicio del catálogo<\/label>/, 'Exercise picker label must be associated by for/id, not wrap the native select');
assert.match(trainingUi, /data-current-change/, 'Current set panel must expose a visible exercise replacement control');
assert.match(trainingUi, /data-current-substitute/, 'Current set panel must list compatible replacement exercises');
assert.match(trainingUi, /candidate\.pattern === item\.exercise\.pattern/, 'Replacement options must keep the same movement pattern');
assert.match(trainingUi, /candidate\.equipment\.some/, 'Replacement options must respect available equipment');
assert.match(trainingUi, /archivedExerciseSets/, 'Completed sets from the replaced exercise must be retained in the saved session');
assert.match(css, /\.training-current-choices\[hidden\]\{display:none!important\}/, 'Replacement chooser must remain collapsed until requested');
console.log('PASS: current exercise replacement is visible, compatible and preserves completed sets.');

assert.match(trainingUi, /data-card-change/, 'Every planned exercise card must expose a change-exercise control');
assert.match(trainingUi, /data-card-choices/, 'Each planned exercise card must have an expandable alternatives panel');
assert.match(trainingUi, /data-card-substitute/, 'Selecting a card alternative must replace that exercise');
assert.match(trainingUi, /candidate\.pattern === current\?\.pattern/, 'Card alternatives must preserve the movement pattern');
assert.match(trainingUi, /candidate\.equipment\.some\(tag => available\.has\(tag\)\)/, 'Card alternatives must match configured equipment');
assert.match(css, /\.training-card-choices\[hidden\]\{display:none!important\}/, 'Per-card alternatives must stay collapsed until requested');
console.log('PASS: each planned exercise has an accessible, equipment-compatible replacement control.');

assert.match(trainingUi, /difficultyLimitForLevel/, 'Exercise replacement must calculate the allowed difficulty from the selected experience');
assert.match(trainingUi, /candidate\.difficulty \?\? 2\) <= Math\.min\(difficultyLimitForLevel/, 'Exercise replacement must not offer variants above the current exercise or experience level');
console.log('PASS: planned and in-progress exercise replacements respect experience difficulty.');

// Collapsed rail polish: same neon gradients, refined uniform geometry.
const neonRail = fs.readFileSync(path.join(root, 'neon-theme.css'), 'utf8');
assert.match(neonRail, /body\.sidebar-collapsed \.sidebar\{[^}]*width:84px!important/, 'Collapsed rail keeps its 84px column');
assert.match(neonRail, /#hubNav \.nav-hub>summary\.nav-hub-summary\{[^}]*height:54px!important;min-height:54px!important/, 'Collapsed pills share one 54px height (>=44px target)');
assert.match(neonRail, /\.nav-hub\.has-active>summary\.nav-hub-summary\{[^}]*0 0 0 2px rgba\(255,255,255,\.92\)/, 'Active collapsed pill keeps a clear white ring without changing colour');
assert.match(neonRail, /:is\(\.sidebar-collapse-toggle,#hubNav \.nav-hub>summary\.nav-hub-summary\):focus-visible\{[^}]*outline:2px solid #fff!important;outline-offset:3px!important/, 'Collapsed rail controls keep a visible focus ring');
for (const gradient of [
  'linear-gradient(100deg,#402078,#8529c5 68%,#e04be8)',
  'linear-gradient(100deg,#79351f,#d75b22 65%,#ffad35)',
  'linear-gradient(100deg,#79234e,#c52d7a 62%,#fa62b5)',
  'linear-gradient(100deg,#07545c,#078d91 65%,#31d9c5)'
]) assert.ok(neonRail.includes(gradient), `Original neon gradient preserved: ${gradient}`);
assert.match(css, /\.nav-hub\[data-hub="entrenar"\]>summary\{background:linear-gradient\(105deg,#51218b 0%,#922fbd 58%,#4c3c9d 100%\)/, 'Entrenar keeps its original neon gradient');
console.log('PASS: collapsed rail polish preserves neon palette with uniform geometry.');
