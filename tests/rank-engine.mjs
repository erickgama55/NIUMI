import assert from "node:assert/strict";
import { buildRankLeaderboard, buildRankLeaderboards, buildRankSnapshot, getRankSeason, getRankTier, sanitizeRankAlias } from "../rank-engine.mjs";

assert.deepEqual(sanitizeRankAlias("ERICK_07"), { valid: true, alias: "ERICK_07" });
assert.equal(sanitizeRankAlias("A").valid, false);
assert.equal(sanitizeRankAlias("alias con espacios").valid, false);
assert.equal(sanitizeRankAlias("<admin>").valid, false);

assert.equal(getRankTier(0).name, "Rookie");
assert.equal(getRankTier(250).name, "Bronze");
assert.equal(getRankTier(9500).name, "Legend");
assert.equal(getRankTier(900).xpToNext, 200);
assert.equal(getRankTier(-5).xp, 0);

const now = new Date("2026-12-19T12:00:00Z");
const season = getRankSeason(now);
assert.equal(season.id, "season-13");
assert.equal(season.startsAt, "2026-12-07");
assert.equal(season.endsAt, "2027-01-03");
assert.equal(season.daysRemaining, 16);

const records = [
  { id: "food-1", kind: "nutricion", createdAt: "2026-12-18T08:00:00Z", profileId: "owner" },
  { id: "move-1", kind: "ejercicio", createdAt: "2026-12-19T08:00:00Z", profileId: "owner" },
  { id: "other", kind: "ejercicio", createdAt: "2026-12-19T08:00:00Z", profileId: "paty" }
];
const owner = buildRankSnapshot(records, { now, profileId: "owner" });
assert.equal(owner.xp, 28);
assert.equal(owner.weeklyXp, 28);
assert.equal(owner.seasonXp, 28);
assert.equal(owner.tier.name, "Rookie");
assert.equal(buildRankSnapshot(records, { now, profileId: "paty" }).xp, 20);

const leaderboard = buildRankLeaderboard([
  { uid: "u1", alias: "ALFA_01", xp: 600 },
  { uid: "u2", alias: "BETA_02", xp: 250 },
  { uid: "u3", alias: "INVALID ALIAS", xp: 9999 },
  { uid: "u4", alias: "GAMMA_03", xp: 600 },
  { uid: "u1", alias: "DUPLICATE", xp: 9999 }
]);
assert.deepEqual(leaderboard.map(row => row.position), [1, 2, 3]);
assert.deepEqual(leaderboard.map(row => row.alias), ["ALFA_01", "GAMMA_03", "BETA_02"]);
assert.ok(leaderboard.every(row => !("uid" in row)));
assert.equal(buildRankLeaderboard([
  { uid: "u1", alias: "ALFA_01", xp: 600, publicVisible: false },
  { uid: "u2", alias: "BETA_02", xp: 250, publicVisible: true }
], { visibility: "opt-in" }).length, 1);

console.log("NIÚMI RANK engine: aliases, rank tiers, seasons, period XP, profile isolation and privacy-safe leaderboard projection: PASS");

const periodEntries = [
  { uid: "p1", alias: "ALFA_01", xp: 900, weeklyXp: 20, seasonXp: 120 },
  { uid: "p2", alias: "BETA_02", xp: 400, weeklyXp: 80, seasonXp: 40 },
  { uid: "p3", alias: "GAMMA_03", xp: 600, weeklyXp: 50, seasonXp: 100 }
];
assert.deepEqual(buildRankLeaderboard(periodEntries, { period: "global" }).map(row => row.alias), ["ALFA_01", "GAMMA_03", "BETA_02"]);
assert.deepEqual(buildRankLeaderboard(periodEntries, { period: "weekly" }).map(row => row.alias), ["BETA_02", "GAMMA_03", "ALFA_01"]);
assert.deepEqual(buildRankLeaderboard(periodEntries, { period: "season" }).map(row => row.alias), ["ALFA_01", "GAMMA_03", "BETA_02"]);
assert.deepEqual(Object.keys(buildRankLeaderboards(periodEntries)), ["global", "weekly", "season"]);
assert.throws(() => buildRankLeaderboard(periodEntries, { period: "monthly" }), RangeError);
assert.equal(buildRankLeaderboard([{ uid: "p4", alias: "DELTA_04", xp: 999, weeklyXp: 0 }], { period: "weekly" })[0].xp, 0);
console.log("NIÚMI RANK periods: independent global, weekly and seasonal ordering: PASS");
