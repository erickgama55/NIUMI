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

import { reconcileShoppingItems } from "../shopping-list-dedupe.mjs";
const origin = "weekly-menu:2026-12-21";
const generated = [
 {id:"pending-rice",kind:"listaCompras",data:{item:"Arroz",quantity:"500 g",status:"Pendiente",originKey:origin,notes:"Nota personal",store:"Mercado"}},
 {id:"bought-tomato",kind:"listaCompras",data:{item:"Jitomate",quantity:"300 g",status:"Comprado",originKey:origin}},
 {id:"manual-beans",kind:"listaCompras",data:{item:"Frijol",quantity:"1 kg",status:"Pendiente"}}
];
const result = reconcileShoppingItems(generated, [
 {item:"Arroz",quantity:"750 g",status:"Pendiente",priority:"Alta"},
 {item:"Jitomate",quantity:"500 g",status:"Pendiente"},
 {item:"Cebolla",quantity:"2 piezas",status:"Pendiente"},
 {item:"cebolla",quantity:"otra cantidad",status:"Pendiente"}
], origin);
assert.equal(result.updates.length,1);
assert.equal(result.updates[0].data.quantity,"750 g");
assert.equal(result.updates[0].data.notes,"Nota personal");
assert.equal(result.updates[0].data.store,"Mercado");
assert.equal(result.additions.length,1);
assert.equal(result.additions[0].item,"Cebolla");
assert.equal(result.preserved.length,1);
assert.equal(result.preserved[0].id,"bought-tomato");
assert.equal(generated[0].data.quantity,"500 g","The helper must not mutate stored records.");
assert.equal(reconcileShoppingItems([...generated,{id:"new-onion",kind:"listaCompras",data:{item:"Cebolla",quantity:"2 piezas",status:"Pendiente",originKey:origin}}],[{item:"Cebolla",quantity:"3 piezas"}],origin).additions.length,0,
 "Repeated reconciliation must not create duplicates.");
assert.equal(reconcileShoppingItems(generated,[{item:"Frijol",quantity:"2 kg"}],origin).additions.length,1,
 "Manual shopping items are not silently claimed by generated origins.");

const noLongerNeeded = [{id:"retired",kind:"listaCompras",data:{item:"Lechuga",quantity:"1 pieza",status:"Ya no se necesita",originKey:origin}}];
const retiredResult = reconcileShoppingItems(noLongerNeeded,[{item:"Lechuga",quantity:"3 piezas",status:"Pendiente"}],origin);
assert.equal(retiredResult.updates.length,0,"Items no longer needed must not be reactivated by reconciliation.");
assert.equal(retiredResult.preserved[0].data.status,"Ya no se necesita");

import { mergeShoppingItemEdit } from "../shopping-list-dedupe.mjs";
const editedShopping = mergeShoppingItemEdit(
 {originKey:"weekly-menu:2026-12-21",fromRecipe:"Mole",quantityResolution:"equivalencia confirmada",equivalenceId:"eq-1",item:"Maíz"},
 {item:"Maíz",quantity:"700 g",status:"Comprado",notes:"Compré en el mercado"}
);
assert.equal(editedShopping.originKey,"weekly-menu:2026-12-21");
assert.equal(editedShopping.fromRecipe,"Mole");
assert.equal(editedShopping.quantityResolution,"equivalencia confirmada");
assert.equal(editedShopping.equivalenceId,"eq-1");
assert.equal(editedShopping.quantity,"700 g");
assert.equal(editedShopping.status,"Comprado");
assert.equal(editedShopping.notes,"Compré en el mercado");
const manualEdit=mergeShoppingItemEdit({item:"Sal"},{item:"Sal",quantity:"1 kg"});
assert.equal(manualEdit.originKey,undefined,"Manual items must not acquire a generated origin.");
