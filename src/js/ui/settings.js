import { native, onNative } from '../native.js';
import { DEFAULT_GAUGES, PIDS, pidKey } from '../obd/pids.js';

const KEY = 'obd-settings';
const region = (navigator.language || '').split('-')[1];
const defaults = {
  units: ['US', 'LR', 'MM'].includes(region) ? 'us' : 'metric',
  theme: 'auto',
  gauges: DEFAULT_GAUGES,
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

export function applyTheme() {
  let { theme } = settings;
  if (native) {
    if (theme === 'auto') theme = native.isNight() ? 'dark' : 'light';
    native.setNight(theme === 'dark');
  }
  document.documentElement.dataset.theme = theme;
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
