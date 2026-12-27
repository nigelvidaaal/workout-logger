// Perry (the desk pet) — the rules that turn what you log into scores.
// No database in here, just numbers in, numbers out, so a rule can be changed
// and tested without touching anything else.

// Gym score, 0 to 100: 80 points for how many days you trained, 20 for how much you lifted.
//   sessions       days with at least one confirmed set in the last 7 days
//   goal           how many days a week you aim for
//   volume7        weight x reps over those 7 days
//   volumeBefore   weight x reps over the 28 days before them
function gymScore({ sessions, goal, volume7, volumeBefore }) {
  const usualWeek = volumeBefore / 4
  const days = Math.min(1, sessions / goal)

  // nothing to compare with yet (a new user, or bodyweight only):
  // training at all earns the 20 points
  let load = sessions > 0 ? 1 : 0
  if (usualWeek > 0) load = Math.min(1, volume7 / usualWeek)

  return Math.round(80 * days + 20 * load)
}

// the day Perry expects: up at 8:00, all food and water in by 22:00
const DAY_START = 8
const DAY_END = 22

// Food score, 0 to 100. Starts the day at 100 and drops as you fall behind,
// so at 22:00 it is simply how much of your targets you reached.
//   eaten, targets   { water_ml, protein_g, carbs_g }, each worth a third
//   hour             time of day, 13.5 = 13:30
function fedScore({ eaten, targets, hour }) {
  const dayGone = Math.min(1, Math.max(0, (hour - DAY_START) / (DAY_END - DAY_START)))
  const parts = ['water_ml', 'protein_g', 'carbs_g'].map((key) => {
    const behind = dayGone - eaten[key] / targets[key]
    return 100 * (1 - Math.max(0, behind))
  })
  return Math.round(average(parts))
}

// Sleep score, 0 to 100: how much of your target you slept, minus 3 for
// every hour since 8:00 that morning.
//   daysAgo   0 = logged this morning, 1 = yesterday's is the latest one
function energyScore({ slept, target, daysAgo, hour }) {
  const hoursUp = Math.max(0, daysAgo * 24 + hour - DAY_START)
  const start = 100 * Math.min(1, slept / target)
  return Math.max(0, Math.round(start - 3 * hoursUp))
}

// Heart: the plain average of gym, food and sleep. Unknown until all three
// are known, otherwise it would only repeat the others.
function moodScore(fitness, fed, energy) {
  const parts = [fitness, fed, energy]
  return parts.includes(null) ? null : Math.round(average(parts))
}

const average = (numbers) => numbers.reduce((sum, n) => sum + n, 0) / numbers.length

// The scores of one whole day, for the week charts and the daily_scores table.
// Unlike the live scores, sleep is not worn down by the hours since waking, and
// a day only counts what was logged on that day.
//   day            'YYYY-MM-DD'
//   hour           time of day for today, DAY_END for a day that is over
//   training       [{ day, volume }], every day trained in the 35 days up to `day`
//   food, sleep    that day's row, or undefined if nothing was logged
function dayScores({ day, hour = DAY_END, training, food, sleep, targets }) {
  const fitness = gymScoreOn(day, training, targets.gym_days)
  const fed = food ? fedScore({ eaten: food, targets, hour }) : null
  const energy = sleep ? energyScore({ slept: sleep.hours, target: targets.sleep_h, daysAgo: 0, hour: DAY_START }) : null
  return { fed, energy, mood: moodScore(fitness, fed, energy), fitness }
}

// whole days from one 'YYYY-MM-DD' to another
const daysBetween = (from, to) => Math.round((new Date(to) - new Date(from)) / 86400000)

// the Gym score as it stood on a given day
function gymScoreOn(day, training, goal) {
  const between = (from, to) =>
    training.filter((t) => {
      const ago = daysBetween(t.day, day)
      return ago >= from && ago <= to
    })
  const volume = (rows) => rows.reduce((sum, t) => sum + t.volume, 0)
  const thisWeek = between(0, 6)
  return gymScore({
    sessions: thisWeek.length,
    goal,
    volume7: volume(thisWeek),
    volumeBefore: volume(between(7, 34)),
  })
}

// days trained in a row, up to today. Not having trained yet today doesn't break it.
function trainingStreak(today, training) {
  const ago = new Set(training.map((t) => daysBetween(t.day, today)))
  const start = ago.has(0) ? 0 : 1
  let streak = 0
  while (ago.has(start + streak)) streak++
  return streak
}

// seconds until Perry should ask again: every 20 seconds during a workout,
// otherwise every 10 minutes, or every 30 at night
function nextPoll(hour, live = false) {
  if (live) return 20
  return hour >= 23 || hour < 7 ? 1800 : 600
}

module.exports = {
  gymScore, gymScoreOn, fedScore, energyScore, moodScore, dayScores, daysBetween, trainingStreak, nextPoll,
}
