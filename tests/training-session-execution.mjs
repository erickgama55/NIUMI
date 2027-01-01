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
console.log("training-session-execution: OK");
