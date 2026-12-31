const profileOf = record => record?.profileId || "owner";
const timestamp = value => {
  const parsed = Date.parse(value || "");
  return Number.isFinite(parsed) ? parsed : null;
};

/** Uses the device's local calendar day, not the UTC date in an ISO string. */
export function trainingLocalDayKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function exercisesFrom(record) {
  const data = record?.data || {};
  if (Array.isArray(data.exerciseSets)) {
    return data.exerciseSets.map(item => ({
      exerciseId: item?.exerciseId || null,
      name: String(item?.name || "").trim(),
      sets: Array.isArray(item?.sets) ? item.sets.map(set => ({ ...set })) : [],
      status: "completed",
      sourceRecordId: record.id || null,
      source: record.source || null,
    })).filter(item => item.name);
  }
  if (Array.isArray(data.exercises)) {
    return data.exercises.map(item => ({
      exerciseId: item?.exerciseId || null,
      name: String(item?.name || "").trim(),
      sets: Number.isInteger(Number(item?.sets)) && Number(item.sets) > 0
        ? Array.from({ length: Number(item.sets) }, (_, index) => ({
            reps: item?.reps ?? null,
            load: item?.load ?? null,
            rir: item?.rir ?? null,
            index,
          }))
        : [],
      status: "completed",
      sourceRecordId: record.id || null,
      source: record.source || null,
    })).filter(item => item.name);
  }
  const name = String(data.activity || data.exercise || "").trim();
  if (!name) return [];
  return [{
    exerciseId: data.exerciseId || null,
    name,
    sets: Number.isInteger(Number(data.sets)) && Number(data.sets) > 0
      ? Array.from({ length: Number(data.sets) }, (_, index) => ({
          reps: data.reps ?? null, load: data.load ?? null, rir: data.rir ?? null, index,
        }))
      : [],
    status: "completed",
    sourceRecordId: record.id || null,
    source: record.source || null,
  }];
}

/**
 * Consolidates all saved exercise records for one profile into one daily
 * session per local date. It preserves every exercise entry and its set data;
 * it never merges same-named exercises or invents completion.
 */
export function buildDailyTrainingSessions({ records = [], profileId = "owner", now = new Date() } = {}) {
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  const seen = new Set();
  const grouped = new Map();
  for (const record of records || []) {
    if (record?.kind !== "ejercicio" || profileOf(record) !== profileId) continue;
    const id = String(record.id || "").trim();
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    const at = timestamp(record.createdAt);
    if (at === null || (Number.isFinite(nowMs) && at > nowMs)) continue;
    const date = trainingLocalDayKey(new Date(at));
    if (!date) continue;
    if (!grouped.has(date)) grouped.set(date, []);
    grouped.get(date).push({ record, at });
  }
  return [...grouped.entries()]
    .map(([date, rows]) => {
      rows.sort((a, b) => a.at - b.at);
      const exercises = rows.flatMap(({ record }) => exercisesFrom(record));
      return {
        id: `training-day-${profileId}-${date}`,
        profileId,
        date,
        startedAt: new Date(rows[0].at).toISOString(),
        updatedAt: new Date(rows.at(-1).at).toISOString(),
        recordIds: rows.map(({ record }) => record.id).filter(Boolean),
        sourceCount: rows.length,
        exercises,
        exerciseCount: exercises.length,
        completedExerciseCount: exercises.filter(item => item.status === "completed").length,
        completedSetCount: exercises.reduce((total, item) => total + item.sets.length, 0),
        status: exercises.length ? "completed" : "empty",
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}
