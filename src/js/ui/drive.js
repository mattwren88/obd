import { native } from '../native.js';
import { PIDS } from '../obd/pids.js';
import { health } from '../health.js';
import { h, icon } from './dom.js';
import { outOfRange } from './range.js';
import { applyTheme } from './settings.js';
import { format, number, unitFor } from './units.js';

const SHOWN = [0x0d, 0x0c, 0x05];

// Big numbers on black. Anything else stays hidden until it needs attention.
export function openDrive(car) {
  const cells = SHOWN.filter((key) => car.keys.includes(key)).map((key, i) => {
    const value = h('span', { class: 'drive-value' }, '–');
    return { key, value, el: h('div', { class: i ? 'drive-cell' : 'drive-cell main' }, value, h('span', { class: 'drive-label' }, i ? `${PIDS[key].name}, ${unitFor(key)}` : unitFor(key))) };
  });
  const alerts = h('div', { class: 'drive-alerts', role: 'status' });
  let shown = null;
  const el = h('dialog', { class: 'drive', 'aria-label': 'Drive mode' },
    h('button', { class: 'button', type: 'button', onclick: () => el.close() }, 'Exit drive mode'),
    h('div', { class: 'drive-cells' }, cells.map((c) => c.el)), alerts);

  const update = () => {
    if (car.state !== 'connected') {
      el.close();
      return;
    }
    cells.forEach(({ key, value }) => {
      const now = car.latest(key);
      value.textContent = now === null ? '–' : number(key, now);
    });
    // Live problems only: stored codes are for when you're parked.
    const systems = health((key) => car.latest(key), format, null).filter((x) => ['stop', 'soon'].includes(x.level));
    const covered = systems.map((x) => x.key);
    const gauges = car.keys.filter((key) => !covered.includes(key) && !(key === 0x09 && covered.includes(0x07)) && outOfRange(key, car.latest(key)))
      .map((key) => ({ level: 'watch', status: `${PIDS[key].name} ${outOfRange(key, car.latest(key)).toLowerCase()}, ${format(key, car.latest(key))}` }));
    const items = [...systems, ...gauges].slice(0, 2);
    const text = items.map((x) => x.level + x.status).join();
    if (text === shown) return;
    shown = text;
    alerts.replaceChildren(...items.map((x) => h('p', { class: x.level }, icon(x.level), x.status)));
  };

  car.addEventListener('reading', update);
  car.addEventListener('status', update);
  el.addEventListener('close', () => {
    car.removeEventListener('reading', update);
    car.removeEventListener('status', update);
    el.remove();
    applyTheme();
  });
  document.body.append(el);
  el.showModal();
  if (native) native.setNight(true, true, '#000000');
  update();
}
