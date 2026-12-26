import { PIDS, pidKey } from '../obd/pids.js';
import { lineChart } from './chart.js';
import { dialog, h } from './dom.js';
import { save, settings } from './settings.js';
import { format, number, unitFor } from './units.js';

const position = (def, value) => Math.min(100, Math.max(0, ((value - def.min) / (def.max - def.min)) * 100));

function rangeText(key) {
  const { normal } = PIDS[key];
  return normal ? `Usually ${number(key, normal[0])} to ${format(key, normal[1])} when warm and running.` : '';
}

function details(car, key) {
  const def = PIDS[key];
  const chart = h('div');
  const draw = () => {
    if (chart.matches(':hover, :active')) return; // don't redraw under a finger
    chart.replaceChildren(lineChart(key, car.readings.get(key) || []));
  };
  draw();
  const timer = setInterval(draw, 2000);
  dialog(def.name, h('p', {}, `${def.about} ${rangeText(key)}`), chart, h('p', { class: 'hint' }, 'Showing up to the last five minutes.'))
    .addEventListener('close', () => clearInterval(timer));
}

function tile(car, key) {
  const def = PIDS[key];
  const value = h('span', { class: 'tile-value' }, '–');
  const flag = h('span', { class: 'tile-flag' });
  const needle = h('i', { class: 'needle' });
  const band = def.normal && h('i', { class: 'band' });
  if (band) {
    const from = position(def, def.normal[0]);
    band.style.left = `${from}%`;
    band.style.width = `${position(def, def.normal[1]) - from}%`;
  }
  const el = h('button', { class: 'tile', type: 'button', onclick: () => details(car, key) },
    h('span', { class: 'tile-name' }, def.name),
    h('span', { class: 'tile-reading' }, value, h('span', { class: 'tile-unit' }, unitFor(key))),
    h('span', { class: 'tape', 'aria-hidden': 'true' }, band, needle),
    flag);

  const update = () => {
    const now = car.latest(key);
    el.classList.toggle('stale', now === null);
    value.textContent = now === null ? '–' : number(key, now);
    if (now === null) {
      flag.textContent = '';
      el.classList.remove('out');
      return;
    }
    needle.style.left = `${position(def, now)}%`;
    const low = def.normal && now < def.normal[0];
    const high = def.normal && now > def.normal[1];
    // Cold fluids are expected after start-up, so say so rather than warn.
    const warming = low && def.unit === 'temp';
    flag.textContent = warming ? 'Warming up' : (low && 'Low') || (high && 'High') || '';
    el.classList.toggle('out', Boolean((low && !warming) || high));
  };
  update();
  return { el, update };
}

export function liveView(car) {
  const root = h('div');
  let tiles = [];

  const chooser = () => {
    const options = car.keys.map((key) => h('label', { class: 'option' },
      h('input', { type: 'checkbox', value: key, checked: settings.gauges.includes(key) }), PIDS[key].name));
    const box = dialog('Choose gauges', h('p', { class: 'hint' }, 'These are the readings your car offers.'), h('div', { class: 'options' }, options));
    box.addEventListener('close', () => {
      const picked = [...box.querySelectorAll('input:checked')].map((i) => pidKey(i.value));
      const kept = settings.gauges.filter((k) => picked.includes(k) || !car.keys.includes(k));
      save({ gauges: [...kept, ...picked.filter((k) => !kept.includes(k))] });
      render();
    });
  };

  const render = () => {
    tiles = [];
    if (car.state !== 'connected') {
      root.replaceChildren(h('section', { class: 'empty' }, h('h1', {}, 'Live gauges'),
        h('p', {}, 'Connect to your car on the Check tab to see its readings here.')));
      return;
    }
    tiles = settings.gauges.filter((k) => car.keys.includes(k)).map((k) => tile(car, k));
    root.replaceChildren(
      h('div', { class: 'view-head' }, h('h1', {}, 'Live gauges'), h('button', { class: 'button quiet', type: 'button', onclick: chooser }, 'Choose gauges')),
      car.awake ? '' : h('p', { class: 'alert', role: 'status' }, 'The car has gone quiet. Turn the ignition on and the readings will return.'),
      tiles.length
        ? h('div', { class: 'tiles' }, tiles.map((t) => t.el))
        : h('p', {}, 'No gauges selected. Use “Choose gauges” to add some.'));
  };

  car.addEventListener('status', render);
  car.addEventListener('reading', () => { if (!root.closest('[hidden]')) tiles.forEach((t) => t.update()); });
  render();
  return { root, render };
}
