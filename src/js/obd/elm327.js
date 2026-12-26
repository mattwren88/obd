import {
  cleanLines, dtcsFrom, findError, parseMessages, supportedFrom, vinFrom,
} from './protocol.js';
import { PIDS } from './pids.js';
import { log, logReply } from '../log.js';

export class ObdError extends Error {
  constructor(message, key) {
    super(message);
    this.name = 'ObdError';
    this.key = key;
  }
}

const hex2 = (n) => n.toString(16).toUpperCase().padStart(2, '0');

export class Elm327 {
  constructor(transport) {
    this.transport = transport;
    this.buffer = '';
    this.waiting = null;
    this.queue = Promise.resolve();
    this.protocol = '6';
    this.timeouts = 0;
    transport.onData = (text) => this.receive(text);
  }

  receive(text) {
    this.buffer += text;
    const end = this.buffer.indexOf('>');
    if (end === -1) return;
    const reply = this.buffer.slice(0, end);
    this.buffer = this.buffer.slice(end + 1);
    if (this.waiting) this.waiting(reply);
  }

  prompt(timeout) {
    return new Promise((resolve) => {
      const done = (value) => {
        clearTimeout(timer);
        this.waiting = null;
        resolve(value);
      };
      const timer = setTimeout(() => done(null), timeout);
      this.waiting = done;
    });
  }

  // The adapter handles one command at a time, so everything goes through a queue.
  send(cmd, timeout = 3000) {
    const run = async () => {
      this.buffer = '';
      const reply = this.prompt(timeout);
      await this.transport.write(`${cmd}\r`);
      const raw = await reply;
      if (raw !== null) {
        this.timeouts = 0;
        logReply(cmd, raw);
        return raw;
      }
      // Any character aborts a pending request. Swallow its late reply so it
      // isn't mistaken for the answer to the next command.
      this.timeouts += 1;
      log(`${cmd} -> no reply in ${timeout} ms, had ${cmd === '0902' ? '(hidden)' : JSON.stringify(this.buffer)}`);
      const drained = this.prompt(700);
      await this.transport.write(' ');
      await drained;
      throw new ObdError('The adapter stopped responding.', 'TIMEOUT');
    };
    const result = this.queue.then(run);
    this.queue = result.catch(() => {});
    return result;
  }

  async init(onStep = () => {}) {
    onStep('Waking the adapter');
    try {
      await this.send('ATZ', 5000);
    } catch {
      await this.send('ATZ', 5000); // some clones miss the first command
    }
    for (const cmd of ['ATE0', 'ATL0', 'ATS0', 'ATH1', 'ATAT1', 'ATSP0']) await this.send(cmd);

    onStep('Finding the car');
    const raw = await this.send('0100', 20000);
    const lines = cleanLines(raw, '0100');
    const error = findError(lines);
    if (error) throw new ObdError(error.message, error.key);
    const dpn = cleanLines(await this.send('ATDPN'), 'ATDPN')[0] || '';
    this.protocol = dpn.slice(-1) || '6';
    const first = this.positive(parseMessages(lines, this.protocol), 0x01);
    if (!first.length) {
      throw new ObdError('The car isn’t answering. Turn the ignition on (or start the engine) and try again.', 'NODATA');
    }

    onStep('Asking what it can report');
    this.supported = supportedFrom(first, 0x00);
    for (const base of [0x20, 0x40]) {
      if (!this.supported.has(base)) break;
      const found = supportedFrom(await this.query(`01${hex2(base)}`), base);
      found.forEach((pid) => this.supported.add(pid));
    }
  }

  positive(messages, mode) {
    return messages.filter((m) => m.data[0] === mode + 0x40);
  }

  // Returns [] when the car simply has nothing to say. Throws on bus faults.
  async query(cmd, timeout) {
    const messages = await this.exchange(cmd, timeout);
    return this.positive(messages, parseInt(cmd.slice(0, 2), 16));
  }

  async exchange(cmd, timeout) {
    const lines = cleanLines(await this.send(cmd, timeout), cmd);
    const error = findError(lines);
    if (error) throw new ObdError(error.message, error.key);
    return parseMessages(lines, this.protocol);
  }

  async readPid(pid) {
    const def = PIDS[pid];
    const messages = await this.query(`01${hex2(pid)}`);
    const hit = messages.find((m) => m.data[1] === pid && m.data.length >= 2 + def.bytes);
    return hit ? def.decode(hit.data.slice(2)) : null;
  }

  async readVoltage() {
    const match = /(\d+\.\d+)V?/.exec(cleanLines(await this.send('ATRV'), 'ATRV').join(''));
    return match ? Number(match[1]) : null;
  }

  async readVin() {
    try {
      return vinFrom(await this.query('0902', 5000), this.protocol);
    } catch {
      return null; // many cars before about 2005 don't share it
    }
  }

  // null means "no answer", which is not the same as "no codes".
  async readCodes(mode) {
    try {
      const messages = await this.query(mode, 6000);
      return messages.length ? dtcsFrom(messages, this.protocol) : null;
    } catch (err) {
      if (err.key === 'TIMEOUT' && this.timeouts > 1) throw err;
      return null;
    }
  }

  async readStatus() {
    const messages = (await this.query('0101')).filter((m) => m.data[1] === 0x01);
    if (!messages.length) return null;
    return {
      mil: messages.some((m) => m.data[2] & 0x80),
      count: messages.reduce((sum, m) => sum + (m.data[2] & 0x7f), 0),
    };
  }

  async readFreezeFrame() {
    try {
      const [trigger] = await this.query('020200');
      if (!trigger || !(trigger.data[3] || trigger.data[4])) return null;
      const [code] = dtcsFrom([{ data: [0, 0, trigger.data[3], trigger.data[4]] }], '6');
      const values = {};
      for (const pid of [0x0c, 0x0d, 0x05, 0x04, 0x06, 0x07]) {
        const [reply] = await this.query(`02${hex2(pid)}00`);
        if (reply && reply.data[1] === pid && reply.data.length >= 3 + PIDS[pid].bytes) {
          values[pid] = PIDS[pid].decode(reply.data.slice(3));
        }
      }
      return { code, values };
    } catch {
      return null;
    }
  }

  async scan() {
    const status = await this.readStatus().catch(() => null);
    const stored = await this.readCodes('03');
    const pending = await this.readCodes('07');
    const permanent = await this.readCodes('0A');
    const freeze = stored && stored.length ? await this.readFreezeFrame() : null;
    return { status, stored, pending, permanent, freeze };
  }

  async clearCodes() {
    const messages = await this.exchange('04', 8000);
    if (this.positive(messages, 0x04).length) return;
    throw new ObdError('The car refused to clear its codes. Switch the engine off, turn the ignition back on, and try again.', 'REFUSED');
  }
}
