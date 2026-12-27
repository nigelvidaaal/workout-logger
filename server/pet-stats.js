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

// seconds until Perry should ask again: every 10 minutes, every 30 at night
function nextPoll(hour) {
  return hour >= 23 || hour < 7 ? 1800 : 600
}

module.exports = { gymScore, fedScore, energyScore, moodScore, nextPoll }
