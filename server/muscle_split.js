const { MUSCLE_MAP } = require("./muscle-map")

const SECONDARY_WEIGHT = 0.5;  // secondary muscles get half credit

function computeMuscleVolume(rows) {
  const volume = {};  // { chartGroup: totalTonnage }

  // helper: add tonnage to a chart group, converting via MUSCLE_MAP
  function addToGroup(datasetMuscle, amount) {
    const group = MUSCLE_MAP[datasetMuscle];
    if (!group) return;  // null-mapped (e.g. "neck") — skip
    volume[group] = (volume[group] || 0) + amount;
  }

  for (const row of rows) {
    const tonnage = Number(row.tonnage);

    // primary muscles get FULL tonnage
    for (const muscle of row.primary_muscles) {
      addToGroup(muscle, tonnage);
    }

    // secondary muscles get PARTIAL tonnage
    for (const muscle of row.secondary_muscles) {
      addToGroup(muscle, tonnage * SECONDARY_WEIGHT);
    }
  }

  return volume;
}

// bug fix: Dashboard's Muscle Balance boxes need SET COUNTS per group
// (getMuscleSets() didn't exist yet) — mirrors computeMuscleVolume's
// primary/secondary weighting but sums set_count instead of tonnage.
function computeMuscleSets(rows) {
  const sets = {};  // { chartGroup: totalSets }

  function addToGroup(datasetMuscle, amount) {
    const group = MUSCLE_MAP[datasetMuscle];
    if (!group) return;
    sets[group] = (sets[group] || 0) + amount;
  }

  for (const row of rows) {
    const setCount = Number(row.set_count);

    for (const muscle of row.primary_muscles) {
      addToGroup(muscle, setCount);
    }

    for (const muscle of row.secondary_muscles) {
      addToGroup(muscle, setCount * SECONDARY_WEIGHT);
    }
  }

  // round each group to a whole number — half-credit secondary muscles can
  // leave fractional totals (e.g. 12.5), but "sets" reads as a count, not a
  // measurement, so display-side always wants a whole number
  for (const group of Object.keys(sets)) {
    sets[group] = Math.round(sets[group]);
  }

  return sets;
}

// merges custom exercises (already keyed by their final chart-group name)
// into the same { chartGroup: amount } shape as catalog exercises —
// deliberately skips MUSCLE_MAP, since it only maps raw catalog dataset
// names down to those final groups and has no entry for the group names
// themselves, so routing through it would look up a missing key and vanish.
function mergeGroupAmounts(base, rows, amountKey) {
  for (const row of rows) {
    if (!row.muscle_group) continue; // shouldn't happen (query filters this), belt-and-suspenders
    base[row.muscle_group] = (base[row.muscle_group] || 0) + Number(row[amountKey]);
  }
  return base;
}

module.exports = { computeMuscleVolume, computeMuscleSets, mergeGroupAmounts };