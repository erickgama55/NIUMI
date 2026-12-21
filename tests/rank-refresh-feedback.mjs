import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
const start = app.indexOf("async function refreshRankLeaderboards(refreshOwn=false){");
const end = app.indexOf("function bindRankWorkerControls(){", start);
assert.ok(start >= 0 && end > start, "RANK refresh handler must exist");
const refresh = app.slice(start, end);

assert.match(refresh, /const refreshResult=refreshOwn\?await callRankWorker\("rank-refresh",profileId\):null/);
assert.match(refresh, /refreshResult\?\.cached===true/, "The UI must distinguish cached scores from recalculated scores");
assert.match(refresh, /cooldownRemainingSeconds/, "The UI must explain the remaining cache cooldown");
assert.match(refresh, /Tu puntuación reciente se reutilizó/, "Cached refresh must not claim the score was recalculated");
assert.match(refresh, /Puntuación recalculada/, "A fresh refresh must report a recalculation");
assert.match(refresh, /Clasificaciones actualizadas/, "Leaderboard-only refresh must retain its own success message");

console.log("NIÚMI RANK refresh feedback: cached vs recalculated score status: PASS");
