// Perry (the desk pet) — the rules that turn logged workouts into scores.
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

// seconds until Perry should ask again: every 10 minutes, every 30 at night
function nextPoll(hour) {
  return hour >= 23 || hour < 7 ? 1800 : 600
}

module.exports = { gymScore, nextPoll }
