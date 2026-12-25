import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
globalThis.crypto ||= webcrypto;
import {
  createFamilyRecipientKeyPair, createFamilyProfileKeyEnvelope,
  openFamilyProfileKeyEnvelope, FAMILY_PROFILE_KEY_ENVELOPE_INFO
} from "../family-profile-key-envelope.mjs";

const recipient = await createFamilyRecipientKeyPair();
const other = await createFamilyRecipientKeyPair();
const raw = Buffer.alloc(32, 0x5a).toString("base64");
const context = { ownerUid: "owner-uid", recipientUid: "recipient-uid",
  profileId: "paty", epoch: 3, keyVersion: 2 };
const envelope = await createFamilyProfileKeyEnvelope({
  rawProfileKey: raw, recipientPublicKey: recipient.publicKey, context
});
assert.equal(recipient.privateKey.extractable, false);
assert.equal(FAMILY_PROFILE_KEY_ENVELOPE_INFO.rawProfileKeyUploaded, false);
assert.equal(await openFamilyProfileKeyEnvelope({
  envelope, recipientPrivateKey: recipient.privateKey, expectedContext: context
}), raw);
await assert.rejects(() => openFamilyProfileKeyEnvelope({
  envelope, recipientPrivateKey: other.privateKey, expectedContext: context
}));
await assert.rejects(() => openFamilyProfileKeyEnvelope({
  envelope, recipientPrivateKey: recipient.privateKey,
  expectedContext: { ...context, recipientUid: "other-uid" }
}));
await assert.rejects(() => openFamilyProfileKeyEnvelope({
  envelope, recipientPrivateKey: recipient.privateKey,
  expectedContext: { ...context, profileId: "erick" }
}));
await assert.rejects(() => openFamilyProfileKeyEnvelope({
  envelope: { ...envelope, context: { ...envelope.context, keyVersion: 99 } },
  recipientPrivateKey: recipient.privateKey, expectedContext: context
}));
await assert.rejects(() => openFamilyProfileKeyEnvelope({
  envelope, recipientPrivateKey: recipient.privateKey,
  expectedContext: { ...context, ownerUid: "different-owner" }
}));
await assert.rejects(() => openFamilyProfileKeyEnvelope({
  envelope, recipientPrivateKey: recipient.privateKey,
  expectedContext: { ...context, epoch: 4 }
}));
await assert.rejects(() => openFamilyProfileKeyEnvelope({
  envelope: { ...envelope, context: { ...envelope.context, unexpected: true } },
  recipientPrivateKey: recipient.privateKey, expectedContext: context
}));
const tampered = { ...envelope, ciphertext: Buffer.alloc(48, 0).toString("base64") };
await assert.rejects(() => openFamilyProfileKeyEnvelope({
  envelope: tampered, recipientPrivateKey: recipient.privateKey, expectedContext: context
}));
await assert.rejects(() => createFamilyProfileKeyEnvelope({
  rawProfileKey: Buffer.alloc(16).toString("base64"),
  recipientPublicKey: recipient.publicKey, context
}), /Longitud/);
console.log("NIÚMI recipient-bound family profile key envelope: PASS");
