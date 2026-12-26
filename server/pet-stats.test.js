import { gymScore, nextPoll } from './pet-stats'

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
  expect([12, 23, 3, 7].map(nextPoll)).toEqual([600, 1800, 1800, 600])
})
