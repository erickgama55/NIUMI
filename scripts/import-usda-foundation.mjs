#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { validateUsdaFoundationCsv, buildUsdaFoundationExport } from "../usda-foundation-import.mjs";

const args = process.argv.slice(2);
const value = name => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : null; };
const dir = value("--dir");
const out = value("--out");
const release = value("--release") || "2026-10";
if (!dir || !out) {
  process.stderr.write("Uso: node scripts/import-usda-foundation.mjs --dir <carpeta-csv> --out <archivo-json>\n");
  process.exit(2);
}
const root = resolve(dir);
const [foodCsv, foodNutrientCsv, nutrientCsv, foodPortionCsv] = await Promise.all([
  readFile(join(root, "food.csv"), "utf8"),
  readFile(join(root, "food_nutrient.csv"), "utf8"),
  readFile(join(root, "nutrient.csv"), "utf8"),
  readFile(join(root, "food_portion.csv"), "utf8")
]);
const report = validateUsdaFoundationCsv({ foodCsv, foodNutrientCsv, nutrientCsv, foodPortionCsv, release });
process.stdout.write(JSON.stringify(report, null, 2) + "\n");
if (report.status !== "matched") {
  process.stderr.write("Validación detenida: no se generó exportación. Revisa discrepancias y filas duplicadas.\n");
  process.exit(1);
}
const exported = buildUsdaFoundationExport(report);
await writeFile(resolve(out), JSON.stringify(exported, null, 2) + "\n", "utf8");
process.stdout.write("Exportación verificada guardada en " + resolve(out) + "\n");
