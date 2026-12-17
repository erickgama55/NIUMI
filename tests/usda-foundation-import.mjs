import assert from "node:assert/strict";
import { validateUsdaFoundationCsv, buildUsdaFoundationExport } from "../usda-foundation-import.mjs";

const foodCsv = `fdc_id,data_type,description,publication_date
123,foundation_foods,Test food,2026-10-01`;
const nutrientCsv = `id,name,unit_name
1003,Protein,g
1004,Total lipid (fat),g
1005,"Carbohydrate, by difference",g
1079,"Fiber, total dietary",g
1093,"Sodium, Na",mg
1008,Legacy Energy,kcal
2047,"Metabolizable Energy (Atwater General Factor)",kcal
2048,"Metabolizable Energy (Atwater Specific Factor)",kcal`;
const foodNutrientCsv = `fdc_id,nutrient_id,amount,loq
123,1003,2,
123,1004,3,
123,1005,4,
123,2048,50,
123,1093,10,`;
const expected = [{ fdcId:123, name:"Test food", protein:2, fat:3, carbs:4, calories:50, energyBasis:"Atwater specific factors", fiber:null, sodium:10 }];
const foodPortionCsv = `id,fdc_id,seq_num,amount,measure_unit_id,portion_description,modifier,gram_weight,data_points,footnote\n1,123,1,1,9999,1 portion,raw,85,3,Measured portion\n2,123,2,1,9999,1 household measure,raw,,,1,Weight not reported\n3,123,3,1,9999,Invalid measure,raw,0,1,Zero weight`;
const report = validateUsdaFoundationCsv({ foodCsv, foodNutrientCsv, nutrientCsv, foodPortionCsv, expectedFoods:expected, release:"2026-10" });
assert.equal(report.status,"matched");
assert.equal(report.results[0].values.fiber,null);
assert.equal(report.results[0].provenance.calories.nutrientId,2048);
assert.equal(report.results[0].portions.length,3);
assert.equal(report.results[0].portions[0].gramWeight,85);
assert.equal(report.results[0].portions[0].convertible,true);
assert.equal(report.results[0].portions[1].gramWeight,null);
assert.equal(report.results[0].portions[1].convertible,false);
assert.equal(report.results[0].portions[2].weightStatus,"invalid");
const exported = buildUsdaFoundationExport(report,{generatedAt:"2026-12-16"});
assert.equal(exported.foods[0].nutrients.fiber,null);
assert.equal(exported.foods[0].nutrients.calories,50);
assert.equal(exported.schemaVersion,2);
assert.equal(exported.foods[0].portions[0].gramWeight,85);
assert.equal(exported.foods[0].portions[1].convertible,false);
assert.throws(()=>buildUsdaFoundationExport({...report,status:"review"}),/discrepancias/);

const duplicate = validateUsdaFoundationCsv({foodCsv,foodNutrientCsv:foodNutrientCsv+`\n123,1003,2,`,nutrientCsv,expectedFoods:expected});
assert.equal(duplicate.status,"review");
assert.ok(duplicate.results[0].issues.some(issue=>issue.code==="duplicate-nutrient"));

const mismatch = validateUsdaFoundationCsv({foodCsv,foodNutrientCsv,nutrientCsv,expectedFoods:[{...expected[0],protein:9}]});
assert.ok(mismatch.results[0].issues.some(issue=>issue.code==="value-mismatch"));

const wrongEnergyId = validateUsdaFoundationCsv({
  foodCsv, nutrientCsv,
  foodNutrientCsv: foodNutrientCsv.replace("123,2048,50,", "123,1008,50,"),
  expectedFoods: expected
});
assert.ok(wrongEnergyId.results[0].issues.some(issue=>issue.code==="nutrient-missing" && issue.nutrient==="calories"));

const generalEnergy = validateUsdaFoundationCsv({
  foodCsv, nutrientCsv,
  foodNutrientCsv: foodNutrientCsv.replace("123,2048,50,", "123,2047,50,"),
  expectedFoods:[{...expected[0],energyBasis:"Atwater general factors"}]
});
assert.equal(generalEnergy.status,"matched");
assert.equal(generalEnergy.results[0].provenance.calories.nutrientId,2047);

const loqCsv = foodNutrientCsv.replace("123,1093,10,", "123,1093,0,0.03");
const loqReport = validateUsdaFoundationCsv({foodCsv,nutrientCsv,foodNutrientCsv:loqCsv,expectedFoods:[{...expected[0],sodium:0}]});
assert.ok(loqReport.results[0].issues.some(issue=>issue.code==="below-quantification-limit" && issue.loq===0.03));

const wrongRelease = validateUsdaFoundationCsv({foodCsv,foodNutrientCsv,nutrientCsv,expectedFoods:expected,release:"2025-10"});
assert.equal(wrongRelease.status,"review");
assert.equal(wrongRelease.datasetIssues[0].code,"release-mismatch");

console.log("NIÚMI USDA Foundation CSV validator: PASS");
