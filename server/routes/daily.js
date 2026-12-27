// food, water and sleep: what you log each day, and your targets
const express = require('express')
const router = express.Router()
const pool = require('../db-pg')
const requireAuth = require('../middleware/auth')
const { localDay } = require('../constants/timezone')
const { DEFAULT_TARGETS } = require('../constants/targets')

// how far back a forgotten day can still be filled in
const DAYS_BACK = 6

// the most one entry can hold: catches a typo like 4000 g of protein
const ENTRY_MAX = { water_ml: 5000, protein_g: 500, carbs_g: 1000, fat_g: 500, calories: 10000 }
const TARGET_MAX = { water_ml: 15000, protein_g: 1000, carbs_g: 2000, sleep_h: 16, gym_days: 7 }

// a meal saved without calories gets 4 per gram of protein and carbs, 9 per gram of fat
const CALORIES = 'COALESCE(calories, 4 * protein_g + 4 * carbs_g + 9 * fat_g)'

const inRange = (n, max) => typeof n === 'number' && n >= 0 && n <= max

// every route takes ?date=YYYY-MM-DD; leaving it out means today
function pickDay(req, res, next) {
  const today = localDay()
  const day = req.query.date ?? today
  const allowed = Array.from({ length: DAYS_BACK + 1 }, (_, i) => localDay(i))
  if (!allowed.includes(day)) {
    return res.status(400).json({ error: `Only today and the ${DAYS_BACK} days before it can be logged` })
  }
  req.day = day
  next()
}

router.use(requireAuth, pickDay)

// every route below answers with the whole day, so the page never has to
// work out for itself what changed
async function sendDay(req, res, status = 200) {
  const [entries, sleep, targets] = await Promise.all([
    pool.query(
      `SELECT id, water_ml, protein_g, carbs_g, fat_g, ${CALORIES} AS calories FROM nutrition_entries
       WHERE user_id = $1 AND date = $2 ORDER BY id DESC`,
      [req.userId, req.day]
    ),
    pool.query(
      `SELECT hours, to_char(bed_time, 'HH24:MI') AS bed, to_char(wake_time, 'HH24:MI') AS wake
       FROM sleep_log WHERE user_id = $1 AND date = $2`,
      [req.userId, req.day]
    ),
    pool.query(
      'SELECT water_ml, protein_g, carbs_g, sleep_h, gym_days FROM daily_targets WHERE user_id = $1',
      [req.userId]
    ),
  ])
  res.status(status).json({
    date: req.day,
    today: localDay(),
    first_day: localDay(DAYS_BACK),
    entries: entries.rows,
    sleep_h: sleep.rows[0]?.hours ?? null,
    bed: sleep.rows[0]?.bed ?? null,
    wake: sleep.rows[0]?.wake ?? null,
    targets: targets.rows[0] ?? DEFAULT_TARGETS,
  })
}

// GET /api/daily: one day's entries, the night before it and the targets
router.get('/', async (req, res) => {
  try {
    await sendDay(req, res)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to load the day' })
  }
})

// POST /api/daily/entries: a drink or a meal. Anything left out counts as 0,
// except calories, which are then worked out.
router.post('/entries', async (req, res) => {
  const { water_ml = 0, protein_g = 0, carbs_g = 0, fat_g = 0, calories = null } = req.body ?? {}
  const entry = { water_ml, protein_g, carbs_g, fat_g, calories: calories ?? 0 }
  const valid = Object.keys(ENTRY_MAX).every((key) => inRange(entry[key], ENTRY_MAX[key]))
  if (!valid || Object.values(entry).every((n) => n === 0)) {
    return res.status(400).json({ error: 'Enter an amount of water or food' })
  }

  try {
    await pool.query(
      `INSERT INTO nutrition_entries (user_id, date, water_ml, protein_g, carbs_g, fat_g, calories)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [req.userId, req.day, water_ml, protein_g, carbs_g, fat_g, calories]
    )
    await sendDay(req, res, 201)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to save entry' })
  }
})

// DELETE /api/daily/entries/:id: undo a mistake
router.delete('/entries/:id', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid entry id' })

  try {
    // user_id in the WHERE is the ownership check
    await pool.query('DELETE FROM nutrition_entries WHERE id = $1 AND user_id = $2', [id, req.userId])
    await sendDay(req, res)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to remove entry' })
  }
})

// "23:40" -> 1420 minutes, anything else -> null
function clockMinutes(text) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text)
  return match && Number(match[1]) * 60 + Number(match[2])
}

// PUT /api/daily/sleep: { bed, wake } as "HH:MM", for the night that ended
// that morning. Saving again for the same day replaces them.
router.put('/sleep', async (req, res) => {
  const { bed, wake } = req.body ?? {}
  const from = clockMinutes(bed)
  const to = clockMinutes(wake)
  if (from === null || to === null || from === to) {
    return res.status(400).json({ error: 'Enter when you went to bed and when you woke up' })
  }
  // + 1440 because bedtime is usually before midnight
  const hours = ((to - from + 1440) % 1440) / 60

  try {
    await pool.query(
      `INSERT INTO sleep_log (user_id, date, hours, bed_time, wake_time) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, date) DO UPDATE SET
         hours = EXCLUDED.hours, bed_time = EXCLUDED.bed_time, wake_time = EXCLUDED.wake_time`,
      [req.userId, req.day, hours, bed, wake]
    )
    await sendDay(req, res)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to save sleep' })
  }
})

// PUT /api/daily/targets: all of them at once. They count for every day.
router.put('/targets', async (req, res) => {
  const targets = req.body ?? {}
  // above 0, because the scores divide by them
  const valid = Object.keys(TARGET_MAX).every(
    (key) => inRange(targets[key], TARGET_MAX[key]) && targets[key] > 0
  )
  if (!valid || !Number.isInteger(targets.gym_days)) {
    return res.status(400).json({ error: 'Every target must be above 0, with 1 to 7 gym days' })
  }

  try {
    await pool.query(
      `INSERT INTO daily_targets (user_id, water_ml, protein_g, carbs_g, sleep_h, gym_days)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id) DO UPDATE SET
         water_ml = EXCLUDED.water_ml, protein_g = EXCLUDED.protein_g,
         carbs_g = EXCLUDED.carbs_g, sleep_h = EXCLUDED.sleep_h, gym_days = EXCLUDED.gym_days`,
      [req.userId, targets.water_ml, targets.protein_g, targets.carbs_g, targets.sleep_h, targets.gym_days]
    )
    await sendDay(req, res)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to save targets' })
  }
})

module.exports = router
