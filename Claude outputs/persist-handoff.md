# Persist — Technical Handoff

Full-stack workout tracker. React 19/Vite frontend, Express 5 backend, Postgres (Neon) via `pg`. JWT auth. Deployed on Render (`workout-logger-f7ve.onrender.com`); DB on Neon.

## Repo layout

```
src/
  pages/        Dashboard, WorkoutList, WorkoutDetail, MuscleChart, PRsPage, Login, Register
  components/   Navbar, Sidebar, BottomNav, AnalyticsSection, HistoryCalendar, MuscleBodyChart,
                ExerciseSearch, ExerciseModal, ExerciseChart, AIHelper, TierModal, ConfirmModal,
                LoginTransition, ProtectedRoute
  api/          fetch wrappers — auth.js, workouts.js (covers workouts/exercises/sets/prs/
                achievements/catalog/favorites/analytics/ai, despite the filename)
  context/      AuthContext (token/user in state + localStorage)
  utils/        historyWeek, muscleBalance, muscleFill, muscleHighlighterData
  constants/    muscleGroups, muscleHighlighterSlugs, navLinks
  styles/       one CSS Module per component/page
server/
  index.js          Express app, router mounting, CORS, port
  db-pg.js          the real DB connection (pg Pool) — ALL routes use this
  db.js             DEAD CODE — see "Known debt" below
  middleware/auth.js  JWT verify → req.userId
  achievements.js   TIERS array + checkAchievements(userId, exerciseName)
  muscle-map.js     MUSCLE_MAP: raw catalog muscle name → chart-bucket name
  muscle_split.js   computeMuscleVolume / computeMuscleSets / mergeGroupAmounts
  seed-sets.js      getLastConfirmedSet / seedStarterSets (shared set pre-fill logic)
  setup-db.js       idempotent schema setup/migration — node setup-db.js
  seed-catalog.js   one-time: loads free-exercise-db into exercise_catalog
  backfill-catalog.js  one-time: links existing exercises to catalog by exact name match
  check-ach.js / checkpr.js  tiny debug scripts, literal duplicates of each other
  routes/           auth, workouts, exercises, sets, prs, r-achievements, catalog,
                    favorites, analytics, ai
```

## Environment variables (server/.env)

| Var | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | Neon Postgres connection string. `db-pg.js` enables `ssl: { rejectUnauthorized: false }` whenever this is set. |
| `JWT_SECRET` | yes | Any random string; signs/verifies auth tokens. |
| `CLIENT_URL` | no | CORS origin allow-list; falls back to `http://localhost:5173`. |
| `ANTHROPIC_API_KEY` | no | Needed only for `/api/ai/chat`; that route 500s with a clear message if absent, nothing else is affected. |
| `PORT` | no | Falls back to `3001`. |

Frontend reads `VITE_API_URL` (falls back to `/api`, proxied to `localhost:3001` in dev via `vite.config.js`).

## Database schema (as created by `setup-db.js`)

- **users** — id, username (unique), password_hash, created_at
- **workouts** — id, user_id→users, name, date (nullable), **is_template** (bool, default false) — `true` = reusable saved workout (no date); `false` = a dated logged session, created via `/log-today` cloning a template
- **exercises** — id, workout_id→workouts, name, muscle_group (nullable, only set for a *custom* exercise), catalog_id (nullable, FK→exercise_catalog, set for a *catalog* exercise — mutually exclusive-ish with muscle_group)
- **sets** — id, exercise_id→exercises, reps (nullable), weight (nullable, REAL), set_number, **completed** (bool, default true). Nullable reps/weight + `completed=false` represent an unconfirmed draft row (see "2 imprinted sets" below). Legacy rows all default to `completed=true`.
- **prs** — id, user_id, exercise_name (text, not FK — see identity convention below), weight, reps, set_id→sets, achieved_at
- **achievements** — id, user_id, exercise_name, tier (int), unlocked_at; UNIQUE(user_id, exercise_name, tier)
- **exercise_catalog** — id (TEXT PK, the source dataset's own slug), name, equipment, category, primary_muscles TEXT[], secondary_muscles TEXT[]. Seeded from `free-exercise-db`, not user-owned.
- **body_weight** — id, user_id, weight, date; UNIQUE(user_id, date) — one row per user per day
- **favorites** — id, user_id, catalog_id→exercise_catalog; UNIQUE(user_id, catalog_id)

Run `node setup-db.js` after any schema change, including against whatever production DB the deployed app actually points at — it's idempotent (`CREATE TABLE IF NOT EXISTS` + `ADD COLUMN IF NOT EXISTS`), safe to re-run.

## API surface

All routes except `/api/auth/*` require `Authorization: Bearer <jwt>` (`requireAuth` middleware → `req.userId`).

**`/api/auth`** — `POST /register`, `POST /login`

**`/api/workouts`** (workouts + nested exercises)
- `GET /` — list this user's saved-workout templates
- `POST /` — create a template
- `GET /:id` — one workout with exercises+sets (enriched: unified `muscle_group`/`equipment` per exercise, `completed` per set)
- `PATCH /:id` — rename
- `DELETE /:id` — cascades sets→exercises→workout, deletes dependent PRs first
- `POST /:id/log-today` — clone a template into today's dated session (dedupes if already logged today); seeds 2 starter sets per cloned exercise
- `GET /muscle-volume?range=today|week|month|all` — tonnage per muscle group
- `GET /muscle-sets?range=...` — set count per muscle group
- `GET /history?weekOffset=N` — one week's per-day exercise/set counts + workout_id
- `GET /progress/:exerciseName` — max weight per session, for the progress chart
- `GET /pr-summary` — PRs + achievements grouped per exercise
- `POST /:workoutId/exercises` — add an exercise (seeds 2 starter sets unless the workout is a template)
- `DELETE /exercises/:id`

**`/api/sets`**
- `POST /` — `{exerciseId}` only; server computes set_number + pre-fills reps/weight from last confirmed set, inserts `completed:false`
- `PATCH /:id` — `{reps?, weight?, completed?}`; PR/achievement check fires only on the false→true transition; un-confirming (true→false) deletes any PR tied to that set
- `DELETE /:id` — deletes dependent PRs first

**`/api/prs`** — `GET /` (all PRs, newest first)

**`/api/achievements`** — `GET /` (enriched with tier name/icon), `GET /tiers` (raw TIERS definitions)

**`/api/catalog`** — `GET /?q=` (typeahead, favorited-first, limit 20)

**`/api/favorites`** — `POST /:catalogId`, `DELETE /:catalogId`

**`/api/analytics`** — `GET /volume?range=week|month|all`, `GET /exercises?range=...` (top 6 by volume), `POST /body-weight`, `GET /body-weight?range=...` (includes a 7-day moving average)

**`/api/ai`** — `POST /chat` — `{message}` → Claude (`claude-haiku-4-5`) with a fixed "Persisting Perry" system prompt, single-turn (no history sent)

## Critical conventions — do not break these when integrating

1. **Exercise identity is by name, not FK.** PR checks, achievement checks, and set-history pre-fill all match `LOWER(exercises.name) = LOWER($x)` scoped to `workouts.user_id`. A renamed exercise breaks continuity with its own history; this is deliberate, not a bug.
2. **`completed = true` filtering is required on every stats query.** `/muscle-volume`, `/muscle-sets`, `/history`, `/progress/:exerciseName`, `/analytics/volume`, `/analytics/exercises` all filter on `sets.completed`. Add a new stats query touching `sets` and forget this, and draft rows silently corrupt it.
3. **MUSCLE_MAP is one-directional.** Its keys are raw catalog dataset muscle names (`"lats"`, `"middle back"`) that fold into 10 final chart-bucket names. A custom exercise's `muscle_group` is *already* a final bucket name — routing it through `MUSCLE_MAP` again looks up a missing key and silently returns `undefined`.
4. **Achievement tiers (`achievements.js` `TIERS`) are append-only.** Existing unlocked-achievement rows reference tiers by number; never renumber or reorder existing entries.
5. **`is_template` is the only thing distinguishing a reusable workout from a logged session.** Templates never get sets directly — only a cloned dated session does.
6. **CORS is currently hardcoded to one origin** (`CLIENT_URL` or `localhost:5173`) via a second `app.use(cors(...))` call that overrides the earlier permissive `app.use(cors())` — if integrating into a multi-origin setup, consolidate these.

## Known debt / things to clean up before merging elsewhere

- **`server/db.js` is dead code** — a legacy `better-sqlite3`-based version of the DB layer from before the Postgres migration. Nothing in the live app requires it; only the two debug scripts below still do. The `better-sqlite3` dependency in `server/package.json` can likely be dropped along with it.
- **`check-ach.js` and `checkpr.js`** are literal duplicates (same content, even the same stale comment header) and both depend on the dead `db.js` — safe to delete or consolidate.
- **`src/styles/ExerciseChart.module.css` is an empty file.**
- **`src/context/AuthContext.jsx` has 2 pre-existing ESLint errors** (`setState` called synchronously in an effect; a fast-refresh export warning) — not something introduced recently, never fixed.
- **`vercel.json` exists but the app is actually deployed on Render** — likely a leftover from an earlier deploy-target decision; confirm before relying on it.
- Frontend `package.json` is ESM (`"type": "module"`); server `package.json` is CommonJS (`"type": "commonjs"`) — fine as two separate apps, but relevant if merging into one project/build.

## Testing & local setup

```
npm install && cd server && npm install   # two separate dependency trees
cd server && node setup-db.js             # creates/migrates schema
npm run dev          # frontend (Vite, :5173)
cd server && npm run dev   # backend (:3001, --watch)
npm run lint          # ESLint (frontend)
npm run test           # Vitest — 7 tests across 4 files as of last check
```

## Reusable in isolation (if cherry-picking for the other project)

- `muscle-map.js` + `muscle_split.js` — self-contained muscle-group aggregation utility, no app-specific dependencies beyond plain JS objects/arrays.
- `achievements.js` — tiered-milestone pattern (count something, check thresholds, idempotent unlock) generalizes beyond fitness.
- `routes/ai.js` — minimal Anthropic SDK chat-endpoint pattern (fail-fast on missing key, fixed system prompt, single-turn).
- The **template → dated-instance cloning pattern** (`is_template` + `/log-today`) generalizes to any "reusable definition → dated occurrence" data model.
