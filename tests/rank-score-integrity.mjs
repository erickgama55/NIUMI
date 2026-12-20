import assert from "node:assert/strict";
import { computeRankCompetitiveScore } from "../rank-engine.mjs";

const now = new Date("2026-12-20T12:00:00.000Z");
const rows = [
  { id: "nutrition-1", profileId: "owner", kind: "nutricion", createdAt: "2026-12-20T08:00:00.000Z" },
  { id: "nutrition-1", profileId: "owner", kind: "nutricion", createdAt: "2026-12-20T08:00:00.000Z" },
  { id: "nutrition-2", profileId: "owner", kind: "nutricion", createdAt: "2026-12-20T09:00:00.000Z" },
  { id: "hydration-1", profileId: "owner", kind: "hidratacion", createdAt: "2026-12-20T10:00:00.000Z" },
  { id: "exercise-1", profileId: "owner", kind: "ejercicio", createdAt: "2026-12-20T11:00:00.000Z" },
  { id: "future", profileId: "owner", kind: "checkin", createdAt: "2099-12-20T11:00:00.000Z" },
  { id: "foreign", profileId: "paty", kind: "ejercicio", createdAt: "2026-12-20T11:00:00.000Z" },
  { id: "invalid-date", profileId: "owner", kind: "ejercicio", createdAt: "not-a-date" }
];
const score = computeRankCompetitiveScore(rows, { now, profileId: "owner" });
assert.deepEqual(
  { xp: score.xp, weeklyXp: score.weeklyXp, seasonXp: score.seasonXp },
  { xp: 41, weeklyXp: 41, seasonXp: 41 },
  "RANK must deduplicate IDs, filter foreign/future/invalid records and apply per-kind limits"
);
assert.equal(score.tier, "Rookie");
assert.equal(score.seasonId, "season-13");

const capped = computeRankCompetitiveScore([
  ...Array.from({ length: 12 }, (_, index) => ({
    id: "daily-" + index,
    profileId: "owner",
    kind: "ejercicio",
    createdAt: "2026-12-20T08:" + String(index).padStart(2, "0") + ":00.000Z"
  }))
], { now, profileId: "owner" });
assert.equal(capped.xp, 20, "Only one exercise award is allowed per UTC day");

const invalidDate = new Date("invalid");
assert.throws(() => computeRankCompetitiveScore([], { now: invalidDate }), /valid date/i);

console.log("NIÚMI RANK competitive score integrity: PASS");
