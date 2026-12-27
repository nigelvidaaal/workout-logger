// food, water and sleep: what you log each day, and your targets
const express = require('express')
const router = express.Router()
const pool = require('../db-pg')
const requireAuth = require('../middleware/auth')
const { APP_TIMEZONE } = require('../constants/timezone')
const { DEFAULT_TARGETS } = require('../constants/targets')

// "today" on the user's clock, not the server's UTC one
const TODAY = `(NOW() AT TIME ZONE '${APP_TIMEZONE}')::date`

// the most one entry can hold: catches a typo like 4000 g of protein
const ENTRY_MAX = { water_ml: 5000, protein_g: 500, carbs_g: 1000 }
const TARGET_MAX = { water_ml: 15000, protein_g: 1000, carbs_g: 2000, sleep_h: 16 }

const inRange = (n, max) => typeof n === 'number' && n >= 0 && n <= max

// every route below answers with the whole day, so the page never has to
// work out for itself what changed
async function sendDay(req, res, status = 200) {
  const [entries, sleep, targets] = await Promise.all([
    pool.query(
      `SELECT id, water_ml, protein_g, carbs_g FROM nutrition_entries
       WHERE user_id = $1 AND date = ${TODAY} ORDER BY id DESC`,
      [req.userId]
    ),
    pool.query(`SELECT hours FROM sleep_log WHERE user_id = $1 AND date = ${TODAY}`, [req.userId]),
    pool.query(
      'SELECT water_ml, protein_g, carbs_g, sleep_h FROM daily_targets WHERE user_id = $1',
      [req.userId]
    ),
  ])
  res.status(status).json({
    entries: entries.rows,
    sleep_h: sleep.rows[0]?.hours ?? null,
    targets: targets.rows[0] ?? DEFAULT_TARGETS,
  })
}

// GET /api/daily: today's entries, last night's sleep and the targets
router.get('/', requireAuth, async (req, res) => {
  try {
    await sendDay(req, res)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to load today' })
  }
})

// POST /api/daily/entries: a drink or a meal. Anything left out counts as 0.
router.post('/entries', requireAuth, async (req, res) => {
  const { water_ml = 0, protein_g = 0, carbs_g = 0 } = req.body ?? {}
  const entry = { water_ml, protein_g, carbs_g }
  const valid = Object.keys(ENTRY_MAX).every((key) => inRange(entry[key], ENTRY_MAX[key]))
  if (!valid || water_ml + protein_g + carbs_g === 0) {
    return res.status(400).json({ error: 'Enter an amount of water, protein or carbs' })
  }

  try {
    await pool.query(
      `INSERT INTO nutrition_entries (user_id, date, water_ml, protein_g, carbs_g)
       VALUES ($1, ${TODAY}, $2, $3, $4)`,
      [req.userId, water_ml, protein_g, carbs_g]
    )
    await sendDay(req, res, 201)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to save entry' })
  }
})

// DELETE /api/daily/entries/:id: undo a mistake
router.delete('/entries/:id', requireAuth, async (req, res) => {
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

// PUT /api/daily/sleep: last night's hours. Saving again the same day replaces them.
router.put('/sleep', requireAuth, async (req, res) => {
  const hours = req.body?.hours
  if (!inRange(hours, 24)) return res.status(400).json({ error: 'hours must be 0 to 24' })

  try {
    await pool.query(
      `INSERT INTO sleep_log (user_id, date, hours) VALUES ($1, ${TODAY}, $2)
       ON CONFLICT (user_id, date) DO UPDATE SET hours = EXCLUDED.hours`,
      [req.userId, hours]
    )
    await sendDay(req, res)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to save sleep' })
  }
})

// PUT /api/daily/targets: all four at once
router.put('/targets', requireAuth, async (req, res) => {
  const targets = req.body ?? {}
  // above 0, because the scores divide by them
  const valid = Object.keys(TARGET_MAX).every(
    (key) => inRange(targets[key], TARGET_MAX[key]) && targets[key] > 0
  )
  if (!valid) return res.status(400).json({ error: 'Every target must be above 0' })

  try {
    await pool.query(
      `INSERT INTO daily_targets (user_id, water_ml, protein_g, carbs_g, sleep_h)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id) DO UPDATE SET
         water_ml = EXCLUDED.water_ml, protein_g = EXCLUDED.protein_g,
         carbs_g = EXCLUDED.carbs_g, sleep_h = EXCLUDED.sleep_h`,
      [req.userId, targets.water_ml, targets.protein_g, targets.carbs_g, targets.sleep_h]
    )
    await sendDay(req, res)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to save targets' })
  }
})

module.exports = router
