import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  getDay,
  addDailyEntry,
  deleteDailyEntry,
  saveSleep,
  saveDailyTargets,
} from "../api/workouts";
import styles from "../styles/DailyLog.module.css";
import calendarStyles from "../styles/HistoryCalendar.module.css";

const WATER_AMOUNTS = [250, 500, 750];

const METERS = [
  { key: "water_ml", label: "Water", unit: "ml" },
  { key: "protein_g", label: "Protein", unit: "g" },
  { key: "carbs_g", label: "Carbs", unit: "g" },
  { key: "sleep_h", label: "Sleep", unit: "h" },
];

const TARGETS = [
  ...METERS.map((m) => ({ key: m.key, label: `${m.label} (${m.unit})` })),
  { key: "gym_days", label: "Gym days a week" },
];

const EMPTY_MEAL = { protein_g: "", carbs_g: "", fat_g: "", calories: "" };

// sums like 0.1 + 0.2 shouldn't print as 0.30000000000000004
const tidy = (n) => Math.round(n * 10) / 10;

function describe(entry) {
  if (entry.water_ml > 0) return `${tidy(entry.water_ml)} ml water`;
  return (
    `${tidy(entry.protein_g)} g protein, ${tidy(entry.carbs_g)} g carbs, ` +
    `${tidy(entry.fat_g)} g fat, ${Math.round(entry.calories)} kcal`
  );
}

// 7.333 -> "7h 20m"
function formatHours(hours) {
  const minutes = Math.round(hours * 60);
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

// hours from "23:40" to "07:00", or null while either is missing
function hoursBetween(bed, wake) {
  if (!bed || !wake) return null;
  const minutes = (time) =>
    Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  // + 1440 because bedtime is usually before midnight
  return ((minutes(wake) - minutes(bed) + 1440) % 1440) / 60;
}

// "2026-12-26" moved by some days. Done in UTC, so no time zone can shift it.
function shiftDate(date, days) {
  const moved = new Date(date);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

function formatDate(date, options) {
  return new Date(date).toLocaleDateString("en-US", {
    timeZone: "UTC",
    ...options,
  });
}

function dayName({ date, today }) {
  if (date === today) return "Today";
  if (date === shiftDate(today, -1)) return "Yesterday";
  return formatDate(date, { weekday: "long" });
}

// one day's food, water and sleep. Every API call answers with the whole day,
// so each action just replaces `day` with the answer.
export function DailyLog() {
  const { token } = useAuth();
  const [day, setDay] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  // what's typed in the boxes, kept as text until it is sent
  const [meal, setMeal] = useState(EMPTY_MEAL);
  const [bed, setBed] = useState(null); // null = not touched, show the saved time
  const [wake, setWake] = useState(null);
  const [targets, setTargets] = useState(null); // null = targets form closed

  useEffect(() => {
    getDay(token)
      .then(setDay)
      .catch((err) => setError(err.message));
  }, [token]);

  // runs one API call and shows its answer; true if it worked
  async function run(call) {
    setSaving(true);
    setError(null);
    try {
      setDay(await call);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setSaving(false);
    }
  }

  if (!day) {
    return (
      <>
        <h2>Today</h2>
        <div className={styles.card}>{error ?? "Loading..."}</div>
      </>
    );
  }

  // undefined = "today" on the server's clock, so a page left open past
  // midnight logs to the new day
  const date = day.date === day.today ? undefined : day.date;

  async function handleDayChange(days) {
    const next = shiftDate(day.date, days);
    if (await run(getDay(token, next === day.today ? undefined : next))) {
      setMeal(EMPTY_MEAL);
      setBed(null);
      setWake(null);
    }
  }

  const macros = {
    protein_g: Number(meal.protein_g),
    carbs_g: Number(meal.carbs_g),
    fat_g: Number(meal.fat_g),
  };
  const autoCalories = Math.round(
    4 * macros.protein_g + 4 * macros.carbs_g + 9 * macros.fat_g,
  );
  const mealEmpty = !(autoCalories + Number(meal.calories) > 0);

  async function handleMeal(e) {
    e.preventDefault();
    const entry = { ...macros };
    // left empty, the server works it out
    if (meal.calories !== "") entry.calories = Number(meal.calories);
    if (await run(addDailyEntry(token, entry, date))) setMeal(EMPTY_MEAL);
  }

  const bedShown = bed ?? day.bed ?? "";
  const wakeShown = wake ?? day.wake ?? "";
  const sleepTyped = hoursBetween(bedShown, wakeShown);
  const sleepUnchanged =
    bedShown === (day.bed ?? "") && wakeShown === (day.wake ?? "");

  async function handleSleep(e) {
    e.preventDefault();
    if (await run(saveSleep(token, { bed: bedShown, wake: wakeShown }, date))) {
      setBed(null);
      setWake(null);
    }
  }

  async function handleTargets(e) {
    e.preventDefault();
    const numbers = Object.fromEntries(
      TARGETS.map(({ key }) => [key, Number(targets[key])]),
    );
    if (await run(saveDailyTargets(token, numbers, date))) setTargets(null);
  }

  const total = (key) => day.entries.reduce((sum, e) => sum + e[key], 0);
  const amounts = {
    water_ml: total("water_ml"),
    protein_g: total("protein_g"),
    carbs_g: total("carbs_g"),
    sleep_h: day.sleep_h,
  };

  function meterText(key, unit) {
    const target = `${tidy(day.targets[key])} ${unit}`;
    if (amounts[key] === null) return `-- / ${target}`;
    const amount =
      key === "sleep_h" ? formatHours(amounts[key]) : tidy(amounts[key]);
    return `${amount} / ${target}`;
  }

  const mealInput = (key, label, max, extra = {}) => (
    <input
      className={styles.input}
      type="number"
      inputMode="decimal"
      min="0"
      max={max}
      step="any"
      placeholder={label}
      aria-label={`${label} in grams`}
      value={meal[key]}
      onChange={(e) => setMeal({ ...meal, [key]: e.target.value })}
      {...extra}
    />
  );

  return (
    <>
      <div className={`${calendarStyles.header} ${styles.dayHeader}`}>
        <button
          type="button"
          className={calendarStyles.navBtn}
          aria-label="Day before"
          disabled={saving || day.date <= day.first_day}
          onClick={() => handleDayChange(-1)}
        >
          ‹
        </button>
        <h2 className={styles.dayTitle}>
          {dayName(day)}
          <span className={styles.dayDate}>
            {formatDate(day.date, {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </span>
        </h2>
        <button
          type="button"
          className={calendarStyles.navBtn}
          aria-label="Day after"
          disabled={saving || day.date >= day.today}
          onClick={() => handleDayChange(1)}
        >
          ›
        </button>
      </div>

      <div className={styles.card}>
        <div className={styles.meters}>
          {METERS.map(({ key, label, unit }) => {
            const percent = Math.min(
              100,
              (100 * amounts[key]) / day.targets[key],
            );
            return (
              <div key={key}>
                <div className={styles.meterText}>
                  <span>{label}</span>
                  <span className={styles.amount}>{meterText(key, unit)}</span>
                </div>
                <div className={styles.track}>
                  <div className={styles.fill} style={{ width: `${percent}%` }} />
                </div>
              </div>
            );
          })}
          {/* no target for these two, so no bar */}
          <div className={styles.meterText}>
            <span>Calories</span>
            <span className={styles.amount}>
              {Math.round(total("calories"))} kcal
            </span>
          </div>
          <div className={styles.meterText}>
            <span>Fat</span>
            <span className={styles.amount}>{tidy(total("fat_g"))} g</span>
          </div>
        </div>

        <div className={styles.row}>
          <span className={styles.rowLabel}>Water</span>
          {WATER_AMOUNTS.map((ml) => (
            <button
              key={ml}
              type="button"
              className={styles.quickBtn}
              disabled={saving}
              onClick={() => run(addDailyEntry(token, { water_ml: ml }, date))}
            >
              +{ml} ml
            </button>
          ))}
        </div>

        <form className={`${styles.row} ${styles.meal}`} onSubmit={handleMeal}>
          <span className={styles.rowLabel}>Meal (g)</span>
          {mealInput("protein_g", "Protein", 500)}
          {mealInput("carbs_g", "Carbs", 1000)}
          {mealInput("fat_g", "Fat", 500)}
          {mealInput("calories", "Calories", 10000, {
            className: `${styles.input} ${styles.calories}`,
            placeholder:
              autoCalories > 0 ? `Calories: ${autoCalories}` : "Calories",
            "aria-label": "Calories",
          })}
          <button
            type="submit"
            className={styles.saveBtn}
            disabled={saving || mealEmpty}
          >
            Add
          </button>
        </form>

        <form className={`${styles.row} ${styles.sleep}`} onSubmit={handleSleep}>
          <span className={styles.rowLabel}>Sleep</span>
          <label className={styles.targetLabel}>
            Went to bed
            <input
              className={styles.input}
              type="time"
              value={bedShown}
              onChange={(e) => setBed(e.target.value)}
            />
          </label>
          <label className={styles.targetLabel}>
            Woke up
            <input
              className={styles.input}
              type="time"
              value={wakeShown}
              onChange={(e) => setWake(e.target.value)}
            />
          </label>
          <div className={styles.sleepActions}>
            <button
              type="submit"
              className={styles.saveBtn}
              disabled={saving || !sleepTyped || sleepUnchanged}
            >
              Save
            </button>
            {sleepTyped !== null && (
              <span className={styles.amount}>{formatHours(sleepTyped)}</span>
            )}
          </div>
        </form>

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        {day.entries.length > 0 ? (
          <ul className={styles.entries}>
            {day.entries.map((entry) => (
              <li key={entry.id} className={styles.entry}>
                <span>{describe(entry)}</span>
                <button
                  type="button"
                  className={styles.removeBtn}
                  aria-label={`Remove ${describe(entry)}`}
                  disabled={saving}
                  onClick={() => run(deleteDailyEntry(token, entry.id, date))}
                >
                  <X size={16} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.empty}>No food or water logged this day.</p>
        )}

        {targets ? (
          <form className={styles.targets} onSubmit={handleTargets}>
            {TARGETS.map(({ key, label }) => (
              <label key={key} className={styles.targetLabel}>
                {label}
                <input
                  className={styles.input}
                  type="number"
                  inputMode="decimal"
                  min={key === "gym_days" ? 1 : 0}
                  max={key === "gym_days" ? 7 : undefined}
                  step={key === "gym_days" ? 1 : "any"}
                  required
                  value={targets[key]}
                  onChange={(e) =>
                    setTargets({ ...targets, [key]: e.target.value })
                  }
                />
              </label>
            ))}
            <div className={styles.targetActions}>
              <button type="submit" className={styles.saveBtn} disabled={saving}>
                Save targets
              </button>
              <button
                type="button"
                className={styles.linkBtn}
                onClick={() => setTargets(null)}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            className={styles.linkBtn}
            onClick={() => setTargets(day.targets)}
          >
            Edit targets
          </button>
        )}
      </div>
    </>
  );
}
