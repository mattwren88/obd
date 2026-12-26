import { VOLTAGE } from '../obd/pids.js';
import * as store from '../store.js';
import { addSample, emptyStats } from '../trips.js';

export const DEMO_VIN = '1HGCM82633A004352';
const DAY = 86400000;

// A few weeks of made-up driving, so trends and repairs have something to show.
export async function seedHistory() {
  if ((await store.list('trips')).length) return;
  const now = Date.now();
  const trims = [2.1, 3.4, 3, 5.6, 7.2, 8.9, 10.6, 12.4];
  await store.put('cars', { id: DEMO_VIN, name: 'Accord', paint: 'blue', odometer: { km: 137500, t: now - 32 * DAY } });
  await store.put('repairs', { id: now - 33 * DAY, t: now - 33 * DAY, vin: DEMO_VIN, code: 'P0420', text: 'Replaced rear oxygen sensor' });
  await store.put('repairs', { id: now - 20 * DAY, t: now - 20 * DAY, vin: DEMO_VIN, code: 'P0442', text: 'New gas cap' });
  const jobs = [['Engine oil and filter', 8047, 6, 129700, 150], ['Cabin air filter', 24140, 12, 121000, 380], ['Tire rotation', 9656, 6, 134800, 70]];
  await Promise.all(jobs.map(([name, km, months, lastKm, ago], i) => store.put('reminders', { id: i + 1, car: DEMO_VIN, name, km, months, lastKm, lastT: now - ago * DAY })));
  const scans = [[34, ['P0420', 'P0442']], [32, ['P0442']], [19, []], [9, []], [5, ['P0171']]];
  await Promise.all(scans.map(([ago, stored]) => store.put('scans', {
    id: now - ago * DAY, vin: DEMO_VIN, stored, pending: [], permanent: [], status: { mil: stored.length > 0, count: stored.length }, freeze: null,
  })));
  await Promise.all(trims.map((trim, i) => {
    const start = now - (31 - i * 4) * DAY - (i % 3) * 5400000;
    let stats = emptyStats();
    const samples = Array.from({ length: 140 + i * 9 }, (_, n) => {
      const speed = Math.max(0, 52 + 40 * Math.sin(n / 13 + i) + 8 * Math.sin(n / 3));
      const sample = {
        t: start + n * 5000,
        v: {
          0x0d: Math.round(speed),
          0x0c: Math.round(780 + speed * 21 + 160 * Math.sin(n / 4)),
          0x05: Math.round(93 - 60 * Math.exp(-n / 22) + 2 * Math.sin(n / 9)),
          0x07: Math.round((trim + 0.7 * Math.sin(n / 11)) * 10) / 10,
          0x04: Math.round(34 + 18 * Math.sin(n / 7)),
          [VOLTAGE]: Math.round((14.2 + 0.1 * Math.sin(n / 8)) * 10) / 10,
        },
      };
      stats = addSample(stats, sample);
      return sample;
    });
    return store.putTrip({ id: start, start, end: samples[samples.length - 1].t, vin: DEMO_VIN, stats }, samples);
  }));
}
