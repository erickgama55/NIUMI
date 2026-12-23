import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = resolve(process.cwd());
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
    if (pathname === "/") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end("<!doctype html><title>NIÚMI IndexedDB native test</title><main>ready</main>");
      return;
    }
    const file = resolve(root, "." + pathname);
    if (!(file === root || file.startsWith(root + sep)) || extname(file) !== ".mjs") {
      response.writeHead(403); response.end("Forbidden"); return;
    }
    const bytes = await readFile(file);
    response.writeHead(200, {
      "content-type": "text/javascript; charset=utf-8",
      "cache-control": "no-store"
    });
    response.end(bytes);
  } catch {
    response.writeHead(404); response.end("Not found");
  }
});
await new Promise(resolveListen => server.listen(0, "127.0.0.1", resolveListen));
const address = server.address();
const baseUrl = `http://127.0.0.1:${address.port}`;
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(baseUrl);
  const result = await page.evaluate(async () => {
    const { createProfileNamespaceAdapter } = await import("/family-vault-runtime.mjs");
    const dbName = "niumi-native-indexeddb-" + crypto.randomUUID();
    const open = indexedDB.open(dbName, 1);
    open.onupgradeneeded = () => {
      const db = open.result;
      const records = db.createObjectStore("profileVaultRecords", { keyPath: "id" });
      records.createIndex("uniqueToken", "token", { unique: true });
      db.createObjectStore("profileVaultPreferences", { keyPath: "id" });
      db.createObjectStore("profileVaultOutbox", { keyPath: "id" });
      db.createObjectStore("profileVaultInbox", { keyPath: "id" });
      db.createObjectStore("profileVaultClocks", { keyPath: "id" });
    };
    const db = await new Promise((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const adapter = createProfileNamespaceAdapter(db);
    const packet = { version: 1, ciphertext: "opaque-browser-test" };
    const stable = value => Array.isArray(value)
      ? `[${value.map(stable).join(",")}]`
      : value && typeof value === "object"
        ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`
        : JSON.stringify(value);
    const inboxId = "owner::outbox:native-atomicity";
    const clockId = "clock:native-atomicity";
    const initialClock = {
      id: clockId, version: 1, clock: { "device-a": 1 },
      lastApplied: { opId: "outbox:prior", action: "upsert", entity: "record", clock: { "device-a": 1 } },
      frontier: [{ opId: "outbox:prior", action: "upsert", entity: "record", clock: { "device-a": 1 } }]
    };
    const seed = db.transaction(["profileVaultRecords", "profileVaultInbox", "profileVaultClocks"], "readwrite");
    seed.objectStore("profileVaultRecords").put({
      id: "existing", encrypted: true, envelope: { ciphertext: "seed" }, token: "collision"
    });
    seed.objectStore("profileVaultInbox").put({
      id: inboxId, opId: "outbox:native-atomicity", profileId: "owner",
      kind: "family-outbox-v1", familyEncrypted: true, packet, status: "pending"
    });
    seed.objectStore("profileVaultClocks").put(initialClock);
    await new Promise((resolve, reject) => {
      seed.oncomplete = resolve;
      seed.onabort = () => reject(seed.error || new Error("Seed transaction aborted"));
      seed.onerror = () => reject(seed.error || new Error("Seed transaction failed"));
    });
    const inboxUpdate = {
      id: inboxId, expectedOpId: "outbox:native-atomicity", expectedProfileId: "owner",
      expectedPacketFingerprint: stable(packet), status: "applied"
    };
    const causalStateUpdate = {
      id: clockId, profileId: "owner",
      operation: { opId: "outbox:native-atomicity", entity: "record", action: "upsert", id: "native-atomicity-record", clock: { "device-a": 2 } }
    };
    let rejected = false;
    try {
      await adapter.applyBatchWithInbox({
        puts: [{ store: "vaultRecords", row: {
          id: "must-rollback", encrypted: true, envelope: { ciphertext: "new" }, token: "collision"
        }}],
        inboxUpdate, causalStateUpdate
      });
    } catch { rejected = true; }
    if (!rejected) throw new Error("Native IndexedDB uniqueness violation did not reject.");
    const read = async (storeName, key) => {
      const tx = db.transaction(storeName, "readonly");
      const request = tx.objectStore(storeName).get(key);
      const value = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error || new Error("Read transaction aborted"));
        tx.onerror = () => reject(tx.error || new Error("Read transaction failed"));
      });
      return value;
    };
    if (await read("profileVaultRecords", "must-rollback") !== undefined) throw new Error("Domain row leaked after abort.");
    if ((await read("profileVaultInbox", inboxId)).status !== "pending") throw new Error("Inbox status did not roll back.");
    const rolledBackClock = await read("profileVaultClocks", clockId);
    if (JSON.stringify(rolledBackClock) !== JSON.stringify(initialClock)) throw new Error("Causal clock/frontier did not roll back.");
    const retry = await adapter.applyBatchWithInbox({
      puts: [{ store: "vaultRecords", row: {
        id: "must-rollback", encrypted: true, envelope: { ciphertext: "new" }, token: "unique-after-retry"
      }}],
      inboxUpdate, causalStateUpdate
    });
    if (retry.status !== "applied") throw new Error("Retry did not apply after native transaction rollback.");
    if ((await read("profileVaultRecords", "must-rollback")).envelope.ciphertext !== "new") throw new Error("Retry domain row missing.");
    if ((await read("profileVaultInbox", inboxId)).status !== "applied") throw new Error("Retry inbox status missing.");
    const appliedClock = await read("profileVaultClocks", clockId);
    if (appliedClock.lastApplied.clock["device-a"] !== 2 || appliedClock.frontier.length !== 1) {
      throw new Error("Retry causal state was not committed.");
    }
    db.close();
    await new Promise((resolve, reject) => {
      const deletion = indexedDB.deleteDatabase(dbName);
      deletion.onsuccess = resolve;
      deletion.onerror = () => reject(deletion.error);
      deletion.onblocked = () => reject(new Error("Native IndexedDB cleanup blocked."));
    });
    return "Native browser IndexedDB transaction abort/rollback and retry: PASS";
  });
  assert.equal(result, "Native browser IndexedDB transaction abort/rollback and retry: PASS");
  console.log(result);
} finally {
  await browser?.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
