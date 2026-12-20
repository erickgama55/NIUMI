import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { computeRankCompetitiveScore } from "../rank-engine.mjs";

// Import the actual Worker module without invoking its HTTP handler or network bindings.
const workerSource = await readFile(new URL("../rank-worker/worker.js", import.meta.url), "utf8");
const workerModule = await import("data:text/javascript;base64," + Buffer.from(workerSource).toString("base64"));
const { computeScore } = workerModule;

const now = new Date("2026-12-20T12:00:00.000Z");
const ownerRecords = [
  { id: "n1", profileId: "owner", kind: "nutricion", createdAt: "2026-12-20T08:00:00.000Z" },
  { id: "n1", profileId: "owner", kind: "nutricion", createdAt: "2026-12-20T08:00:00.000Z" },
  { id: "n2", profileId: "owner", kind: "nutricion", createdAt: "2026-12-20T08:01:00.000Z" },
  { id: "n3", profileId: "owner", kind: "nutricion", createdAt: "2026-12-20T08:02:00.000Z" },
  { id: "h1", profileId: "owner", kind: "hidratacion", createdAt: "2026-12-20T09:00:00.000Z" },
  { id: "h2", profileId: "owner", kind: "hidratacion", createdAt: "2026-12-20T09:01:00.000Z" },
  { id: "h3", profileId: "owner", kind: "hidratacion", createdAt: "2026-12-20T09:02:00.000Z" },
  { id: "e1", profileId: "owner", kind: "ejercicio", createdAt: "2026-12-20T10:00:00.000Z" },
  { id: "s1", profileId: "owner", kind: "sueno", createdAt: "2026-12-20T10:01:00.000Z" },
  { id: "old-week", profileId: "owner", kind: "checkin", createdAt: "2026-12-13T23:59:59.000Z" },
  { id: "foreign", profileId: "paty", kind: "ejercicio", createdAt: "2026-12-20T11:00:00.000Z" },
  { id: "future", profileId: "owner", kind: "checkin", createdAt: "2099-12-20T11:00:00.000Z" },
  { id: "invalid", profileId: "owner", kind: "ejercicio", createdAt: "not-a-date" },
  { id: "unknown", profileId: "owner", kind: "unknown", createdAt: "2026-12-20T11:00:00.000Z" }
];
const scoped = ownerRecords.filter(record => record.profileId === "owner");
const client = computeRankCompetitiveScore(ownerRecords, { now, profileId: "owner" });
const worker = computeScore(scoped, now);

assert.deepEqual(
  { xp: worker.xp, weeklyXp: worker.weeklyXp, seasonXp: worker.seasonXp, tier: worker.tier, seasonId: worker.seasonId },
  { xp: client.xp, weeklyXp: client.weeklyXp, seasonXp: client.seasonXp, tier: client.tier, seasonId: client.seasonId },
  "Client and Worker must produce identical global, weekly, seasonal and tier results"
);

for (const boundary of [
  new Date("2026-12-13T23:59:59.999Z"),
  new Date("2026-12-14T00:00:00.000Z"),
  new Date("2027-01-03T23:59:59.999Z"),
  new Date("2027-01-04T00:00:00.000Z")
]) {
  const clientBoundary = computeRankCompetitiveScore(ownerRecords, { now: boundary, profileId: "owner" });
  const workerBoundary = computeScore(scoped, boundary);
  assert.deepEqual(
    { xp: workerBoundary.xp, weeklyXp: workerBoundary.weeklyXp, seasonXp: workerBoundary.seasonXp, tier: workerBoundary.tier, seasonId: workerBoundary.seasonId },
    { xp: clientBoundary.xp, weeklyXp: clientBoundary.weeklyXp, seasonXp: clientBoundary.seasonXp, tier: clientBoundary.tier, seasonId: clientBoundary.seasonId },
    `Client and Worker must agree at UTC boundary ${boundary.toISOString()}`
  );
}

console.log("NIÚMI RANK client/Worker score parity, daily caps, deduplication and UTC boundaries: PASS");
