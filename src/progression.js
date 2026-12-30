import { DAILY_CHALLENGES } from './config.js?v=48';

const STORAGE_KEY = 'vale_profile_v2';

export const ACHIEVEMENTS = [
  { id: 'first_win',    title: 'First Victory',     desc: 'Win a circuit race',               reward: 500 },
  { id: 'drift_king',   title: 'Drift King',        desc: 'Score 5,000+ in Drift Challenge',  reward: 750 },
  { id: 'speed_demon',  title: 'Speed Demon',       desc: 'Reach 320 km/h (199 mph)',         reward: 600 },
  { id: 'near_miss',    title: 'Near-Miss Ace',     desc: 'Collect 10 traffic near-misses',   reward: 650 },
  { id: 'tuner',        title: 'Master Tuner',      desc: 'Install a Stage 1+ tuning upgrade',reward: 450 },
  { id: 'night_runner', title: 'Night Runner',      desc: 'Finish a session at night',        reward: 400 },
  { id: 'chkpt_master', title: 'Checkpoint Master', desc: 'Clear 8 gates in Checkpoint Rush', reward: 700 },
  { id: 'marathon',     title: 'Marathon Driver',   desc: 'Drive 25 km total distance',       reward: 1000 },
];

export const DEFAULT_SETTINGS = {
  units: 'kmh',          // 'kmh' | 'mph'
  transmission: 'auto',  // 'auto' | 'manual'
  steerSensitivity: 1.0, // 0.5 .. 1.6
  cameraSensitivity: 1.0,// 0.3 .. 1.5
  cameraMode: 'chase',   // 'chase' | 'far' | 'hood' | 'bumper' | 'cockpit' | 'cinematic'
  volEngine: 0.78,
  volSfx: 0.75,
  volEnv: 0.65,
  volMusic: 0.38,
};

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function defaultProfile() {
  return {
    version: 3,
    credits: 2500,
    unlockedCars: ['f40', 'huracan', 'porsche911', 'gtr35', 'bmw_m5', 'chiron', 'amg_gt', 'audi_r8', 'mclaren_p1'],
    carCustomizations: {}, // carId -> { paintIdx, finishId, rimColorId, spoilerId, caliperColorId, underglowId, tuning: {} }
    settings: { ...DEFAULT_SETTINGS },
    stats: {
      totalDistanceKm: 0,
      racesCompleted: 0,
      racesWon: 0,
      bestDriftScore: 0,
      topSpeedKmh: 0,
      totalNearMisses: 0,
      bestCheckpoints: 0,
      bestLaps: {}, // trackId -> seconds
    },
    achievements: [], // unlocked achievement IDs
    daily: { date: todayKey(), completed: [] },
  };
}

/**
 * Local-first player profile, economy, garage customization, settings & achievements manager.
 * Structured as a clean serializable snapshot so cloud sync can be plugged in later.
 */
export class ProgressionManager {
  constructor() {
    this.data = this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const base = defaultProfile();
        return {
          ...base,
          ...parsed,
          settings: { ...base.settings, ...(parsed.settings || {}) },
          stats: {
            ...base.stats,
            ...(parsed.stats || {}),
            bestLaps: { ...(parsed.stats?.bestLaps || {}) },
          },
          unlockedCars: Array.isArray(parsed.unlockedCars)
            ? Array.from(new Set([...base.unlockedCars, ...parsed.unlockedCars]))
            : base.unlockedCars,
          carCustomizations: { ...(parsed.carCustomizations || {}) },
          achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
          daily: (parsed.daily && parsed.daily.date === todayKey())
            ? { date: parsed.daily.date, completed: Array.isArray(parsed.daily.completed) ? parsed.daily.completed : [] }
            : { date: todayKey(), completed: [] },
        };
      }
    } catch {}
    return defaultProfile();
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {}
  }

  get credits() {
    return Math.floor(this.data.credits || 0);
  }

  get settings() {
    return this.data.settings;
  }

  get stats() {
    return this.data.stats;
  }

  isUnlocked(carId) {
    return this.data.unlockedCars.includes(carId);
  }

  addCredits(amount) {
    const delta = Math.max(0, Math.round(amount || 0));
    this.data.credits = Math.floor((this.data.credits || 0) + delta);
    this.save();
    return this.data.credits;
  }

  unlockCar(carId, price) {
    if (this.isUnlocked(carId)) return { ok: true, already: true, unlockedAch: [] };
    const cost = Math.max(0, Math.round(price || 0));
    if (this.data.credits < cost) return { ok: false, reason: 'insufficient', unlockedAch: [] };
    this.data.credits -= cost;
    this.data.unlockedCars.push(carId);
    const unlockedAch = this._tryUnlockAchievement('collector');
    this.save();
    return { ok: true, credits: this.data.credits, unlockedAch };
  }

  getCustomization(carId) {
    const cur = this.data.carCustomizations[carId] || {};
    const t = cur.tuning || {};
    return {
      paintIdx: Number.isInteger(cur.paintIdx) ? cur.paintIdx : 0,
      finishId: cur.finishId || 'metallic',
      rimColorId: cur.rimColorId || 'stock',
      spoilerId: cur.spoilerId || 'stock',
      caliperColorId: cur.caliperColorId || 'stock',
      underglowId: cur.underglowId || 'off',
      tuning: {
        engine: Math.max(0, Math.min(3, Math.floor(t.engine || 0))),
        tires: Math.max(0, Math.min(3, Math.floor(t.tires || 0))),
        brakes: Math.max(0, Math.min(3, Math.floor(t.brakes || 0))),
        nitrous: Math.max(0, Math.min(3, Math.floor(t.nitrous || 0))),
      },
    };
  }

  setCustomization(carId, patch) {
    const cur = this.getCustomization(carId);
    const mergedTuning = patch.tuning ? { ...cur.tuning, ...patch.tuning } : cur.tuning;
    this.data.carCustomizations[carId] = { ...cur, ...patch, tuning: mergedTuning };
    this.save();
    return this.data.carCustomizations[carId];
  }

  upgradeTuning(carId, partId, maxStage = 3, cost = 0) {
    const cur = this.getCustomization(carId);
    const curStage = cur.tuning[partId] || 0;
    if (curStage >= maxStage) return { ok: false, reason: 'maxed', unlockedAch: [] };
    const price = Math.max(0, Math.round(cost || 0));
    if (this.data.credits < price) return { ok: false, reason: 'insufficient', unlockedAch: [] };
    this.data.credits -= price;
    cur.tuning[partId] = curStage + 1;
    this.data.carCustomizations[carId] = cur;
    const unlockedAch = this._tryUnlockAchievement('tuner');
    this.save();
    return { ok: true, stage: cur.tuning[partId], credits: this.data.credits, unlockedAch };
  }

  _ensureDaily() {
    const today = todayKey();
    if (!this.data.daily || this.data.daily.date !== today) {
      this.data.daily = { date: today, completed: [] };
    }
    return this.data.daily;
  }

  getDailyChallengeStatus() {
    const d = this._ensureDaily();
    const doneSet = new Set(d.completed || []);
    return DAILY_CHALLENGES.map((ch) => ({
      ...ch,
      completed: doneSet.has(ch.id),
    }));
  }

  updateSettings(patch) {
    this.data.settings = { ...this.data.settings, ...patch };
    this.save();
    return this.data.settings;
  }

  resetSettings() {
    this.data.settings = { ...DEFAULT_SETTINGS };
    this.save();
    return this.data.settings;
  }

  _tryUnlockAchievement(id) {
    if (this.data.achievements.includes(id)) return [];
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return [];
    this.data.achievements.push(id);
    this.data.credits += def.reward;
    return [def];
  }

  /**
   * Records a finished race/session summary and returns newly unlocked achievements.
   */
  recordSession({
    mode = 'race',
    trackId = 'coastal',
    won = false,
    distanceKm = 0,
    topSpeedKmh = 0,
    bestLapSec = Infinity,
    driftScore = 0,
    nearMisses = 0,
    checkpoints = 0,
    isNight = false,
    creditsEarned = 0,
  } = {}) {
    const s = this.data.stats;
    s.racesCompleted += 1;
    if (won) s.racesWon += 1;
    s.totalDistanceKm = +(s.totalDistanceKm + Math.max(0, distanceKm)).toFixed(2);
    if (topSpeedKmh > s.topSpeedKmh) s.topSpeedKmh = Math.round(topSpeedKmh);
    if (driftScore > s.bestDriftScore) s.bestDriftScore = Math.round(driftScore);
    s.totalNearMisses += Math.max(0, Math.round(nearMisses));
    if (checkpoints > s.bestCheckpoints) s.bestCheckpoints = checkpoints;

    if (Number.isFinite(bestLapSec) && bestLapSec > 4.0) {
      const prev = s.bestLaps[trackId];
      if (!Number.isFinite(prev) || bestLapSec < prev) {
        s.bestLaps[trackId] = +bestLapSec.toFixed(2);
      }
    }

    if (creditsEarned > 0) {
      this.data.credits += Math.round(creditsEarned);
    }

    const newlyUnlocked = [];
    if (mode === 'race' && won) newlyUnlocked.push(...this._tryUnlockAchievement('first_win'));
    if (driftScore >= 5000) newlyUnlocked.push(...this._tryUnlockAchievement('drift_king'));
    if (s.topSpeedKmh >= 320) newlyUnlocked.push(...this._tryUnlockAchievement('speed_demon'));
    if (s.totalNearMisses >= 10) newlyUnlocked.push(...this._tryUnlockAchievement('near_miss'));
    if (isNight) newlyUnlocked.push(...this._tryUnlockAchievement('night_runner'));
    if (checkpoints >= 8) newlyUnlocked.push(...this._tryUnlockAchievement('chkpt_master'));
    if (s.totalDistanceKm >= 25) newlyUnlocked.push(...this._tryUnlockAchievement('marathon'));

    // Auto-payout Daily Challenges
    const daily = this._ensureDaily();
    const dailyBonus = [];
    for (const ch of DAILY_CHALLENGES) {
      if (daily.completed.includes(ch.id)) continue;
      let hit = false;
      if (ch.metric === 'topSpeed' && topSpeedKmh >= ch.target) hit = true;
      else if (ch.metric === 'driftScore' && driftScore >= ch.target) hit = true;
      else if (ch.metric === 'raceWin' && mode === 'race' && won) hit = true;
      if (hit) {
        daily.completed.push(ch.id);
        this.data.credits += ch.reward;
        dailyBonus.push(ch);
      }
    }

    this.save();
    return newlyUnlocked.concat(dailyBonus.map((c) => ({ id: c.id, title: `DAILY: ${c.title}`, reward: c.reward })));
  }

  exportSnapshot() {
    return JSON.stringify(this.data);
  }
}
