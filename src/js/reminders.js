// Maintenance reminders, by distance, time or both. Distances are km.
const DAY = 86400000;
const SOON_KM = 800;
const SOON_DAYS = 30;

// Miles are the source here; metric figures are rounded to the nearest 1,000 km.
export const PRESETS = [
  ['Engine oil and filter', 5000, 6], ['Tire rotation', 6000, 6], ['Engine air filter', 20000, 24],
  ['Cabin air filter', 15000, 12], ['Brake fluid', null, 36], ['Coolant', 60000, 60],
  ['Spark plugs', 60000, null], ['Transmission fluid', 60000, null], ['Battery test', null, 12], ['Inspection or registration', null, 12],
];

export function addMonths(t, months) {
  const from = new Date(t);
  const to = new Date(from.getFullYear(), from.getMonth() + months, 1, 9);
  const lastDay = new Date(to.getFullYear(), to.getMonth() + 1, 0).getDate();
  to.setDate(Math.min(from.getDate(), lastDay)); // 31 Jan + 1 month is 28 Feb
  return to.getTime();
}

// The last typed reading plus every trip recorded since. null until one is typed.
export function odometer(profile, trips) {
  if (!profile || !profile.odometer) return null;
  const { km, t } = profile.odometer;
  return trips.filter((trip) => trip.start >= t).reduce((sum, trip) => sum + trip.stats.distance, km);
}

// state: due, soon, ok, or unknown when it needs an odometer reading.
export function dueState(reminder, km, now = Date.now()) {
  const dueAt = reminder.months ? addMonths(reminder.lastT, reminder.months) : null;
  const known = Boolean(reminder.km) && km !== null && reminder.lastKm !== null;
  const kmLeft = known ? reminder.lastKm + reminder.km - km : null;
  const daysLeft = dueAt === null ? null : Math.ceil((dueAt - now) / DAY);
  if (kmLeft === null && daysLeft === null) return { state: 'unknown', kmLeft, daysLeft, dueAt };
  const due = (kmLeft !== null && kmLeft <= 0) || (daysLeft !== null && daysLeft <= 0);
  const soon = (kmLeft !== null && kmLeft <= Math.min(SOON_KM, reminder.km / 2)) || (daysLeft !== null && daysLeft <= SOON_DAYS);
  return { state: (due && 'due') || (soon && 'soon') || 'ok', kmLeft, daysLeft, dueAt };
}

// What Android should notify about, and when. The key changes once a job is
// marked done, so each cycle notifies once.
export function notifications(reminders, km, now = Date.now()) {
  return reminders.map((r) => {
    const { state, kmLeft, dueAt } = dueState(r, km, now);
    const at = kmLeft !== null && kmLeft <= 0 ? now : dueAt;
    return state === 'unknown' || at === null ? null : { key: `${r.id}-${r.lastT}`, title: `${r.name} is due`, at };
  }).filter(Boolean);
}
