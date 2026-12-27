const express = require('express')
const router = express.Router()
const pool = require('../db-pg')
const { requireDevice } = require('../middleware/device')
const { APP_TIMEZONE } = require('../constants/timezone')
const { DEFAULT_TARGETS } = require('../constants/targets')
const { gymScore, fedScore, energyScore, moodScore, nextPoll } = require('../pet-stats')

// training days per week that count as a full score
const WEEKLY_GOAL = Number(process.env.PET_WORKOUTS_PER_WEEK) || 4

// GET /api/pet/summary
// everything Perry needs, in one small answer. Read-only.
// Perry shows "--" for a null score: fed and energy are null when nothing was
// logged today or yesterday, and mood is null when any other score is.
// workout_min is null until sets remember when they were confirmed.
router.get('/summary', requireDevice, async (req, res) => {
  try {
    // only confirmed sets in dated sessions count: never templates, never drafts.
    // w.date is a naive-UTC timestamp, hence the double AT TIME ZONE
    // (see routes/workouts.js). volume_before is the 28 days before the last 7.
    const gymQuery = pool.query(`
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

    // one row: today's food, the latest sleep since yesterday, the targets,
    // and the local time of day (13.5 = 13:30)
    const dailyQuery = pool.query(`
      WITH clock AS (
        SELECT t::date AS today, (EXTRACT(EPOCH FROM t::time) / 3600)::float AS hour
        FROM (SELECT NOW() AT TIME ZONE '${APP_TIMEZONE}' AS t) n
      ),
      food AS (
        SELECT
          COUNT(*)::int AS entries,
          COALESCE(SUM(water_ml) FILTER (WHERE date = today), 0)::float AS water_ml,
          COALESCE(SUM(protein_g) FILTER (WHERE date = today), 0)::float AS protein_g,
          COALESCE(SUM(carbs_g) FILTER (WHERE date = today), 0)::float AS carbs_g
        FROM clock
        JOIN nutrition_entries ON user_id = $1 AND date >= today - 1
      ),
      sleep AS (
        SELECT hours, today - date AS days_ago
        FROM clock
        JOIN sleep_log ON user_id = $1 AND date >= today - 1
        ORDER BY date DESC
        LIMIT 1
      )
      SELECT clock.hour, to_json(food) AS food, to_json(sleep) AS sleep, to_json(t) AS targets
      FROM clock
      CROSS JOIN food
      LEFT JOIN sleep ON true
      LEFT JOIN daily_targets t ON t.user_id = $1
    `, [req.userId])

    const [gymResult, dailyResult] = await Promise.all([gymQuery, dailyQuery])
    const { sessions, volume7, volume_before } = gymResult.rows[0]
    const { hour, food, sleep } = dailyResult.rows[0]
    const targets = dailyResult.rows[0].targets ?? DEFAULT_TARGETS

    const fitness = gymScore({ sessions, goal: WEEKLY_GOAL, volume7, volumeBefore: volume_before })
    const fed = food.entries > 0 ? fedScore({ eaten: food, targets, hour }) : null
    const energy = sleep
      ? energyScore({ slept: sleep.hours, target: targets.sleep_h, daysAgo: sleep.days_ago, hour })
      : null

    res.set('Cache-Control', 'no-store')
    res.json({
      v: 1,
      now: new Date().toISOString(),
      next_poll_s: nextPoll(hour),
      stats: {
        fed,
        energy,
        mood: moodScore(fitness, fed, energy),
        fitness,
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
