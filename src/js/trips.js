import { VOLTAGE } from './obd/pids.js';

const MAX_GAP = 5000;

export function emptyStats() {
  return { distance: 0, maxSpeed: 0, maxRpm: 0, maxCoolant: null, minVolts: null, last: null };
}

// Folds one sample { t, v } into running totals. Distance is in km.
export function addSample(stats, { t, v }) {
  const next = { ...stats };
  const speed = v[0x0d];
  if (speed !== undefined) {
    if (stats.last && t - stats.last.t <= MAX_GAP) {
      next.distance += ((stats.last.speed + speed) / 2) * ((t - stats.last.t) / 3600000);
    }
    next.last = { t, speed };
    next.maxSpeed = Math.max(stats.maxSpeed, speed);
  }
  if (v[0x0c] !== undefined) next.maxRpm = Math.max(stats.maxRpm, v[0x0c]);
  if (v[0x05] !== undefined) next.maxCoolant = Math.max(stats.maxCoolant === null ? -99 : stats.maxCoolant, v[0x05]);
  if (v[VOLTAGE] !== undefined) next.minVolts = Math.min(stats.minVolts === null ? 99 : stats.minVolts, v[VOLTAGE]);
  return next;
}
