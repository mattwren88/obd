import { native } from '../native.js';
import { dueState, notifications, odometer, PRESETS } from '../reminders.js';
import * as store from '../store.js';
import { dialog, h, icon } from './dom.js';
import { settings } from './settings.js';
import { day, distanceUnit, fromKm, isoDay, parseDay, toKm, wholeDistance } from './units.js';

const LEVEL = { due: 'stop', soon: 'soon', ok: 'ok', unknown: 'unknown' };
const ORDER = ['due', 'soon', 'unknown', 'ok'];

function dueText({ state, kmLeft, daysLeft }) {
  if (state === 'unknown') return 'Add your odometer reading to track this';
  const parts = [];
  if (kmLeft !== null && (state !== 'due' || kmLeft <= 0)) parts.push(kmLeft <= 0 ? `${wholeDistance(-kmLeft)} over` : `${wholeDistance(kmLeft)} left`);
  if (daysLeft !== null && (state !== 'due' || daysLeft <= 0)) {
    const n = Math.abs(daysLeft);
    const span = n < 60 ? `${n} ${n === 1 ? 'day' : 'days'}` : `${Math.round(n / 30.4)} months`;
    parts.push(daysLeft <= 0 ? (n ? `${span} overdue` : 'due today') : `${span} left`);
  }
  return parts.join(state === 'due' ? ' and ' : ' or ');
}

export function upkeepView(car, onChange) {
  const root = h('div');
  const banner = h('section', { class: 'upkeep-banner', 'aria-label': 'Maintenance' });
  let data = { id: 'unknown', profile: null, reminders: [], km: null };
  let request = 0;

  const currentId = () => (car.state === 'connected' ? car.id : settings.car || 'unknown');
  const vinOf = (id) => (id === 'unknown' ? null : id);

  async function load() {
    const id = currentId();
    const [profile, trips, reminders] = await Promise.all([store.get('cars', id), store.list('trips'), store.list('reminders')]);
    const mine = trips.filter((trip) => trip.vin === vinOf(id));
    return { id, profile: profile || null, reminders: reminders.filter((r) => r.car === id), km: odometer(profile, mine) };
  }

  const changed = async () => { await render(); onChange(); };

  async function setOdometer(km) {
    const { id } = data;
    // Mid-trip, count from the trip's start so its distance isn't added twice.
    const trip = car.trip && car.id === id ? car.trip.record : null;
    const reading = trip ? { km: km - trip.stats.distance, t: trip.start } : { km, t: Date.now() };
    const profile = { id, name: '', paint: null, ...(await store.get('cars', id)), odometer: reading };
    await store.put('cars', profile);
    if (car.state === 'connected' && car.id === id) car.profile = profile;
    // Reminders added before there was a reading start counting from now.
    await Promise.all(data.reminders.filter((r) => r.km && r.lastKm === null).map((r) => store.put('reminders', { ...r, lastKm: km })));
  }

  // Runs a save from a form, then closes it, or says why it couldn't.
  const submit = (box, problem, work) => async (e) => {
    e.preventDefault();
    try {
      await work();
      box().close();
      await changed();
    } catch {
      problem.textContent = 'Couldn’t save that. This phone may be out of space.';
    }
  };

  const numberInput = (id, value, extra = {}) => h('input', { id, type: 'number', inputmode: 'numeric', min: 0, max: 2000000, step: 1, value: value === null ? '' : Math.round(value), ...extra });
  const label = (id, text) => h('label', { for: id }, text);

  function editOdometer() {
    const input = numberInput('odo', data.km === null ? null : fromKm(data.km), { required: true });
    const problem = h('p', { class: 'hint', role: 'alert' });
    const box = dialog('Odometer', h('form', { class: 'form', onsubmit: submit(() => box, problem, () => setOdometer(toKm(Number(input.value)))) },
      label('odo', `Reading on your dash, ${distanceUnit()}`), input, problem,
      h('button', { class: 'button primary', type: 'submit' }, 'Save')),
    h('p', { class: 'hint' }, 'Trips recorded with Dashlight are added to this. Update it now and then to cover drives without the adapter.'));
  }

  function editReminder(r = null, preset = null) {
    const start = r || { name: preset ? preset[0] : '', km: preset && preset[1] ? presetKm(preset[1]) : null, months: preset ? preset[2] : null, lastKm: data.km, lastT: Date.now() };
    const name = h('input', { id: 'rem-name', type: 'text', required: true, maxlength: 40, autocomplete: 'off', value: start.name });
    const every = numberInput('rem-km', start.km ? fromKm(start.km) : null, { min: 1 });
    const months = numberInput('rem-months', start.months, { min: 1, max: 240 });
    const today = isoDay(new Date());
    const lastDay = h('input', { id: 'rem-date', type: 'date', required: true, max: today, value: isoDay(new Date(start.lastT)) });
    const lastKm = numberInput('rem-last', start.lastKm === null ? null : fromKm(start.lastKm));
    const problem = h('p', { class: 'hint', role: 'alert' });
    const saveIt = async (e) => {
      e.preventDefault();
      if (!every.value && !months.value) {
        problem.textContent = `Enter ${distanceUnit()}, months, or both.`;
        return;
      }
      await submit(() => box, problem, async () => {
        const typed = lastKm.value === '' ? null : toKm(Number(lastKm.value));
        const same = r && r.lastKm !== null && lastKm.value === String(Math.round(fromKm(r.lastKm)));
        await store.put('reminders', {
          id: r ? r.id : Date.now(),
          car: data.id,
          name: name.value.trim(),
          km: every.value ? toKm(Number(every.value)) : null,
          months: months.value ? Number(months.value) : null,
          lastT: r && lastDay.value === isoDay(new Date(r.lastT)) ? r.lastT : parseDay(lastDay.value),
          lastKm: same ? r.lastKm : typed,
        });
        if (native) native.allowNotifications();
      })(e);
    };
    const box = dialog(r ? 'Edit reminder' : 'New reminder', h('form', { class: 'form', onsubmit: saveIt },
      label('rem-name', 'Job'), name,
      h('div', { class: 'pair' },
        h('div', {}, label('rem-km', `Every (${distanceUnit()})`), every),
        h('div', {}, label('rem-months', 'Or every (months)'), months)),
      h('p', { class: 'hint' }, 'Whichever comes first. Check your owner’s manual for the right interval.'),
      h('div', { class: 'pair' },
        h('div', {}, label('rem-date', 'Last done'), lastDay),
        h('div', {}, label('rem-last', `At (${distanceUnit()})`), lastKm)),
      problem,
      h('button', { class: 'button primary', type: 'submit' }, 'Save reminder')),
    r && h('button', {
      class: 'button', type: 'button', onclick: async () => { await store.remove('reminders', r.id); box.close(); changed(); },
    }, 'Delete reminder'));
  }

  function presetKm(miles) {
    return settings.units === 'us' ? miles * 1.609344 : Math.round((miles * 1.609344) / 1000) * 1000;
  }

  function choosePreset() {
    const used = data.reminders.map((r) => r.name);
    const box = dialog('What should I remind you about?', h('div', {},
      PRESETS.filter(([name]) => !used.includes(name)).map((p) => h('button', { class: 'row choice', type: 'button', onclick: () => { box.close(); editReminder(null, p); } }, h('span', { class: 'row-text' }, p[0]))),
      h('button', { class: 'row choice', type: 'button', onclick: () => { box.close(); editReminder(); } }, h('span', { class: 'row-text' }, 'Something else'))));
  }

  function markDone(r) {
    const today = isoDay(new Date());
    const date = h('input', { id: 'done-date', type: 'date', required: true, max: today, value: today });
    const km = numberInput('done-km', data.km === null ? null : fromKm(data.km), { required: Boolean(r.km) });
    const problem = h('p', { class: 'hint', role: 'alert' });
    const box = dialog(`${r.name}: done`, h('form', {
      class: 'form',
      onsubmit: submit(() => box, problem, async () => {
        const t = parseDay(date.value);
        const at = km.value === '' ? null : toKm(Number(km.value));
        await store.put('reminders', { ...r, lastT: t, lastKm: at });
        await store.put('repairs', { id: Date.now(), t, vin: vinOf(data.id), code: null, text: r.name, service: true });
        if (at !== null && data.km === null) await setOdometer(at);
        car.emit('history');
      }),
    },
    label('done-date', 'When'), date, label('done-km', `Odometer (${distanceUnit()})`), km, problem,
    h('button', { class: 'button primary', type: 'submit' }, 'Mark as done')),
    h('p', { class: 'hint' }, 'This also goes in History, as a service record.'));
  }

  async function render() {
    request += 1;
    const mine = request;
    try {
      const next = await load();
      if (mine !== request) return;
      data = next;
    } catch {
      root.replaceChildren(h('h1', {}, 'Upkeep'), h('p', { class: 'alert' }, 'Reminders couldn’t be opened.'));
      return;
    }
    const items = data.reminders.map((r) => ({ r, due: dueState(r, data.km) }))
      .sort((a, b) => ORDER.indexOf(a.due.state) - ORDER.indexOf(b.due.state));
    const reading = data.profile && data.profile.odometer;
    const old = reading && Date.now() - reading.t > 60 * 86400000;

    root.replaceChildren(h('h1', {}, 'Upkeep'),
      h('button', { class: 'odometer', type: 'button', onclick: editOdometer },
        h('span', { class: 'system-name' }, 'Odometer'),
        h('span', { class: 'odometer-value' }, data.km === null ? 'Add reading' : `About ${wholeDistance(data.km)}`),
        reading ? h('span', { class: 'hint' }, `Last typed in ${day(reading.t)}${old ? '. Worth checking against your dash' : ''}`) : ''),
      ...items.map(({ r, due }) => h('section', { class: `job ${LEVEL[due.state]}` },
        icon(due.state === 'unknown' ? 'wait' : LEVEL[due.state]),
        h('button', { class: 'job-text', type: 'button', onclick: () => editReminder(r), 'aria-label': `Edit ${r.name}` }, h('strong', {}, r.name), h('span', {}, `${due.state === 'due' ? 'Due: ' : ''}${dueText(due)}`)),
        h('button', { class: 'button', type: 'button', onclick: () => markDone(r) }, 'Done'))),
      items.length ? '' : h('p', { class: 'empty-note' }, 'Add the jobs you want to keep up with, like oil changes. Dashlight counts the miles and the months, and lets you know when one is due.'),
      h('div', { class: 'actions' }, h('button', { class: 'button primary', type: 'button', onclick: choosePreset }, 'Add a reminder')));

    const urgent = items.filter(({ due }) => due.state === 'due' || due.state === 'soon');
    banner.replaceChildren(...urgent.map(({ r, due }) => h('button', { class: `job ${LEVEL[due.state]}`, type: 'button', onclick: () => car.emit('upkeep') },
      icon(LEVEL[due.state]), h('span', { class: 'job-text' }, h('strong', {}, r.name), h('span', {}, `${due.state === 'due' ? 'Due: ' : ''}${dueText(due)}`)))));
    if (native && !car.demo) native.setReminders(JSON.stringify(notifications(data.reminders, data.km)));
  }

  car.addEventListener('history', render); // a finished trip moves the odometer
  car.addEventListener('status', render);
  render();
  return { root, banner, render };
}
