// A pretend adapter and car. It answers with real CAN frames, so demo mode
// exercises the same code path as a real connection.
const hex = (bytes) => bytes.map((b) => Math.round(b).toString(16).toUpperCase().padStart(2, '0')).join('');
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

const SUPPORTED = [
  0x01, 0x04, 0x05, 0x06, 0x07, 0x0c, 0x0d, 0x0e, 0x0f, 0x10, 0x11, 0x1f, 0x20, 0x2f, 0x33, 0x40, 0x42, 0x46,
];

export function frames(data, ecu = '7E8') {
  if (data.length <= 7) return [ecu + hex([data.length, ...data, ...Array(7 - data.length).fill(0)])];
  const lines = [ecu + hex([0x10 | (data.length >> 8), data.length & 0xff, ...data.slice(0, 6)])];
  for (let i = 6, n = 1; i < data.length; i += 7, n += 1) {
    lines.push(ecu + hex([0x20 | (n & 0x0f), ...data.slice(i, i + 7)]));
  }
  return lines;
}

function bitmap(base) {
  const out = [0, 0, 0, 0];
  SUPPORTED.filter((p) => p > base && p <= base + 32).forEach((p) => {
    const i = p - base - 1;
    out[i >> 3] |= 0x80 >> (i & 7);
  });
  return out;
}

export class DemoTransport {
  constructor({ delay = 25 } = {}) {
    this.delay = delay;
    this.started = Date.now();
    this.cleared = false;
    this.onData = () => {};
    this.onClose = () => {};
  }

  async open() {}

  async close() {}

  async write(text) {
    const cmd = text.trim();
    if (!cmd) return;
    setTimeout(() => this.onData(`${this.reply(cmd).join('\r')}\r\r>`), this.delay);
  }

  car() {
    const t = (Date.now() - this.started) / 1000;
    const speed = clamp(48 + 38 * Math.sin(t / 14 - 1.2) + 9 * Math.sin(t / 5), 0, 130);
    const gear = clamp(Math.ceil(speed / 24), 1, 5);
    const rpm = speed < 2 ? 760 + 20 * Math.sin(t * 3) : clamp((speed * 105) / gear + 500, 900, 6000);
    const push = clamp(0.5 + 0.5 * Math.cos(t / 14 - 1.2), 0, 1);
    return { t, speed, rpm, push, coolant: 91 - 25 * Math.exp(-t / 45) + Math.sin(t / 9) };
  }

  reply(cmd) {
    if (cmd === 'ATZ') return ['ELM327 v1.5'];
    if (cmd === 'ATDPN') return ['A6'];
    if (cmd === 'ATRV') return [`${(14.1 + 0.1 * Math.sin(Date.now() / 4000)).toFixed(1)}V`];
    if (cmd.startsWith('AT')) return ['OK'];

    const mode = cmd.slice(0, 2);
    const pid = parseInt(cmd.slice(2, 4), 16);
    const codes = (list) => frames([parseInt(mode, 16) + 0x40, list.length / 2, ...list]);
    if (mode === '03') return codes(this.cleared ? [] : [0x01, 0x71, 0x04, 0x42]);
    if (mode === '07') return codes(this.cleared ? [] : [0x03, 0x02]);
    if (mode === '0A') return codes([]);
    if (mode === '04') {
      this.cleared = true;
      return frames([0x44]);
    }
    if (cmd === '0902') return frames([0x49, 0x02, 0x01, ...[...'1HGCM82633A004352'].map((c) => c.charCodeAt(0))]);
    if (mode === '02') {
      if (this.cleared) return ['NO DATA'];
      const frozen = { 0x02: [0x01, 0x71], 0x0c: [0x0c, 0x80], 0x0d: [0], 0x05: [131], 0x04: [61], 0x06: [142], 0x07: [150] }[pid];
      return frozen ? frames([0x42, pid, 0, ...frozen]) : ['NO DATA'];
    }
    const data = mode === '01' && this.live(pid);
    return data ? frames([0x41, pid, ...data]) : ['NO DATA'];
  }

  live(pid) {
    const c = this.car();
    const word = (n) => [Math.floor(n / 256), Math.floor(n) % 256];
    const trim = (n) => [((n + 100) * 128) / 100];
    switch (pid) {
      case 0x00: case 0x20: case 0x40: return bitmap(pid);
      case 0x01: return this.cleared ? [0, 7, 0xe5, 0xe5] : [0x82, 7, 0xe5, 0];
      case 0x04: return [(22 + 50 * c.push) * 2.55];
      case 0x05: return [c.coolant + 40];
      case 0x06: return trim(3 * Math.sin(c.t * 1.7));
      case 0x07: return trim(this.cleared ? 1.5 : 14.1);
      case 0x0c: return word(c.rpm * 4);
      case 0x0d: return [c.speed];
      case 0x0e: return [(12 + 18 * c.push + 64) * 2];
      case 0x0f: return [24 + 40];
      case 0x10: return word((2.5 + (c.rpm / 1000) * (2 + 9 * c.push)) * 100);
      case 0x11: return [(14 + 38 * c.push) * 2.55];
      case 0x1f: return word(c.t + 180);
      case 0x2f: return [158];
      case 0x33: return [100];
      case 0x42: return word(14020);
      case 0x46: return [21 + 40];
      default: return null;
    }
  }
}
