// The car's name, paint color and repair log.
import { dialog, h, s } from './dom.js';
import { day } from './units.js';

export const PAINTS = {
  white: 'White', silver: 'Silver', gray: 'Gray', black: 'Black', red: 'Red', orange: 'Orange', yellow: 'Yellow', green: 'Green', blue: 'Blue',
};

export function carPicture() {
  return s('svg', { viewBox: '0 0 64 28', class: 'car-picture', 'aria-hidden': 'true' },
    s('path', { class: 'paint', d: 'M3 20v-3c0-3 2-5 5-5.500l9-1.500 7-6c1.500-1.300 3-2 5-2h10c3 0 5 .8 7 2.600l6 5.400 6 1.200c3 .6 4 2.300 4 5v3.300c0 1.200-.8 2-2 2H5c-1.200 0-2-.6-2-1.500z' }),
    s('path', { class: 'glass', d: 'M21 10l5.500-4.600C27.500 4.500 28.500 4 30 4h2.500v6zM35 4h4c2.200 0 3.800.6 5.200 1.900L48.500 10H35z' }),
    s('circle', { class: 'tire', cx: 17, cy: 21, r: 5.500 }), s('circle', { class: 'tire', cx: 49, cy: 21, r: 5.500 }),
    s('circle', { class: 'hub', cx: 17, cy: 21, r: 2.200 }), s('circle', { class: 'hub', cx: 49, cy: 21, r: 2.200 }));
}

export function editCar(car) {
  const current = car.profile || {};
  const name = h('input', { id: 'car-name', type: 'text', maxlength: 24, autocomplete: 'off', value: current.name || '', placeholder: 'e.g. Goldie' });
  const swatches = Object.entries(PAINTS).map(([key, label]) => h('label', { class: 'swatch', 'data-paint': key },
    h('input', { type: 'radio', name: 'paint', value: key, checked: current.paint === key }), carPicture(), h('span', {}, label)));
  const form = h('form', {
    class: 'form',
    onsubmit: (e) => {
      e.preventDefault();
      const picked = form.querySelector('input[name=paint]:checked');
      car.saveProfile({ name: name.value.trim(), paint: picked ? picked.value : null });
      box.close();
    },
  },
  h('label', { for: 'car-name' }, 'Name'), name,
  h('fieldset', {}, h('legend', {}, 'Paint'), h('div', { class: 'swatches' }, swatches)),
  h('button', { class: 'button primary', type: 'submit' }, 'Save'));
  const box = dialog('Your car', form, car.vin && h('p', { class: 'hint' }, `VIN ${car.vin}`));
}

const isoDay = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function logRepair(car, code = '') {
  const today = isoDay(new Date());
  const text = h('input', { id: 'repair-text', type: 'text', required: true, maxlength: 80, autocomplete: 'off', placeholder: 'e.g. Replaced air flow sensor' });
  const date = h('input', { id: 'repair-date', type: 'date', required: true, max: today, value: today });
  const codeField = h('input', { id: 'repair-code', type: 'text', value: code, maxlength: 5, autocomplete: 'off', autocapitalize: 'characters', pattern: '[PBCUpbcu][0-3][0-9A-Fa-f]{3}', title: 'A code like P0171', placeholder: 'e.g. P0171' });
  const problem = h('p', { class: 'hint', role: 'alert' });
  const form = h('form', {
    class: 'form',
    onsubmit: async (e) => {
      e.preventDefault();
      const [y, m, d] = date.value.split('-').map(Number);
      const t = date.value === today ? Date.now() : new Date(y, m - 1, d, 12).getTime();
      try {
        await car.saveRepair({ t, text: text.value.trim(), code: codeField.value.toUpperCase() || null });
        box.close();
      } catch {
        problem.textContent = 'Couldn’t save the repair. This phone may be out of space.';
      }
    },
  },
  h('label', { for: 'repair-text' }, 'What was done'), text,
  h('label', { for: 'repair-date' }, 'When'), date,
  h('label', { for: 'repair-code' }, 'Code it should fix (optional)'), codeField,
  problem,
  h('button', { class: 'button primary', type: 'submit' }, 'Save repair'));
  const box = dialog('Log a repair', form, h('p', { class: 'hint' }, 'With a code, every later scan checks whether the repair held.'));
}

export function repairText(repair, status) {
  if (!repair.code) return '';
  if (status.state === 'returned') return `${repair.code} came back ${day(status.t)}`;
  if (status.state === 'holding') return `${repair.code} hasn’t come back`;
  return `Waiting for a scan without ${repair.code}`;
}
