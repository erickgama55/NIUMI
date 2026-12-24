/**
 * IndexedDB persistence adapter for the encrypted family-vault inbox.
 *
 * Inbox packets are stored separately from the outbound queue. A page and its
 * opaque cursor are committed in one readwrite transaction. No packet is
 * decrypted and no application data is exposed by this adapter.
 */
const PROFILE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const OPERATION_ID = /^outbox:[a-f0-9]{64}$/;
const STORE = "profileVaultInbox";
const META = "vaultMeta";
const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
};
const requestValue = request => new Promise((resolve,reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error("Error de IndexedDB."));
});
const transactionDone = tx => new Promise((resolve,reject) => {
  tx.oncomplete = resolve;
  tx.onabort = () => reject(tx.error || new Error("Transacción IndexedDB abortada."));
  tx.onerror = () => reject(tx.error || new Error("Error de transacción IndexedDB."));
});
function assertProfile(profileId) {
  if (typeof profileId !== "string" || !PROFILE_ID.test(profileId)) throw new Error("Identificador de perfil inválido.");
}
function inboxId(profileId,opId) { return `${profileId}::${opId}`; }
function cursorId(profileId) { return `familyVaultInboxCursor:${profileId}`; }
function assertInboxRow(profileId,row) {
  if (!row || row.profileId !== profileId || row.kind !== "family-outbox-v1" ||
      row.familyEncrypted !== true || !row.packet || typeof row.opId !== "string" ||
      !OPERATION_ID.test(row.opId) || typeof row.packet !== "object" || Array.isArray(row.packet)) {
    throw new Error("El inbox solo admite sobres cifrados del perfil activo.");
  }
}
export function createIndexedDbFamilyVaultInboxAdapter(db) {
  if (!db || typeof db.transaction !== "function" ||
      !db.objectStoreNames?.contains?.(STORE) || !db.objectStoreNames?.contains?.(META)) {
    throw new Error("IndexedDB no contiene los almacenes de inbox requeridos.");
  }
  return {
    async getInboxCursor(profileId) {
      assertProfile(profileId);
      const tx=db.transaction(META,"readonly"),done=transactionDone(tx);
      const row=await requestValue(tx.objectStore(META).get(cursorId(profileId)));
      await done;
      return row?.value ?? null;
    },
    async acceptInboxAndCursor(profileId,rows,cursor,expectedCursor,expectedEpoch=null) {
      assertProfile(profileId);
      if (!Array.isArray(rows) || rows.length > 100) throw new Error("Lote de inbox inválido.");
      if (cursor !== null && cursor !== undefined &&
          (typeof cursor !== "string" || cursor.length > 2048)) throw new Error("Cursor inválido.");
      const expectedEpochId=typeof expectedEpoch==="string"?expectedEpoch:expectedEpoch?.manifest?.epochId;
      if(expectedEpoch!==null&&typeof expectedEpoch==="string"&&!/^[0-9a-f]{64}$/.test(expectedEpoch)) {
        throw new Error("Identificador de época esperado inválido para aceptar inbox.");
      }
      if(expectedEpoch!==null&&typeof expectedEpoch==="object"&&
         (!/^[0-9a-f]{64}$/.test(expectedEpochId||"")||
          !Number.isSafeInteger(expectedEpoch?.manifest?.epochSequence)||expectedEpoch.manifest.epochSequence<1||
          !/^[0-9a-f]{64}$/.test(expectedEpoch?.fingerprint||"")||
          !expectedEpoch.manifest.profileIds?.includes(profileId))) {
        throw new Error("Snapshot de época autenticada inválido para aceptar inbox.");
      }
      for (const row of rows) {
        assertInboxRow(profileId,row);
        if (expectedEpoch!==null&&row.epochId!==expectedEpochId) {
          throw new Error("El inbox rechazó una operación de época antigua o sin época.");
        }
      }
      const tx=db.transaction([STORE,META],"readwrite"),done=transactionDone(tx);
      const inbox=tx.objectStore(STORE),meta=tx.objectStore(META);
      try {
        if (arguments.length < 4) {
          throw new Error("El cursor esperado es obligatorio para aceptar una página de inbox.");
        }
        if(expectedEpoch!==null&&typeof expectedEpoch==="object") {
          // The epoch check shares the readwrite transaction with inbox rows
          // and cursor. A restore/profile-set change cannot slip between the
          // preflight validation and durable acceptance of this remote page.
          const epochRecord=await requestValue(meta.get("familyVaultEpoch"));
          if(epochRecord?.value?.manifest?.epochId!==expectedEpoch.manifest.epochId||
             epochRecord?.value?.manifest?.epochSequence!==expectedEpoch.manifest.epochSequence||
             epochRecord?.value?.fingerprint!==expectedEpoch.fingerprint) {
            throw new Error("La época activa cambió antes de aceptar el inbox; página rechazada sin avanzar cursor.");
          }
        }
        {
          const current=await requestValue(meta.get(cursorId(profileId)));
          if ((current?.value ?? null) !== (expectedCursor ?? null)) {
            throw new Error("Cursor de inbox obsoleto; se rechazó la página remota.");
          }
        }
        for (const row of rows) {
          const id=inboxId(profileId,row.opId);
          const existing=await requestValue(inbox.get(id));
          const stored={...row,id};
          // Ignore local processing metadata when comparing immutable remote identity.
          // Re-delivery after processing must preserve the terminal inbox status.
          const remoteIdentity=row=>({opId:row?.opId,profileId:row?.profileId,kind:row?.kind,
            familyEncrypted:row?.familyEncrypted,packet:row?.packet,createdAt:row?.createdAt,epochId:row?.epochId??null});
          if (existing && stable(remoteIdentity(existing))!==stable(remoteIdentity(stored))) {
            try { tx.abort(); } catch {}
            throw new Error("Colisión de identidad de operación en el inbox.");
          }
          if (!existing) inbox.put(stored);
        }
        meta.put({id:cursorId(profileId),value:cursor ?? null});
      } catch (error) {
        try { tx.abort(); } catch {}
        try { await done; } catch {}
        throw error;
      }
      await done;
    },
    async listInbox(profileId,limit=50) {
      assertProfile(profileId);
      if (!Number.isInteger(limit)||limit<1||limit>100) throw new RangeError("El límite del inbox debe estar entre 1 y 100.");
      const tx=db.transaction(STORE,"readonly"),done=transactionDone(tx);
      const all=await requestValue(tx.objectStore(STORE).getAll());
      await done;
      return (all||[]).filter(row=>row?.profileId===profileId)
        .sort((a,b)=>a.opId.localeCompare(b.opId)).slice(0,limit)
        .map(({id,...row})=>row);
    }
  };
}
