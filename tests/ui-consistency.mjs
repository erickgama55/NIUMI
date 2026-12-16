import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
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
assert.match(sw, /niumi-shell-v3\.3\.0-integral/, 'Service-worker cache must be versioned for this UI release');
assert.match(sw, /"\/styles\.css"/, 'Service worker must cache the updated stylesheet');
assert.match(html, /Versión 3.3 · evolución integral/, 'Sidebar version label must match the UI release');
assert.match(app, /function smartMealPlannerPanel\(\)/, 'Smart meal suggestions must appear in Recipes');
assert.match(app, /rankMealOptions/, 'Meal suggestions must use the macro-aware ranking engine');
assert.match(app, /mealWeeklyBudget/, 'Meal planning must persist the weekly food budget');
assert.match(app, /data-smart-eat/, 'Meal cards must allow explicit meal registration');
assert.match(sw, /"\/smart-meals\.mjs"/, 'Service worker must cache the smart meal catalog');
assert.match(css, /\.smart-meal-card/, 'Smart meal cards must have responsive styles');
assert.match(app, /function initQuickActions\(\)/, 'Universal quick registration must initialize');
assert.match(app, /await initQuickActions\(\)/, 'Quick registration must be initialized during app startup');
assert.match(app, /quickActionRecent/, 'Quick registration must expose recent records for reuse');
assert.match(app, /quickFavorites/, 'Quick registration favorites must be saved per active profile');
assert.match(app, /data-quick-repeat/, 'Recent records must be reusable from quick registration');
assert.match(css, /\.quick-action-fab/, 'Quick registration button must be styled');
assert.match(css, /\.quick-action-sheet/, 'Quick registration sheet must be styled responsively');
console.log('PASS: NIÚMI navigation, dashboard, shortcuts, mobile icons, responsive styles and cache version are consistent.');
