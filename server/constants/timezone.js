// basically timezone
const APP_TIMEZONE = 'America/Los_Angeles'

// a day on the user's clock as 'YYYY-MM-DD': today, or some days before it
function localDay(daysAgo = 0, now = new Date()) {
  // en-CA writes dates as YYYY-MM-DD
  const today = new Date(now.toLocaleDateString('en-CA', { timeZone: APP_TIMEZONE }))
  today.setUTCDate(today.getUTCDate() - daysAgo)
  return today.toISOString().slice(0, 10)
}

module.exports = { APP_TIMEZONE, localDay }
