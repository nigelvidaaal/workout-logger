// Turns the raw 7-day array from getWorkoutHistory() into display-ready
// objects for the Dashboard's History calendar.

export function buildHistoryWeek(days) {
  // days.map(...) runs the function once for EACH of the 7 objects in the array 
  return days.map((day) => {
    // parse the ISO string into a real Date object. `day.day` 
    const date = new Date(day.day);

    // a short weekday name: "Mon", "Tue", etc. 
    const dayLabel = date.toLocaleDateString("en-US", {
      weekday: "short",
      timeZone: "UTC",
    });

    // the day-of-month as a plain number (17, 18, ...).
    const dayNumber = date.getUTCDate();

    // did the user log any sets this day? 
    const hasWorkout = day.set_count > 0;

    // is this "today"? The server's day is a plain date sent as midnight UTC,
    // but "now" has to be read on the user's own clock: in the evening in
    // Los Angeles it is already tomorrow in UTC. en-CA writes YYYY-MM-DD.
    const isToday =
      date.toISOString().slice(0, 10) ===
      new Date().toLocaleDateString("en-CA");

    // STEP 6 — one display-ready object per day, everything the
    // HistoryCalendar component will need to render a single box.
    return {
      date,
      dayLabel,
      dayNumber,
      isToday,
      hasWorkout,
      exerciseCount: day.exercise_count,
      setCount: day.set_count,
      // bug fix (see getWorkoutHistory): lets HistoryCalendar link straight
      // to a day's dated workout instead of dead-ending; deliberately not
      // gated on hasWorkout, since a workout with exercises but no sets
      // logged yet still needs to be reachable.
      workoutId: day.workout_id,
    };
  });
}