// Drives the installed app on an emulator through its debugging port.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const APP = 'com.mattwren.dashlight';
const adb = (...args) => execFileSync('adb', args, { maxBuffer: 1e8 });
const shell = (cmd) => adb('shell', cmd).toString();
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const note = (text) => console.log(`::notice::${text}`);

async function until(what, fn, ms = 60000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try {
      last = await fn();
      if (last) return last;
    } catch (err) {
      last = err;
    }
    await wait(500);
  }
  throw new Error(`Timed out waiting for ${what}. Last: ${last && (last.message || JSON.stringify(last))}`);
}

async function attach() {
  const socket = await until('the page', () => shell('cat /proc/net/unix').match(/webview_devtools_remote_\d+/));
  adb('forward', 'tcp:9333', `localabstract:${socket[0]}`);
  const [page] = await until('a debug target', async () => {
    const list = await (await fetch('http://127.0.0.1:9333/json')).json();
    return list.length && list;
  });
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  return (expression) => new Promise((resolve, reject) => {
    id += 1;
    const mine = id;
    const timer = setTimeout(() => reject(new Error(`page did not respond to ${expression.slice(0, 80)}`)), 15000);
    ws.addEventListener('message', function on(e) {
      const message = JSON.parse(e.data);
      if (message.id !== mine) return;
      clearTimeout(timer);
      ws.removeEventListener('message', on);
      const { result, exceptionDetails } = message.result;
      if (exceptionDetails) reject(new Error(exceptionDetails.exception.description));
      else resolve(result.value);
    });
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } }));
  });
}

fs.mkdirSync('screenshots', { recursive: true });
const shot = (name) => fs.writeFileSync(`screenshots/${name}.png`, adb('exec-out', 'screencap', '-p'));
const click = (text) => `[...document.querySelectorAll('button')].find((b) => b.offsetParent && b.textContent.trim() === ${JSON.stringify(text)}).click()`;
const sampleCount = `new Promise((ok) => { const r = indexedDB.open('obd-demo'); r.onsuccess = () => {
  const q = r.result.transaction('samples').objectStore('samples').count(); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; })`;

async function main() {
  adb('install', '-r', 'android/app/build/outputs/apk/debug/app-debug.apk');
  shell(`am start -W -n ${APP}/.MainActivity`);
  const page = await attach();

  const start = await until('the welcome screen', () => page(`document.querySelector('.welcome') && ({
    title: document.querySelector('h1').textContent, theme: document.documentElement.dataset.theme,
    insets: document.documentElement.style.cssText, chrome: navigator.userAgent.match(/Chrome.\\d+/)[0], bridge: !!window.DashlightNative })`));
  assert.ok(start.bridge);
  note(`Started: ${JSON.stringify(start)}`);
  await wait(1000);
  shot('1-welcome');

  // The demo car replies on 25 ms timers, which Android slows down when hidden.
  // A real adapter's replies are pushed in, so deliver the demo's the same way.
  await page(`(() => { const slow = window.setTimeout; window.setTimeout = (fn, ms, ...rest) => {
    if (ms !== 25) return slow(fn, ms, ...rest);
    const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); fn(); }; port2.postMessage(0); return 0; }; })()`);
  await page(click('Try a demo car'));
  const codes = await until('demo codes', () => page(`(() => { const c = [...document.querySelectorAll('.code-id')].map((e) => e.textContent); return c.length && c; })()`));
  assert.deepEqual(codes, ['P0171', 'P0302', 'P0442']);
  shot('2-codes');
  await page(click('Live'));
  await wait(12000);
  shot('3-live');
  assert.equal(await page(`document.querySelector('.brand').textContent`), 'Accord');
  await page(click('Drive mode'));
  await wait(1500);
  shot('3-drive');
  shell('input keyevent BACK');
  await until('Back to close drive mode', () => page(`!document.querySelector('dialog')`));
  const before = await until('trip samples', () => page(sampleCount));

  // Recording must carry on with the app hidden and the screen off.
  shell('input keyevent HOME');
  shell('input keyevent SLEEP');
  await wait(45000);
  const after = await page(sampleCount);
  note(`Samples: ${before} before hiding, ${after} after 45 s with the screen off`);
  assert.ok(after >= before + 30, 'recording stalled in the background');
  shell('input keyevent WAKEUP');
  shell('wm dismiss-keyguard');
  shell(`am start -W -n ${APP}/.MainActivity`);

  // Android's back button returns to Check, then leaves without closing the app.
  shell('input keyevent BACK');
  await until('Back to reach Check', () => page(`!!document.querySelector('.verdict') && !!document.querySelector('.verdict').offsetParent`));
  shell('input keyevent BACK');
  await wait(1500);
  assert.equal(await page(`document.querySelector('#status').textContent`), 'Demo car');
  shell(`am start -W -n ${APP}/.MainActivity`);

  // Turning the phone must not drop the connection. Night mode follows the phone.
  shell('settings put system accelerometer_rotation 0; settings put system user_rotation 1');
  shell('cmd uimode night yes');
  await until('landscape', () => page('innerWidth > innerHeight'));
  await until('night mode', () => page(`document.documentElement.dataset.theme === 'dark'`));
  assert.equal(await page(`document.querySelector('#status').textContent`), 'Demo car');
  await page(click('Live'));
  await wait(1500);
  shot('4-landscape-night');
  shell('settings put system user_rotation 0');

  // Real connection flow, as far as an emulator goes: permission, then paired devices.
  await page(`document.querySelector('#settings').click()`);
  await page(click('Disconnect'));
  shell(`pm grant ${APP} android.permission.BLUETOOTH_CONNECT`);
  shell('svc bluetooth enable');
  await wait(4000);
  await page(click('Check'));
  await page(click('Connect to my car'));
  const reply = await until('an adapter list or a clear message', () => page(`(document.querySelector('dialog[open]') || document.querySelector('.alert') || {}).textContent`), 30000);
  note(`Connect without an adapter: ${reply}`);
  shot('5-connect');

  // Backup through Android's own file picker, into Downloads.
  await page(`window.seen = []; for (const t of ['backupPlace', 'backupDone', 'backupRead']) {
    const real = window.onNative; window.onNative = (type, d) => { if (type === t) seen.push([type, d]); real(type, d); }; }`);
  const seen = (type) => page(`(seen.filter((s) => s[0] === ${JSON.stringify(type)}).pop() || [])[1]`);
  const tap = (pattern) => until(`a ${pattern} button`, () => {
    shell('uiautomator dump /sdcard/ui.xml');
    const node = shell('cat /sdcard/ui.xml').split('<node ').find((n) => pattern.test(n) && /enabled="true"/.test(n));
    if (!node) return false;
    const [x1, y1, x2, y2] = node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).slice(1).map(Number);
    shell(`input tap ${(x1 + x2) / 2} ${(y1 + y2) / 2}`);
    return true;
  }, 60000);
  await page(`DashlightNative.chooseBackup('smoke.json')`);
  await wait(4000);
  shot('6-picker');
  await tap(/text="save"/i);
  const place = await until('a backup place', () => seen('backupPlace'));
  assert.ok(place.place, JSON.stringify(place));
  assert.deepEqual(await until('the automatic first backup', () => seen('backupDone')), { ok: true });
  const file = shell('find /sdcard/ -name "smoke*" 2>/dev/null').trim();
  assert.match(shell(`cat "${file}"`), /"end":"dashlight"}$/);
  // A shorter backup must fully replace a longer one, also after a restart.
  await page(`DashlightNative.writeBackup('x'.repeat(5000))`);
  await until('a long file', () => shell(`cat "${file}"`).length === 5000);
  await page(`DashlightNative.writeBackup('short')`);
  await until('a short file', () => shell(`cat "${file}"`) === 'short');
  note(`Backup saved through the file picker to ${place.place}: ${file}`);

  // A reminder must arrive with the app gone.
  shell(`pm grant ${APP} android.permission.POST_NOTIFICATIONS`);
  await page(`DashlightNative.setReminders(JSON.stringify([
    { key: 'now', title: 'Smoke now', at: Date.now() - 1000 }, { key: 'later', title: 'Smoke later', at: Date.now() + 30000 }]))`);
  const posted = (title) => shell('dumpsys notification --noredact').includes(title);
  await until('a due reminder', () => posted('Smoke now'), 10000);
  assert.ok(!posted('Smoke later'), 'reminder came early');
  shell('input keyevent HOME');
  await wait(2000);
  await until('the app to be gone', () => { // Android refuses until the app counts as idle
    shell(`am kill ${APP}`);
    return !shell(`pidof ${APP} || true`).trim();
  }, 15000);
  await until('a reminder with the app closed', () => posted('Smoke later'), 120000);
  note('A reminder arrived with the app closed');

  // The chosen file still works in a new process.
  shell(`am start -W -n ${APP}/.MainActivity`);
  const again = await attach();
  await until('the app to restart', () => again(`!!document.querySelector('.welcome')`));
  await again(`DashlightNative.writeBackup('second run')`);
  await until('a backup after restarting', () => shell(`cat "${file}"`) === 'second run');
  note('Backup still works after restarting the app');

  adb('root');
  await wait(3000);
  shell(`am start-foreground-service -n ${APP}/.KeepAliveService`);
  await until('the background service', () => /isForeground=true/.test(shell(`dumpsys activity services ${APP}`)), 15000);

  // Automatic connection. The emulator has no stereo, so start where CarReceiver would.
  assert.match(shell(`dumpsys package ${APP}`), /ACL_CONNECTED/);
  const running = () => /isForeground=true/.test(shell(`dumpsys activity services ${APP}`));
  const onScreen = () => new RegExp(`ResumedActivity.*${APP}`).test(shell('dumpsys activity activities'));
  const service = (action) => shell(`am start-foreground-service -n ${APP}/.KeepAliveService -a ${action}`);
  const rooted = await attach(); // becoming root dropped the old link
  await rooted(`localStorage.setItem('obd-adapter', '11:22:33:44:55:66');
    localStorage.setItem('obd-settings', JSON.stringify({ auto: { address: 'AA:BB:CC:DD:EE:FF', name: 'Stereo' } }))`);
  await wait(3000); // storage reaches the disk
  shell('input keyevent HOME');
  shell(`am force-stop ${APP}`);
  service('auto');
  const hidden = await attach();
  await until('the page without a screen', () => hidden(`!!document.querySelector('.welcome')`));
  assert.ok(running() && !onScreen(), 'should run in the background only');
  await hidden(`window.marker = 1; [...document.querySelectorAll('button')].find((b) => b.textContent === 'Try a demo car').click()`);
  const first = await until('background samples', async () => await hidden(sampleCount) > 5 && hidden(sampleCount));
  await wait(20000);
  const later = await hidden(sampleCount);
  assert.ok(later >= first + 10 && running(), `recording stalled without a screen: ${first} to ${later}`);
  shell(`am start -W -n ${APP}/.MainActivity`);
  await until('the same page on screen', () => hidden(`window.marker === 1 && innerWidth > 0 && document.querySelector('#status').textContent === 'Demo car'`));
  await wait(1500);
  shot('7-opened-from-background');
  await hidden(click('Upkeep'));
  await wait(1000);
  await hidden(click('Done'));
  await hidden(`document.querySelector('#done-date').showPicker()`);
  await tap(/text="(cancel|clear)"/i); // Android's own date picker opened
  note(`Recorded with no screen (${first} to ${later} samples), then opened on the same page`);

  // Swiping the app away leaves an automatic connection alone. Disconnect ends it.
  await hidden(`document.querySelector('dialog[open]') && document.querySelector('dialog[open]').close()`);
  await hidden(`document.querySelector('#settings').click()`);
  await hidden(click('Disconnect'));
  await until('the service to stop', () => !running(), 40000);
  service('auto');
  await wait(2000);
  const pid = shell(`pidof ${APP}`).trim();
  shell('input keyevent APP_SWITCH');
  await wait(3000);
  shot('8-recents');
  const [width, height] = shell('wm size').match(/(\d+)x(\d+)/).slice(1).map(Number);
  shell(`input swipe ${width / 2} ${Math.round(height * 0.5)} ${width / 2} 50 200`);
  await wait(3000);
  assert.ok(!shell('dumpsys activity recents').includes(`cmp=${APP}/`), 'the app was not swiped away');
  assert.ok(running() && shell(`pidof ${APP}`).trim() === pid, 'swiping away ended the connection');
  service('stop');
  await until('Disconnect to stop the service', () => !running(), 60000);
  note('Survives being swiped away, and stops when told to');

  assert.ok(!/FATAL EXCEPTION/.test(shell('logcat -d -s AndroidRuntime:E')), 'the app crashed');
  note('All checks passed');
}

main().then(() => process.exit(0), (err) => {
  try { shot('failure'); } catch { /* emulator gone */ }
  console.log(`::error::${String(err.stack).replace(/\n/g, '%0A')}`);
  try { console.log(shell(`logcat -d -t 300`)); } catch { /* emulator gone */ }
  process.exit(1);
});
