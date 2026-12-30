import { Elm327, ObdError } from './obd/elm327.js';
import { PIDS, VOLTAGE } from './obd/pids.js';
import { DemoTransport } from './obd/demo.js';
import { seedHistory } from './data/demo-history.js';
import { SerialTransport } from './obd/serial.js';
import { log, resetLog } from './log.js';
import { native, NativeTransport } from './native.js';
import { addSample, emptyStats } from './trips.js';
import { firstSeen } from './scans.js';
import * as store from './store.js';

const FRESH = 10000;
const QUIET_LIMIT = 10 * 60 * 1000;
const HISTORY = 5 * 60 * 1000;
const FAST = [0x0c, 0x0d];

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// Owns the connection. Emits: status, reading, scan, history.
export class Car extends EventTarget {
  // pickDevice(devices) asks the user to choose a paired adapter (Android app only)
  constructor(pickDevice) {
    super();
    this.pickDevice = pickDevice;
    this.reset();
  }

  reset() {
    this.state = 'idle'; // idle | connecting | connected
    this.step = '';
    this.demo = false;
    this.elm = null;
    this.vin = null;
    this.keys = [];
    this.readings = new Map(); // key -> [{ t, value }]
    this.lastScan = null;
    this.scanning = false;
    this.awake = true;
    this.trip = null;
    this.profile = null; // { id, name, paint }
    this.scans = [];
    this.repairs = [];
  }

  get id() {
    return this.vin || 'unknown';
  }

  // Loads what's saved about this car. History still works if storage doesn't.
  async loadSaved() {
    try {
      const [profile, scans, repairs] = await Promise.all([
        store.get('cars', this.id), store.list('scans'), store.list('repairs')]);
      this.profile = profile || null;
      this.scans = scans.filter((s) => s.vin === this.vin);
      this.repairs = repairs.filter((r) => r.vin === this.vin);
    } catch {
      this.storageError = true;
    }
  }

  // Reminders can be set up before the first connection, when there's no VIN
  // yet. Hand them to the first car that connects.
  async adoptUnknown() {
    if (!this.vin) return;
    const [scans, reminders, profile, mine] = await Promise.all([
      store.list('scans'), store.list('reminders'), store.get('cars', 'unknown'), store.get('cars', this.id)]);
    if (scans.some((s) => s.vin === null)) return; // they belong to a car that doesn't share its VIN
    const waiting = reminders.filter((r) => r.car === 'unknown');
    await Promise.all(waiting.map((r) => store.put('reminders', { ...r, car: this.id })));
    if (!profile) return;
    if (!mine) await store.put('cars', { ...profile, id: this.id });
    await store.remove('cars', 'unknown');
  }

  async saveProfile(changes) {
    this.profile = { id: this.id, name: '', paint: null, ...this.profile, ...changes };
    await store.put('cars', this.profile).catch(() => { this.storageError = true; });
    this.emit('status');
    this.emit('saved');
  }

  async saveRepair(repair) {
    await store.put('repairs', { id: Date.now(), vin: this.vin, ...repair });
    await this.loadSaved();
    this.emit('scan');
    this.emit('history');
  }

  async deleteRepair(id) {
    await store.remove('repairs', id);
    await this.loadSaved();
    this.emit('scan');
  }

  async deleteScan(id) {
    await store.remove('scans', id);
    await this.loadSaved();
    this.emit('scan');
  }

  emit(type) {
    this.dispatchEvent(new Event(type));
  }

  setStep(step) {
    log(`Step: ${step}`);
    this.step = step;
    this.emit('status');
  }

  // kind: 'demo', 'choose' (always show the picker), 'auto' (reuse the last
  // adapter, or ask) or 'known' (the last adapter, never ask)
  async connect(kind) {
    if (this.state !== 'idle') return;
    this.error = null;
    this.problem = null;
    let transport;
    try {
      if (kind === 'demo') transport = new DemoTransport();
      else {
        const Transport = native ? NativeTransport : SerialTransport;
        transport = kind !== 'choose' && await Transport.remembered();
        if (!transport && kind === 'known') return;
        if (!transport) transport = await Transport.choose(this.pickDevice);
      }
    } catch (err) {
      this.problem = err.key;
      if (err instanceof ObdError) this.error = err.message;
      else if (err.name !== 'NotFoundError') this.error = 'Chrome couldn’t list your adapters. Check that Bluetooth is on and Chrome is allowed to use nearby devices.';
      this.emit('status');
      return;
    }

    if (this.state !== 'idle') return; // another connection got there first
    this.reset();
    resetLog();
    this.state = 'connecting';
    this.demo = kind === 'demo';
    this.transport = transport;
    this.setStep('Opening Bluetooth');
    try {
      await transport.open();
      if (this.transport !== transport) { // cancelled while opening
        await transport.close();
        return;
      }
      this.elm = new Elm327(transport);
      transport.onClose = () => this.disconnect('Lost the connection to the adapter.', this.state === 'connected');
      await this.elm.init((step) => this.setStep(step));
      this.setStep('Reading the VIN');
      this.vin = await this.elm.readVin();
      if (this.transport !== transport) return; // dropped while connecting
      this.keys = [...this.elm.supported].filter((pid) => PIDS[pid]);
      this.keys.push(VOLTAGE);
      store.useStore(this.demo).catch(() => {});
      if (this.demo) await seedHistory().catch(() => {});
      else await this.adoptUnknown().catch(() => {});
      await this.loadSaved();
      if (this.transport !== transport) return;
      this.state = 'connected';
      this.emit('status');
      this.emit('history');
      this.poll(transport);
      this.scan();
    } catch (err) {
      if (this.transport !== transport) return;
      await this.disconnect(err instanceof ObdError ? err.message : 'Something went wrong while connecting. Try again.');
    }
  }

  async disconnect(error = null, dropped = false) {
    if (this.state === 'idle') return;
    const { transport, demo } = this;
    log(`Disconnected: ${error || 'by you'}`);
    const saved = this.endTrip();
    this.reset();
    this.transport = null;
    this.error = error;
    this.emit('status');
    if (dropped && !demo) this.emit('dropped');
    await saved;
    if (demo) store.useStore(false);
    this.emit('history');
    await transport.close();
  }

  latest(key) {
    const series = this.readings.get(key);
    const last = series && series[series.length - 1];
    return last && Date.now() - last.t < FRESH ? last.value : null;
  }

  record(key, value) {
    const t = Date.now();
    const series = this.readings.get(key) || [];
    series.push({ t, value });
    while (series[0].t < t - HISTORY) series.shift();
    this.readings.set(key, series);
  }

  async poll(transport) {
    const slow = this.keys.filter((k) => !FAST.includes(k));
    const fast = this.keys.filter((k) => FAST.includes(k));
    const live = () => this.transport === transport;
    let turn = 0;
    let lastReply = Date.now();
    let lastSample = 0;

    while (live()) {
      if (this.scanning) {
        await wait(100);
        lastReply = Date.now();
        continue;
      }
      const batch = [...fast, slow[turn % slow.length], slow[(turn + 1) % slow.length]];
      turn += 2;
      for (const key of new Set(batch)) {
        if (!live() || this.scanning) break;
        try {
          const value = key === VOLTAGE ? await this.elm.readVoltage() : await this.elm.readPid(key);
          if (!live()) return;
          if (value !== null) {
            this.record(key, value);
            if (key !== VOLTAGE) lastReply = Date.now();
          }
        } catch (err) {
          if (!live()) return;
          if (err.key === 'CLOSED' || this.elm.timeouts >= 3) {
            this.disconnect('Lost the connection to the adapter.', true);
            return;
          }
        }
      }
      const awake = Date.now() - lastReply < 6000;
      if (awake !== this.awake) {
        this.awake = awake;
        this.emit('status');
      }
      this.emit('reading');
      if (Date.now() - lastSample >= 1000) {
        lastSample = Date.now();
        this.sample(lastSample);
      }
      if (Date.now() - lastReply > QUIET_LIMIT) { // spare both batteries
        this.disconnect('Disconnected, because the car was switched off for ten minutes.');
        return;
      }
      if (!awake) await wait(1500);
    }
  }

  // A trip starts when the engine is running and ends after a minute without it.
  sample(t) {
    const running = this.latest(0x0c) > 0;
    if (!this.trip) {
      if (!running) return;
      this.trip = { record: { id: t, start: t, end: t, vin: this.vin, stats: emptyStats() }, buffer: [], lastRunning: t };
    }
    if (!running) {
      if (t - this.trip.lastRunning > 60000) this.endTrip().then(() => this.emit('history'));
      return;
    }
    const v = {};
    this.keys.forEach((key) => {
      const value = this.latest(key);
      if (value !== null) v[key] = Math.round(value * 100) / 100;
    });
    const { record, buffer } = this.trip;
    this.trip.lastRunning = t;
    record.stats = addSample(record.stats, { t, v });
    record.end = t;
    buffer.push({ t, v });
    if (buffer.length >= 10) this.flush();
  }

  async flush() {
    const { record, buffer } = this.trip;
    const samples = buffer.splice(0);
    try {
      await store.putTrip(record, samples);
      this.storageError = false;
    } catch {
      this.storageError = true;
      this.emit('status');
    }
  }

  async endTrip() {
    if (!this.trip) return;
    // Anything under ten seconds was never flushed and isn't worth keeping.
    const saved = this.trip.record.end - this.trip.record.start >= 10000 ? this.flush() : null;
    this.trip = null;
    await saved;
  }

  async deleteTrip(id) {
    if (this.trip && this.trip.record.id === id) this.trip = null;
    await store.remove('trips', id);
  }

  async scan() {
    if (this.scanning || this.state !== 'connected') return;
    const { transport } = this;
    this.scanning = true;
    this.scanError = null;
    this.emit('scan');
    try {
      const result = await this.elm.scan();
      if (this.transport !== transport) return;
      const scan = { id: Date.now(), vin: this.vin, ...result };
      this.lastScan = { ...scan, seen: firstSeen(scan, this.scans), firstScan: !this.scans.length };
      this.scans.push(scan);
      await store.put('scans', scan).catch(() => { this.storageError = true; });
    } catch (err) {
      if (this.transport !== transport) return;
      this.scanError = err instanceof ObdError ? err.message : 'The scan didn’t finish. Try again.';
    }
    this.scanning = false;
    this.emit('scan');
    this.emit('history');
  }

  async clearCodes() {
    const { transport } = this;
    this.scanning = true;
    this.emit('scan');
    let error = null;
    try {
      await this.elm.clearCodes();
      this.readings.clear(); // the car relearns its fuel trims from here
      await wait(1500); // give the car a moment before reading back
    } catch (err) {
      error = err.message;
    }
    if (this.transport !== transport) return;
    this.scanning = false;
    await this.scan();
    if (error) {
      this.scanError = error;
      this.emit('scan');
    }
  }
}
