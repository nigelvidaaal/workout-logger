// Lets in the things that have a key instead of a login: Perry and the Apple
// Watch's Shortcut. They send "Authorization: Device perry_..." or
// "Authorization: Device watch_...". Each kind of key only opens its own
// routes: Perry's can read the summary, the watch's can only add workouts.
// The database keeps a SHA-256 hash of each key, so reading the table never
// reveals a working key.
const crypto = require('crypto')
const pool = require('../db-pg')

const hashKey = (key) => crypto.createHash('sha256').update(key).digest('hex')

// kind: what the key starts with. It is part of what gets hashed, so one kind
// of key can't be passed off as the other.
const requireKey = (kind) => async (req, res, next) => {
  const [, key] = /^Device ([a-z]+_[0-9a-f]{64})$/.exec(req.headers.authorization || '') ?? []
  if (!key?.startsWith(`${kind}_`)) return res.status(401).json({ error: 'Device key required' })

  try {
    // one query does both jobs: find the key's owner and note when it was last used
    const result = await pool.query(
      'UPDATE device_tokens SET last_seen_at = NOW() WHERE token_hash = $1 RETURNING user_id',
      [hashKey(key)]
    )
    if (!result.rows[0]) return res.status(401).json({ error: 'Unknown device key' })

    // same field requireAuth sets, so routes read the user the same way
    req.userId = result.rows[0].user_id
  } catch (err) {
    console.error(err)
    return res.status(500).json({ error: 'Failed to check device key' })
  }
  next()
}

module.exports = { requireDevice: requireKey('perry'), requireWatch: requireKey('watch'), hashKey }
