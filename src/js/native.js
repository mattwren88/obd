// The bridge to the Android app (android/.../Engine.java). In a normal
// browser `native` is null and the app falls back to web features.
import { log } from './log.js';
import { ObdError } from './obd/elm327.js';

export const native = globalThis.DashlightNative || null;

const bus = new EventTarget();
globalThis.onNative = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));
export const onNative = (type, fn) => bus.addEventListener(type, (e) => fn(e.detail));

onNative('note', log);

const KEY = 'obd-adapter';
// Remembering the adapter is a convenience, so storage failing is fine.
function remember(address) {
  try {
    localStorage.setItem(KEY, address);
  } catch {
    // asks again next time
  }
}

export function recall() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

const PROBLEMS = {
  denied: 'Dashlight needs the Nearby devices permission to reach your adapter. You can allow it in Android’s app settings.',
  off: 'Bluetooth is off. Turn it on, then connect.',
  missing: 'This phone doesn’t have Bluetooth.',
};

export async function pairedDevices() {
  const result = await new Promise((resolve) => {
    bus.addEventListener('devices', (e) => resolve(e.detail), { once: true });
    native.findDevices();
  });
  if (PROBLEMS[result.state]) throw new ObdError(PROBLEMS[result.state], result.state);
  return result.devices.sort((a, b) => a.name.localeCompare(b.name));
}

let nextId = 1;

export class NativeTransport {
  constructor(address) {
    this.address = address;
    nextId += 1;
    this.id = nextId;
    this.onData = () => {};
    this.onClose = () => {};
    this.off = new AbortController();
  }

  static async remembered() {
    const address = recall();
    if (!address) return null;
    const known = (await pairedDevices()).some((d) => d.address === address);
    return known ? new NativeTransport(address) : null;
  }

  // pick(devices) shows the list and resolves to a device, or null if dismissed.
  static async choose(pick) {
    const device = await pick(await pairedDevices());
    if (!device) throw new DOMException('No adapter chosen', 'NotFoundError');
    return new NativeTransport(device.address);
  }

  open() {
    const { signal } = this.off;
    return new Promise((resolve, reject) => {
      let isOpen = false;
      bus.addEventListener('open', (e) => {
        if (e.detail !== this.id) return;
        isOpen = true;
        remember(this.address);
        resolve();
      }, { signal });
      bus.addEventListener('data', (e) => {
        if (e.detail[0] === this.id) this.onData(e.detail[1]);
      }, { signal });
      bus.addEventListener('closed', (e) => {
        if (e.detail !== this.id) return;
        this.off.abort();
        if (isOpen) this.onClose();
        else reject(new ObdError('Couldn’t reach the adapter. Check it’s plugged in, and that no other car app is using it.', 'OPEN'));
      }, { signal });
      native.connect(this.id, this.address);
    });
  }

  async write(text) {
    native.write(text);
  }

  async close() {
    this.off.abort();
    native.close();
  }
}
