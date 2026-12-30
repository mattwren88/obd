// Connecting without being asked: when the phone joins the car's stereo, or
// when the app opens. Android wakes the app; see CarReceiver.java.
import { native, onNative, pairedDevices, recall } from '../native.js';
import { dialog, h } from './dom.js';
import { save, settings } from './settings.js';

const TRY_FOR = 5 * 60 * 1000;
const PAUSE = 15000;
const BLUETOOTH = ['off', 'denied', 'missing']; // trying again won't help, and would ask again

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// settings.auto: { address, name } for a stereo, false when turned off.
// Anything else connects whenever the app opens, which the stereo mode does too.
const isOff = () => settings.auto === false;
const stereo = () => (settings.auto && settings.auto.address ? settings.auto : null);

export function setUpAuto(car) {
  let trying = false;
  let stopped = false;
  let panel = null;

  // The adapter may still be waking up with the car, so keep at it for a while.
  async function keepTrying({ delay = 0, tries = Infinity } = {}) {
    if (trying) return;
    trying = true;
    stopped = false;
    native.autoHold();
    await wait(delay);
    const end = Date.now() + TRY_FOR;
    for (let n = 1; !stopped && car.state === 'idle' && Date.now() < end; n += 1) {
      await car.connect('known');
      if (car.state !== 'idle' || !recall() || n >= tries || BLUETOOTH.includes(car.problem)) break;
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
    native.setAuto(stereo() ? auto.address : '');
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
      h('p', {}, 'Pick your car’s stereo. When your phone joins it, Dashlight connects by itself and records the trip, even if the app is closed. It also connects when you open it.'),
      h('div', {}, devices.map((d) => option(d.name, { address: d.address, name: d.name })),
        option('None of these: connect when I open Dashlight', { address: '', name: '' })));
  }

  function lastJoined() {
    const seen = JSON.parse(native.autoStatus());
    if (!seen) return 'It hasn’t joined since you picked it.';
    const when = new Date(seen.t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
    return seen.started ? `Last joined ${when}.` : `Last joined ${when}, but Android didn’t let Dashlight start.`;
  }

  function draw() {
    if (!panel) return;
    const car = stereo();
    let text = 'Connects when you open Dashlight. Pick your car’s stereo to connect with the app closed.';
    if (isOff()) text = 'Off. You tap Connect each time.';
    else if (car) text = `Connects when you open Dashlight, or when your phone joins ${car.name}. ${lastJoined()}`;
    const button = (label, onclick) => h('button', { class: 'button', type: 'button', onclick }, label);
    panel.replaceChildren(h('h3', {}, 'Connect automatically'),
      h('p', { class: 'hint', role: 'status' }, recall() ? text : 'Connect to your adapter once first, so Dashlight knows which one is yours.'),
      ...(recall() ? [h('div', { class: 'actions' },
        button((isOff() && 'Turn on') || (car ? 'Change' : 'Pick stereo'), choose),
        !isOff() && button('Turn off', () => set(false)))] : []));
  }

  if (native) {
    native.setAuto(stereo() ? settings.auto.address : '');
    onNative('auto', () => keepTrying());
    onNative('stop', stop);
    onNative('opened', () => {
      if (!isOff() && recall() && car.state === 'idle') keepTrying({ tries: 2 });
    });
    // Cheap adapters drop out now and then. Don't lose the rest of the trip.
    car.addEventListener('dropped', () => { if (stereo()) keepTrying({ delay: 3000 }); });
  }

  return {
    stop,
    // For the connection log: did Android tell us about the stereo?
    report: () => (native ? `Automatic: ${(isOff() && 'off') || (stereo() ? 'stereo' : 'on open')}, last joined ${native.autoStatus()}` : ''),
    section() {
      if (!native) return null;
      panel = h('section', { class: 'setting' });
      draw();
      return panel;
    },
  };
}
