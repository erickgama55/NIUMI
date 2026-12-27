/** Recipient-local bridge for the shared encrypted namespace. */
const PROFILE=/^[A-Za-z0-9_-]{1,128}$/;
const OP=/^outbox:[0-9a-f]{64}$/;
const DOC=/^op_[0-9a-f]{64}$/;
const stable=v=>Array.isArray(v)?`[${v.map(stable).join(",")}]`:v&&typeof v==="object"?`{${Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+stable(v[k])).join(",")}}`:JSON.stringify(v);
export function createFamilyVaultRecipientSyncLocalAdapter({storage}={}){
 const adapter=storage?.adapter;
 if(!storage||!adapter||typeof adapter.list!=="function"||typeof adapter.remove!=="function"||
    typeof adapter.acceptInboxPage!=="function"||typeof adapter.applyAuthenticatedInboxOperation!=="function")
   throw new TypeError("El almacenamiento compartido destinatario no ofrece el protocolo causal requerido.");
 const assertProfile=id=>{if(id!==storage.profileId||!PROFILE.test(id))throw new Error("Perfil destinatario fuera de la concesión activa.");};
 return Object.freeze({
  async listPending(profileId,limit){assertProfile(profileId);if(!Number.isInteger(limit)||limit<1||limit>100)throw new RangeError("Límite de salida inválido.");
   const rows=await adapter.list("outbox");return rows.filter(r=>r?.profileId===profileId&&r.kind==="family-outbox-v1"&&r.familyEncrypted===true&&r.packet).slice(0,limit);},
  async markUploaded(profileId,opId,documentId){assertProfile(profileId);if(!OP.test(opId||"")||!DOC.test(documentId||""))throw new Error("Confirmación de subida inválida.");
   const rows=await adapter.list("outbox"),row=rows.find(r=>r?.opId===opId&&r.profileId===profileId);
   if(!row)throw new Error("La operación local desapareció antes de confirmar su subida; se conserva el estado y se requiere reintentar.");
   if(row.kind!=="family-outbox-v1"||row.familyEncrypted!==true||!row.packet||row.packet.recordId!==opId)
    throw new Error("La operación local cambió o dejó de ser un sobre cifrado válido; no se confirma su eliminación.");
   await adapter.remove("outbox",opId);},
  async getCursor(profileId){assertProfile(profileId);const row=await adapter.get("cursors","familyVaultInboxCursor:"+profileId);return row?.value??null;},
  async acceptInboxAndCursor(profileId,rows,cursor,expectedCursor){assertProfile(profileId);return adapter.acceptInboxPage(rows,cursor,expectedCursor);},
  async applyPending(profileId,limit=50){
   assertProfile(profileId);if(!Number.isInteger(limit)||limit<1||limit>100)throw new RangeError("Límite de inbox inválido.");
   const pending=(await adapter.list("inbox")).filter(r=>r?.profileId===profileId&&(!r.status||r.status==="pending")).slice(0,limit);
   if(!pending.length)return Object.freeze({authenticated:0,applied:0,ignored:0,conflicts:0,processed:0});
   if(typeof storage.authenticateInboxRows!=="function")throw new Error("No existe autenticador de operaciones para el perfil compartido.");
   const authenticated=await storage.authenticateInboxRows(pending);
   if(!Array.isArray(authenticated)||authenticated.length!==pending.length)throw new Error("La autenticación destinataria no devolvió el lote completo.");
   const byId=new Map(pending.map(r=>[r.opId,r])),seen=new Set(),counts={applied:0,ignored:0,conflict:0};
   for(const item of authenticated){
    if(!item||typeof item.inboxOpId!=="string"||seen.has(item.inboxOpId)||!byId.has(item.inboxOpId)||item.operation?.profileId!==profileId)throw new Error("Operación autenticada ajena o duplicada.");
    seen.add(item.inboxOpId);const operation=item.operation,row=byId.get(item.inboxOpId),dataset=operation.entity==="record"?"records":"preferences";
    if(!["record","preference"].includes(operation.entity)||!["upsert","delete"].includes(operation.action))throw new Error("Tipo de operación autenticada no permitido.");
    const puts=operation.action==="upsert"?[{dataset,logicalId:operation.id,value:operation.payload}]:[];
    const deletes=operation.action==="delete"?[{dataset,logicalId:operation.id}]:[];
    const result=await adapter.applyAuthenticatedInboxOperation({opId:item.inboxOpId,packetFingerprint:stable(row.packet),operation,puts,deletes,causalId:operation.entity+":"+operation.id});
    if(!Object.hasOwn(counts,result?.status))throw new Error("El almacenamiento no confirmó un estado terminal causal válido.");
    counts[result.status]++;
   }
   return Object.freeze({authenticated:authenticated.length,applied:counts.applied,ignored:counts.ignored,conflicts:counts.conflict,processed:counts.applied+counts.ignored+counts.conflict});
  }
 });
}
