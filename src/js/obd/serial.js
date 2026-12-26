import { ObdError } from './elm327.js';

export const serialSupported = () => 'serial' in navigator;

// Classic Bluetooth adapters appear to Chrome as serial ports (Chrome 138+ on Android).
export class SerialTransport {
  constructor(port) {
    this.port = port;
    this.onData = () => {};
    this.onClose = () => {};
    this.closing = false;
  }

  static async remembered() {
    const ports = await navigator.serial.getPorts();
    return ports.length === 1 ? new SerialTransport(ports[0]) : null;
  }

  static async choose() {
    return new SerialTransport(await navigator.serial.requestPort());
  }

  async open() {
    try {
      await this.port.open({ baudRate: 38400 }); // ignored over Bluetooth
    } catch (err) {
      throw new ObdError('Couldn’t reach the adapter. Check it’s plugged in, and that no other car app is using it.', err.name);
    }
    this.writer = this.port.writable.getWriter();
    this.reading = this.readLoop();
  }

  async readLoop() {
    const decoder = new TextDecoder('latin1');
    try {
      while (this.port.readable && !this.closing) {
        this.reader = this.port.readable.getReader();
        try {
          for (;;) {
            const { value, done } = await this.reader.read();
            if (done) return;
            this.onData(decoder.decode(value));
          }
        } finally {
          this.reader.releaseLock();
        }
      }
    } catch {
      // link dropped
    } finally {
      if (!this.closing) this.onClose();
    }
  }

  async write(text) {
    try {
      await this.writer.write(new TextEncoder().encode(text));
    } catch {
      throw new ObdError('Lost the connection to the adapter.', 'CLOSED');
    }
  }

  async close() {
    this.closing = true;
    try {
      if (this.reader) await this.reader.cancel().catch(() => {});
      await this.reading;
      if (this.writer) this.writer.releaseLock();
      await this.port.close();
    } catch {
      // already gone
    }
  }
}
