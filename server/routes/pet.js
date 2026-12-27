const express = require('express')
const router = express.Router()
const pool = require('../db-pg')
const { requireDevice } = require('../middleware/device')
const { APP_TIMEZONE } = require('../constants/timezone')
const { DEFAULT_TARGETS } = require('../constants/targets')
const { workoutProgress } = require('../workout-progress')
const {
  gymScoreOn, fedScore, energyScore, moodScore, dayScores, daysBetween, trainingStreak, nextPoll,
} = require('../pet-stats')

// the last 7 days are scored again on every call, because those are the days
// that can still be filled in (DAYS_BACK in routes/daily.js)
const DAYS_SCORED = 7

// one row: the local date and time, and everything logged lately.
// Each list has one item per day that has something in it, dates as 'YYYY-MM-DD'.
function loadLogs(userId) {
  return pool.query(`
    WITH clock AS (
      SELECT t::date AS today, (EXTRACT(EPOCH FROM t::time) / 3600)::float AS hour
      FROM (SELECT NOW() AT TIME ZONE '${APP_TIMEZONE}' AS t) n
    ),
    -- only confirmed sets in dated sessions count: never templates, never drafts.
    -- w.date is a naive-UTC timestamp, hence the double AT TIME ZONE
    -- (see routes/workouts.js). 41 days = 35 for a gym score, 7 days running.
    training AS (
      SELECT day::text, SUM(weight * reps)::float AS volume, COUNT(*)::int AS sets
      FROM (
        SELECT DATE(w.date AT TIME ZONE 'UTC' AT TIME ZONE '${APP_TIMEZONE}') AS day, s.weight, s.reps
        FROM sets s
        JOIN exercises e ON s.exercise_id = e.id
        JOIN workouts w ON e.workout_id = w.id
        WHERE w.user_id = $1
          AND w.is_template = false
          AND s.completed = true
      ) done, clock
      WHERE day > today - 41 AND day <= today
      GROUP BY day
    ),
    food AS (
      SELECT
        date::text AS day,
        SUM(water_ml)::float AS water_ml,
        SUM(protein_g)::float AS protein_g,
        SUM(carbs_g)::float AS carbs_g,
        SUM(fat_g)::float AS fat_g,
        SUM(COALESCE(calories, 4 * protein_g + 4 * carbs_g + 9 * fat_g))::float AS calories,
        COUNT(*) FILTER (WHERE protein_g + carbs_g + fat_g + COALESCE(calories, 0) > 0)::int AS meals
      FROM nutrition_entries, clock
      WHERE user_id = $1 AND date > today - ${DAYS_SCORED}
      GROUP BY date
    ),
    sleep AS (
      SELECT date::text AS day, hours,
        to_char(bed_time, 'HH24:MI') AS bed, to_char(wake_time, 'HH24:MI') AS wake
      FROM sleep_log, clock
      WHERE user_id = $1 AND date > today - ${DAYS_SCORED}
    )
    SELECT
      today::text, hour, EXTRACT(WEEK FROM today)::int AS week_number,
      (SELECT COALESCE(json_agg(training), '[]') FROM training) AS training,
      (SELECT COALESCE(json_agg(food), '[]') FROM food) AS food,
      (SELECT COALESCE(json_agg(sleep), '[]') FROM sleep) AS sleep,
      (SELECT to_json(t) FROM daily_targets t WHERE user_id = $1) AS targets
    FROM clock
  `, [userId])
}

// the workout with the most recently ticked set in the last day, if there is one
async function loadWorkout(userId) {
  const result = await pool.query(`
    WITH latest AS (
      SELECT w.id, w.finished_at
      FROM workouts w
      JOIN exercises e ON e.workout_id = w.id
      JOIN sets s ON s.exercise_id = e.id
      WHERE w.user_id = $1 AND s.completed_at > NOW() - INTERVAL '1 day'
      ORDER BY s.completed_at DESC
      LIMIT 1
    )
    SELECT latest.finished_at, e.id, e.name,
      COALESCE(json_agg(s ORDER BY s.set_number) FILTER (WHERE s.id IS NOT NULL), '[]') AS sets
    FROM latest
    JOIN exercises e ON e.workout_id = latest.id
    LEFT JOIN sets s ON s.exercise_id = e.id
    GROUP BY latest.finished_at, e.id
    ORDER BY e.id
  `, [userId])
  if (result.rows.length === 0) return null

  const { started_at, last_set_at, live_until, current } = workoutProgress(result.rows)
  const now = Date.now()
  return {
    started_at,
    last_set_at,
    current,
    live: !result.rows[0].finished_at && now < live_until.getTime(),
    minutes_since: Math.floor((now - last_set_at) / 60000),
    minutes_long: Math.round((last_set_at - started_at) / 60000),
  }
}

// today's Apple Watch workouts added together, or null when there are none.
// The average heart rate counts each workout by how long it was.
async function loadWatch(userId) {
  const result = await pool.query(`
    SELECT
      ROUND(SUM(minutes))::int AS min,
      SUM(kcal)::int AS kcal,
      ROUND(SUM(avg_bpm * minutes) / SUM(minutes) FILTER (WHERE avg_bpm IS NOT NULL))::int AS avg_bpm,
      MAX(max_bpm)::int AS max_bpm
    FROM (
      SELECT *, EXTRACT(EPOCH FROM ended_at - started_at) / 60 AS minutes
      FROM watch_workouts
      WHERE user_id = $1
        AND DATE(ended_at AT TIME ZONE '${APP_TIMEZONE}') = DATE(NOW() AT TIME ZONE '${APP_TIMEZONE}')
    ) today
  `, [userId])
  return result.rows[0].min === null ? null : result.rows[0]
}

function saveScores(userId, days) {
  const column = (key) => days.map((d) => d[key])
  return pool.query(`
    INSERT INTO daily_scores (user_id, date, fed, energy, mood, fitness)
    SELECT $1, * FROM UNNEST($2::date[], $3::int[], $4::int[], $5::int[], $6::int[])
    ON CONFLICT (user_id, date) DO UPDATE SET
      fed = EXCLUDED.fed, energy = EXCLUDED.energy, mood = EXCLUDED.mood, fitness = EXCLUDED.fitness
  `, [userId, column('day'), column('fed'), column('energy'), column('mood'), column('fitness')])
}

const average = (numbers) =>
  numbers.length ? Math.round(numbers.reduce((sum, n) => sum + n, 0) / numbers.length) : null

// GET /api/pet/summary
// everything Perry needs, in one small answer. Perry shows "--" for null.
// Older versions of Perry read only v, next_poll_s, stats and workout_min, so
// add fields here but never rename or remove those.
router.get('/summary', requireDevice, async (req, res) => {
  try {
    const [logs, workout, watch] = await Promise.all([
      loadLogs(req.userId), loadWorkout(req.userId), loadWatch(req.userId),
    ])
    const { today, hour, week_number, training, food, sleep } = logs.rows[0]
    const targets = logs.rows[0].targets ?? DEFAULT_TARGETS

    const on = (rows, day) => rows.find((row) => row.day === day)
    const daysAgo = (day) => daysBetween(day, today)

    // the live scores: food and sleep are null when nothing was logged today
    // or yesterday, and mood is null when any other score is
    const eaten = on(food, today) ?? { water_ml: 0, protein_g: 0, carbs_g: 0, fat_g: 0, calories: 0 }
    const night = sleep.filter((s) => daysAgo(s.day) <= 1).sort((a, b) => daysAgo(a.day) - daysAgo(b.day))[0]
    const fitness = gymScoreOn(today, training, targets.gym_days)
    const fed = food.some((f) => daysAgo(f.day) <= 1) ? fedScore({ eaten, targets, hour }) : null
    const energy = night
      ? energyScore({ slept: night.hours, target: targets.sleep_h, daysAgo: daysAgo(night.day), hour })
      : null

    // one set of scores per day, oldest first
    const days = Array.from({ length: DAYS_SCORED }, (_, i) => {
      const date = new Date(today)
      date.setUTCDate(date.getUTCDate() - (DAYS_SCORED - 1 - i))
      const day = date.toISOString().slice(0, 10)
      const scores = dayScores({
        day, training, targets, food: on(food, day), sleep: on(sleep, day),
        hour: day === today ? hour : undefined,
      })
      return { day, ...scores }
    })
    await saveScores(req.userId, days)

    // this week so far, Monday first. Always inside the 7 days above.
    const mondayFirst = (new Date(today).getUTCDay() + 6) % 7
    const week = days.slice(DAYS_SCORED - 1 - mondayFirst)
    const inWeek = (rows) => rows.filter((row) => row.day >= week[0].day)
    const weekOf = (score) => Array.from({ length: 7 }, (_, i) => (week[i] ? score(week[i]) : null))

    const live = workout?.live ? workout : null
    res.set('Cache-Control', 'no-store')
    res.json({
      v: 2,
      now: new Date().toISOString(),
      next_poll_s: nextPoll(hour, Boolean(live)),
      stats: { fed, energy, mood: moodScore(fitness, fed, energy), fitness },
      // minutes since the last set. null while still training, so Perry rests afterwards
      workout_min: workout && !live ? workout.minutes_since : null,
      today: {
        sessions_7d: training.filter((t) => daysAgo(t.day) < 7).length,
        sessions_goal: targets.gym_days,
        kcal: Math.round(eaten.calories),
        protein_g: Math.round(eaten.protein_g),
        carbs_g: Math.round(eaten.carbs_g),
        fat_g: Math.round(eaten.fat_g),
        sleep_min: night ? Math.round(night.hours * 60) : null,
        bed: night?.bed ?? null,
        wake: night?.wake ?? null,
        gym_min: on(training, today) && workout ? workout.minutes_long : null,
        sets: on(training, today)?.sets ?? 0,
        streak: trainingStreak(today, training),
        watch, // { min, kcal, avg_bpm, max_bpm } or null
      },
      // the workout going on right now, or null. Weights are in lbs.
      live: live && {
        elapsed_s: Math.round((Date.now() - live.started_at) / 1000),
        set: live.current,
      },
      week: {
        number: week_number,
        fed: weekOf((d) => d.fed),
        energy: weekOf((d) => d.energy),
        mood: weekOf((d) => d.mood),
        // only on days with a workout, so Perry can light up the days trained
        fitness: weekOf((d) => (on(training, d.day) ? d.fitness : null)),
        // averages over the days that have something logged
        sleep_min: average(inWeek(sleep).map((s) => s.hours * 60)),
        kcal: average(inWeek(food).filter((f) => f.meals > 0).map((f) => f.calories)),
        sessions: inWeek(training).length,
      },
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to build pet summary' })
  }
})

module.exports = router
