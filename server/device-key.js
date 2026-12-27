// makes, lists or cancels keys for Perry and the Apple Watch. Run it inside
// server/, with the PRODUCTION DATABASE_URL in .env (the same database the live
// app uses). Leave out "watch" for Perry's own key:
//   node device-key.js create YOUR_PERSIST_USERNAME [watch]   prints a new key, once
//   node device-key.js list   YOUR_PERSIST_USERNAME
//   node device-key.js cancel YOUR_PERSIST_USERNAME [watch]   that kind of key stops working
require('dotenv').config()
const crypto = require('crypto')
const pool = require('./db-pg')
const { hashKey } = require('./middleware/device')

const NAMES = { perry: 'Perry', watch: 'Apple Watch' }

async function main() {
  const [action, username, kind = 'perry'] = process.argv.slice(2)
  if (!['create', 'list', 'cancel'].includes(action) || !username || !NAMES[kind]) {
    throw new Error('Use: node device-key.js create|list|cancel YOUR_PERSIST_USERNAME [watch]')
  }

  // same definition as setup-db.js, repeated so this script works on its own
  // against a database that hasn't had setup-db.js re-run yet
  await pool.query(`
    CREATE TABLE IF NOT EXISTS device_tokens (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      name TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      created_at TIMESTAMP DEFAULT NOW(),
      last_seen_at TIMESTAMP
    )
  `)

  const userResult = await pool.query('SELECT id FROM users WHERE username = $1', [username])
  const user = userResult.rows[0]
  if (!user) throw new Error(`No Persist user called "${username}"`)

  if (action === 'create') {
    const key = `${kind}_` + crypto.randomBytes(32).toString('hex')
    await pool.query(
      'INSERT INTO device_tokens (user_id, name, token_hash) VALUES ($1, $2, $3)',
      [user.id, NAMES[kind], hashKey(key)]
    )
    console.log(`${NAMES[kind]} key (shown only now, treat it like a password):\n\n${key}\n`)
  } else if (action === 'list') {
    const result = await pool.query(
      'SELECT name, created_at, last_seen_at FROM device_tokens WHERE user_id = $1 ORDER BY id',
      [user.id]
    )
    console.table(result.rows)
  } else {
    const result = await pool.query('DELETE FROM device_tokens WHERE user_id = $1 AND name = $2', [user.id, NAMES[kind]])
    console.log(`Cancelled ${result.rowCount} ${NAMES[kind]} key(s)`)
  }
}

main()
  .catch((err) => {
    console.error(err.message)
    process.exitCode = 1
  })
  .finally(() => pool.end())
