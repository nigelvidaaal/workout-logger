import workoutStyles from "../styles/WorkoutDetail.module.css";
import styles from "../styles/LiveWorkout.module.css";

// same as RESTING_MINUTES in Perry's own code
const PERRY_RESTS_MS = 90 * 60 * 1000;

const formatTime = (time) =>
  new Date(time).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

// "Live on Perry": what the desk pet shows during a workout.
//   progress    from GET /api/workouts/:id, see server/workout-progress.js
//   finishedAt  when Finish Workout was pressed, or null
//   watch       { kcal, avg_bpm, max_bpm } from the Apple Watch, or null
//   now         the current time in milliseconds
//   onFinish    called with true (finish) or false (keep training)
export function LiveWorkout({ progress, finishedAt, watch, now, onFinish }) {
  const { started_at, last_set_at, live_until, current } = progress;
  const started = started_at !== null;
  // no set for a while counts as finished too (null live_until = not started)
  const inTime = now < new Date(live_until).getTime();
  const live = inTime && !finishedAt;

  let title = "Not started";
  let line = "Tick your first set to start";
  let detail = null;
  if (live) {
    title = "Live on Perry";
    line = current ? current.exercise : "All sets done";
    if (current) {
      detail = `Set ${current.set} of ${current.sets}`;
      if (current.weight !== null && current.reps !== null)
        detail += `, ${current.weight} lbs x ${current.reps}`;
    }
  } else if (started) {
    title = `Finished at ${formatTime(last_set_at)}`;
    const resting = now < new Date(last_set_at).getTime() + PERRY_RESTS_MS;
    line = resting ? "Perry is resting" : "Workout done";
    if (resting) detail = "For 90 minutes after your last set";
  }

  const measured = [];
  if (watch?.kcal != null) measured.push(`${watch.kcal} kcal`);
  if (watch?.avg_bpm != null) measured.push(`${watch.avg_bpm} avg bpm`);
  if (watch?.max_bpm != null) measured.push(`${watch.max_bpm} max`);

  const end = live ? now : new Date(last_set_at).getTime();
  const minutes = started
    ? Math.max(0, Math.floor((end - new Date(started_at).getTime()) / 60000))
    : 0;

  return (
    <div className={`${workoutStyles.exerciseCard} ${live ? styles.live : ""}`}>
      <div className={workoutStyles.exerciseHeader}>
        <div className={styles.text}>
          <span className={`${styles.small} ${live ? styles.liveTitle : ""}`}>
            {title}
          </span>
          <h3 className={workoutStyles.exerciseName}>{line}</h3>
          {detail && <span className={styles.small}>{detail}</span>}
          {!live && measured.length > 0 && (
            <span className={styles.small}>
              Apple Watch: {measured.join(", ")}
            </span>
          )}
        </div>
        <div className={styles.minutes}>
          {minutes} <span className={styles.small}>min</span>
        </div>
      </div>
      {inTime && (
        <button
          type="button"
          className={`${workoutStyles.addBtn} ${styles.finishBtn} ${live ? "" : styles.outline}`}
          onClick={() => onFinish(live)}
        >
          {live ? "Finish Workout" : "Keep Training"}
        </button>
      )}
    </div>
  );
}
