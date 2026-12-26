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
    const timer = setTimeout(() => reject(new Error('page did not respond')), 15000);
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

  adb('root');
  await wait(3000);
  shell(`am start-foreground-service -n ${APP}/.KeepAliveService`);
  await until('the background service', () => /isForeground=true/.test(shell(`dumpsys activity services ${APP}`)), 15000);
  assert.ok(!/FATAL EXCEPTION/.test(shell('logcat -d -s AndroidRuntime:E')), 'the app crashed');
  note('All checks passed');
}

main().then(() => process.exit(0), (err) => {
  try { shot('failure'); } catch { /* emulator gone */ }
  console.log(`::error::${String(err.stack).replace(/\n/g, '%0A')}`);
  try { console.log(shell(`logcat -d -t 300`)); } catch { /* emulator gone */ }
  process.exit(1);
});
