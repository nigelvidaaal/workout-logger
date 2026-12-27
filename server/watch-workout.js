// Reads what the iPhone sends after an Apple Watch workout.
// No database in here, just the message in, clean numbers or a reason out. The
// reasons show up as a notification on the phone, so they say what to fix.

// longer than this means the start time is left over from an earlier workout
const LONGEST_MS = 6 * 60 * 60 * 1000
// how late a workout can still be sent
const OLDEST_MS = 7 * 24 * 60 * 60 * 1000
// a phone's clock can run a little ahead of the server's
const CLOCK_SLACK_MS = 5 * 60 * 1000

// only times that name their time zone, like 2026-12-27T17:30:00-08:00.
// Without one, the server would read a Los Angeles time as UTC.
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/

function readTime(value) {
  const text = String(value ?? '').trim()
  const time = ISO_TIME.test(text) ? new Date(text) : null
  return time && !Number.isNaN(time.getTime()) ? time : null
}

// Shortcuts may send 312.4, "312.4", "1,312.4" or "312.4 kcal".
// Anything else, or a number that can't be right, counts as not measured.
function readNumber(value, min, max) {
  const match = /^\s*(\d[\d,]*(?:\.\d+)?)/.exec(String(value ?? ''))
  if (!match) return null
  const number = Number(match[1].replaceAll(',', ''))
  return number >= min && number <= max ? Math.round(number) : null
}

// body: { start, end, kcal, avg_bpm, max_bpm }
// Returns { error } or { workout: { started_at, ended_at, kcal, avg_bpm, max_bpm } }
function readWatchWorkout(body, now = new Date()) {
  const started_at = readTime(body?.start)
  const ended_at = readTime(body?.end)
  if (!started_at || !ended_at) {
    return { error: 'Not saved: start and end must be dates in the ISO 8601 format, with the time included.' }
  }
  if (ended_at <= started_at) {
    return { error: 'Not saved: the workout ends before it starts. Did the start automation run?' }
  }
  if (ended_at - started_at > LONGEST_MS) {
    return { error: 'Not saved: the start time is more than 6 hours before the end. Did the start automation run?' }
  }
  if (ended_at - now > CLOCK_SLACK_MS || now - ended_at > OLDEST_MS) {
    return { error: 'Not saved: the workout must have ended in the last 7 days.' }
  }

  const kcal = readNumber(body.kcal, 1, 10000)
  const avg_bpm = readNumber(body.avg_bpm, 30, 250)
  const max_bpm = readNumber(body.max_bpm, 30, 250)
  if (kcal === null && avg_bpm === null) {
    return { error: 'Not saved: no calories or heart rate arrived. Unlock the iPhone, wait a minute and run it again.' }
  }
  return { workout: { started_at, ended_at, kcal, avg_bpm, max_bpm } }
}

module.exports = { readWatchWorkout }
