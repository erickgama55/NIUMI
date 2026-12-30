import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const html=read("index.html"),app=read("app.js"),css=read("styles.css")+"\n"+read("ui-polish.css");
// Enlaces a donde vive lo retirado
for(const dest of ['progreso','reportes'])
  assert.match(html,new RegExp('data-open="'+dest+'"'),dest+' enlazado desde Inicio');
// Ajustes honesto: el idioma está aplazado y no se ofrece un control inactivo.
assert.doesNotMatch(app,/ajustes:\{[^}]*"Idioma"/);
assert.match(app,/idioma, unidades y notificaciones aún no están disponibles/);
// Objetivos táctiles de hubs/buscador
assert.match(css,/\.module-search input\{[^}]*min-height:44px/);
assert.match(css,/\.nav-hub \.nav-item\[data-page\]\{padding-left:22px;min-height:44px\}/);
