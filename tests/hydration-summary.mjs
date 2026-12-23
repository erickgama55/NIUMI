import assert from "node:assert/strict";
import { summarizeHydrationRecords } from "../hydration-summary.mjs";

const now = new Date("2026-12-22T18:00:00");
const records = [
  { id:"a", kind:"hidratacion", profileId:"owner", createdAt:"2026-12-22T08:00:00", data:{ drink:"Agua natural", amount:"500", sweetening:"Sin endulzar" } },
  { id:"b", kind:"hidratacion", profileId:"owner", createdAt:"2026-12-22T09:00:00", data:{ drink:"Agua de sabor", amount:"350", sweetening:"Con azúcar", sweetenerGrams:"18", nutritionEstimate:{ status:"calculated", calories:72, carbs:18, protein:0, fat:0 } } },
  { id:"c", kind:"hidratacion", profileId:"owner", createdAt:"2026-12-22T10:00:00", data:{ drink:"Agua mineral", amount:"600", sweetening:"Sin endulzar" } },
  { id:"d", kind:"hidratacion", profileId:"other", createdAt:"2026-12-22T11:00:00", data:{ drink:"Agua natural", amount:"1000" } },
  { id:"e", kind:"hidratacion", profileId:"owner", createdAt:"2026-12-21T23:59:00", data:{ drink:"Agua natural", amount:"900" } },
  { id:"f", kind:"hidratacion", profileId:"owner", createdAt:"2026-12-22T19:00:00", data:{ drink:"Agua natural", amount:"1000" } },
  { id:"g", kind:"nutricion", profileId:"owner", createdAt:"2026-12-22T12:00:00", data:{ amount:"2000" } }
];
const summary = summarizeHydrationRecords(records,{profileId:"owner",now});
assert.equal(summary.count,3);
assert.equal(summary.totalMl,1450);
assert.deepEqual(summary.byDrink.map(item=>[item.drink,item.amountMl]),[["Agua mineral",600],["Agua natural",500],["Agua de sabor",350]]);
assert.equal(summary.estimatedSugarGrams,18);
assert.equal(summary.estimatedCalories,72);
assert.equal(summary.estimatedCount,1);

const empty = summarizeHydrationRecords([], { profileId:"owner", now });
assert.equal(empty.totalMl,0);
assert.equal(empty.count,0);
assert.equal(empty.estimatedCalories,0);

console.log("NIÚMI daily hydration summary: PASS");
