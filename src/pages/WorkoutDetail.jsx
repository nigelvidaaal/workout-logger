import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { MoreHorizontal, Check } from "lucide-react";
import {
  getWorkout,
  deleteWorkout,
  renameWorkout,
  setWorkoutFinished,
  createExercise,
  deleteExercise,
  createSet,
  updateSet,
  deleteSet,
} from "../api/workouts";
import { useAuth } from "../context/AuthContext";
// import { ExerciseChart } from "../components/ExerciseChart";
import styles from "../styles/WorkoutDetail.module.css";
import confetti from "canvas-confetti";
import { ExerciseSearch } from "../components/ExerciseSearch";
import { ConfirmModal } from "../components/ConfirmModal";
import { LiveWorkout } from "../components/LiveWorkout";
import { MUSCLE_GROUPS } from "../constants/muscleGroups";

// the time of the last ticked set, like "5:31 PM", or null if none has one
function lastSetTime(sets) {
  const times = sets.filter((s) => s.completed_at).map((s) => new Date(s.completed_at));
  if (times.length === 0) return null;
  return new Date(Math.max(...times)).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function WorkoutDetail() {
  // workout — single object containing { id, name, date, exercises: [] }
  // starts null because we haven't fetched yet
  const [workout, setWorkout] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // exerciseName — controlled input for adding a new exercise
  const [exerciseName, setExerciseName] = useState("");
  // catalogId — set when exerciseName came from picking a real catalog match;
  // null means a fully custom name, either typed or explicitly confirmed as custom
  const [catalogId, setCatalogId] = useState(null);
  // for custom exercises made by user
  const [muscleGroup, setMuscleGroup] = useState("");

  // links to catalogIg and verifies that there should be an input
  const isCustomExercise = catalogId === null && exerciseName.trim() !== "";

  // isEditing — toggles the workout name between display (<h1>) and edit (input) mode
  const [isEditing, setIsEditing] = useState(false);
  const [editedName, setEditedName] = useState("");

  // confetti effect when hitting a PR
  const [celebration, setCelebration] = useState(null);

  // the old always-visible "Delete" button is now tucked behind a "..." menu;
  // openMenuId tracks which exercise's menu is open (only one at a time), and
  // confirmingDeleteExercise holds the pending {id, name} once tapped there.
  const [openMenuId, setOpenMenuId] = useState(null);
  const [confirmingDeleteExercise, setConfirmingDeleteExercise] =
    useState(null);

  // close the open exercise menu on any click outside it — checks for the
  // data-exercise-menu marker (see the JSX below) rather than a ref, since
  // this lives inside a .map() and a plain ref would only ever point at
  // whichever card rendered last
  useEffect(() => {
    if (openMenuId === null) return;
    function handleClickOutside(e) {
      if (!e.target.closest("[data-exercise-menu]")) {
        setOpenMenuId(null);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [openMenuId]);

  // in-progress typing that hasn't been saved yet, keyed by set id — falls
  // back to the server's value when there's no entry (see resolveFieldValue).
  const [drafts, setDrafts] = useState({});

  // the current time, moved on every few seconds so the live card's minutes count up
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);

  // token comes from auth context — passed to every API call
  const { token } = useAuth();
  // id comes from the URL — /workouts/3 gives id = "3"
  const { id } = useParams();
  const navigate = useNavigate();

  useEffect(() => {
    fetchWorkout();
    // [id] means refetch if the id in the URL changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function fetchWorkout() {
    try {
      setLoading(true);
      // getWorkout fetches ONE workout by id WITH its exercises and sets nested inside
      // the server runs the JOIN query and groupExercisesWithSets for us
      const data = await getWorkout(token, id);
      setWorkout(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteWorkout() {
    try {
      await deleteWorkout(token, id);
      // workout is gone — nothing left to show on this page
      // navigate back to the list
      navigate("/workouts");
    } catch (err) {
      setError(err.message);
    }
  }

  function handleStartEdit() {
    setEditedName(workout.name);
    setIsEditing(true);
  }

  function handleCancelEdit() {
    // no need to reset editedName — it's re-seeded from workout.name next time
    setIsEditing(false);
  }

  async function handleSaveRename() {
    try {
      await renameWorkout(token, id, editedName);
      // refetch rather than merge the PATCH response locally — same pattern as
      // every other mutation in this file, and the response has no `exercises`
      // field anyway so a manual merge would still need this refetch
      await fetchWorkout();
      setIsEditing(false);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleFinish(finished) {
    try {
      await setWorkoutFinished(token, id, finished);
      await fetchWorkout();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleAddExercise(e) {
    e.preventDefault();
    try {
      // create the exercise — workout.id tells the server which workout it belongs to
      await createExercise(
        token,
        id,
        exerciseName,
        catalogId,
        isCustomExercise ? muscleGroup : null,
      );
      // refetch so the new exercise appears immediately
      await fetchWorkout();
      // clear the inputs
      setExerciseName("");
      setCatalogId(null);
      setMuscleGroup("");
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteExercise(exerciseId) {
    try {
      await deleteExercise(token, exerciseId);
      // refetch so the deleted exercise disappears
      await fetchWorkout();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteSet(setId) {
    try {
      await deleteSet(token, setId);
      await fetchWorkout();
    } catch (err) {
      setError(err.message);
    }
  }

  // resolves what a set's field should show/save — a local draft if typed
  // into, otherwise the server's value — converted to a number, or null.
  function resolveFieldValue(set, field) {
    const draftValue = drafts[set.id]?.[field];
    const raw = draftValue !== undefined ? draftValue : set[field];
    if (raw === null || raw === undefined || raw === "") return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  }

  function handleFieldChange(setId, field, value) {
    setDrafts((prev) => ({
      ...prev,
      [setId]: { ...prev[setId], [field]: value },
    }));
  }

  function clearDraft(setId) {
    setDrafts((prev) => {
      if (!(setId in prev)) return prev;
      const next = { ...prev };
      delete next[setId];
      return next;
    });
  }

  // auto-saves an edited field once the user taps/tabs away from it — this
  // is what keeps a not-yet-confirmed row's typing from getting lost if
  // some OTHER mutation elsewhere on the page triggers a refetch (every
  // mutation in this file refetches the whole workout — see fetchWorkout
  // calls throughout) before this row has been confirmed.
  async function handleFieldBlur(set) {
    const reps = resolveFieldValue(set, "reps");
    const weight = resolveFieldValue(set, "weight");
    // nothing actually changed from what the server already has — skip the round trip
    if (reps === set.reps && weight === set.weight) return;

    try {
      await updateSet(token, set.id, { reps, weight });
      clearDraft(set.id);
      await fetchWorkout();
    } catch (err) {
      setError(err.message);
    }
  }

  // the checkmark — confirms (or un-confirms) a set. Bidirectional on
  // purpose: tapping it again un-logs the set instead of it being a
  // one-way action, so a misclick is easy to undo rather than needing a
  // delete-and-redo. Confirming sends whatever reps/weight are currently
  // resolved (draft or saved) so there's no dependency on a blur having
  // already fired first.
  async function handleConfirmSet(set, exercise) {
    const nowConfirming = !set.completed;
    const reps = resolveFieldValue(set, "reps");
    const weight = resolveFieldValue(set, "weight");

    try {
      const result = await updateSet(token, set.id, {
        reps,
        weight,
        completed: nowConfirming,
      });

      if (result.isPR) {
        confetti({ particleCount: 120, spread: 70, origin: { y: 0.6 } });
        setCelebration({
          weight: result.weight,
          exerciseName: exercise.name,
          achievements: result.unlockedAchievements,
        });
      }

      clearDraft(set.id);
      await fetchWorkout();
    } catch (err) {
      setError(err.message);
    }
  }

  // "+ Add Set" — appends one more unconfirmed row in the same inline
  // style as the 2 starter sets, instead of opening a popup form. The
  // server works out its set_number and pre-fills reps/weight from history
  // itself (see server/seed-sets.js).
  async function handleAppendSet(exerciseId) {
    try {
      await createSet(token, exerciseId);
      await fetchWorkout();
    } catch (err) {
      setError(err.message);
    }
  }

  // early returns — same pattern as every other page
  if (loading) return <div>Loading...</div>;
  if (error) return <div>Error: {error}</div>;
  // if fetch succeeded but returned nothing
  if (!workout) return <div>Workout not found</div>;

  // the exercise to mark "Now": the one the live card shows
  const { live_until, current } = workout.progress ?? {};
  const isLive = !workout.finished_at && now < new Date(live_until).getTime();
  const currentId = isLive ? current?.exercise_id : null;

  return (
    <div className={styles.container}>
      {/* PR CONFETTI FX */}
      {celebration && (
        <div className={styles.celebrationBanner}>
          <h2>
            🎉 New PR on {celebration.exerciseName}! {celebration.weight} lbs
          </h2>
          {celebration.achievements.length > 0 && (
            <div>
              {celebration.achievements.map((a) => (
                <p key={a.tier}>
                  {a.icon} Achievement unlocked: {a.name}
                </p>
              ))}
            </div>
          )}
          <button onClick={() => setCelebration(null)}>Dismiss</button>
        </div>
      )}
      <button className={styles.backBtn} onClick={() => navigate("/workouts")}>
        ← Back
      </button>

      <div className={styles.header}>
        <div className={styles.headerInfo}>
          {isEditing ? (
            <div className={styles.renameRow}>
              <div className={styles.renameInputWrap}>
                <input
                  className={styles.renameInput}
                  value={editedName}
                  onChange={(e) => setEditedName(e.target.value)}
                  onKeyDown={(e) => {
                    // no visible Cancel button anymore (see CSS comment) —
                    // Escape still backs out, Enter still confirms, same as
                    // before, just off the keyboard instead of a click
                    if (e.key === "Escape") handleCancelEdit();
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleSaveRename();
                    }
                  }}
                  autoFocus
                />
                <span className={styles.renameInputIcon} aria-hidden="true">
                  ✎
                </span>
              </div>
              <button
                type="button"
                className={styles.confirmRenameBtn}
                onClick={handleSaveRename}
                disabled={!editedName.trim()}
                aria-label="Save workout name"
              >
                ✓
              </button>
            </div>
          ) : (
            <div className={styles.nameRow}>
              <h1>{workout.name}</h1>
              <button
                type="button"
                className={styles.editBtn}
                onClick={handleStartEdit}
                aria-label="Rename workout"
              >
                ✎
              </button>
            </div>
          )}
          <p>
            {workout.date
              ? new Date(workout.date).toLocaleDateString("en-US", {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                })
              : "Saved Workout (no date until logged)"}
          </p>
        </div>
        <button
          className={styles.deleteWorkoutBtn}
          onClick={handleDeleteWorkout}
        >
          Delete Workout
        </button>
      </div>

      {/* only on a workout from the last day, the ones Perry can show */}
      {workout.progress && (
        <LiveWorkout
          progress={workout.progress}
          finishedAt={workout.finished_at}
          watch={workout.watch}
          now={now}
          onFinish={handleFinish}
        />
      )}

      <form onSubmit={handleAddExercise} className={styles.addExerciseForm}>
        <ExerciseSearch
          value={exerciseName}
          onChange={(text) => {
            setExerciseName(text);
            // typing invalidates whatever catalog match (if any) was previously selected
            setCatalogId(null);
          }}
          onSelectCatalogItem={(item) => {
            if (item) {
              setExerciseName(item.name);
              setCatalogId(item.id);
              setMuscleGroup("");
            } else {
              // "add as custom" — keep the typed name, explicitly confirm no catalog link
              setCatalogId(null);
            }
          }}
        />
        {isCustomExercise && (
          <select
            className={styles.muscleGroupSelect}
            value={muscleGroup}
            onChange={(e) => setMuscleGroup(e.target.value)}
            required
            aria-label="Muscle group"
          >
            <option value="" disabled>
              Muscle group…
            </option>
            {MUSCLE_GROUPS.map((group) => (
              <option key={group.value} value={group.value}>
                {group.label}
              </option>
            ))}
          </select>
        )}
        {/* disabled until a name is entered, and — for a custom exercise —
            until a muscle group is picked too */}
        <button
          type="submit"
          className={styles.addBtn}
          disabled={!exerciseName || (isCustomExercise && !muscleGroup)}
        >
          Add Exercise
        </button>
      </form>

      {workout.exercises.length === 0 && (
        <p className={styles.emptyMessage}>No exercises yet.</p>
      )}

      {workout.exercises.map((exercise) => (
        <div key={exercise.id} className={styles.exerciseCard}>
          <div className={styles.exerciseHeader}>
            <div className={styles.exerciseTitleWrap}>
              <h3 className={styles.exerciseName}>
                {exercise.name}
                {exercise.id === currentId && (
                  <span className={styles.nowTag}>Now</span>
                )}
              </h3>
              {/* muscle_group/equipment tags are simply omitted when there's no data
                  for them, rather than shown empty. */}
              {(exercise.muscle_group ||
                exercise.equipment ||
                lastSetTime(exercise.sets)) && (
                <div className={styles.tagRow}>
                  {exercise.muscle_group && (
                    <span className={styles.tag}>{exercise.muscle_group}</span>
                  )}
                  {exercise.equipment && (
                    <span className={styles.tag}>{exercise.equipment}</span>
                  )}
                  {lastSetTime(exercise.sets) && (
                    <span className={styles.tag}>
                      Last set {lastSetTime(exercise.sets)}
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className={styles.menuWrap} data-exercise-menu>
              <button
                type="button"
                className={styles.menuBtn}
                onClick={() =>
                  setOpenMenuId(openMenuId === exercise.id ? null : exercise.id)
                }
                aria-label="Exercise options"
              >
                <MoreHorizontal size={18} strokeWidth={2} />
              </button>
              {openMenuId === exercise.id && (
                <div className={styles.menuDropdown}>
                  <button
                    type="button"
                    className={`${styles.menuItem} ${styles.menuItemDanger}`}
                    onClick={() => {
                      setOpenMenuId(null);
                      setConfirmingDeleteExercise({
                        id: exercise.id,
                        name: exercise.name,
                      });
                    }}
                  >
                    Delete Exercise
                  </button>
                </div>
              )}
            </div>
          </div>

          {exercise.sets.length === 0 && (
            <p className={styles.emptyMessage}>No sets yet.</p>
          )}

          {/* a new exercise arrives with 2 of these rows already built
              server-side (seed-sets.js), inline-editable from the start; the
              checkmark toggles confirm/un-confirm bidirectionally so a
              misclick doesn't need a delete-and-redo to fix. */}
          {exercise.sets.map((set) => {
            const reps = resolveFieldValue(set, "reps");
            const weight = resolveFieldValue(set, "weight");
            const canConfirm = set.completed || (reps !== null && weight !== null);

            return (
              <div key={set.id} className={styles.setRow}>
                <span className={styles.setNumberBadge}>{set.set_number}</span>
                <div className={styles.setValueBox}>
                  <input
                    className={styles.setValueInput}
                    type="number"
                    inputMode="decimal"
                    placeholder="—"
                    value={drafts[set.id]?.reps ?? set.reps ?? ""}
                    onChange={(e) =>
                      handleFieldChange(set.id, "reps", e.target.value)
                    }
                    onBlur={() => handleFieldBlur(set)}
                    aria-label={`Set ${set.set_number} reps`}
                  />
                  <span className={styles.setValueUnit}>reps</span>
                </div>
                {/* weight stored as REAL — supports decimals like 22.5kg */}
                <div className={styles.setValueBox}>
                  <input
                    className={styles.setValueInput}
                    type="number"
                    inputMode="decimal"
                    placeholder="—"
                    value={drafts[set.id]?.weight ?? set.weight ?? ""}
                    onChange={(e) =>
                      handleFieldChange(set.id, "weight", e.target.value)
                    }
                    onBlur={() => handleFieldBlur(set)}
                    aria-label={`Set ${set.set_number} weight`}
                  />
                  <span className={styles.setValueUnit}>lbs</span>
                </div>
                <button
                  type="button"
                  className={`${styles.setCheck} ${set.completed ? styles.setCheckConfirmed : ""}`}
                  onClick={() => handleConfirmSet(set, exercise)}
                  disabled={!canConfirm}
                  aria-label={set.completed ? "Mark set unconfirmed" : "Confirm set"}
                  aria-pressed={set.completed}
                >
                  <Check size={15} strokeWidth={3} />
                </button>
                <button
                  type="button"
                  className={styles.setDeleteBtn}
                  onClick={() => handleDeleteSet(set.id)}
                  aria-label="Delete set"
                >
                  ×
                </button>
              </div>
            );
          })}
          {/* templates hold exercises only, never sets, sets belong to a
              specific dated session, and a template has no date.*/}
          {workout.is_template ? (
            <p className={styles.emptyMessage}>
              Sets aren't logged on saved workouts — use "Set as Workout for
              Today" from the list to start logging.
            </p>
          ) : (
            <button
              type="button"
              className={styles.addSetBtn}
              onClick={() => handleAppendSet(exercise.id)}
            >
              + Add Set
            </button>
          )}
        </div>
      ))}

      {confirmingDeleteExercise && (
        <ConfirmModal
          title="Delete exercise?"
          message={`"${confirmingDeleteExercise.name}" and all of its logged sets will be gone for good.`}
          confirmLabel="Delete"
          cancelLabel="Cancel"
          danger
          onConfirm={() => {
            handleDeleteExercise(confirmingDeleteExercise.id);
            setConfirmingDeleteExercise(null);
          }}
          onCancel={() => setConfirmingDeleteExercise(null)}
        />
      )}
    </div>
  );
}
