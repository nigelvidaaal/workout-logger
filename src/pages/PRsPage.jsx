import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { getPRSummary, getTiers } from "../api/workouts";
import { TierModal } from "../components/TierModal";
import styles from "../styles/PRsPage.module.css";

// Same tier-number -> image mapping as Dashboard.jsx; kept local since there's
// no shared-constants file yet — worth extracting if a third page needs it.
const TIER_IMAGES = {
  1: "/achievements picture/tier_1.png",
  2: "/achievements picture/tier_2.png",
  3: "/achievements picture/tier_3.jpg",
  4: "/achievements picture/tier_4.png",
  5: "/achievements picture/tier_5.jpg",
  6: "/achievements picture/tier_6.jpg",
  7: "/achievements picture/tier_7.png",
};

export function PRsPage() {
  const [exercises, setExercises] = useState([]);
  const [tiers, setTiers] = useState([]); // NEW — full tier rule list, same as Dashboard
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedTier, setSelectedTier] = useState(null); // NEW — a tier object, not an exercise
  const { token } = useAuth();

  useEffect(() => {
    async function load() {
      try {
        const [exercisesData, tiersData] = await Promise.all([
          getPRSummary(token),
          getTiers(token),
        ]);
        setExercises(exercisesData);
        setTiers(tiersData);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // returns every exercise that has unlocked the given tier, enriched with
  // best weight + PR count so the modal has more to show than a bare name.
  function getExercisesForTier(tierNumber) {
    return exercises
      .filter((ex) => ex.achievements.some((a) => a.tier === tierNumber))
      .map((ex) => ({
        exercise_name: ex.exercise_name,
        best: ex.prs.reduce((max, pr) => Math.max(max, pr.weight), 0),
        count: ex.prs.length,
      }))
      .sort((a, b) => b.best - a.best); // heaviest lift first
  }

  if (loading) return <div>Loading...</div>;
  if (error) return <div>Error: {error}</div>;

  // Redesigned from exercise-first to tier-first: every tier always gets a
  // card, and clicking an unlocked one lists which exercises earned it.
  const allTierCards = [...tiers].sort((a, b) => a.tier - b.tier);

  return (
    <div className={styles.container}>
      <h1>Personal Records</h1>

      <div className={styles.tierGrid}>
        {allTierCards.map((t) => {
          const qualifying = getExercisesForTier(t.tier);
          const unlocked = qualifying.length > 0;
          return (
            <div
              key={t.tier}
              className={`${styles.tierCard} ${unlocked ? "" : styles.tierCardLocked}`}
              // locked tiers have no exercises to show — nothing to click
              // through to
              onClick={unlocked ? () => setSelectedTier(t) : undefined}
            >
              <img
                src={encodeURI(TIER_IMAGES[t.tier])}
                alt=""
                className={styles.tierImage}
              />
              <p className={styles.tierName}>{t.name}</p>
              {!unlocked && (
                <span className={styles.lockedBadge} aria-hidden="true"></span>
              )}
            </div>
          );
        })}
      </div>

      {selectedTier && (
        <TierModal
          tier={selectedTier}
          exercises={getExercisesForTier(selectedTier.tier)}
          onClose={() => setSelectedTier(null)}
        />
      )}
    </div>
  );
}
