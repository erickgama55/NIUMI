import assert from "node:assert/strict";
import { validateUsdaFoundationCsv, buildUsdaFoundationExport } from "../usda-foundation-import.mjs";

const foodCsv = `fdc_id,data_type,description,publication_date
123,foundation_food,Test food,2026-10-01`;
const nutrientCsv = `id,name,unit_name
1003,Protein,g
1004,Total lipid (fat),g
1005,"Carbohydrate, by difference",g
1079,"Fiber, total dietary",g
1093,"Sodium, Na",mg
1008,Legacy Energy,kcal
2047,"Metabolizable Energy (Atwater General Factor)",kcal
2048,"Metabolizable Energy (Atwater Specific Factor)",kcal`;
const foodNutrientCsv = `id,fdc_id,nutrient_id,amount,loq,derivation_id,data_points,min,max,median,standard_error,min_year_acquired,max_year_acquired,footnote
501,123,1003,2,,1,4,1.8,2.2,2.0,0.1,2022,2024,Protein analytical range
502,123,1004,3,,1,4,2.8,3.2,3.0,0.1,2022,2024,
503,123,1005,4,,1,4,3.8,4.2,4.0,0.1,2022,2024,
504,123,2048,50,,1,4,49,51,50,0.5,2022,2024,
505,123,1093,10,,1,4,9,11,10,0.5,2022,2024,`;
const expected = [{ fdcId:123, name:"Test food", sourceDescription:"Test food", recordDate:"2026-10-01", protein:2, fat:3, carbs:4, calories:50, energyBasis:"Atwater specific factors", fiber:null, sodium:10 }];
const foodPortionCsv = `id,fdc_id,seq_num,amount,measure_unit_id,portion_description,modifier,gram_weight,data_points,footnote\n1,123,1,1,9999,1 portion,raw,85,3,Measured portion\n2,123,2,1,9999,1 household measure,raw,,1,Weight not reported\n3,123,3,1,9999,Invalid measure,raw,0,1,Zero weight`;
const report = validateUsdaFoundationCsv({ foodCsv, foodNutrientCsv, nutrientCsv, foodPortionCsv, expectedFoods:expected, release:"2026-10" });
assert.equal(report.status,"matched");
assert.equal(report.verificationStatus,"bulk-verified");
assert.equal(report.verificationMethod,"official-bulk-csv-reconciliation");
assert.equal(report.sourceArchiveSha256,"c3158a5d1b758f56ef20ec76d93603d2bf872e739d51f5f3079e3ef46181351a");
assert.equal(report.results[0].values.fiber,null);
assert.equal(report.results[0].provenance.calories.nutrientId,2048);
assert.equal(report.results[0].sourceRecord.dataType,"foundation_food");
assert.equal(report.results[0].provenance.protein.dataPoints,4);
assert.equal(report.results[0].provenance.protein.min,1.8);
assert.equal(report.results[0].provenance.protein.max,2.2);
assert.equal(report.results[0].provenance.protein.median,2);
assert.equal(report.results[0].provenance.protein.standardError,0.1);
assert.equal(report.results[0].provenance.protein.derivationId,"1");
assert.equal(report.results[0].provenance.protein.footnote,"Protein analytical range");
assert.equal(report.results[0].portions.length,3);
assert.equal(report.results[0].portions[0].gramWeight,85);
assert.equal(report.results[0].portions[0].convertible,true);
assert.equal(report.results[0].portions[1].gramWeight,null);
assert.equal(report.results[0].portions[1].convertible,false);
assert.equal(report.results[0].portions[2].weightStatus,"invalid");
const exported = buildUsdaFoundationExport(report,{generatedAt:"2026-12-16"});
assert.equal(exported.foods[0].nutrients.fiber,null);
assert.equal(exported.foods[0].nutrients.calories,50);
assert.equal(exported.schemaVersion,3);
assert.equal(exported.verificationStatus,"bulk-verified");
assert.equal(exported.verificationMethod,"official-bulk-csv-reconciliation");
assert.equal(exported.verificationRelease,"2026-10");
assert.equal(exported.sourceArchiveSha256,"c3158a5d1b758f56ef20ec76d93603d2bf872e739d51f5f3079e3ef46181351a");
assert.equal(exported.foods[0].verificationStatus,"bulk-verified");
assert.equal(exported.foods[0].verificationRelease,"2026-10");
assert.equal(exported.foods[0].portions[0].gramWeight,85);
assert.equal(exported.foods[0].portions[1].convertible,false);
assert.equal(exported.foods[0].nutrientSources.protein.dataPoints,4);
assert.equal(exported.foods[0].nutrientSources.protein.min,1.8);
assert.deepEqual(exported.foods[0].energyAlternatives,{});
assert.throws(()=>buildUsdaFoundationExport({...report,status:"review"}),/discrepancias/);

const duplicate = validateUsdaFoundationCsv({foodCsv,foodNutrientCsv:foodNutrientCsv+`\n506,123,1003,2,,1,4,1.8,2.2,2.0,0.1,2022,2024,`,nutrientCsv,expectedFoods:expected});
assert.equal(duplicate.status,"review");
assert.ok(duplicate.results[0].issues.some(issue=>issue.code==="duplicate-nutrient"));

const mismatch = validateUsdaFoundationCsv({foodCsv,foodNutrientCsv,nutrientCsv,expectedFoods:[{...expected[0],protein:9}]});
assert.ok(mismatch.results[0].issues.some(issue=>issue.code==="value-mismatch"));

const wrongEnergyId = validateUsdaFoundationCsv({
  foodCsv, nutrientCsv,
  foodNutrientCsv: foodNutrientCsv.replace("504,123,2048,50,", "504,123,1008,50,"),
  expectedFoods: expected
});
assert.ok(wrongEnergyId.results[0].issues.some(issue=>issue.code==="nutrient-missing" && issue.nutrient==="calories"));

const generalEnergy = validateUsdaFoundationCsv({
  foodCsv, nutrientCsv,
  foodNutrientCsv: foodNutrientCsv.replace("504,123,2048,50,", "504,123,2047,50,"),
  expectedFoods:[{...expected[0],energyBasis:"Atwater general factors"}]
});
assert.equal(generalEnergy.status,"matched");
assert.equal(generalEnergy.results[0].provenance.calories.nutrientId,2047);
const dualEnergy = validateUsdaFoundationCsv({
  foodCsv, nutrientCsv,
  foodNutrientCsv: foodNutrientCsv + "\n506,123,2047,49.5,,1,,,,,,,,",
  expectedFoods:[{...expected[0],energyAlternatives:{atwaterGeneral:49.5}}]
});
assert.equal(dualEnergy.status,"matched");
assert.equal(dualEnergy.results[0].energyAlternatives.atwaterGeneral.amount,49.5);
const badAlternativeUnit = validateUsdaFoundationCsv({
  foodCsv, nutrientCsv:nutrientCsv.replace("2047,\"Metabolizable Energy (Atwater General Factor)\",kcal","2047,\"Metabolizable Energy (Atwater General Factor)\",g"),
  foodNutrientCsv:foodNutrientCsv + "\\n506,123,2047,49.5,,1,,,,,,,,",
  expectedFoods:[{...expected[0],energyAlternatives:{atwaterGeneral:49.5}}]
});
assert.ok(badAlternativeUnit.results[0].issues.some(issue=>issue.code==="energy-alternative-wrong-unit"));
const missingEnergyAlternative = validateUsdaFoundationCsv({
  foodCsv, nutrientCsv, foodNutrientCsv:foodNutrientCsv + "\n506,123,2047,49.5,,1,,,,,,,,",
  expectedFoods:expected
});
assert.ok(missingEnergyAlternative.results[0].issues.some(issue=>issue.code==="untracked-energy-alternative"));
const badDescription = validateUsdaFoundationCsv({foodCsv,foodNutrientCsv,nutrientCsv,expectedFoods:[{...expected[0],sourceDescription:"Other food"}]});
assert.ok(badDescription.results[0].issues.some(issue=>issue.code==="description-mismatch"));
const badPublicationDate = validateUsdaFoundationCsv({foodCsv,foodNutrientCsv,nutrientCsv,expectedFoods:[{...expected[0],recordDate:"2026-10-02"}]});
assert.ok(badPublicationDate.results[0].issues.some(issue=>issue.code==="publication-date-mismatch"));

const loqCsv = foodNutrientCsv.replace("505,123,1093,10,,", "505,123,1093,0,0.03,");
const loqReport = validateUsdaFoundationCsv({foodCsv,nutrientCsv,foodNutrientCsv:loqCsv,expectedFoods:[{...expected[0],sodium:0}]});
assert.ok(loqReport.results[0].issues.some(issue=>issue.code==="below-quantification-limit" && issue.loq===0.03));

const wrongRelease = validateUsdaFoundationCsv({foodCsv,foodNutrientCsv,nutrientCsv,expectedFoods:expected,release:"2025-10"});
assert.equal(wrongRelease.status,"review");
assert.equal(wrongRelease.verificationStatus,"review-required");
assert.equal(wrongRelease.datasetIssues[0].code,"release-mismatch");

const invalidRangeCsv = foodNutrientCsv.replace("1.8,2.2,2.0", "2.2,1.8,2.0");
const invalidRange = validateUsdaFoundationCsv({foodCsv,nutrientCsv,foodNutrientCsv:invalidRangeCsv,expectedFoods:expected});
assert.ok(invalidRange.results[0].issues.some(issue=>issue.code==="invalid-analytic-range"));

const invalidMetadataCsv = foodNutrientCsv.replace("4,1.8,2.2,2.0", "many,1.8,2.2,2.0");
const invalidMetadata = validateUsdaFoundationCsv({foodCsv,nutrientCsv,foodNutrientCsv:invalidMetadataCsv,expectedFoods:expected});
assert.ok(invalidMetadata.results[0].issues.some(issue=>issue.code==="invalid-analytic-metadata"));

console.log("NIÚMI USDA Foundation CSV validator: PASS");
