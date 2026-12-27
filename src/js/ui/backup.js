import { exportBackup, fingerprint, parseBackup, restoreBackup } from '../backup.js';
import { native, onNative } from '../native.js';
import { dialog, h } from './dom.js';
import { save, settings } from './settings.js';
import { day, time } from './units.js';

const DELAY = 5000;

// settings.backup: { place, t, hash, failed, dirty }, or null when off
export function setUpBackup(car, onRestored) {
  let timer = null;
  let sent = null;
  let panel = null;
  const update = (changes) => {
    save({ backup: settings.backup && { ...settings.backup, ...changes } });
    draw();
  };

  async function run() {
    clearTimeout(timer);
    timer = null;
    if (!settings.backup || car.demo) return; // demo data never goes in a backup
    try {
      const text = await exportBackup(settings);
      const hash = fingerprint(text);
      if (hash === settings.backup.hash && !settings.backup.failed) {
        update({ dirty: false });
        return;
      }
      sent = hash;
      native.writeBackup(text);
    } catch {
      update({ failed: true });
    }
  }

  // Marked first, so a backup cut short by closing the app happens next launch.
  function soon() {
    if (!native || !settings.backup || car.demo) return;
    if (!settings.backup.dirty) update({ dirty: true });
    clearTimeout(timer);
    timer = setTimeout(run, DELAY);
  }

  const message = (title, text) => dialog(title, h('p', {}, text));

  const explain = () => {
    if (car.demo) {
      message('Leave the demo first', 'Disconnect from the demo car, then set up backup for your real history.');
      return;
    }
    const box = dialog('Back up to Google Drive',
      h('p', {}, 'Android’s file picker opens next. Open its menu, choose Google Drive, pick a folder and tap Save.'),
      h('p', {}, 'After that, Dashlight updates that file by itself after each trip, scan or change. The Google Drive app does the uploading.'),
      h('p', { class: 'hint' }, 'No Drive in the menu? Install the Google Drive app and sign in first. The file includes your car’s VIN.'),
      h('div', { class: 'actions' }, h('button', { class: 'button primary', type: 'button', onclick: () => { box.close(); native.chooseBackup('Dashlight backup.json'); } }, 'Choose a folder')));
  };

  function draw() {
    if (!panel) return;
    const { backup } = settings;
    const state = backup && ((backup.failed && `Couldn’t reach ${backup.place}. It will try again after your next trip or scan.`)
      || (backup.t ? `Saved to ${backup.place} ${day(backup.t)}, ${time(backup.t)}` : `Saving to ${backup.place}…`));
    const button = (label, onclick) => h('button', { class: 'button', type: 'button', onclick }, label);
    panel.replaceChildren(h('h3', {}, 'Backup'),
      h('p', { class: 'hint', role: 'status' }, state || 'Your history is only on this phone.'),
      h('div', { class: 'actions' },
        ...(backup
          ? [button('Back up now', () => { update({ hash: null }); run(); }), button('Change folder', explain),
            button('Turn off', () => { native.stopBackup(); save({ backup: null }); draw(); })]
          : [button('Back up to Google Drive', explain)]),
        button('Restore', () => native.openBackup())));
  }

  onNative('backupPlace', ({ place, error }) => {
    if (error) {
      message('That folder won’t work', 'Android wouldn’t let Dashlight keep access to it. Choose a different folder.');
      return;
    }
    save({ backup: { place, t: null, hash: null, failed: false, dirty: true } });
    draw();
    run();
  });
  onNative('backupDone', ({ ok }) => {
    if (ok) update({ t: Date.now(), hash: sent, failed: false, dirty: false });
    else update({ failed: true });
  });
  onNative('backupRead', async ({ text }) => {
    const data = text && parseBackup(text);
    if (!data) {
      message('Couldn’t restore', 'That isn’t a complete Dashlight backup. Nothing was changed.');
      return;
    }
    if (car.state !== 'idle') {
      message('Disconnect first', 'Disconnect from the car, then restore. Nothing was changed.');
      return;
    }
    try {
      const added = await restoreBackup(data);
      const { units, theme, look, gauges, car: lastCar } = data.settings || {};
      if (!settings.car && lastCar) save({ units: units || settings.units, theme: theme || settings.theme, look: look || settings.look, gauges: gauges || settings.gauges, car: lastCar });
      onRestored();
      message('Backup restored', `Trips added: ${added.trips}. Scans: ${added.scans}. Repairs and reminders: ${added.other}. Anything already on this phone was kept.`);
      if (!settings.backup) native.adoptBackup(); // carry on using the same file
    } catch {
      message('Couldn’t restore', 'This phone may be out of space. Some items may have been added; it’s safe to try again.');
    }
  });

  if (native && settings.backup && (settings.backup.dirty || settings.backup.failed)) soon();

  return {
    soon,
    resume: () => { if (settings.backup && settings.backup.dirty) soon(); },
    section() {
      if (!native) return null;
      panel = h('section', { class: 'setting' });
      draw();
      return panel;
    },
  };
}
