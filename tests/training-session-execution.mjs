import assert from "node:assert/strict";
import { EXERCISE_CATALOG, getExercise, prescribeExercise } from "../training-catalog.mjs";
import {
  resolveRoutineExercise, buildTrainingExecutionDraft, replaceTrainingExecutionExercise,
  createExerciseSessionRecord, completeAgendaTrainingEntry, findExistingAgendaExerciseRecord,
} from "../training-session-execution.mjs";

const first = EXERCISE_CATALOG[0];
assert.ok(first, "catalog must contain exercises");
assert.equal(resolveRoutineExercise({ exerciseId: first.id }).status, "matched_id");
assert.equal(resolveRoutineExercise({ exerciseId: "elevacion-piernas" }).exercise?.id, "elevacion-piernas-suelo", "legacy routine snapshots resolve to the floor variant");
assert.equal(resolveRoutineExercise({ exerciseId: "elevacion-piernas" }).status, "matched_id");
assert.equal(resolveRoutineExercise({ name: first.name }).status, "matched_name");
assert.equal(resolveRoutineExercise({ name: "ejercicio que no existe" }).status, "unmatched");

const entry = {
  id: "agenda-1", profileId: "owner", kind: "agenda",
  data: { type: "Entrenamiento", title: "Día de fuerza", status: "Pendiente",
    routineSnapshot: { name: "Rutina original", goal: "fuerza", level: "intermedio",
      exercises: [{ exerciseId: first.id, name: first.name, sets: 3, reps: "5", rest: 180 }] } },
};
const draft = buildTrainingExecutionDraft({ entry, profileId: "owner" });
assert.equal(draft.status, "ready");
assert.equal(draft.goal, "fuerza");
assert.equal(draft.level, "intermedio");
assert.equal(buildTrainingExecutionDraft({ entry, profileId: "other" }).status, "profile_mismatch");

const replacement = EXERCISE_CATALOG.find(item => item.id !== first.id && item.pattern === first.pattern)
  || EXERCISE_CATALOG.find(item => item.id !== first.id);
assert.ok(replacement, "catalog must offer a replacement");
const changed = replaceTrainingExecutionExercise({ execution: draft, index: 0, exerciseId: replacement.id });
assert.equal(changed.exercises[0].catalogExerciseId, replacement.id);
assert.equal(changed.exercises[0].pattern, replacement.pattern);
assert.equal(draft.exercises[0].catalogExerciseId, first.id, "replacement must not mutate the original draft");
assert.equal(entry.data.routineSnapshot.exercises[0].exerciseId, first.id, "replacement must not mutate saved routine snapshot");
const expected = prescribeExercise(replacement, { goal: "fuerza", level: "intermedio" });
assert.equal(changed.exercises[0].plannedSets, 3, "existing planned sets must be preserved");
const noPlanEntry = { ...entry, id: "agenda-2", data: { ...entry.data, routineSnapshot: {
  ...entry.data.routineSnapshot, exercises: [{ name: "unmatched" }],
} } };
const noPlan = buildTrainingExecutionDraft({ entry: noPlanEntry });
const replacementNoPlan = replaceTrainingExecutionExercise({ execution: noPlan, index: 0, exerciseId: replacement.id });
assert.equal(replacementNoPlan.exercises[0].plannedSets, expected.sets);
assert.throws(() => replaceTrainingExecutionExercise({ execution: draft, index: 99, exerciseId: replacement.id }));
const advancedVariant = EXERCISE_CATALOG.find(item => item.difficulty === 3);
assert.ok(advancedVariant, "catalog must include an advanced variant for level validation");
const beginnerEntry = { ...entry, id: "agenda-beginner", data: { ...entry.data, routineSnapshot: { ...entry.data.routineSnapshot, level: "principiante" } } };
const beginnerDraft = buildTrainingExecutionDraft({ entry: beginnerEntry });
assert.throws(() => replaceTrainingExecutionExercise({ execution: beginnerDraft, index: 0, exerciseId: advancedVariant.id }), /supera el nivel de dificultad/);
const intermediateEntry = { ...entry, id: "agenda-intermediate", data: { ...entry.data, routineSnapshot: { ...entry.data.routineSnapshot, level: "intermedio" } } };
const intermediateDraft = buildTrainingExecutionDraft({ entry: intermediateEntry });
const conventionalVariant = EXERCISE_CATALOG.find(item => item.difficulty === 2 && item.pattern === first.pattern && item.id !== first.id);
if (conventionalVariant) assert.doesNotThrow(() => replaceTrainingExecutionExercise({ execution: intermediateDraft, index: 0, exerciseId: conventionalVariant.id }));
const twoExerciseDraft = { ...draft, exercises: [...draft.exercises, { ...draft.exercises[0], index: 1, name: "Segundo ejercicio", completed: true, actualSets: "2", actualReps: "12, 10", actualLoad: "15" }] };
const changedFirst = replaceTrainingExecutionExercise({ execution: twoExerciseDraft, index: 0, exerciseId: replacement.id });
assert.equal(changedFirst.exercises[1].completed, true, "replacing one exercise must preserve completion state of other exercises");
assert.equal(changedFirst.exercises[1].actualSets, "2", "replacing one exercise must preserve other exercises actual sets");
assert.equal(changedFirst.exercises[1].actualReps, "12, 10", "replacing one exercise must preserve other exercises actual reps");
assert.equal(changedFirst.exercises[1].actualLoad, "15", "replacing one exercise must preserve other exercises actual load");

assert.throws(() => createExerciseSessionRecord({ entry, execution: draft }), /Marca al menos un ejercicio/);
const completedDraft = { ...changed, exercises: changed.exercises.map(item => ({
  ...item, completed: true, actualSets: "3", actualReps: "8, 8, 7", actualLoad: "20",
})) };
const record = createExerciseSessionRecord({ entry, execution: completedDraft, now: new Date("2026-12-31T12:00:00Z"), idFactory: () => "record-1" });
assert.equal(record.data.sourceAgendaId, entry.id);
assert.equal(record.data.exercises[0].exerciseId, replacement.id);
assert.equal(record.data.exercises[0].pattern, replacement.pattern);
assert.deepEqual(record.data.exercises[0].primaryMuscles, replacement.primaryMuscles);
assert.equal(findExistingAgendaExerciseRecord([record], entry.id, "owner").id, "record-1");
assert.equal(findExistingAgendaExerciseRecord([record], entry.id, "other"), null);
const done = completeAgendaTrainingEntry({ entry, exerciseRecord: record, now: new Date("2026-12-31T12:01:00Z") });
assert.equal(done.data.status, "Realizado");
assert.equal(done.data.sourceExerciseRecordId, "record-1");
assert.throws(() => completeAgendaTrainingEntry({ entry, exerciseRecord: { ...record, profileId: "other" } }));

const weightedExercise = getExercise("press-pecho-mancuernas");
const bodyweightExercise = getExercise("dominadas");
const bandExercise = getExercise("remo-banda");
const typedEntry = (exercise, id) => ({ ...entry, id, data: { ...entry.data, routineSnapshot: {
  ...entry.data.routineSnapshot, exercises: [{ exerciseId: exercise.id, name: exercise.name, sets: 3, reps: "8-12" }],
} } });
for (const exercise of [weightedExercise, bodyweightExercise, bandExercise]) {
  const typed = buildTrainingExecutionDraft({ entry: typedEntry(exercise, "agenda-" + exercise.id) });
  assert.equal(typed.exercises[0].loadType, exercise.loadType);
  assert.equal(typed.exercises[0].loadLabel, exercise.loadLabel);
}
const typedBodyweight = buildTrainingExecutionDraft({ entry: typedEntry(bodyweightExercise, "agenda-bodyweight") });
const bodyweightRecord = createExerciseSessionRecord({
  entry: typedEntry(bodyweightExercise, "agenda-bodyweight"),
  execution: { ...typedBodyweight, exercises: [{ ...typedBodyweight.exercises[0], completed: true, actualSets: "3", actualReps: "8, 7, 6", actualAddedLoad: "10" }] },
  idFactory: () => "bodyweight-record",
});
assert.equal(bodyweightRecord.data.exercises[0].load, null);
assert.equal(bodyweightRecord.data.exercises[0].addedLoad, 10);
assert.equal(bodyweightRecord.data.exercises[0].loadType, "peso_corporal");
const typedBand = buildTrainingExecutionDraft({ entry: typedEntry(bandExercise, "agenda-band") });
const bandRecord = createExerciseSessionRecord({
  entry: typedEntry(bandExercise, "agenda-band"),
  execution: { ...typedBand, exercises: [{ ...typedBand.exercises[0], completed: true, actualSets: "2", actualReps: "15, 12", actualResistance: "Fuerte" }] },
  idFactory: () => "band-record",
});
assert.equal(bandRecord.data.exercises[0].resistance, "Fuerte");
assert.equal(bandRecord.data.exercises[0].load, null);
assert.equal(bandRecord.data.exercises[0].addedLoad, null);

const timedExercise = EXERCISE_CATALOG.find(item => item.measure === "seconds");
assert.ok(timedExercise, "catalog must include a timed/isometric exercise");
const timedEntry = typedEntry(timedExercise, "agenda-timed");
const timedDraft = buildTrainingExecutionDraft({ entry: timedEntry });
assert.equal(timedDraft.exercises[0].measure, "seconds");
const timedRecord = createExerciseSessionRecord({
  entry: timedEntry,
  execution: { ...timedDraft, exercises: [{ ...timedDraft.exercises[0], completed: true, actualSets: "3", actualSeconds: "30" }] },
  idFactory: () => "timed-record",
});
assert.equal(timedRecord.data.exercises[0].seconds, 30);
assert.equal(timedRecord.data.exercises[0].reps, null);

const cardioExercise = EXERCISE_CATALOG.find(item => item.trainingType === "cardio");
assert.ok(cardioExercise, "catalog must include a cardio exercise");
const cardioEntry = typedEntry(cardioExercise, "agenda-cardio");
const cardioDraft = buildTrainingExecutionDraft({ entry: cardioEntry });
const cardioRecord = createExerciseSessionRecord({ entry: cardioEntry, execution: { ...cardioDraft, exercises: [{ ...cardioDraft.exercises[0], completed: true }] }, idFactory: () => "cardio-record" });
assert.equal(cardioRecord.data.type, "Cardio");
assert.equal(cardioRecord.data.exercises[0].trainingType, "cardio");
assert.throws(() => createExerciseSessionRecord({ entry: timedEntry, execution: { ...timedDraft, exercises: [{ ...timedDraft.exercises[0], completed: true, actualSeconds: "0" }] } }), /segundos realizados/);

console.log("training-session-execution: OK");
