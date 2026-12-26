import { native } from '../native.js';
import { serialSupported } from '../obd/serial.js';
import { explain, URGENCY } from '../data/codes.js';
import { allCodes } from '../car.js';
import { insights } from '../insights.js';
import { dialog, h, icon } from './dom.js';
import { day, format } from './units.js';

const badge = (urgency, label = URGENCY[urgency].label) => h('span', { class: `badge ${urgency}` }, icon(urgency), label);

const KINDS = {
  Pending: 'Pending: seen once, but not yet confirmed. It may clear up or turn the light on.',
  Permanent: 'Permanent: this can’t be cleared by a scanner. The car removes it once it has checked the repair itself.',
};

function welcome(car) {
  const supported = native || serialSupported();
  return h('section', { class: 'welcome' },
    h('h1', {}, 'Find out what your car is trying to tell you'),
    car.error && h('p', { class: 'alert', role: 'alert' }, icon('soon'), car.error),
    supported
      ? h('ol', { class: 'steps' },
        h('li', {}, 'Plug the adapter into the port under the dash, and turn the ignition on.'),
        h('li', {}, 'Pair it once in Android’s Bluetooth settings. The PIN is usually 1234 or 0000.'),
        h('li', {}, 'Close any other car app, then connect.'))
      : h('p', { class: 'alert' }, icon('soon'), 'This browser can’t talk to Bluetooth adapters. On your Android phone, open this page in Chrome 138 or newer.'),
    h('div', { class: 'actions' },
      supported && h('button', { class: 'button primary', type: 'button', onclick: () => car.connect('auto') }, 'Connect to my car'),
      supported && car.error && h('button', { class: 'button', type: 'button', onclick: () => car.connect('choose') }, 'Choose another adapter'),
      h('button', { class: 'button', type: 'button', onclick: () => car.connect('demo') }, 'Try a demo car')));
}

const connecting = (car) => h('section', { class: 'welcome' },
  h('h1', { role: 'status' }, `${car.step}…`),
  h('div', { class: 'sweep', 'aria-hidden': 'true' }, h('i')),
  h('p', { class: 'hint' }, 'The first connection can take up to 20 seconds.'),
  h('div', { class: 'actions' }, h('button', { class: 'button', type: 'button', onclick: () => car.disconnect() }, 'Cancel')));

const bullets = (title, items, tag = 'ul') => (items.length ? [h('h4', {}, title), h(tag, {}, items.map((i) => h('li', {}, i)))] : []);

function freezeLine(freeze) {
  const parts = [[0x0d, ''], [0x0c, ''], [0x05, 'coolant '], [0x04, 'load '], [0x07, 'long fuel trim ']]
    .filter(([pid]) => freeze.values[pid] !== undefined)
    .map(([pid, label]) => label + format(pid, freeze.values[pid]));
  return parts.length ? [h('h4', {}, 'When it happened'), h('p', {}, `${parts.join(', ')}.`)] : [];
}

export function codeCard({ code, kind }, scan, open = false) {
  const info = explain(code);
  const since = scan.seen && scan.seen[code];
  const isNew = scan.seen && !scan.firstScan && !since;
  return h('details', { class: 'code', open },
    h('summary', {},
      h('span', { class: 'code-id' }, code),
      h('span', { class: 'code-title' }, info.title),
      h('span', { class: 'code-tags' }, badge(info.urgency),
        kind !== 'Active' && h('span', { class: 'tag' }, kind),
        isNew && h('span', { class: 'tag' }, 'New since last scan'),
        since && h('span', { class: 'tag' }, `Since ${day(since)}`))),
    h('div', { class: 'code-body' },
      h('p', {}, info.meaning),
      KINDS[kind] && h('p', {}, KINDS[kind]),
      ...bullets('Check first', info.checks, 'ol'),
      ...bullets('Likely causes', info.causes),
      ...(scan.freeze && scan.freeze.code === code ? freezeLine(scan.freeze) : []),
      h('a', { href: `https://www.google.com/search?q=${encodeURIComponent(`${code} trouble code`)}`, target: '_blank', rel: 'noopener noreferrer' }, `Search the web for ${code}`)));
}

export function codeList(scan, openFirst = false) {
  const codes = allCodes(scan)
    .sort((a, b) => URGENCY[explain(a.code).urgency].rank - URGENCY[explain(b.code).urgency].rank);
  return h('div', { class: 'codes' }, codes.map((c, i) => codeCard(c, scan, openFirst && i === 0)));
}

function verdict(scan) {
  const codes = allCodes(scan);
  const urgencies = codes.map((c) => explain(c.code).urgency);
  const light = scan.status && scan.status.mil;
  if (!codes.length) {
    if (!scan.stored) return ['soon', 'The car didn’t answer', 'Turn the ignition on, or start the engine, then scan again.'];
    if (light || (scan.status && scan.status.count)) return ['soon', 'Light on, but no codes came back', 'The car says it has a fault but didn’t share the code. Scan again with the engine running.'];
    return ['ok', 'No trouble codes', 'The engine computer has nothing to report. Warning lights for ABS or airbags aren’t covered by this scan.'];
  }
  const count = `${codes.length} ${codes.length === 1 ? 'code' : 'codes'}`;
  const lamp = light ? 'The check engine light is on. If it ever flashes, stop driving.' : 'The check engine light is off.';
  if (urgencies.includes('stop')) return ['stop', `${count}, at least one serious`, `Don’t drive until you’ve read the first one. ${lamp}`];
  if (urgencies.includes('soon')) return ['soon', `${count} to look into`, lamp];
  return ['watch', `${count}, nothing urgent`, lamp];
}

function confirmClear(car) {
  const box = dialog('Clear codes?',
    h('p', {}, 'This turns the check engine light off, but it doesn’t fix anything. If the fault is still there, the code will come back.'),
    h('p', {}, 'It also resets the car’s emissions self-checks, so wait about a week of normal driving before a smog test.'),
    h('p', {}, 'Your current codes stay in History. Do this parked, with the ignition on and the engine off.'),
    h('div', { class: 'actions' }, h('button', {
      class: 'button danger', type: 'button', onclick: () => { box.close(); car.clearCodes(); },
    }, 'Clear codes')));
}

// Resolves to the chosen device, or null if the dialog was dismissed.
export function pickDevice(devices) {
  return new Promise((resolve) => {
    let chosen = null;
    const rows = devices.map((device) => h('button', {
      class: 'row device', type: 'button', onclick: () => { chosen = device; box.close(); },
    }, h('span', { class: 'row-text' }, device.name)));
    const box = dialog('Choose your adapter',
      h('p', { class: 'hint' }, devices.length
        ? 'These are the devices paired with this phone. Adapters are often called OBDII, OBD2 or V-LINK.'
        : 'Nothing is paired with this phone yet. Pair the adapter in Bluetooth settings, then connect again.'),
      devices.length > 0 && h('div', {}, rows),
      h('button', { class: 'button', type: 'button', onclick: () => { box.close(); native.bluetoothSettings(); } }, 'Open Bluetooth settings'));
    box.addEventListener('close', () => resolve(chosen));
  });
}

export function healthNotes(car) {
  const notes = insights((key) => car.latest(key), format);
  return notes.map((n) => h('div', { class: 'note' }, badge(n.urgency), h('h3', {}, n.title), h('p', {}, n.text)));
}

export function checkView(car) {
  const root = h('div');
  const notes = h('section', { class: 'notes', 'aria-label': 'From the live readings' });
  let shown = '';

  const updateNotes = () => {
    if (car.state !== 'connected') return;
    const next = healthNotes(car);
    const text = next.map((n) => n.textContent).join();
    if (text === shown) return;
    shown = text;
    notes.replaceChildren(...(next.length ? [h('h2', {}, 'From the live readings'), ...next] : []));
  };

  const render = () => {
    if (car.state === 'idle') return root.replaceChildren(welcome(car));
    if (car.state === 'connecting') return root.replaceChildren(connecting(car));
    const scan = car.lastScan;
    const [level, title, text] = scan ? verdict(scan) : ['watch', 'Reading trouble codes…', ''];
    const heading = car.scanning ? 'Reading trouble codes…' : title;
    root.replaceChildren(...[
      h('section', { class: `verdict ${car.scanning ? '' : level}`, role: 'status' },
        !car.scanning && scan && icon(level), h('div', {}, h('h1', {}, heading), !car.scanning && h('p', {}, text))),
      car.scanError && h('p', { class: 'alert', role: 'alert' }, icon('soon'), car.scanError),
      scan && codeList(scan, true),
      h('div', { class: 'actions' },
        h('button', { class: 'button primary', type: 'button', disabled: car.scanning, onclick: () => car.scan() }, 'Scan again'),
        scan && allCodes(scan).length > 0 && h('button', { class: 'button', type: 'button', disabled: car.scanning, onclick: () => confirmClear(car) }, 'Clear codes')),
      notes,
      car.vin && h('p', { class: 'hint' }, `VIN ${car.vin}`),
    ].filter(Boolean));
    return updateNotes();
  };

  car.addEventListener('status', render);
  car.addEventListener('scan', render);
  car.addEventListener('reading', updateNotes);
  render();
  return { root, render };
}
