// Where a workout stands, worked out from the times its sets were ticked.
// Used by the workout page's "Live on Perry" card and by Perry itself, so both
// always agree. No database in here.

// this long without ticking a set counts as finished, for when nobody
// presses Finish Workout
const LIVE_GAP_MS = 20 * 60 * 1000

// exercises: [{ id, name, sets: [{ reps, weight, completed, completed_at }] }], in page order
// All three times are null until the first set is ticked.
function workoutProgress(exercises) {
  const ticked = exercises
    .flatMap((exercise, index) => exercise.sets.map((set) => ({ index, at: set.completed_at })))
    .filter((set) => set.at)
    .map((set) => ({ index: set.index, at: new Date(set.at) }))
    .sort((a, b) => a.at - b.at)
  if (ticked.length === 0) {
    return { started_at: null, last_set_at: null, live_until: null, current: null }
  }

  const last = ticked[ticked.length - 1]
  return {
    started_at: ticked[0].at,
    last_set_at: last.at,
    live_until: new Date(last.at.getTime() + LIVE_GAP_MS),
    current: currentSet(exercises, last.index),
  }
}

// the next set to do: the first unticked one of the exercise ticked last,
// otherwise of the exercises after it. null = every set is done.
function currentSet(exercises, lastIndex) {
  for (let step = 0; step < exercises.length; step++) {
    const exercise = exercises[(lastIndex + step) % exercises.length]
    const at = exercise.sets.findIndex((set) => !set.completed)
    if (at >= 0) {
      const { reps, weight } = exercise.sets[at]
      return { exercise_id: exercise.id, exercise: exercise.name, set: at + 1, sets: exercise.sets.length, reps, weight }
    }
  }
  return null
}

module.exports = { workoutProgress }
