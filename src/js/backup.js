// Backup file format, and restoring from one. The file is rewritten in place,
// so END marks where the current contents stop.
import * as store from './store.js';

const END = '"end":"dashlight"}';
const DETAILED_TRIPS = 30;
const STEP = 10000;
const KINDS = ['scans', 'trips', 'cars', 'repairs', 'reminders'];

// Graph data is thinned to one point per ten seconds, for the newest trips
// only, so years of driving still make a small file.
export async function exportBackup(settings) {
  const data = await store.dump(KINDS, (trips) => trips.slice().sort((a, b) => b.start - a.start).slice(0, DETAILED_TRIPS).map((t) => t.id));
  let last = null;
  const samples = data.samples.filter((s) => {
    if (last && s.trip === last.trip && s.t - last.t < STEP) return false;
    last = s;
    return true;
  });
  const { units, theme, look, gauges, car } = settings;
  const body = { app: 'dashlight', version: 1, ...data, samples, settings: { units, theme, look, gauges, car: car || null } };
  return `${JSON.stringify(body).slice(0, -1)},${END}`;
}

export function parseBackup(text) {
  const end = text.indexOf(END);
  if (end === -1) return null;
  try {
    const data = JSON.parse(text.slice(0, end + END.length));
    const valid = data.app === 'dashlight' && [...KINDS, 'samples'].every((k) => Array.isArray(data[k]));
    return valid ? data : null;
  } catch {
    return null;
  }
}

// Adds what's missing and never replaces what's already on the phone.
export async function restoreBackup(data) {
  const added = {};
  for (const kind of KINDS) {
    const have = new Set((await store.list(kind)).map((item) => item.id));
    added[kind] = data[kind].filter((item) => item && item.id !== undefined && !have.has(item.id));
  }
  const newTrips = new Set(added.trips.map((t) => t.id));
  await store.putAll({ ...added, samples: data.samples.filter((s) => newTrips.has(s.trip)) });
  return { trips: added.trips.length, scans: added.scans.length, other: added.repairs.length + added.reminders.length };
}

export function fingerprint(text) {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) hash = ((hash * 33) ^ text.charCodeAt(i)) | 0;
  return `${text.length}:${hash}`;
}
