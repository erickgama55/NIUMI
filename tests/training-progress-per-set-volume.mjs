import assert from "node:assert/strict";
import { buildTrainingProgress } from "../training-progress.mjs";

const now = new Date("2026-12-24T12:00:00.000Z");
const record = (id, exerciseSets, profileId = "owner") => ({
  id, kind: "ejercicio", profileId,
  createdAt: "2026-12-24T10:00:00.000Z",
  data: {
    // Legacy summary omits load when the user changes weight between sets.
    exercises: exerciseSets.map(item => ({
      name: item.name, sets: item.sets.length,
      reps: item.sets.map(set => set.reps).join(","),
      load: null
    })),
    exerciseSets
  }
});

// Per-set load is authoritative: 40×10 + 42.5×8 = 740 kg·reps.
const variableLoads = buildTrainingProgress({
  records: [record("variable", [{
    exerciseId: "press", name: "Press de banca",
    sets: [
      { load: 40, reps: 10, rir: 2 },
      { load: 42.5, reps: 8, rir: 1 }
    ]
  }])],
  profileId: "owner", now, exerciseName: "Press de banca"
});
assert.equal(variableLoads.history[0].reps, "10,8");
assert.equal(variableLoads.week.sessions, 1);
assert.equal(variableLoads.week.sets, 2);
assert.equal(variableLoads.week.volume, 740);
assert.equal(variableLoads.week.exercisesWithKnownVolume, 1);
assert.equal(variableLoads.week.exercises, 1);
assert.equal(variableLoads.week.exercisesWithKnownVolume, 1);

// Missing load or repetitions must not be treated as zero or partial volume.
const incomplete = buildTrainingProgress({
  records: [record("incomplete", [{
    name: "Remo",
    sets: [
      { load: 30, reps: 10 },
      { load: null, reps: 8 }
    ]
  }])],
  profileId: "owner", now
});
assert.equal(incomplete.week.sets, 2);
assert.equal(incomplete.week.volume, null);
assert.equal(incomplete.week.exercisesMissingVolume, 1);

// Isometric time sets count as sets, but are not converted into kg·reps.
const isometric = buildTrainingProgress({
  records: [record("iso", [{
    name: "Plancha",
    sets: [{ load: null, reps: null, seconds: 30 }]
  }])],
  profileId: "owner", now
});
assert.equal(isometric.week.sets, 1);
assert.equal(isometric.week.volume, null);

// Profile isolation remains intact.
const isolated = buildTrainingProgress({
  records: [
    record("mine", [{ name: "Press", sets: [{ load: 20, reps: 10 }] }], "owner"),
    record("theirs", [{ name: "Press", sets: [{ load: 100, reps: 10 }] }], "paty")
  ],
  profileId: "owner", now
});
assert.equal(isolated.week.volume, 200);
assert.equal(isolated.week.exercisesWithKnownVolume, 1);

console.log("training-progress-per-set-volume: PASS");
