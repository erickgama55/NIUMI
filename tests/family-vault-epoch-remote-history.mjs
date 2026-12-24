import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import {
  createFamilyVaultEpochManifest,
  reauthenticateFamilyVaultEpochProfileSet,
  familyVaultEpochManifestFingerprint
} from "../family-vault-epoch-crypto.mjs";
import { verifyFamilyVaultRemoteEpochHistory } from "../family-vault-epoch-remote-history.mjs";

const root = crypto.getRandomValues(new Uint8Array(32));
const material = await crypto.subtle.importKey("raw", root, "HKDF", false, ["deriveKey"]);
const vaultId = "vault-history-test-0001";
const genesis = await createFamilyVaultEpochManifest({
  epochKeyMaterial: material, vaultId, epochSequence: 1, previousEpochId: null,
  restoreFingerprint: "a".repeat(64), profileIds: ["owner"],
  createdAt: "2026-12-20T10:00:00.000Z"
});
const grown = await reauthenticateFamilyVaultEpochProfileSet(genesis, {
  epochKeyMaterial: material, profileIds: ["owner", "paty"]
});
const next = await createFamilyVaultEpochManifest({
  epochKeyMaterial: material, vaultId, epochSequence: 2, previousEpochId: genesis.epochId,
  restoreFingerprint: "b".repeat(64), profileIds: ["owner", "paty"],
  createdAt: "2026-12-21T10:00:00.000Z"
});
const fingerprint = await familyVaultEpochManifestFingerprint(next);
const manifests = [genesis, grown, next];
const remote = {
  async readEpochManifestsByEpochId(epochId, cursor = null, limit = 100) {
    const all = manifests.filter(item => item.epochId === epochId)
      .map(async manifest => ({ fingerprint: await familyVaultEpochManifestFingerprint(manifest), manifest }));
    const docs = await Promise.all(all);
    const offset = cursor ? Number(cursor) : 0;
    const page = docs.slice(offset, offset + limit);
    return { documents: page, nextCursor: offset + limit < docs.length ? String(offset + limit) : null };
  }
};
const head = {
  application: "NIUMI-FAMILY-EPOCH-HEAD", version: 1, vaultId,
  epochId: next.epochId, epochSequence: 2, previousEpochId: genesis.epochId,
  manifestFingerprint: fingerprint, updatedAt: next.createdAt
};
const verified = await verifyFamilyVaultRemoteEpochHistory({
  remote, epochState: { head, manifest: next },
  epochKeyMaterial: material, expectedVaultId: vaultId
});
assert.equal(verified.verified, true);
assert.equal(verified.currentEpochSequence, 2);
assert.deepEqual(verified.history.map(item => item.epochSequence), [2, 1]);
assert.equal(verified.history[1].profileIds.join(","), "owner,paty",
  "the authenticated history should retain the maximal profile set for a grown epoch");

await assert.rejects(() => verifyFamilyVaultRemoteEpochHistory({
  remote, epochState: { head: { ...head, manifestFingerprint: "f".repeat(64) }, manifest: next },
  epochKeyMaterial: material, expectedVaultId: vaultId
}), /huella/);
const wrongMaterial = await crypto.subtle.importKey(
  "raw", crypto.getRandomValues(new Uint8Array(32)), "HKDF", false, ["deriveKey"]
);
await assert.rejects(() => verifyFamilyVaultRemoteEpochHistory({
  remote, epochState: { head, manifest: next },
  epochKeyMaterial: wrongMaterial, expectedVaultId: vaultId
}), /autenticación/);

const missingRemote = {
  async readEpochManifestsByEpochId(epochId) {
    return { documents: epochId === next.epochId
      ? [{ fingerprint, manifest: next }] : [], nextCursor: null };
  }
};
await assert.rejects(() => verifyFamilyVaultRemoteEpochHistory({
  remote: missingRemote, epochState: { head, manifest: next },
  epochKeyMaterial: material, expectedVaultId: vaultId
}), /incompleta/);

const forkedGrowth = await reauthenticateFamilyVaultEpochProfileSet(genesis, {
  epochKeyMaterial: material, profileIds: ["owner", "monse"]
});
const forkedManifests = [genesis, grown, forkedGrowth, next];
const forkedRemote = {
  async readEpochManifestsByEpochId(epochId) {
    const documents = [];
    for (const manifest of forkedManifests) if (manifest.epochId === epochId) {
      documents.push({ fingerprint: await familyVaultEpochManifestFingerprint(manifest), manifest });
    }
    return { documents, nextCursor: null };
  }
};
await assert.rejects(() => verifyFamilyVaultRemoteEpochHistory({
  remote: forkedRemote, epochState: { head, manifest: next },
  epochKeyMaterial: material, expectedVaultId: vaultId
}), /bifurcación/);

const tamperedRemote = {
  async readEpochManifestsByEpochId(epochId) {
    const item = manifests.find(manifest => manifest.epochId === epochId);
    if (!item) return { documents: [], nextCursor: null };
    return { documents: [{ fingerprint: await familyVaultEpochManifestFingerprint(item),
      manifest: { ...item, restoreFingerprint: "c".repeat(64) } }], nextCursor: null };
  }
};
await assert.rejects(() => verifyFamilyVaultRemoteEpochHistory({
  remote: tamperedRemote, epochState: { head, manifest: next },
  epochKeyMaterial: material, expectedVaultId: vaultId
}), /huella/);

console.log("NIÚMI authenticated remote epoch history: PASS");
