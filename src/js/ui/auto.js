// Connecting without being asked: when the phone joins the car's stereo, or
// when the app opens. Android wakes the app; see CarReceiver.java.
import { native, onNative, pairedDevices, recall } from '../native.js';
import { dialog, h } from './dom.js';
import { save, settings } from './settings.js';

const TRY_FOR = 5 * 60 * 1000;
const PAUSE = 15000;

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// settings.auto: null when off, { address, name } for a stereo, or
// { address: '' } to connect whenever the app opens
export function setUpAuto(car) {
  let trying = false;
  let stopped = false;
  let panel = null;

  // The adapter may still be waking up with the car, so keep at it for a while.
  async function keepTrying(delay = 0) {
    if (trying) return;
    trying = true;
    stopped = false;
    native.autoHold();
    await wait(delay);
    const end = Date.now() + TRY_FOR;
    while (!stopped && car.state === 'idle' && Date.now() < end) {
      await car.connect('known');
      if (car.state !== 'idle' || !recall()) break;
      await wait(PAUSE);
    }
    trying = false;
    native.autoDone();
  }

  function stop() {
    stopped = true;
    car.disconnect();
  }

  function set(auto) {
    save({ auto });
    native.setAuto(auto ? auto.address : '');
    draw();
  }

  async function choose() {
    let devices;
    try {
      devices = (await pairedDevices()).filter((d) => d.address !== recall());
    } catch (err) {
      dialog('Can’t list Bluetooth devices', h('p', {}, err.message));
      return;
    }
    const option = (label, auto) => h('button', { class: 'row choice', type: 'button', onclick: () => { box.close(); set(auto); } }, h('span', { class: 'row-text' }, label));
    const box = dialog('What does your phone connect to in the car?',
      h('p', {}, 'Pick your car’s stereo. When your phone joins it, Dashlight connects by itself and records the trip, even if the app is closed.'),
      h('div', {}, devices.map((d) => option(d.name, { address: d.address, name: d.name })),
        option('None of these: connect when I open Dashlight', { address: '', name: '' })));
  }

  function draw() {
    if (!panel) return;
    const { auto } = settings;
    const text = auto
      ? (auto.address && `Connects when your phone joins ${auto.name}, even with the app closed.`) || 'Connects whenever you open Dashlight.'
      : 'Off. You tap Connect each time.';
    const button = (label, onclick) => h('button', { class: 'button', type: 'button', onclick }, label);
    panel.replaceChildren(h('h3', {}, 'Connect automatically'),
      h('p', { class: 'hint', role: 'status' }, recall() ? text : 'Connect to your adapter once first, so Dashlight knows which one is yours.'),
      ...(recall() ? [h('div', { class: 'actions' },
        button(auto ? 'Change' : 'Turn on', choose),
        auto && button('Turn off', () => set(null)))] : []));
  }

  if (native) {
    native.setAuto(settings.auto ? settings.auto.address : '');
    onNative('auto', () => keepTrying());
    onNative('stop', stop);
    onNative('opened', () => {
      if (settings.auto && !settings.auto.address && recall() && car.state === 'idle' && !trying) car.connect('known');
    });
    // Cheap adapters drop out now and then. Don't lose the rest of the trip.
    car.addEventListener('dropped', () => { if (settings.auto && settings.auto.address) keepTrying(3000); });
  }

  return {
    stop,
    section() {
      if (!native) return null;
      panel = h('section', { class: 'setting' });
      draw();
      return panel;
    },
  };
}
