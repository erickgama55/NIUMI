import assert from "node:assert/strict";
import { filterNewShoppingItems, normalizeShoppingItemKey } from "../shopping-list-dedupe.mjs";
assert.equal(normalizeShoppingItemKey("  Jitomáte  "), "jitomate");
const existing = [
 {id:"pending",kind:"listaCompras",data:{item:"Jitomate",status:"Pendiente",originKey:"weekly-menu:2026-12-14"}},
 {id:"bought",kind:"listaCompras",data:{item:"Arroz",status:"Comprado",originKey:"weekly-menu:2026-12-14"}},
 {id:"manual",kind:"listaCompras",data:{item:"Frijol",status:"Pendiente"}}
];
const before=structuredClone(existing);
const additions=filterNewShoppingItems(existing,[
 {item:"jitomáte",quantity:"500 g",status:"Pendiente"},
 {item:"ARROZ",quantity:"1 kg",status:"Pendiente"},
 {item:"Cebolla",quantity:"3 piezas",status:"Pendiente"},
 {item:" cebolla ",quantity:"otra cantidad",status:"Pendiente"},
 {item:"",quantity:"1",status:"Pendiente"}
],"weekly-menu:2026-12-14");
assert.deepEqual(additions,[{item:"Cebolla",quantity:"3 piezas",status:"Pendiente",originKey:"weekly-menu:2026-12-14"}]);
assert.deepEqual(existing,before,"Existing records, including completed purchases, must never be modified.");
assert.equal(filterNewShoppingItems(existing,[{item:"Cebolla"}],"weekly-menu:2026-12-15").length,1);
assert.throws(()=>filterNewShoppingItems(existing,[{item:"Cebolla"}],""),/SHOPPING_ORIGIN_REQUIRED/);
console.log("NIÚMI shopping list deduplication: PASS");
