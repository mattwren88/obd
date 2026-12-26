import { native, onNative } from '../native.js';
import { DEFAULT_GAUGES, PIDS, pidKey } from '../obd/pids.js';

const KEY = 'obd-settings';
const region = (navigator.language || '').split('-')[1];
const defaults = {
  units: ['US', 'LR', 'MM'].includes(region) ? 'us' : 'metric',
  theme: 'auto',
  gauges: DEFAULT_GAUGES,
  backup: null,
  auto: null, // see ui/auto.js
};

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    const gauges = (saved.gauges || DEFAULT_GAUGES).map(pidKey).filter((k) => PIDS[k]);
    return { ...defaults, ...saved, gauges };
  } catch {
    return { ...defaults };
  }
}

export const settings = load();

// The paint colors that need light text and light status bar icons by day.
const DARK_PAINTS = ['gray', 'black', 'red', 'green', 'blue'];
let paint = null;

export function applyTheme() {
  let { theme } = settings;
  if (native) {
    if (theme === 'auto') theme = native.isNight() ? 'dark' : 'light';
    native.setNight(theme === 'dark', theme === 'dark' || DARK_PAINTS.includes(paint));
  }
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.paint = paint || 'none';
}

export function setPaint(next) {
  paint = next;
  applyTheme();
}

onNative('night', applyTheme);

export function save(changes) {
  Object.assign(settings, changes);
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // private browsing: settings last until the tab closes
  }
  applyTheme();
}
