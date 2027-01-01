import assert from "node:assert/strict";
import { buildDailyTrainingSessions, trainingLocalDayKey } from "../training-daily-session.mjs";
import { buildTrainingProgress } from "../training-progress.mjs";

const now = new Date("2026-12-31T18:00:00");
const records = [
  { id: "a", profileId: "owner", kind: "ejercicio", createdAt: "2026-12-31T09:00:00", source: "training-today",
    data: { exerciseSets: [{ exerciseId: "press", name: "Press de pecho", sets: [
      { reps: 10, load: 20, rir: 2 }, { reps: 9, load: 20, rir: 1 },
    ] }] } },
  { id: "weighted-pullup", profileId: "owner", kind: "ejercicio", createdAt: "2026-12-31T11:00:00", source: "training-today", data: { exerciseSets: [{ name: "Dominadas", sets: [{ reps: 8, load: null, addedLoad: 10 }, { reps: 7, load: null, addedLoad: 12.5 }] }] } },
  { id: "b", profileId: "owner", kind: "ejercicio", createdAt: "2026-12-31T12:00:00", source: "manual",
    data: { exercises: [{ exerciseId: "row", name: "Remo", sets: 3, reps: "12", load: 30 }] } },
  { id: "c", profileId: "other", kind: "ejercicio", createdAt: "2026-12-31T13:00:00",
    data: { activity: "Otro perfil" } },
  { id: "future", profileId: "owner", kind: "ejercicio", createdAt: "2027-01-01T10:00:00",
    data: { activity: "Futuro" } },
  { id: "a", profileId: "owner", kind: "ejercicio", createdAt: "2026-12-31T09:00:00",
    data: { activity: "Duplicado de sync" } },
  { id: "d", profileId: "owner", kind: "ejercicio", createdAt: "2026-12-30T15:00:00",
    data: { activity: "Sentadilla", sets: 2, reps: "8", load: 40 } },
];

const sessions = buildDailyTrainingSessions({ records, profileId: "owner", now });
assert.equal(sessions.length, 2, "one daily session per local date");
assert.equal(sessions[0].date, "2026-12-31");
assert.equal(sessions[0].sourceCount, 3, "manual, generated and weighted-bodyweight records consolidate");
assert.equal(sessions[0].exerciseCount, 3);
assert.equal(sessions[0].completedSetCount, 7);
const pullupProgress = buildTrainingProgress({ records, profileId: "owner", now, exerciseName: "Dominadas" });
assert.equal(pullupProgress.history[0].reps, "8,7", "bodyweight reps remain visible without an external load");
assert.equal(pullupProgress.history[0].addedLoad, null, "different added loads per set are not collapsed into one false value");
assert.deepEqual(pullupProgress.history[0].addedLoads, [10, 12.5], "per-set added loads remain available in progression history");
assert.equal(sessions[0].exercises[0].sets[0].rir, 2);
assert.equal(sessions[1].date, "2026-12-30");
assert.equal(trainingLocalDayKey(new Date(2026, 11, 31, 23, 30)), "2026-12-31");
assert.equal(buildDailyTrainingSessions({ records, profileId: "other", now })[0].exerciseCount, 1);
console.log("training-daily-session: OK");
