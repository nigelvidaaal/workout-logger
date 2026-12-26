// Lets Perry in, and only Perry. Perry sends "Authorization: Device perry_..."
// instead of a login token, and the key only works on the /api/pet routes.
// The database keeps a SHA-256 hash of each key, so reading the table never
// reveals a working key.
const crypto = require('crypto')
const pool = require('../db-pg')

const hashKey = (key) => crypto.createHash('sha256').update(key).digest('hex')

async function requireDevice(req, res, next) {
  const match = /^Device (perry_[0-9a-f]{64})$/.exec(req.headers.authorization || '')
  if (!match) return res.status(401).json({ error: 'Device key required' })

  try {
    // one query does both jobs: find the key's owner and note when Perry last called
    const result = await pool.query(
      'UPDATE device_tokens SET last_seen_at = NOW() WHERE token_hash = $1 RETURNING user_id',
      [hashKey(match[1])]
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

module.exports = { requireDevice, hashKey }
