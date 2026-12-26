import { PIDS } from '../obd/pids.js';
import { settings } from './settings.js';

const US = {
  temp: [(c) => c * 1.8 + 32, '°F'],
  speed: [(k) => k * 0.621371, 'mph'],
  pressure: [(k) => k * 0.145038, 'psi'],
};
const METRIC = { temp: [(c) => c, '°C'], speed: [(k) => k, 'km/h'], pressure: [(k) => k, 'kPa'] };

export function toDisplay(key, value) {
  const { unit } = PIDS[key];
  const rule = (settings.units === 'us' ? US : METRIC)[unit];
  return rule ? rule[0](value) : value;
}

export function unitFor(key) {
  const { unit } = PIDS[key];
  const rule = (settings.units === 'us' ? US : METRIC)[unit];
  return rule ? rule[1] : unit;
}

export function number(key, value) {
  const def = PIDS[key];
  const shown = toDisplay(key, value);
  const rounded = key === 0x0c ? Math.round(shown / 10) * 10 : shown;
  const text = rounded.toLocaleString(undefined, { minimumFractionDigits: def.digits || 0, maximumFractionDigits: def.digits || 0 })
    .replace(/^-(0(?:[.,]0+)?)$/, '$1');
  return def.signed && rounded > 0 && /[1-9]/.test(text) ? `+${text}` : text;
}

export function format(key, value) {
  const unit = unitFor(key);
  return `${number(key, value)}${/^[%°]/.test(unit) ? '' : ' '}${unit}`;
}

export function distance(km) {
  const value = settings.units === 'us' ? km * 0.621371 : km;
  return `${value.toFixed(1)} ${settings.units === 'us' ? 'mi' : 'km'}`;
}

export function duration(ms) {
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return `${Math.round(ms / 1000)} sec`;
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} hr ${minutes % 60} min`;
}

export const day = (t) => new Date(t).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
export const time = (t) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
