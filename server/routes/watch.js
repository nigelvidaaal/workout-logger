// the Apple Watch: an iPhone Shortcut posts here after each workout
const express = require('express')
const router = express.Router()
const pool = require('../db-pg')
const { requireWatch } = require('../middleware/device')
const { readWatchWorkout } = require('../watch-workout')

// POST /api/watch/workout, { start, end, kcal, avg_bpm, max_bpm }
// Answers in plain text, because the Shortcut shows the answer as a notification.
router.post('/workout', requireWatch, async (req, res) => {
  const { error, workout } = readWatchWorkout(req.body)
  res.type('text')
  if (error) return res.status(400).send(error)

  try {
    // sending the same workout again replaces it, so running the Shortcut twice is harmless
    await pool.query(
      `INSERT INTO watch_workouts (user_id, started_at, ended_at, kcal, avg_bpm, max_bpm)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id, started_at) DO UPDATE SET
         ended_at = EXCLUDED.ended_at, kcal = EXCLUDED.kcal,
         avg_bpm = EXCLUDED.avg_bpm, max_bpm = EXCLUDED.max_bpm`,
      [req.userId, workout.started_at, workout.ended_at, workout.kcal, workout.avg_bpm, workout.max_bpm]
    )
    const minutes = Math.round((workout.ended_at - workout.started_at) / 60000)
    const parts = [`${minutes} min`]
    if (workout.kcal !== null) parts.push(`${workout.kcal} kcal`)
    if (workout.avg_bpm !== null) parts.push(`${workout.avg_bpm} bpm`)
    res.send(`Sent to Perry: ${parts.join(', ')}`)
  } catch (err) {
    console.error(err)
    res.status(500).send('Not saved: Persist had a problem. Try again in a minute.')
  }
})

module.exports = router
