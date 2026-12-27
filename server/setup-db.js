// one-time script: creates all tables in the Neon Postgres database
// run with: node setup-db.js
require('dotenv').config()
const pool = require('./db-pg');

async function setup() {
  // Postgres runs multiple statements in one query() call
  await pool.query(`
   CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS workouts (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      date TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    -- is_template = true means a reusable "Saved Workout" (date is NULL, just
    -- an exercise list) rather than a specific day's logged session. Existing
    -- rows all default to false, so every workout already logged stays exactly
    -- as it was — nothing about past data changes.
    ALTER TABLE workouts ADD COLUMN IF NOT EXISTS is_template BOOLEAN NOT NULL DEFAULT false;

    CREATE TABLE IF NOT EXISTS exercises (
      id SERIAL PRIMARY KEY,
      workout_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      muscle_group TEXT,
      FOREIGN KEY (workout_id) REFERENCES workouts(id)
    );

    -- CREATE TABLE IF NOT EXISTS is a no-op against the already-existing prod table,
    -- so this ALTER is what actually adds the column there. Safe to rerun.
    ALTER TABLE exercises ADD COLUMN IF NOT EXISTS muscle_group TEXT;

    
    CREATE TABLE IF NOT EXISTS sets (
      id SERIAL PRIMARY KEY,
      exercise_id INTEGER NOT NULL,
      reps INTEGER,
      weight REAL,
      set_number INTEGER NOT NULL,
      completed BOOLEAN NOT NULL DEFAULT true,
      FOREIGN KEY (exercise_id) REFERENCES exercises(id)
    );

    -- CREATE TABLE IF NOT EXISTS above is a no-op against the already-existing
    -- prod table
    ALTER TABLE sets ADD COLUMN IF NOT EXISTS completed BOOLEAN NOT NULL DEFAULT true;
    ALTER TABLE sets ALTER COLUMN reps DROP NOT NULL;
    ALTER TABLE sets ALTER COLUMN weight DROP NOT NULL;

    CREATE TABLE IF NOT EXISTS prs (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      exercise_name TEXT NOT NULL,
      weight REAL NOT NULL,
      reps INTEGER NOT NULL,
      set_id INTEGER NOT NULL,
      achieved_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (set_id) REFERENCES sets(id)
    );

    CREATE TABLE IF NOT EXISTS achievements (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      exercise_name TEXT NOT NULL,
      tier INTEGER NOT NULL,
      unlocked_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY (user_id) REFERENCES users(id),
      UNIQUE (user_id, exercise_name, tier)
    );

    -- reference catalog, not tied to any user — seeded by seed-catalog.js from
    -- the free-exercise-db dataset. id is that dataset's own slug (e.g.
    -- "Alternate_Incline_Dumbbell_Curl"), used as-is as the primary key.
    CREATE TABLE IF NOT EXISTS exercise_catalog (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      equipment TEXT,
      category TEXT,
      primary_muscles TEXT[],
      secondary_muscles TEXT[]
    );

    -- nullable — existing exercises and freeform/custom-named ones stay
    -- unlinked; only used when an exercise is explicitly tied to a catalog entry.
    -- must come after exercise_catalog is created above, since it references it.
    ALTER TABLE exercises ADD COLUMN IF NOT EXISTS catalog_id TEXT REFERENCES exercise_catalog(id);

    CREATE TABLE IF NOT EXISTS body_weight (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      weight REAL NOT NULL,
      date DATE NOT NULL,
      UNIQUE (user_id, date)
    );

    -- favorites: one row per user+catalog exercise; UNIQUE stops a
    -- double-click/retried request from creating duplicates, and it's
    -- scoped to catalog exercises since that's what the search dropdown
    -- this feeds lists matches from.
    CREATE TABLE IF NOT EXISTS favorites (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      catalog_id TEXT NOT NULL REFERENCES exercise_catalog(id),
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE (user_id, catalog_id)
    );

    -- Perry (the desk pet) — one row per device key, made by device-key.js.
    -- Only a SHA-256 hash of the key is stored, never the key itself.
    CREATE TABLE IF NOT EXISTS device_tokens (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      name TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      created_at TIMESTAMP DEFAULT NOW(),
      last_seen_at TIMESTAMP
    );

    -- food and water: one row per drink or meal, so a mistake can be undone.
    -- date is the user's own day (APP_TIMEZONE), like body_weight.date.
    CREATE TABLE IF NOT EXISTS nutrition_entries (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      date DATE NOT NULL,
      water_ml REAL NOT NULL DEFAULT 0,
      protein_g REAL NOT NULL DEFAULT 0,
      carbs_g REAL NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS nutrition_entries_user_date ON nutrition_entries (user_id, date);

    -- sleep: one row per day, holding the night that ended that morning
    CREATE TABLE IF NOT EXISTS sleep_log (
      user_id INTEGER NOT NULL REFERENCES users(id),
      date DATE NOT NULL,
      hours REAL NOT NULL,
      PRIMARY KEY (user_id, date)
    );

    -- one row per user; no row means the defaults in constants/targets.js
    CREATE TABLE IF NOT EXISTS daily_targets (
      user_id INTEGER PRIMARY KEY REFERENCES users(id),
      water_ml REAL NOT NULL,
      protein_g REAL NOT NULL,
      carbs_g REAL NOT NULL,
      sleep_h REAL NOT NULL
    );

    -- fat, and calories. NULL calories = not typed in: they are worked out
    -- from protein, carbs and fat when read (see CALORIES in routes/daily.js).
    ALTER TABLE nutrition_entries ADD COLUMN IF NOT EXISTS fat_g REAL NOT NULL DEFAULT 0;
    ALTER TABLE nutrition_entries ADD COLUMN IF NOT EXISTS calories REAL;

    -- hours is worked out from these two; NULL on nights logged as hours only
    ALTER TABLE sleep_log ADD COLUMN IF NOT EXISTS bed_time TIME;
    ALTER TABLE sleep_log ADD COLUMN IF NOT EXISTS wake_time TIME;

    ALTER TABLE daily_targets ADD COLUMN IF NOT EXISTS gym_days INTEGER NOT NULL DEFAULT 4;

    -- when a set was ticked, and when "Finish Workout" was pressed. Both feed
    -- Perry's live workout page. NULL on everything logged before this existed.
    ALTER TABLE sets ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
    ALTER TABLE workouts ADD COLUMN IF NOT EXISTS finished_at TIMESTAMPTZ;

    -- one row of scores per user and day, written when Perry asks for the
    -- summary. The last 7 days are kept up to date, older ones stay as they were.
    CREATE TABLE IF NOT EXISTS daily_scores (
      user_id INTEGER NOT NULL REFERENCES users(id),
      date DATE NOT NULL,
      fed SMALLINT,
      energy SMALLINT,
      mood SMALLINT,
      fitness SMALLINT NOT NULL,
      PRIMARY KEY (user_id, date)
    );

    -- one row per Apple Watch workout, sent by an iPhone Shortcut
    -- (routes/watch.js). NULL = the watch didn't measure it.
    CREATE TABLE IF NOT EXISTS watch_workouts (
      user_id INTEGER NOT NULL REFERENCES users(id),
      started_at TIMESTAMPTZ NOT NULL,
      ended_at TIMESTAMPTZ NOT NULL,
      kcal SMALLINT,
      avg_bpm SMALLINT,
      max_bpm SMALLINT,
      PRIMARY KEY (user_id, started_at)
    );
  `)

  console.log(' Tables created succesfully')
  await pool.end()            // close the pool so the script exits cleanly 
}

setup().catch((err) => {
  console.error('Setup failed: ', err)
  pool.end()
})