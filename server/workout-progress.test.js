import { workoutProgress } from './workout-progress'

const at = (time) => new Date(`2026-12-26T${time}:00Z`)
const done = (time) => ({ reps: 8, weight: 100, completed: true, completed_at: at(time) })
const todo = { reps: 8, weight: 105, completed: false, completed_at: null }

test('nothing ticked: not started', () => {
  expect(workoutProgress([{ id: 1, name: 'Bench', sets: [todo] }])).toEqual({
    started_at: null, last_set_at: null, live_until: null, current: null,
  })
})

test('the current set is the next one of the exercise ticked last', () => {
  const progress = workoutProgress([
    { id: 1, name: 'Bench', sets: [done('17:00'), todo] },
    { id: 2, name: 'Rows', sets: [done('17:10'), todo, todo] },
  ])
  expect(progress.started_at).toEqual(at('17:00'))
  expect(progress.last_set_at).toEqual(at('17:10'))
  expect(progress.live_until).toEqual(at('17:30'))
  expect(progress.current).toEqual({ exercise_id: 2, exercise: 'Rows', set: 2, sets: 3, reps: 8, weight: 105 })
})

test('a finished exercise moves on to the next, and wraps round to skipped ones', () => {
  const skipped = { id: 1, name: 'Bench', sets: [done('17:00'), todo] }
  const last = { id: 2, name: 'Rows', sets: [done('17:10')] }
  expect(workoutProgress([skipped, last]).current).toMatchObject({ exercise: 'Bench', set: 2 })
  expect(workoutProgress([last]).current).toBe(null)
})
