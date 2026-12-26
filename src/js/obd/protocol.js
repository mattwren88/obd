// Pure parsing for ELM327 replies. Headers are on (ATH1), so every line says
// which control module sent it and multi-part messages can be reassembled.

const ERRORS = [
  ['UNABLETOCONNECT', 'The car isn’t answering. Turn the ignition on (or start the engine) and try again.'],
  ['BUSINIT:ERROR', 'The car isn’t answering. Turn the ignition on (or start the engine) and try again.'],
  ['CANERROR', 'The adapter can’t read the car’s network. Unplug it, plug it back in and try again.'],
  ['BUSERROR', 'The adapter can’t read the car’s network. Unplug it, plug it back in and try again.'],
  ['BUSBUSY', 'The car’s network is busy. Try again in a moment.'],
  ['BUFFERFULL', 'The adapter was overloaded. Try again.'],
  ['LVRESET', 'The adapter lost power. Check it is seated firmly in the port.'],
  ['DATAERROR', 'The car sent a garbled reply. Try again.'],
  ['RXERROR', 'The car sent a garbled reply. Try again.'],
  ['FBERROR', 'The adapter reported a fault. Unplug it, plug it back in and try again.'],
  ['STOPPED', 'The adapter was interrupted. Try again.'],
];

export function cleanLines(raw, cmd = '') {
  const lines = raw
    .split(/[\r\n]+/)
    .map((l) => l.replace(/[\s\0>]/g, '').toUpperCase())
    .map((l) => l.replace(/\.{2,}/g, '').replace(/^SEARCHING/, '').replace(/^BUSINIT:OK/, ''))
    .filter(Boolean);
  if (cmd && lines[0] === cmd.toUpperCase()) lines.shift(); // echo
  return lines;
}

export function findError(lines) {
  for (const line of lines) {
    const hit = ERRORS.find(([key]) => line.includes(key));
    if (hit) return { key: hit[0], message: hit[1] };
  }
  return null;
}

const toBytes = (hex) => (hex.match(/../g) || []).map((b) => parseInt(b, 16));

// ELM protocol numbers: 1-5 are pre-CAN, 6/8 are 11-bit CAN, 7/9 are 29-bit CAN.
export function headerStyle(protocol) {
  if ('12345'.includes(protocol)) return 'legacy';
  return protocol === '7' || protocol === '9' ? 'can29' : 'can11';
}

export function parseMessages(lines, protocol) {
  const style = headerStyle(protocol);
  const messages = [];
  const open = new Map();

  for (const line of lines) {
    if (!/^[0-9A-F]+$/.test(line)) continue;

    if (style === 'legacy') {
      const bytes = toBytes(line);
      if (bytes.length < 5) continue;
      messages.push({ ecu: line.slice(4, 6), data: bytes.slice(3, -1) });
      continue;
    }

    const idLength = style === 'can11' ? 3 : 8;
    const ecu = line.slice(0, idLength);
    const bytes = toBytes(line.slice(idLength));
    if (!bytes.length) continue;
    const type = bytes[0] >> 4;

    if (type === 0) {
      const length = bytes[0] & 0x0f;
      if (length && bytes.length > length) messages.push({ ecu, data: bytes.slice(1, 1 + length) });
    } else if (type === 1) {
      open.set(ecu, { length: ((bytes[0] & 0x0f) << 8) | bytes[1], data: bytes.slice(2), next: 1 });
    } else if (type === 2) {
      const partial = open.get(ecu);
      if (!partial) continue;
      if ((bytes[0] & 0x0f) !== partial.next) { // a frame went missing
        open.delete(ecu);
        continue;
      }
      partial.next = (partial.next + 1) & 0x0f;
      partial.data.push(...bytes.slice(1));
      if (partial.data.length >= partial.length) {
        messages.push({ ecu, data: partial.data.slice(0, partial.length) });
        open.delete(ecu);
      }
    }
  }
  return messages;
}

export function decodeDtc(a, b) {
  const hex = (n) => n.toString(16).toUpperCase();
  return 'PCBU'[a >> 6] + ((a >> 4) & 3) + hex(a & 0x0f) + hex(b >> 4) + hex(b & 0x0f);
}

// CAN replies carry a count byte before the codes. Older protocols don't.
export function dtcsFrom(messages, protocol) {
  const skip = headerStyle(protocol) === 'legacy' ? 1 : 2;
  const codes = new Set();
  for (const { data } of messages) {
    for (let i = skip; i + 1 < data.length; i += 2) {
      if (data[i] || data[i + 1]) codes.add(decodeDtc(data[i], data[i + 1]));
    }
  }
  return [...codes];
}

export function supportedFrom(messages, base) {
  const pids = new Set();
  for (const { data } of messages) {
    if (data[1] !== base) continue;
    for (let i = 0; i < 32; i += 1) {
      if (data[2 + (i >> 3)] & (0x80 >> (i & 7))) pids.add(base + i + 1);
    }
  }
  return pids;
}

export function vinFrom(messages, protocol) {
  let bytes = [];
  if (headerStyle(protocol) === 'legacy') {
    const parts = messages.slice().sort((x, y) => x.data[2] - y.data[2]);
    bytes = parts.reduce((all, m) => all.concat(m.data.slice(3)), []);
  } else if (messages[0]) {
    bytes = messages[0].data.slice(3);
  }
  const vin = String.fromCharCode(...bytes.filter((b) => b > 0x20 && b < 0x7f)).slice(-17);
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(vin) ? vin : null;
}
