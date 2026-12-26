import { VOLTAGE } from './obd/pids.js';

const MAX_GAP = 5000;
const MIN_TRIP = 5 * 60 * 1000; // shorter trips never warm up, so they'd skew a trend
const AVERAGED = [0x07, 0x09, VOLTAGE];

export function emptyStats() {
  return { distance: 0, maxSpeed: 0, maxRpm: 0, maxCoolant: null, minVolts: null, last: null, totals: {} };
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
  // Cold engines run rich on purpose, so only warm readings are comparable between trips.
  if (v[0x05] === undefined || v[0x05] >= 70) {
    next.totals = { ...stats.totals };
    AVERAGED.filter((key) => v[key] !== undefined).forEach((key) => {
      const { sum = 0, n = 0 } = next.totals[key] || {};
      next.totals[key] = { sum: sum + v[key], n: n + 1 };
    });
  }
  return next;
}

const average = (list) => list.reduce((sum, n) => sum + n, 0) / list.length;

// [{ key, title, points }] with one point per trip, for sensors that drift as parts wear.
export function trends(trips) {
  const sorted = trips.filter((trip) => trip.end - trip.start >= MIN_TRIP).sort((a, b) => a.start - b.start);
  const mean = (key) => (trip) => {
    const total = trip.stats.totals && trip.stats.totals[key]; // absent on trips from version 1.0
    return total ? total.sum / total.n : null;
  };
  return [
    [0x07, 'Average fuel trim', mean(0x07)],
    [0x09, 'Average fuel trim, bank 2', mean(0x09)],
    [VOLTAGE, 'Average charging voltage', mean(VOLTAGE)],
    [0x05, 'Hottest coolant', (trip) => trip.stats.maxCoolant],
  ].map(([key, title, value]) => ({
    key, title, points: sorted.map((trip) => ({ t: trip.start, value: value(trip) })).filter((p) => p.value !== null),
  })).filter((trend) => trend.points.length > 1);
}

export function trendNote(key, points) {
  if (points.length < 4) return 'A few more trips will show whether this is changing.';
  const size = Math.min(3, Math.floor(points.length / 2));
  const values = points.map((p) => p.value);
  const change = average(values.slice(-size)) - average(values.slice(0, size));
  if (key === 0x07 || key === 0x09) {
    if (change >= 4) return 'Climbing. The computer is adding more fuel than it used to, often an early sign of an air leak or a dirty air flow sensor.';
    if (change <= -4) return 'Falling. The computer is adding less fuel than it used to. That’s good after fixing a lean fault; otherwise look for a leaking injector.';
  }
  if (key === VOLTAGE && change <= -0.4) return 'Dropping. Have the battery and alternator tested before it leaves you stranded.';
  if (key === 0x05 && change >= 8) return 'Getting hotter. Check the coolant level and that the fan comes on.';
  return 'Steady.';
}
