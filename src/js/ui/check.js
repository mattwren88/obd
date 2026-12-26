import { hasLog } from '../log.js';
import { native } from '../native.js';
import { serialSupported } from '../obd/serial.js';
import { explain, URGENCY } from '../data/codes.js';
import { health } from '../health.js';
import { repairStatus } from '../repairs.js';
import { allCodes } from '../scans.js';
import { dialog, h, icon } from './dom.js';
import { logRepair } from './garage.js';
import { details } from './live.js';
import { day, format } from './units.js';

const badge = (urgency, label = URGENCY[urgency].label) => h('span', { class: `badge ${urgency}` }, icon(urgency), label);

const KINDS = {
  Pending: 'Pending: seen once, but not yet confirmed. It may clear up or turn the light on.',
  Permanent: 'Permanent: this can’t be cleared by a scanner. The car removes it once it has checked the repair itself.',
};

function welcome(car, copyLog) {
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
      car.error && hasLog() && h('button', { class: 'button', type: 'button', onclick: copyLog }, 'Copy connection log'),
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

// The newest repair for a code, in words, with whether it held.
function repairNote(car, code) {
  const [repair] = car.repairs.filter((r) => r.code === code).sort((a, b) => b.t - a.t);
  if (!repair) return null;
  const { state } = repairStatus(repair, car.scans);
  const did = `“${repair.text}” on ${day(repair.t)}`;
  if (state === 'returned') return { came: true, text: `It came back after ${did}, so that wasn’t the whole fix.` };
  return { text: `You logged ${did}. Clear the codes and drive for a few days to see if it held.` };
}

export function codeCard({ code, kind }, scan, car = null, open = false) {
  const info = explain(code);
  const since = scan.seen && scan.seen[code];
  const repair = car && repairNote(car, code);
  const isNew = scan.seen && !scan.firstScan && !since && !(repair && repair.came);
  const answers = [['Can I drive?', info.drive], ['How hard is the fix?', info.effort], info.checks.length && ['Check first', info.checks[0]]];
  return h('details', { class: 'code', open },
    h('summary', {},
      h('span', { class: 'code-id' }, code),
      h('span', { class: 'code-title' }, info.title),
      h('span', { class: 'code-tags' }, badge(info.urgency),
        kind !== 'Active' && h('span', { class: 'tag' }, kind),
        repair && repair.came && h('span', { class: 'tag' }, 'Came back after a repair'),
        isNew && h('span', { class: 'tag' }, 'New since last scan'),
        since && h('span', { class: 'tag' }, `Since ${day(since)}`))),
    h('div', { class: 'code-body' },
      repair && h('p', {}, repair.text),
      h('dl', { class: 'answers' }, answers.filter(Boolean).map(([q, a]) => h('div', {}, h('dt', {}, q), h('dd', {}, a)))),
      h('details', { class: 'more' },
        h('summary', {}, 'Causes and details'),
        h('p', {}, info.meaning),
        KINDS[kind] && h('p', {}, KINDS[kind]),
        ...bullets('Likely causes', info.causes),
        ...bullets('Then check', info.checks.slice(1)),
        ...(scan.freeze && scan.freeze.code === code ? freezeLine(scan.freeze) : []),
        h('a', { href: `https://www.google.com/search?q=${encodeURIComponent(`${code} trouble code`)}`, target: '_blank', rel: 'noopener noreferrer' }, `Search the web for ${code}`)),
      car && h('button', { class: 'button', type: 'button', onclick: () => logRepair(car, code) }, 'Log a repair')));
}

export function codeList(scan, car = null, openFirst = false) {
  const codes = allCodes(scan)
    .sort((a, b) => URGENCY[explain(a.code).urgency].rank - URGENCY[explain(b.code).urgency].rank);
  return h('div', { class: 'codes' }, codes.map((c, i) => codeCard(c, scan, car, openFirst && i === 0)));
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

export function checkView(car, banner, copyLog) {
  const root = h('div');
  const systems = h('section', { class: 'systems', 'aria-label': 'Health summary' });
  let shown = '';

  const updateSystems = () => {
    if (car.state !== 'connected') return;
    const scan = car.lastScan;
    const codes = scan && (scan.stored || allCodes(scan).length) ? allCodes(scan).map((c) => c.code) : null;
    const next = health((key) => car.latest(key), format, codes);
    const text = JSON.stringify(next);
    if (text === shown) return;
    shown = text;
    const focused = [...systems.children].indexOf(document.activeElement);
    systems.replaceChildren(...next.map((x) => h('button', {
      class: `system ${x.level}`, type: 'button', onclick: () => details(car, x.key, x.name, x.advice),
    }, icon(x.level === 'unknown' ? 'wait' : x.level), h('span', { class: 'system-name' }, x.name), h('span', { class: 'system-status' }, x.status))));
    if (focused >= 0) systems.children[focused].focus();
  };

  const render = () => {
    if (car.state === 'idle') return root.replaceChildren(welcome(car, copyLog), banner);
    if (car.state === 'connecting') return root.replaceChildren(connecting(car));
    const scan = car.lastScan;
    const [level, title, text] = scan ? verdict(scan) : ['watch', 'Reading trouble codes…', ''];
    const heading = car.scanning ? 'Reading trouble codes…' : title;
    root.replaceChildren(...[
      h('section', { class: `verdict ${car.scanning ? '' : level}`, role: 'status' },
        !car.scanning && scan && icon(level), h('div', {}, h('h1', {}, heading), !car.scanning && h('p', {}, text))),
      car.scanError && h('p', { class: 'alert', role: 'alert' }, icon('soon'), car.scanError),
      systems,
      banner,
      scan && codeList(scan, car, true),
      h('div', { class: 'actions' },
        h('button', { class: 'button primary', type: 'button', disabled: car.scanning, onclick: () => car.scan() }, 'Scan again'),
        scan && allCodes(scan).length > 0 && h('button', { class: 'button', type: 'button', disabled: car.scanning, onclick: () => confirmClear(car) }, 'Clear codes')),
    ].filter(Boolean));
    return updateSystems();
  };

  car.addEventListener('status', render);
  car.addEventListener('scan', render);
  car.addEventListener('reading', updateSystems);
  render();
  return { root, render };
}
