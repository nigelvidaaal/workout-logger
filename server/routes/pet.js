const express = require('express')
const router = express.Router()
const pool = require('../db-pg')
const { requireDevice } = require('../middleware/device')
const { APP_TIMEZONE } = require('../constants/timezone')
const { gymScore, nextPoll } = require('../pet-stats')

// training days per week that count as a full score
const WEEKLY_GOAL = Number(process.env.PET_WORKOUTS_PER_WEEK) || 4

// GET /api/pet/summary
// everything Perry needs, in one small answer. Read-only.
// fed, energy and mood are null until Persist tracks food and sleep, and
// workout_min is null until sets remember when they were confirmed.
// Perry shows "--" for a null score.
router.get('/summary', requireDevice, async (req, res) => {
  try {
    // only confirmed sets in dated sessions count: never templates, never drafts.
    // w.date is a naive-UTC timestamp, hence the double AT TIME ZONE
    // (see routes/workouts.js). volume_before is the 28 days before the last 7.
    const result = await pool.query(`
      WITH today AS (
        SELECT (NOW() AT TIME ZONE '${APP_TIMEZONE}')::date AS d
      ),
      done AS (
        SELECT
          DATE(w.date AT TIME ZONE 'UTC' AT TIME ZONE '${APP_TIMEZONE}') AS day,
          s.weight * s.reps AS volume
        FROM sets s
        JOIN exercises e ON s.exercise_id = e.id
        JOIN workouts w ON e.workout_id = w.id
        WHERE w.user_id = $1
          AND w.is_template = false
          AND s.completed = true
      )
      SELECT
        COUNT(DISTINCT day) FILTER (WHERE day > today.d - 7)::int AS sessions,
        COALESCE(SUM(volume) FILTER (WHERE day > today.d - 7), 0)::float AS volume7,
        COALESCE(SUM(volume) FILTER (WHERE day <= today.d - 7), 0)::float AS volume_before
      FROM today
      LEFT JOIN done ON day > today.d - 35 AND day <= today.d
      GROUP BY today.d
    `, [req.userId])
    const { sessions, volume7, volume_before } = result.rows[0]

    const hour = Number(new Intl.DateTimeFormat('en-US', {
      timeZone: APP_TIMEZONE, hour: 'numeric', hourCycle: 'h23',
    }).format(new Date()))

    res.set('Cache-Control', 'no-store')
    res.json({
      v: 1,
      now: new Date().toISOString(),
      next_poll_s: nextPoll(hour),
      stats: {
        fed: null,
        energy: null,
        mood: null,
        fitness: gymScore({ sessions, goal: WEEKLY_GOAL, volume7, volumeBefore: volume_before }),
      },
      workout_min: null,
      today: { sessions_7d: sessions, sessions_goal: WEEKLY_GOAL },
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to build pet summary' })
  }
})

module.exports = router
