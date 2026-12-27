// reads VITE_API_URL in production; falls back to '/api' for local dev (Vite proxy)
const BASE_URL = import.meta.env.VITE_API_URL || '/api'

// helper — builds the Authorization header from the token
// called inside every function that hits a protected route
// this is why we don't need to pass token as a param every time —
// the caller passes it once and this function formats it correctly
function authHeaders(token) {
  return {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  }
}

// central handler for every API response
// if the token is dead (401), clear the session and bounce to login
async function handleResponse(response, errorMessage) {
  // server rejects the token (expired or invalid)
  if (response.status === 401) { 
    // if passes, remove token and username
    localStorage.removeItem("token")
    localStorage.removeItem("username")

    // redirect to login page 
    window.location.href = '/login'
    throw new Error("Session expired, please log in again.")
  } 

  // any other failure 
  if (!response.ok) { 
    throw new Error(errorMessage)
  }

  return response.json()
}

// GET /api/workouts — fetch all workouts for the logged-in user
export async function getWorkouts(token) {
  const response = await fetch(`${BASE_URL}/workouts`, {
    // GET requests don't have a body but still need the auth header
    // the server uses the token to know WHOSE workouts to return
    headers: authHeaders(token)
  })
  return handleResponse(response, 'Failed to fetch workouts')
}

// POST /api/workouts — create a new saved workout (template, no date)
export async function createWorkout(token, name) {
  const response = await fetch(`${BASE_URL}/workouts`, {
    method: 'POST',
    headers: authHeaders(token),
    // name is the only field needed — user_id comes from the token on the server
    body: JSON.stringify({ name })
  })
  return handleResponse(response, 'Failed to create workouts')
}

// POST /api/workouts/:id/log-today — clones a saved workout's exercises into
// a new dated workout for today. Returns the new (dated) workout
export async function logWorkoutToday(token, templateId) {
  const response = await fetch(`${BASE_URL}/workouts/${templateId}/log-today`, {
    method: 'POST',
    headers: authHeaders(token)
  })
  return handleResponse(response, 'Failed to log workout for today')
}

// GET /api/workouts/history?weekOffset=N — bug fix: this function didn't
// exist, so HistoryCalendar's calls silently failed and the weekly
// calendar always rendered empty. Each returned day now also carries
// workout_id (null if nothing logged) so a day box can link to that day's
// dated workout.
export async function getWorkoutHistory(token, weekOffset = 0) {
  const response = await fetch(`${BASE_URL}/workouts/history?weekOffset=${weekOffset}`, {
    headers: authHeaders(token)
  })
  return handleResponse(response, 'Failed to fetch workout history')
}

// GET /api/workouts/:id — fetch one workout with exercises and sets
export async function getWorkout(token, id) {
  const response = await fetch(`${BASE_URL}/workouts/${id}`, {
    headers: authHeaders(token)
  })
  return handleResponse(response, 'Failed to fetch workout')
}

// DELETE /api/workouts/:id — delete a workout
export async function deleteWorkout(token, id) {
  const response = await fetch(`${BASE_URL}/workouts/${id}`, {
    method: 'DELETE',
    headers: authHeaders(token)
  })
  return handleResponse(response, 'Failed to delete workout')
}

// POST /api/workouts/:workoutId/exercises — add exercise to a workout
// catalogId links to a real catalog entry 
export async function createExercise(token, workoutId, name, catalogId, muscleGroup = null) {
  const response = await fetch(`${BASE_URL}/workouts/${workoutId}/exercises`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ name, catalogId, muscleGroup })
  })
  return handleResponse(response, 'Failed to create exercise')
}

// DELETE /api/workouts/exercises/:id — delete an exercise
export async function deleteExercise(token, id) {
  const response = await fetch(`${BASE_URL}/workouts/exercises/${id}`, {
    method: 'DELETE',
    headers: authHeaders(token)
  })
  return handleResponse(response, 'Failed to delete exercise')
}

// POST /api/sets — add one unconfirmed set to an exercise. 
export async function createSet(token, exerciseId) {
  const response = await fetch(`${BASE_URL}/sets`, {
    method: 'POST',
    headers: authHeaders(token),
    // exerciseId goes in the body — sets are mounted at /api/sets not nested in URL
    body: JSON.stringify({ exerciseId })
  })
  return handleResponse(response, 'Failed to create set')
}

// PATCH /api/sets/:id edits an existing set's reps/weight, and/or toggles `completed` 
export async function updateSet(token, id, { reps, weight, completed } = {}) {
  const response = await fetch(`${BASE_URL}/sets/${id}`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify({ reps, weight, completed })
  })
  return handleResponse(response, 'Failed to update set')
}

// DELETE /api/sets/:id — delete a set
export async function deleteSet(token, id) {
  const response = await fetch(`${BASE_URL}/sets/${id}`, {
    method: 'DELETE',
    headers: authHeaders(token)
  })
  if (!response.ok) throw new Error('Failed to delete set')
}

// GET /api/workouts/progress/:exerciseName
// fetches max weight per session for a given exercise — used for the progress chart
export async function getExerciseProgress(token, exerciseName) {
  // encodeURIComponent handles spaces in exercise names — "Bench Press" → "Bench%20Press"
  const response = await fetch(
    `${BASE_URL}/workouts/progress/${encodeURIComponent(exerciseName)}`,
    { headers: authHeaders(token) }
  )
  return handleResponse(response, 'Failed to fetch progress')
}

// GET /api/workouts/muscle-volume?range=today|week|month|all
// total tonnage per muscle group, scoped to the given time range — feeds the anatomy chart
export async function getMuscleVolume(token, range = "today") {
  const response = await fetch(
    `${BASE_URL}/workouts/muscle-volume?range=${encodeURIComponent(range)}`,
    { headers: authHeaders(token) }
  )
  return handleResponse(response, 'Failed to fetch muscle volume')
}

// GET /api/workouts/muscle-sets?range=today|week|month|all
// bug fix: Dashboard.jsx already called this function, but it never
// existed and crashed the whole module at load time. Returns sets per
// muscle group (not tonnage), feeding the Muscle Balance boxes' "10-20
// sets/week" target.
export async function getMuscleSets(token, range = "week") {
  const response = await fetch(
    `${BASE_URL}/workouts/muscle-sets?range=${encodeURIComponent(range)}`,
    { headers: authHeaders(token) }
  )
  return handleResponse(response, 'Failed to fetch muscle sets')
}

// GET /api/analytics/volume?range=week|month|all
// total training volume bucketed over time — feeds the Dashboard analytics chart
export async function getVolumeAnalytics(token, range = "week") {
  const response = await fetch(
    `${BASE_URL}/analytics/volume?range=${encodeURIComponent(range)}`,
    { headers: authHeaders(token) }
  )
  return handleResponse(response, 'Failed to fetch volume analytics')
}

// GET /api/analytics/exercises?range=week|month|all
// top 6 exercises by volume in the range — feeds the Exercise Comparison chart
export async function getExerciseAnalytics(token, range = "week") {
  const response = await fetch(
    `${BASE_URL}/analytics/exercises?range=${encodeURIComponent(range)}`,
    { headers: authHeaders(token) }
  )
  return handleResponse(response, 'Failed to fetch exercise analytics')
}

// POST /api/analytics/body-weight — upsert today's weight
export async function logBodyWeight(token, weight) {
  const response = await fetch(`${BASE_URL}/analytics/body-weight`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ weight })
  })
  return handleResponse(response, 'Failed to log body weight')
}

// GET /api/analytics/body-weight?range=week|month|all
// daily weights + a 7-day moving-average trendline — feeds the Body Weight chart
export async function getBodyWeightAnalytics(token, range = "week") {
  const response = await fetch(
    `${BASE_URL}/analytics/body-weight?range=${encodeURIComponent(range)}`,
    { headers: authHeaders(token) }
  )
  return handleResponse(response, 'Failed to fetch body weight analytics')
}

// GET /api/catalog?q=... — typeahead search against the seeded exercise catalog
export async function searchCatalog(token, query) {
  // skip the round trip entirely for empty/whitespace-only input
  if (!query.trim()) return []

  const response = await fetch(
    `${BASE_URL}/catalog?q=${encodeURIComponent(query)}`,
    { headers: authHeaders(token) }
  )
  return handleResponse(response, 'Failed to search catalog')
}

// POST /api/favorites/:catalogId - star a catalog exercise
export async function addFavorite(token, catalogId) {
  const response = await fetch(
    `${BASE_URL}/favorites/${encodeURIComponent(catalogId)}`,
    { method: 'POST', headers: authHeaders(token) }
  )
  return handleResponse(response, 'Failed to favorite exercise')
}

// DELETE /api/favorites/:catalogId
export async function removeFavorite(token, catalogId) {
  const response = await fetch(
    `${BASE_URL}/favorites/${encodeURIComponent(catalogId)}`,
    { method: 'DELETE', headers: authHeaders(token) }
  )
  return handleResponse(response, 'Failed to unfavorite exercise')
}

// GET /api/achievements — fetch all unlocked achievements
export async function getAchievements(token) {
  const response = await fetch(`${BASE_URL}/achievements`, {
    headers: authHeaders(token)
  })
  return handleResponse(response, 'Failed to fetch achievements')
}

// GET /api/prs — fetch all PRs
export async function getPRs(token) {
  const response = await fetch(`${BASE_URL}/prs`, {
    headers: authHeaders(token)
  })
  return handleResponse(response, 'Failed to fetch PRs')
}

// GET /api/achievements/tiers — fetch the tier definitions
export async function getTiers(token) {
  const response = await fetch(`${BASE_URL}/achievements/tiers`, {
    headers: authHeaders(token)
  })
  return handleResponse(response, 'Failed to fetch tiers')
}

// GET /api/workouts - rename a workout 
export async function renameWorkout(token, id, name) {
  const response = await fetch(`${BASE_URL}/workouts/${id}`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify({ name })
  })
  return handleResponse(response, 'Failed to rename workout')
}

// PUT /api/workouts/:id/finished - "Finish Workout" (true) or "Keep Training" (false)
export async function setWorkoutFinished(token, id, finished) {
  const response = await fetch(`${BASE_URL}/workouts/${id}/finished`, {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify({ finished })
  })
  return handleResponse(response, 'Failed to update workout')
}

// GET /api/workouts/pr-summary - PR summary over at achievements
export async function getPRSummary(token) {
  const response = await fetch(`${BASE_URL}/workouts/pr-summary`, {
    headers: authHeaders(token),
  })
  return handleResponse(response, 'Failed to fetch PR summary')
}

// POST /api/chat - AI chat helper 
export async function sendAIMessage(token, message) {
  const response = await fetch(`${BASE_URL}/ai/chat`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({message})
  })

  return handleResponse(response, 'AI request failed')
}

// ─── food, water and sleep ───
// every call below answers with the whole day:
// { date, today, first_day, entries, sleep_h, bed, wake, targets }
// date is "YYYY-MM-DD"; leaving it out means today
async function dailyRequest(token, path, method, date, body, errorMessage) {
  const query = date ? `?date=${encodeURIComponent(date)}` : ''
  const response = await fetch(`${BASE_URL}/daily${path}${query}`, {
    method,
    headers: authHeaders(token),
    body: body && JSON.stringify(body)
  })
  return handleResponse(response, errorMessage)
}

// GET /api/daily
export function getDay(token, date) {
  return dailyRequest(token, '', 'GET', date, undefined, 'Failed to load food and sleep')
}

// POST /api/daily/entries, entry is any of { water_ml, protein_g, carbs_g, fat_g, calories }
export function addDailyEntry(token, entry, date) {
  return dailyRequest(token, '/entries', 'POST', date, entry, 'Failed to save that entry')
}

// DELETE /api/daily/entries/:id
export function deleteDailyEntry(token, id, date) {
  return dailyRequest(token, `/entries/${id}`, 'DELETE', date, undefined, 'Failed to remove that entry')
}

// PUT /api/daily/sleep, { bed, wake } as "HH:MM", for the night before that day
export function saveSleep(token, times, date) {
  return dailyRequest(token, '/sleep', 'PUT', date, times, 'Failed to save sleep')
}

// PUT /api/daily/targets, { water_ml, protein_g, carbs_g, sleep_h, gym_days }
export function saveDailyTargets(token, targets, date) {
  return dailyRequest(token, '/targets', 'PUT', date, targets, 'Failed to save targets')
}
