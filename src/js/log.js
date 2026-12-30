// A short record of the talk between app, adapter and car, for working out why
// a connection failed. Keeps the start and the most recent lines.
const HEAD = 200;
const TAIL = 200;
let head = [];
let tail = [];
let skipped = 0;
let started = Date.now();

export function resetLog() {
  head = [];
  tail = [];
  skipped = 0;
  started = Date.now();
}

export function log(text) {
  const line = `${((Date.now() - started) / 1000).toFixed(2)} ${text}`;
  if (head.length < HEAD) {
    head.push(line);
    return;
  }
  tail.push(line);
  if (tail.length > TAIL) {
    tail.shift();
    skipped += 1;
  }
}

export function logReply(cmd, raw) {
  // The VIN identifies the car, and this text is meant for sharing.
  const shown = cmd === '0902' ? '(VIN reply hidden)' : JSON.stringify(raw);
  log(`${cmd} -> ${shown}`);
}

export const hasLog = () => head.length > 0;

export function logText(extra = '') {
  return ['Dashlight 1.5 connection log', navigator.userAgent, ...(extra ? [extra] : []), ...head, ...(skipped ? [`... ${skipped} lines left out ...`] : []), ...tail].join('\n');
}
