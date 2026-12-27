import {
  gymScore, fedScore, energyScore, moodScore, dayScores, trainingStreak, nextPoll,
} from './pet-stats'

test('a full week at the usual volume scores 100', () => {
  expect(gymScore({ sessions: 4, goal: 4, volume7: 10, volumeBefore: 40 })).toBe(100)
})

test('half the days and half the volume scores 50', () => {
  expect(gymScore({ sessions: 2, goal: 4, volume7: 5, volumeBefore: 40 })).toBe(50)
})

test('no training scores 0, even with no history', () => {
  expect(gymScore({ sessions: 0, goal: 4, volume7: 0, volumeBefore: 0 })).toBe(0)
})

test('first ever workout earns its day plus the volume points', () => {
  expect(gymScore({ sessions: 1, goal: 4, volume7: 1000, volumeBefore: 0 })).toBe(40)
})

test('going past the goal stays at 100', () => {
  expect(gymScore({ sessions: 7, goal: 4, volume7: 999, volumeBefore: 4 })).toBe(100)
})

test('Perry asks less often at night', () => {
  expect([12, 23, 3, 7].map((hour) => nextPoll(hour))).toEqual([600, 1800, 1800, 600])
})

test('Perry asks every 20 seconds during a workout, also at night', () => {
  expect(nextPoll(12, true)).toBe(20)
  expect(nextPoll(23, true)).toBe(20)
})

const targets = { water_ml: 3000, protein_g: 150, carbs_g: 250 }
const nothing = { water_ml: 0, protein_g: 0, carbs_g: 0 }

test('food starts the day full and runs down to 0 if nothing is eaten', () => {
  const at = (hour) => fedScore({ eaten: nothing, targets, hour })
  expect([6, 8, 15, 22, 23.5].map(at)).toEqual([100, 100, 50, 0, 0])
})

test('keeping pace with the day keeps food at 100', () => {
  const eaten = { water_ml: 1500, protein_g: 75, carbs_g: 125 }
  expect(fedScore({ eaten, targets, hour: 15 })).toBe(100)
})

test('too much of one thing does not make up for the others', () => {
  expect(fedScore({ eaten: { ...nothing, water_ml: 9000 }, targets, hour: 22 })).toBe(33)
})

test('sleep starts at the share of the target slept and drops 3 an hour', () => {
  const at = (slept, hour, daysAgo = 0) => energyScore({ slept, target: 8, daysAgo, hour })
  expect(at(8, 7)).toBe(100)
  expect(at(10, 8)).toBe(100)
  expect(at(6, 18)).toBe(45)
  expect(at(8, 7, 1)).toBe(31) // next morning, before logging the new night
  expect(at(4, 23, 1)).toBe(0)
})

test('heart is the average, and unknown while anything is missing', () => {
  expect(moodScore(60, 90, 30)).toBe(60)
  expect(moodScore(60, null, 30)).toBe(null)
  expect(moodScore(0, 0, 0)).toBe(0)
})

const dayTargets = { ...targets, sleep_h: 8, gym_days: 2 }
const training = [
  { day: '2026-12-10', volume: 1000 }, // outside the week, sets the usual volume to 250
  { day: '2026-12-23', volume: 100 },
  { day: '2026-12-25', volume: 150 },
  { day: '2026-12-26', volume: 999 },
]

test("a past day's scores ignore what came after it and don't drain sleep", () => {
  const food = { water_ml: 1500, protein_g: 75, carbs_g: 125 }
  const day = { day: '2026-12-25', training, food, sleep: { hours: 6 }, targets: dayTargets }
  expect(dayScores(day)).toEqual({ fed: 50, energy: 75, mood: 75, fitness: 100 })
})

test('a day with nothing logged only has a gym score', () => {
  const day = { day: '2026-12-24', training, targets: dayTargets }
  expect(dayScores(day)).toEqual({ fed: null, energy: null, mood: null, fitness: 48 })
})

test('the streak counts back from today, or from yesterday before training', () => {
  expect(trainingStreak('2026-12-26', training)).toBe(2)
  expect(trainingStreak('2026-12-27', training)).toBe(2)
  expect(trainingStreak('2026-12-28', training)).toBe(0)
})
