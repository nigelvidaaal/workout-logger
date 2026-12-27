import { readWatchWorkout } from './watch-workout'

const now = new Date('2026-12-28T02:20:00Z')
const sent = {
  start: '2026-12-27T17:30:00-08:00',
  end: '2026-12-27T18:15:00-08:00',
  kcal: 312.4,
  avg_bpm: 118.2,
  max_bpm: 156,
}
const read = (changes) => readWatchWorkout({ ...sent, ...changes }, now)

test('a normal workout', () => {
  expect(read()).toEqual({
    workout: {
      started_at: new Date('2026-12-28T01:30:00Z'),
      ended_at: new Date('2026-12-28T02:15:00Z'),
      kcal: 312,
      avg_bpm: 118,
      max_bpm: 156,
    },
  })
})

test('numbers sent as text, with a unit or a thousands comma', () => {
  expect(read({ kcal: '1,312.4 kcal', avg_bpm: '118.2 count/min' }).workout).toMatchObject({ kcal: 1312, avg_bpm: 118 })
})

test('a missing or impossible number is left empty, the rest is kept', () => {
  expect(read({ avg_bpm: '', max_bpm: 900 }).workout).toMatchObject({ kcal: 312, avg_bpm: null, max_bpm: null })
})

test('nothing measured is not saved', () => {
  expect(read({ kcal: '', avg_bpm: null }).error).toMatch(/no calories or heart rate/)
})

test('a time without a time zone is refused', () => {
  expect(read({ start: '2026-12-27T17:30:00' }).error).toMatch(/ISO 8601/)
  expect(read({ start: 'Dec 27, 2026 at 5:30 PM' }).error).toMatch(/ISO 8601/)
  expect(readWatchWorkout(undefined, now).error).toMatch(/ISO 8601/)
})

test('a start time left over from another day is refused', () => {
  expect(read({ start: '2026-12-26T17:30:00-08:00' }).error).toMatch(/more than 6 hours/)
  expect(read({ start: '2026-12-27T18:16:00-08:00' }).error).toMatch(/ends before it starts/)
})

test('only the last 7 days, never the future', () => {
  const later = (days) => readWatchWorkout(sent, new Date(now.getTime() + days * 86400000))
  expect(later(6).workout).toBeDefined()
  expect(later(8).error).toMatch(/last 7 days/)
  expect(later(-1).error).toMatch(/last 7 days/)
})
