import { PIDS } from '../obd/pids.js';
import { h, s } from './dom.js';
import { day, format, number, toDisplay, unitFor } from './units.js';

const W = 340;
const H = 150;
const PAD = { left: 44, right: 8, top: 8, bottom: 20 };

function niceTicks(lo, hi) {
  const span = hi - lo || 1;
  const rough = span / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((m) => m >= rough);
  const start = Math.floor(lo / step) * step;
  const ticks = [];
  for (let v = start; v < hi + step; v += step) ticks.push(Number(v.toFixed(6)));
  return ticks;
}

const clock = (ms) => {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

// One sensor against time. points: [{ t, value }] in metric.
// With `title`, each point is a whole trip: dots, and dates instead of a clock.
export function lineChart(key, points, title = null) {
  const when = (t) => (title ? day(t) : clock(t - t0));
  if (points.length < 2) return h('p', { class: 'hint' }, 'Not enough readings yet.');
  const t0 = points[0].t;
  const t1 = points[points.length - 1].t;
  const shown = points.map((p) => ({ t: p.t, y: toDisplay(key, p.value), value: p.value }));
  const ys = shown.map((p) => p.y);
  const lowest = Math.min(...ys);
  const highest = Math.max(...ys);
  const margin = highest - lowest < 1 ? 1 : 0;
  const ticks = niceTicks(lowest - margin, highest + margin);
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const x = (t) => PAD.left + ((t - t0) / (t1 - t0 || 1)) * (W - PAD.left - PAD.right);
  const y = (v) => H - PAD.bottom - ((v - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);

  let path = '';
  shown.forEach((p, i) => {
    const gap = i === 0 || (!title && p.t - shown[i - 1].t > 15000); // don't draw across missing data
    path += `${gap ? 'M' : 'L'}${x(p.t).toFixed(1)} ${y(p.y).toFixed(1)}`;
  });

  const text = (tx, ty, anchor, label) => s('text', { x: tx, y: ty, 'text-anchor': anchor }, label);
  const cursor = s('g', { class: 'cursor', visibility: 'hidden' },
    s('line', { y1: PAD.top, y2: H - PAD.bottom }), s('circle', { r: 5 }));
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': `${title || PIDS[key].name}, ${when(t0)} to ${when(t1)}` },
    ...ticks.map((v) => s('g', { class: 'grid' },
      s('line', { x1: PAD.left, x2: W - PAD.right, y1: y(v), y2: y(v) }),
      text(PAD.left - 6, y(v) + 4, 'end', v.toLocaleString()))),
    text(PAD.left, H - 4, 'start', when(t0)),
    text(W - PAD.right, H - 4, 'end', when(t1)),
    s('path', { d: path, class: 'trace' }),
    ...(title ? shown.map((p) => s('circle', { class: 'dot', cx: x(p.t), cy: y(p.y), r: 4 })) : []),
    cursor);

  const mean = points.reduce((sum, p) => sum + p.value, 0) / points.length;
  const values = points.map((p) => p.value);
  const summary = `Low ${number(key, Math.min(...values))}, average ${number(key, mean)}, high ${number(key, Math.max(...values))}`;
  const readout = h('span', { class: 'readout' }, summary);
  const move = (e) => {
    const box = svg.getBoundingClientRect();
    const at = t0 + ((((e.clientX - box.left) / box.width) * W - PAD.left) / (W - PAD.left - PAD.right)) * (t1 - t0);
    const near = shown.reduce((best, p) => (Math.abs(p.t - at) < Math.abs(best.t - at) ? p : best));
    cursor.setAttribute('visibility', 'visible');
    cursor.setAttribute('transform', `translate(${x(near.t)} 0)`);
    cursor.querySelector('circle').setAttribute('cy', y(near.y));
    readout.textContent = `${format(key, near.value)} ${title ? 'on' : 'at'} ${when(near.t)}`;
  };
  svg.addEventListener('pointerdown', move);
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerleave', () => {
    cursor.setAttribute('visibility', 'hidden');
    readout.textContent = summary;
  });

  return h('figure', { class: 'chart-block' },
    h('figcaption', {}, h('strong', {}, `${title || PIDS[key].name}, ${unitFor(key)}`), readout), svg);
}

// A bare trend line for gauge tiles: the last two minutes, scaled to the data
// but never tighter than a twentieth of the gauge, so noise stays flat.
export function sparkPath(key, series, width, height) {
  const end = series.length ? series[series.length - 1].t : 0;
  const recent = series.filter((p) => p.t >= end - 120000);
  if (recent.length < 2) return '';
  const window = Math.max(20000, end - recent[0].t); // fills the tile from early on
  const { min, max } = PIDS[key];
  const values = recent.map((p) => p.value);
  const mid = (Math.min(...values) + Math.max(...values)) / 2;
  const span = Math.max(Math.max(...values) - Math.min(...values), (max - min) / 20);
  return recent.map((p, i) => {
    const px = width - ((end - p.t) / window) * width;
    const py = height / 2 - ((p.value - mid) / span) * (height - 4);
    return `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`;
  }).join('');
}
