import assert from "node:assert/strict";
import { buildDailyTrainingSessions, trainingLocalDayKey } from "../training-daily-session.mjs";

const now = new Date("2026-12-31T18:00:00");
const records = [
  { id: "a", profileId: "owner", kind: "ejercicio", createdAt: "2026-12-31T09:00:00", source: "training-today",
    data: { exerciseSets: [{ exerciseId: "press", name: "Press de pecho", sets: [
      { reps: 10, load: 20, rir: 2 }, { reps: 9, load: 20, rir: 1 },
    ] }] } },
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
assert.equal(sessions[0].sourceCount, 2, "manual and generated records consolidate");
assert.equal(sessions[0].exerciseCount, 2);
assert.equal(sessions[0].completedSetCount, 5);
assert.equal(sessions[0].exercises[0].sets[0].rir, 2);
assert.equal(sessions[1].date, "2026-12-30");
assert.equal(trainingLocalDayKey(new Date("2026-12-31T23:30:00-06:00")), "2026-12-31");
assert.equal(buildDailyTrainingSessions({ records, profileId: "other", now })[0].exerciseCount, 1);
console.log("training-daily-session: OK");
