import { PIDS } from '../obd/pids.js';

// 'Low', 'High' or '' for a reading. Cold fluids after start-up aren't a fault.
export function outOfRange(key, value) {
  const { normal, unit } = PIDS[key];
  if (!normal || value === null) return '';
  if (value > normal[1]) return 'High';
  return value < normal[0] && unit !== 'temp' ? 'Low' : '';
}

export const isWarming = (key, value) => {
  const { normal, unit } = PIDS[key];
  return Boolean(normal) && unit === 'temp' && value !== null && value < normal[0];
};
