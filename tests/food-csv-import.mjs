import assert from "node:assert/strict";
import { parseDelimitedFoodText, normalizeImportedFoodRows, markImportedFoodDuplicates } from "../food-csv-import.mjs";

const csv = '\uFEFFAlimento,Marca,Porción,kcal,Proteína,Carbohidratos,Grasas,Fibra,Sodio,Unidad sodio,Fuente,URL\r\n"Barra, avena","Marca A","40 g",150,5,25,4,3,0.2,g,"Etiqueta","https://example.test/a"\r\nYogur; natural,Marca B,125 g,120,6,15,3,,,mg,Etiqueta,';
const parsed = parseDelimitedFoodText(csv);
assert.equal(parsed.length, 3);
assert.equal(parsed[1][0], "Barra, avena");
assert.equal(parsed[1][1], "Marca A");

const result = normalizeImportedFoodRows('Alimento;Marca;Porción;kJ;Proteína;Carbohidratos;Grasas;Sodio;Unidad sodio\nAvena;Marca X;40 g;627.6;5;27;3;0.3;g');
assert.equal(result.errors.length, 0);
assert.equal(result.rows[0].valid, true);
assert.equal(result.rows[0].data.calories, 150);
assert.equal(result.rows[0].data.sodium, 300);
assert.equal(result.rows[0].data.sourceType, "import");

const missing = normalizeImportedFoodRows("Marca,kcal\nMarca A,120");
assert.match(missing.errors[0], /Falta una columna/);
const invalid = normalizeImportedFoodRows("Alimento,Porción,kcal,Proteína\nLeche,250 ml,-2,abc");
assert.equal(invalid.rows[0].valid, false);
assert.ok(invalid.rows[0].issues.length >= 2);
const missingMacros = normalizeImportedFoodRows("Alimento,Porción,kcal,Proteína\nManzana,100 g,52,");
assert.equal(missingMacros.rows[0].valid, true);
assert.equal(missingMacros.rows[0].data.protein, "");
const duplicates = markImportedFoodDuplicates(
  [{ data: { food: "Leche entera", brand: "Marca", state: "Pasteurizada" } }, { data: { food: "LECHE ENTERA", brand: "Marca", state: "Pasteurizada" } }],
  [{ kind: "alimentos", data: { food: "Leche entera", brand: "Marca", state: "Pasteurizada" } }]
);
assert.equal(duplicates[0].duplicate, true);
assert.equal(duplicates[1].duplicate, true);
const safe = markImportedFoodDuplicates([{ data: { food: "Avena", brand: "", state: "" } }], []);
assert.equal(safe[0].duplicate, false);
assert.throws(() => parseDelimitedFoodText('Alimento,Porción\n"texto sin cierre,100 g'), /comillas sin cerrar/);
console.log("NIÚMI food CSV import: PASS");
