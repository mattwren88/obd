// Entry point for the review build only (scripts/preview.js).
import 'fake-indexeddb/auto';
import { DemoTransport } from './obd/demo.js';
import { DEMO_VIN, seedHistory } from './data/demo-history.js';
import { useStore } from './store.js';
import { dialog, h } from './ui/dom.js';

const night = window.matchMedia('(prefers-color-scheme: dark)');
const emit = (type, detail) => setTimeout(() => window.onNative(type, detail), 60);
const onlyInApp = (text) => dialog('Preview', h('p', {}, text));
let car = null;
let backupText = null;

night.addEventListener('change', () => emit('night', night.matches));

window.DashlightNative = {
  isNight: () => night.matches,
  insets: () => '{"top":0,"bottom":0}',
  setNight() {},
  setActive() {},
  findDevices: () => emit('devices', {
    state: 'ok', devices: [{ address: '1', name: 'OBDII (simulated)' }, { address: '2', name: 'Car stereo (won’t connect)' }],
  }),
  connect(id, address) {
    if (address !== '1') {
      emit('closed', id);
      return;
    }
    car = new DemoTransport();
    car.onData = (text) => window.onNative('data', [id, text]);
    emit('open', id);
  },
  write: (text) => car && car.write(text),
  close: () => { car = null; },
  bluetoothSettings: () => onlyInApp('On your phone, this opens Android’s Bluetooth settings.'),
  setAuto() {},
  autoStatus: () => 'null',
  autoHold() {},
  autoDone() {},
  allowNotifications() {},
  setReminders() {},
  copy: (text) => navigator.clipboard.writeText(text).catch(() => {}),
  chooseBackup: () => emit('backupPlace', { place: 'Google Drive (simulated)' }),
  writeBackup: (text) => { backupText = text; emit('backupDone', { ok: true }); },
  openBackup: () => (backupText ? emit('backupRead', { text: backupText }) : onlyInApp('On your phone, this opens the file picker so you can choose a backup. Turn on backup first to try it here.')),
  adoptBackup() {},
  stopBackup() {},
  saveFile: (name) => onlyInApp(`On your phone, this saves ${name} wherever you choose.`),
};

// Fill the pretend phone's storage before the app opens it.
async function start() {
  await useStore(false);
  await seedHistory();
  const { save } = await import('./ui/settings.js'); // after the fake bridge exists
  save({ car: DEMO_VIN, backup: null, auto: null });
  await import('./main.js');
}
start();
