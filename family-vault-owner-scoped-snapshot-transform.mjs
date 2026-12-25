/**
 * Complete seven-dataset transformer for an authenticated owner migration snapshot.
 * It composes the profile and causal transformers and rejects any unassigned,
 * missing, or contradictory profile data before the coordinator can write staging.
 */
import {prepareFamilyOwnerScopedProfileRows} from "./family-vault-owner-scoped-staging.mjs";
import {prepareFamilyOwnerScopedCausalRows} from "./family-vault-owner-scoped-causal-staging.mjs";

export async function transformFamilyVaultOwnerMigrationSnapshot(snapshot,{profileKeyResolver}={}) {
  if(!snapshot||snapshot.format!=="NIUMI-FAMILY-OWNER-MIGRATION-SNAPSHOT"||snapshot.version!==1||
     typeof snapshot.ownerUid!=="string"||!snapshot.ownerUid||
     !Array.isArray(snapshot.profileIds)||!Array.isArray(snapshot.profiles)||
     typeof profileKeyResolver!=="function") {
    throw new Error("Snapshot integral de migración o resolvedor de claves inválido.");
  }
  const ids=new Set(snapshot.profileIds);
  if(!ids.has("owner")||ids.size!==snapshot.profileIds.length||snapshot.profiles.length!==ids.size||
     snapshot.profiles.some(item=>!item||!ids.has(item.profileId))||
     new Set(snapshot.profiles.map(item=>item.profileId)).size!==ids.size) {
    throw new Error("El manifiesto integral no coincide con los perfiles exportados.");
  }
  const datasets={records:[],preferences:[],outbox:[],inbox:[],clocks:[],cursors:[],tombstones:[]};
  for(const profileId of snapshot.profileIds) {
    const source=snapshot.profiles.find(item=>item.profileId===profileId);
    if(!source)throw new Error("Falta un perfil en el snapshot integral.");
    const key=await profileKeyResolver(profileId);
    const staged=await prepareFamilyOwnerScopedProfileRows({
      ownerUid:snapshot.ownerUid,profileId,profileKey:key,
      records:source.records,preferences:source.preferences,outbox:source.outbox
    });
    datasets.records.push(...staged.records);
    datasets.preferences.push(...staged.preferences);
    datasets.outbox.push(...staged.outbox);
  }
  const causal=await prepareFamilyOwnerScopedCausalRows({
    ownerUid:snapshot.ownerUid,snapshot:snapshot.causal,profileKeyResolver
  });
  for(const name of ["inbox","clocks","cursors","tombstones"])datasets[name].push(...causal[name]);
  return Object.freeze(Object.fromEntries(Object.entries(datasets).map(([name,rows])=>[name,Object.freeze(rows)])));
}
export const FAMILY_OWNER_SCOPED_SNAPSHOT_TRANSFORM=Object.freeze({
  version:1,datasets:Object.freeze(["records","preferences","outbox","inbox","clocks","cursors","tombstones"]),
  complete:true,writesIndexedDb:false,liveRoutingActivated:false
});
