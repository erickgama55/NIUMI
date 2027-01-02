import fs from 'node:fs';
import assert from 'node:assert/strict';
const app=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../styles.css',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
// Drawer sincronizado con breakpoint: no nace enfocable en móvil ni desaparece al rotar
assert.match(app,/function syncSidebarForBreakpoint\(\)/);
assert.match(app,/matchMedia\("\(max-width:700px\)"\)\.addEventListener\?\.\("change",syncSidebarForBreakpoint\)/);
assert.match(app,/syncSidebarForBreakpoint\(\);window\.matchMedia/);
// Navegación: aria-current, título, hero solo en Inicio, reduced-motion en scroll JS
assert.match(app,/setAttribute\("aria-current","page"\)/);
assert.match(app,/document\.title=labels\[key\]/);
assert.match(app,/querySelector\("\.hero"\)\?\.classList\.toggle\("hidden",key!=="inicio"\)/);
assert.doesNotMatch(app,/behavior:"smooth"/,'El scroll suave de JS debe respetar prefers-reduced-motion');
// Formulario principal: sin doble envío, requeridos y error visible
assert.match(app,/form\.dataset\.busy/);
assert.match(app,/requiredByKind/);
assert.match(app,/No se pudo guardar: /);
// Toast visible sobre diálogos y FAB oculto con menú/cuenta abiertos
assert.match(css,/\.toast\{z-index:200/);
assert.match(css,/body\.sidebar-open \.quick-action-fab,body\.account-open \.quick-action-fab\{display:none!important\}/);
// Sin zoom iOS en táctil (incluido iPad) y targets de 44px
assert.match(css,/@media\(pointer:coarse\)\{[^}]*font-size:16px!important/s);
assert.match(css,/\.mini-btn\{min-height:44px/);
// Tokens definidos y skip-link
assert.match(css,/--surface:var\(--ui-card/);
assert.match(html,/class="skip-link" href="#content"/);
assert.match(html,/id="sidebar" role="navigation" aria-label="Navegación principal"/);
// Borradores rápidos aislados por perfil y sin volumen inventado
assert.match(app,/drafts\.set\(activeProfileId\+":"\+currentKind/);
assert.doesNotMatch(app,/namedItem\("amount"\)\)form\.elements\.namedItem\("amount"\)\.value="250"/);
console.log('ui-seccion5 ok');
