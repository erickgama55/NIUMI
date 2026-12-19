import { compareUpdatedAt, makeDeleteTombstone } from "./sync-core.mjs";

/**
 * Firestore compare-and-set transport. All conflict decisions and writes happen
 * inside Firestore transactions so concurrent devices cannot silently clobber
 * a newer encrypted envelope.
 */
export function createProfileFirestoreTransport({cloud,uid,doc,runTransaction}) {
  if(!cloud||typeof uid!=="string"||!uid||typeof doc!=="function"||typeof runTransaction!=="function") {
    throw new TypeError("Firestore profile transport requires cloud, uid, doc and runTransaction.");
  }
  const recordRef=id=>doc(cloud,"users",uid,"records",id);
  const preferenceRef=id=>doc(cloud,"users",uid,"preferences",id);
  return Object.freeze({
    async mergeRecord(documentId,operation) {
      if(!operation||typeof operation.profileId!=="string"||typeof operation.id!=="string"||
         typeof documentId!=="string"||documentId!==`profile:${operation.profileId}:record:${encodeURIComponent(operation.id)}`) {
        throw new Error("Invalid profile record document scope.");
      }
      const ref=recordRef(documentId);
      return runTransaction(cloud,async tx=>{
        const snap=await tx.get(ref),remote=snap.exists()?snap.data():null;
        if(operation.action==="delete") {
          // Tombstones are terminal in this sync protocol: stale devices cannot
          // replace a newer deletion with an older timestamp.
          if(remote?._deleted===true) return {outcome:"already-deleted",remote};
          if(!remote||compareUpdatedAt(operation,remote)>=0) {
            const tombstone={...makeDeleteTombstone(operation.id,operation.updatedAt),
              id:operation.id,logicalId:operation.id,profileId:operation.profileId,documentId};
            tx.set(ref,tombstone);
            return {outcome:"deleted",remote:tombstone};
          }
          return {outcome:"remote-wins",remote};
        }
        if(operation.action!=="upsert") throw new Error("Unsupported profile record operation.");
        // Restoring a tombstoned record requires a separate explicit restore
        // protocol; ordinary upserts can never resurrect deleted data.
        if(remote?._deleted===true) return {outcome:"already-deleted",remote};
        if(!remote||compareUpdatedAt(operation.payload,remote)>0) {
          const wire={...operation.payload,id:`${operation.profileId}::${encodeURIComponent(operation.id)}`,documentId};
          tx.set(ref,wire);
          return {outcome:"local-wins",remote:wire};
        }
        return {outcome:remote._deleted?"already-deleted":"remote-wins",remote};
      });
    },
    async mergePreference(documentId,operation) {
      if(!operation||typeof operation.profileId!=="string"||typeof operation.id!=="string"||
         typeof documentId!=="string"||documentId!==operation.id||
         !documentId.startsWith(`profile:${operation.profileId}:`)) {
        throw new Error("Invalid profile preference document scope.");
      }
      const ref=preferenceRef(documentId);
      return runTransaction(cloud,async tx=>{
        const snap=await tx.get(ref),remote=snap.exists()?snap.data():null;
        if(!remote||compareUpdatedAt(operation.payload,remote)>0) {
          tx.set(ref,operation.payload);
          return {outcome:"local-wins",remote:operation.payload};
        }
        return {outcome:"remote-wins",remote};
      });
    }
  });
}
