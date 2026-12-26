import { Car } from './car.js';
import { native, onNative } from './native.js';
import * as store from './store.js';
import { checkView, pickDevice } from './ui/check.js';
import { dialog, h, icon } from './ui/dom.js';
import { carPicture, editCar } from './ui/garage.js';
import { historyView } from './ui/history.js';
import { liveView } from './ui/live.js';
import { applyTheme, save, setPaint, settings } from './ui/settings.js';

applyTheme();
store.useStore(false).catch(() => {});

const car = new Car(pickDevice);
const views = { check: checkView(car), live: liveView(car), history: historyView(car) };
const labels = { check: 'Check', live: 'Live', history: 'History' };
const panels = {};
const tabs = {};

function select(name) {
  Object.keys(views).forEach((key) => {
    panels[key].hidden = key !== name;
    if (key === name) tabs[key].setAttribute('aria-current', 'page');
    else tabs[key].removeAttribute('aria-current');
  });
  views[name].render();
  window.scrollTo(0, 0);
}

const main = document.querySelector('main');
const nav = document.querySelector('nav');
Object.entries(views).forEach(([key, view]) => {
  panels[key] = h('div', { class: 'panel' }, view.root);
  tabs[key] = h('button', { type: 'button', onclick: () => select(key) }, icon(key), labels[key]);
  main.append(panels[key]);
  nav.append(tabs[key]);
});

function choice(legend, name, options) {
  return h('fieldset', {}, h('legend', {}, legend), h('div', { class: 'segments' }, options.map(([value, label]) => h('label', {},
    h('input', {
      type: 'radio',
      name,
      value,
      checked: settings[name] === value,
      onchange: () => { save({ [name]: value }); Object.values(views).forEach((v) => v.render()); },
    }), h('span', {}, label)))));
}

document.querySelector('#settings').append(icon('settings'));
document.querySelector('#settings').addEventListener('click', () => {
  const box = dialog('Settings',
    choice('Units', 'units', [['us', 'mph, °F'], ['metric', 'km/h, °C']]),
    choice('Appearance', 'theme', [['auto', 'Match phone'], ['light', 'Day'], ['dark', 'Night']]),
    car.state === 'connected' && h('button', { class: 'button', type: 'button', onclick: () => { box.close(); car.disconnect(); } }, 'Disconnect'),
    h('p', { class: 'hint' }, 'Everything stays on this phone. No account, no ads, no tracking.'));
});

// The header wears the car's name and paint. When idle it shows the last real car.
const brand = document.querySelector('.brand');
const brandName = h('span', {}, 'Dashlight');
brand.append(carPicture(), brandName);
brand.addEventListener('click', () => { if (car.state === 'connected') editCar(car); });
let lastCar = null;
if (settings.car) {
  store.get('cars', settings.car).then((profile) => {
    lastCar = profile;
    if (car.state === 'idle') showCar();
  }).catch(() => {});
}
function showCar() {
  const connected = car.state === 'connected';
  if (connected && !car.demo) {
    lastCar = car.profile;
    if (settings.car !== car.id) save({ car: car.id });
  }
  const profile = connected ? car.profile : lastCar;
  brand.disabled = !connected;
  brand.setAttribute('aria-label', connected ? 'Your car: edit name and paint' : 'Dashlight');
  brandName.textContent = (profile && profile.name) || (connected ? 'Name this car' : 'Dashlight');
  setPaint(profile ? profile.paint : null);
}

const status = document.querySelector('#status');
function showStatus() {
  const text = { idle: 'Not connected', connecting: 'Connecting', connected: car.awake ? 'Connected' : 'Car is asleep' }[car.state];
  status.textContent = car.storageError ? 'Can’t save history' : (car.demo && car.state === 'connected' ? 'Demo car' : text);
  status.dataset.state = car.state === 'connected' && !car.awake ? 'asleep' : car.state;
}

// Keep the screen on while connected. Android drops the lock whenever the app is hidden.
let lock = null;
async function keepAwake() {
  if (native) {
    native.setActive(car.state === 'connected');
    return;
  }
  const wanted = car.state === 'connected' && document.visibilityState === 'visible';
  try {
    if (wanted && (!lock || lock.released)) lock = await navigator.wakeLock.request('screen');
    else if (!wanted && lock) await lock.release();
  } catch {
    // battery saver can refuse; nothing depends on it
  }
}

car.addEventListener('status', () => { showStatus(); showCar(); keepAwake(); });
document.addEventListener('visibilitychange', keepAwake);
showStatus();
showCar();
select('check');

if (native) {
  const setInsets = ({ top, bottom }) => {
    document.documentElement.style.setProperty('--safe-top', `${top}px`);
    document.documentElement.style.setProperty('--safe-bottom', `${bottom}px`);
  };
  onNative('insets', setInsets);
  setInsets(JSON.parse(native.insets()));
  // Android's back button: close a dialog, then a detail page, then return to Check.
  window.onNativeBack = () => {
    const box = document.querySelector('dialog[open]');
    if (box) box.close();
    else if (panels.history.hidden || !views.history.goBack()) {
      if (!panels.check.hidden) return false;
      select('check');
    }
    return true;
  };
}

if (!native && 'serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(window.location.hostname)) {
  navigator.serviceWorker.register('sw.js');
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
