import { buildGamificationSnapshot } from "./gamification.mjs";

const DAY_MS = 86400000;
const SEASON_LENGTH_DAYS = 28;
const SEASON_EPOCH = Date.UTC(2026, 0, 5);
const RANK_TIERS = Object.freeze([
  { id: "rookie", name: "Rookie", minXp: 0 },
  { id: "bronze", name: "Bronze", minXp: 250 },
  { id: "silver", name: "Silver", minXp: 600 },
  { id: "gold", name: "Gold", minXp: 1100 },
  { id: "platinum", name: "Platinum", minXp: 1800 },
  { id: "diamond", name: "Diamond", minXp: 2700 },
  { id: "elite", name: "Elite", minXp: 3900 },
  { id: "master", name: "Master", minXp: 5400 },
  { id: "grandmaster", name: "Grandmaster", minXp: 7200 },
  { id: "legend", name: "Legend", minXp: 9500 }
]);

const validDate = value => {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
};
const utcDay = value => {
  const date = validDate(value);
  return date ? Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) : null;
};
const dateKey = value => {
  const date = validDate(value);
  return date ? date.toISOString().slice(0, 10) : "";
};
const mondayStart = value => {
  const day = utcDay(value);
  if (day === null) return null;
  const weekday = new Date(day).getUTCDay();
  return day - ((weekday + 6) % 7) * DAY_MS;
};

export function sanitizeRankAlias(value) {
  const alias = String(value ?? "").trim().normalize("NFKC");
  if (alias.length < 3 || alias.length > 20) return { valid: false, alias: "", reason: "length" };
  if (!/^[a-zA-Z0-9_-]+$/.test(alias)) return { valid: false, alias: "", reason: "characters" };
  return { valid: true, alias };
}

export function getRankTier(xp = 0) {
  const safeXp = Number.isFinite(Number(xp)) ? Math.max(0, Math.floor(Number(xp))) : 0;
  let index = 0;
  for (let i = 1; i < RANK_TIERS.length; i += 1) {
    if (safeXp < RANK_TIERS[i].minXp) break;
    index = i;
  }
  const current = RANK_TIERS[index];
  const next = RANK_TIERS[index + 1] || null;
  const range = next ? next.minXp - current.minXp : 0;
  const progress = next ? Math.max(0, Math.min(100, ((safeXp - current.minXp) / range) * 100)) : 100;
  return {
    ...current,
    xp: safeXp,
    next: next ? { ...next } : null,
    xpToNext: next ? Math.max(0, next.minXp - safeXp) : 0,
    progress: Math.round(progress)
  };
}

export function getRankSeason(value = new Date()) {
  const day = utcDay(value);
  if (day === null) throw new TypeError("RANK requires a valid date.");
  const seasonIndex = Math.floor((day - SEASON_EPOCH) / (SEASON_LENGTH_DAYS * DAY_MS));
  const startMs = SEASON_EPOCH + seasonIndex * SEASON_LENGTH_DAYS * DAY_MS;
  const endMs = startMs + (SEASON_LENGTH_DAYS - 1) * DAY_MS;
  return {
    id: `season-${seasonIndex + 1}`,
    number: seasonIndex + 1,
    startsAt: new Date(startMs).toISOString().slice(0, 10),
    endsAt: new Date(endMs).toISOString().slice(0, 10),
    daysRemaining: Math.max(0, Math.floor((endMs - day) / DAY_MS) + 1)
  };
}

export function buildRankSnapshot(records, { now = new Date(), profileId } = {}) {
  const snapshot = buildGamificationSnapshot(records, { now, profileId });
  const today = utcDay(now);
  const weekStart = mondayStart(now);
  const season = getRankSeason(now);
  const seasonStart = Date.parse(`${season.startsAt}T00:00:00.000Z`);
  const weekXp = snapshot.awards.reduce((sum, award) => {
    const day = Date.parse(`${award.day}T00:00:00.000Z`);
    return day >= weekStart && day <= today ? sum + award.points : sum;
  }, 0);
  const seasonXp = snapshot.awards.reduce((sum, award) => {
    const day = Date.parse(`${award.day}T00:00:00.000Z`);
    return day >= seasonStart && day <= today ? sum + award.points : sum;
  }, 0);
  const tier = getRankTier(snapshot.xp);
  return {
    xp: snapshot.xp,
    weeklyXp: weekXp,
    seasonXp,
    tier,
    season,
    badges: snapshot.badges,
    unlockedBadges: snapshot.unlockedBadges,
    totalBadges: snapshot.totalBadges,
    missions: snapshot.missions,
    awards: snapshot.awards,
    weekActiveDays: snapshot.weekActiveDays,
    weekGoal: snapshot.weekGoal,
    weekProgress: snapshot.weekProgress
  };
}

export function buildRankLeaderboard(entries, { limit = 100, visibility = "all", period = "global" } = {}) {
  const periodFields = { global: "xp", weekly: "weeklyXp", season: "seasonXp" };
  const scoreField = periodFields[period];
  if (!scoreField) throw new RangeError("Unsupported RANK leaderboard period.");
  const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 100)));
  const unique = new Map();
  for (const entry of entries || []) {
    if (!entry || typeof entry.uid !== "string" || !entry.uid || unique.has(entry.uid)) continue;
    if (visibility === "opt-in" && entry.publicVisible !== true) continue;
    const alias = sanitizeRankAlias(entry.alias);
    const score = Number(entry[scoreField] ?? (period === "global" ? entry.xp : 0));
    if (!alias.valid || !Number.isSafeInteger(score) || score < 0) continue;
    unique.set(entry.uid, { alias: alias.alias, xp: score, tier: getRankTier(score).name });
  }
  return [...unique.values()]
    .sort((a, b) => b.xp - a.xp || a.alias.localeCompare(b.alias, "en"))
    .slice(0, safeLimit)
    .map((entry, index) => ({ position: index + 1, alias: entry.alias, xp: entry.xp, tier: entry.tier }));
}

export function buildRankLeaderboards(entries, { limit = 100, visibility = "all" } = {}) {
  return {
    global: buildRankLeaderboard(entries, { limit, visibility, period: "global" }),
    weekly: buildRankLeaderboard(entries, { limit, visibility, period: "weekly" }),
    season: buildRankLeaderboard(entries, { limit, visibility, period: "season" })
  };
}
