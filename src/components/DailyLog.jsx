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

const WATER_AMOUNTS = [250, 500, 750];

const METERS = [
  { key: "water_ml", label: "Water", unit: "ml" },
  { key: "protein_g", label: "Protein", unit: "g" },
  { key: "carbs_g", label: "Carbs", unit: "g" },
  { key: "sleep_h", label: "Sleep", unit: "h" },
];

// sums like 0.1 + 0.2 shouldn't print as 0.30000000000000004
const tidy = (n) => Math.round(n * 10) / 10;

function describe(entry) {
  return METERS.filter((m) => entry[m.key] > 0)
    .map((m) => `${tidy(entry[m.key])} ${m.unit} ${m.label.toLowerCase()}`)
    .join(", ");
}

// today's food, water and sleep. Every API call answers with the whole day,
// so each action just replaces `day` with the answer.
export function DailyLog() {
  const { token } = useAuth();
  const [day, setDay] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  // what's typed in the boxes, kept as text until it is sent
  const [protein, setProtein] = useState("");
  const [carbs, setCarbs] = useState("");
  const [sleep, setSleep] = useState("");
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

  async function handleMeal(e) {
    e.preventDefault();
    const meal = { protein_g: Number(protein), carbs_g: Number(carbs) };
    if (await run(addDailyEntry(token, meal))) {
      setProtein("");
      setCarbs("");
    }
  }

  async function handleSleep(e) {
    e.preventDefault();
    if (await run(saveSleep(token, Number(sleep)))) setSleep("");
  }

  async function handleTargets(e) {
    e.preventDefault();
    const numbers = Object.fromEntries(
      METERS.map((m) => [m.key, Number(targets[m.key])]),
    );
    if (await run(saveDailyTargets(token, numbers))) setTargets(null);
  }

  if (!day) {
    return <div className={styles.card}>{error ?? "Loading..."}</div>;
  }

  const total = (key) => day.entries.reduce((sum, e) => sum + e[key], 0);
  const amounts = {
    water_ml: total("water_ml"),
    protein_g: total("protein_g"),
    carbs_g: total("carbs_g"),
    sleep_h: day.sleep_h,
  };

  return (
    <div className={styles.card}>
      <div className={styles.meters}>
        {METERS.map(({ key, label, unit }) => {
          const amount = amounts[key];
          const percent = Math.min(100, (100 * amount) / day.targets[key]);
          return (
            <div key={key}>
              <div className={styles.meterText}>
                <span>{label}</span>
                <span className={styles.amount}>
                  {amount === null ? "--" : tidy(amount)} /{" "}
                  {tidy(day.targets[key])} {unit}
                </span>
              </div>
              <div className={styles.track}>
                <div className={styles.fill} style={{ width: `${percent}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      <div className={styles.row}>
        <span className={styles.rowLabel}>Water</span>
        {WATER_AMOUNTS.map((ml) => (
          <button
            key={ml}
            type="button"
            className={styles.quickBtn}
            disabled={saving}
            onClick={() => run(addDailyEntry(token, { water_ml: ml }))}
          >
            +{ml} ml
          </button>
        ))}
      </div>

      <form className={styles.row} onSubmit={handleMeal}>
        <span className={styles.rowLabel}>Meal (g)</span>
        <input
          className={styles.input}
          type="number"
          inputMode="decimal"
          min="0"
          max="500"
          step="any"
          placeholder="Protein"
          aria-label="Protein in grams"
          value={protein}
          onChange={(e) => setProtein(e.target.value)}
        />
        <input
          className={styles.input}
          type="number"
          inputMode="decimal"
          min="0"
          max="1000"
          step="any"
          placeholder="Carbs"
          aria-label="Carbs in grams"
          value={carbs}
          onChange={(e) => setCarbs(e.target.value)}
        />
        <button
          type="submit"
          className={styles.saveBtn}
          disabled={saving || !(Number(protein) + Number(carbs) > 0)}
        >
          Add
        </button>
      </form>

      <form className={styles.row} onSubmit={handleSleep}>
        <span className={styles.rowLabel}>Sleep (h)</span>
        <input
          className={styles.input}
          type="number"
          inputMode="decimal"
          min="0"
          max="24"
          step="any"
          placeholder="Hours last night"
          aria-label="Hours slept last night"
          value={sleep}
          onChange={(e) => setSleep(e.target.value)}
        />
        <button
          type="submit"
          className={styles.saveBtn}
          disabled={saving || sleep === ""}
        >
          Save
        </button>
      </form>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      {day.entries.length > 0 && (
        <ul className={styles.entries}>
          {day.entries.map((entry) => (
            <li key={entry.id} className={styles.entry}>
              <span>{describe(entry)}</span>
              <button
                type="button"
                className={styles.removeBtn}
                aria-label={`Remove ${describe(entry)}`}
                disabled={saving}
                onClick={() => run(deleteDailyEntry(token, entry.id))}
              >
                <X size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {targets ? (
        <form className={styles.targets} onSubmit={handleTargets}>
          {METERS.map(({ key, label, unit }) => (
            <label key={key} className={styles.targetLabel}>
              {label} ({unit})
              <input
                className={styles.input}
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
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
  );
}
