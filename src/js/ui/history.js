import { PIDS, pidKey, VOLTAGE } from '../obd/pids.js';
import { allCodes } from '../car.js';
import { native } from '../native.js';
import * as store from '../store.js';
import { lineChart } from './chart.js';
import { codeList } from './check.js';
import { dialog, h, icon } from './dom.js';
import { day, distance, duration, format, time, toDisplay, unitFor } from './units.js';

const CHARTED = [0x0d, 0x0c, 0x05, VOLTAGE, 0x07, 0x09, 0x04];

function scanSummary(scan) {
  const codes = allCodes(scan);
  if (codes.length) return codes.map((c) => c.code).join(', ');
  return scan.stored ? 'No codes' : 'No answer from the car';
}

export function toCsv(samples) {
  const keys = Object.keys(PIDS).map(pidKey).filter((k) => samples.some((s) => s.v[k] !== undefined));
  const head = ['Time', ...keys.map((k) => `${PIDS[k].name} (${unitFor(k)})`)].map((c) => `"${c}"`);
  const rows = samples.map((s) => [new Date(s.t).toISOString(),
    ...keys.map((k) => (s.v[k] === undefined ? '' : toDisplay(k, s.v[k]).toFixed(2)))]);
  return [head, ...rows].map((r) => r.join(',')).join('\r\n');
}

function download(name, text) {
  if (native) {
    native.saveFile(name, text);
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function historyView(car) {
  const root = h('div');
  let detail = false;
  let request = 0;

  const back = () => h('button', { class: 'button quiet back', type: 'button', onclick: () => { detail = false; render(); } }, icon('back'), 'History');

  const remover = (kind, id) => h('button', {
    class: 'button',
    type: 'button',
    onclick: () => {
      const box = dialog(`Delete this ${kind === 'trips' ? 'trip' : 'scan'}?`,
        h('p', {}, 'It’s only stored on this phone, so it can’t be recovered.'),
        h('div', { class: 'actions' }, h('button', {
          class: 'button danger',
          type: 'button',
          onclick: async () => { await (kind === 'trips' ? car.deleteTrip(id) : store.remove(kind, id)); box.close(); detail = false; render(); },
        }, 'Delete')));
    },
  }, 'Delete');

  const show = (...nodes) => { detail = true; request += 1; root.replaceChildren(...nodes); window.scrollTo(0, 0); };

  const openScan = (scan) => show(back(),
    h('h1', {}, scanSummary(scan)), h('p', { class: 'hint' }, `Scanned ${day(scan.id)}, ${time(scan.id)}`),
    codeList(scan), h('div', { class: 'actions' }, remover('scans', scan.id)));

  const openTrip = async (trip) => {
    const samples = await store.samplesFor(trip.id);
    const { stats } = trip;
    const facts = [
      ['Distance', distance(stats.distance)], ['Time', duration(trip.end - trip.start)],
      ['Top speed', format(0x0d, stats.maxSpeed)], ['Top engine speed', format(0x0c, stats.maxRpm)],
      stats.maxCoolant !== null && ['Hottest coolant', format(0x05, stats.maxCoolant)],
      stats.minVolts !== null && ['Lowest voltage', format(VOLTAGE, stats.minVolts)],
    ].filter(Boolean);
    const charts = CHARTED.map((key) => [key, samples.filter((s) => s.v[key] !== undefined).map((s) => ({ t: s.t, value: s.v[key] }))])
      .filter(([, points]) => points.length > 1).map(([key, points]) => lineChart(key, points));
    show(back(), h('h1', {}, `Trip on ${day(trip.start)}`), h('p', { class: 'hint' }, `${time(trip.start)} to ${time(trip.end)}`),
      h('dl', { class: 'facts' }, facts.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
      ...charts,
      h('div', { class: 'actions' },
        h('button', { class: 'button primary', type: 'button', onclick: () => download(`trip-${new Date(trip.start).toISOString().slice(0, 16).replace(':', '')}.csv`, toCsv(samples)) }, 'Export CSV'),
        remover('trips', trip.id)));
  };

  const render = async () => {
    if (detail) return;
    request += 1;
    const mine = request;
    let items;
    try {
      const [scans, trips] = await Promise.all([store.list('scans'), store.list('trips')]);
      items = [
        ...scans.map((scan) => ({ t: scan.id, name: 'Scan', text: scanSummary(scan), open: () => openScan(scan) })),
        ...trips.map((trip) => ({ t: trip.start, name: 'Trip', text: `${distance(trip.stats.distance)}, ${duration(trip.end - trip.start)}`, open: () => openTrip(trip) })),
      ].sort((a, b) => b.t - a.t);
    } catch {
      items = null;
    }
    if (mine !== request) return;
    const head = [h('h1', {}, 'History'), car.demo && h('p', { class: 'hint' }, 'Demo history, kept apart from your real car’s.')];
    if (!items) {
      root.replaceChildren(...head.filter(Boolean), h('p', { class: 'alert' }, 'History couldn’t be opened. Private browsing blocks it.'));
      return;
    }
    if (!items.length) {
      root.replaceChildren(h('section', { class: 'empty' }, ...head.filter(Boolean),
        h('p', {}, 'Every scan is saved here. Trips record themselves while you’re connected and the engine is running.')));
      return;
    }
    const days = new Map();
    items.forEach((item) => days.set(day(item.t), [...(days.get(day(item.t)) || []), item]));
    root.replaceChildren(...head.filter(Boolean), ...[...days].map(([label, rows]) => h('section', { class: 'day' },
      h('h2', {}, label),
      rows.map((row) => h('button', { class: 'row', type: 'button', onclick: row.open },
        h('span', { class: 'row-name' }, row.name), h('span', { class: 'row-text' }, row.text), h('span', { class: 'row-time' }, time(row.t)))))));
  };

  car.addEventListener('history', render);
  // Switching between demo and real data must not leave the other's detail open.
  car.addEventListener('status', () => { if (car.state !== 'connected' && detail) { detail = false; render(); } });
  render();
  const goBack = () => {
    if (!detail) return false;
    detail = false;
    render();
    return true;
  };
  return { root, goBack, render: () => { detail = false; render(); } };
}
