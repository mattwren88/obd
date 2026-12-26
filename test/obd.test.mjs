import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cleanLines, decodeDtc, dtcsFrom, findError, parseMessages, supportedFrom, vinFrom,
} from '../src/js/obd/protocol.js';
import { PIDS } from '../src/js/obd/pids.js';
import { Elm327 } from '../src/js/obd/elm327.js';
import { DemoTransport, frames } from '../src/js/obd/demo.js';
import { CODES, explain, URGENCY } from '../src/js/data/codes.js';
import { health, systemFor } from '../src/js/health.js';
import { repairStatus } from '../src/js/repairs.js';
import { fingerprint, parseBackup } from '../src/js/backup.js';
import { addMonths, dueState, notifications, odometer } from '../src/js/reminders.js';
import { log, logReply, logText, resetLog } from '../src/js/log.js';
import { addSample, emptyStats, trendNote, trends } from '../src/js/trips.js';
import { firstSeen } from '../src/js/scans.js';

const parse = (raw, protocol, cmd) => parseMessages(cleanLines(raw, cmd), protocol);

test('decodes trouble code bytes', () => {
  assert.equal(decodeDtc(0x01, 0x71), 'P0171');
  assert.equal(decodeDtc(0xc1, 0x00), 'U0100');
  assert.equal(decodeDtc(0x40, 0x35), 'C0035');
  assert.equal(decodeDtc(0x9a, 0xbc), 'B1ABC');
});

test('reads an 11-bit CAN reply with echo, search text and spaces', () => {
  const [m] = parse('010C\rSEARCHING...\r7E8 04 41 0C 1A F8 00 00 00\r\r', '6', '010C');
  assert.deepEqual(m, { ecu: '7E8', data: [0x41, 0x0c, 0x1a, 0xf8] });
  assert.equal(PIDS[0x0c].decode(m.data.slice(2)), 1726);
});

test('reads 29-bit CAN and drops padding', () => {
  const messages = parse('18DAF1100643010171AAAAAA'.replace('0643', '0443'), '7');
  assert.deepEqual(dtcsFrom(messages, '7'), ['P0171']);
});

test('reassembles interleaved multi-part replies from two modules', () => {
  const engine = frames([0x43, 4, 0x01, 0x71, 0x04, 0x20, 0x03, 0x00, 0x04, 0x42], '7E8');
  const gearbox = frames([0x43, 3, 0x07, 0x00, 0x07, 0x15, 0x07, 0x30], '7E9');
  const messages = parse([engine[0], gearbox[0], engine[1], gearbox[1]].join('\r'), '6');
  assert.deepEqual(dtcsFrom(messages, '6').sort(), ['P0171', 'P0300', 'P0420', 'P0442', 'P0700', 'P0715', 'P0730']);
});

test('discards a multi-part reply with a missing frame', () => {
  const lines = frames(Array(20).fill(1));
  assert.equal(parseMessages([lines[0], lines[2]], '6').length, 0);
});

test('reads pre-CAN codes, which have no count byte', () => {
  const messages = parse('BUS INIT: ...OK\r48 6B 10 43 01 71 04 20 00 00 5A\r', '3');
  assert.deepEqual(dtcsFrom(messages, '3'), ['P0171', 'P0420']);
});

test('reads the VIN on CAN and pre-CAN cars', () => {
  const vin = '1HGCM82633A004352';
  const bytes = [...vin].map((c) => c.charCodeAt(0));
  assert.equal(vinFrom(parseMessages(frames([0x49, 2, 1, ...bytes]), '6'), '6'), vin);
  const padded = [0, 0, 0, ...bytes];
  const legacy = [0, 1, 2, 3, 4].map((i) => ({ data: [0x49, 2, i + 1, ...padded.slice(i * 4, i * 4 + 4)] }));
  assert.equal(vinFrom(legacy.reverse(), '3'), vin);
});

test('spots adapter errors', () => {
  assert.equal(findError(cleanLines('SEARCHING...\rUNABLE TO CONNECT\r')).key, 'UNABLETOCONNECT');
  assert.equal(findError(cleanLines('BUS INIT: ...ERROR\r')).key, 'BUSINIT:ERROR');
  assert.equal(findError(cleanLines('NO DATA')), null);
});

test('decodes the supported sensor bitmap', () => {
  const pids = supportedFrom([{ data: [0x41, 0, 0xbe, 0x1f, 0xa8, 0x13] }], 0);
  assert.deepEqual([...pids], [1, 3, 4, 5, 6, 7, 12, 13, 14, 15, 16, 17, 19, 21, 28, 31, 32]);
});

test('full session against the demo car: scan, clear, rescan', async () => {
  const elm = new Elm327(new DemoTransport({ delay: 1 }));
  await elm.init();
  assert.equal(elm.protocol, '6');
  assert.ok(elm.supported.has(0x46));
  assert.equal(await elm.readVin(), '1HGCM82633A004352');
  const before = await elm.scan();
  assert.deepEqual(before.stored, ['P0171', 'P0442']);
  assert.deepEqual(before.pending, ['P0302']);
  assert.deepEqual(before.status, { mil: true, count: 2 });
  assert.equal(before.freeze.code, 'P0171');
  assert.equal(before.freeze.values[0x05], 91);
  assert.equal(before.freeze.values[0x0c], 800);
  await elm.clearCodes();
  assert.deepEqual((await elm.scan()).stored, []);
});

function scripted(reply) {
  const transport = { sent: [], async write(text) { this.sent.push(text); const out = reply(text.trim(), this); if (out) setTimeout(() => this.onData(out), 1); } };
  return new Elm327(transport);
}

test('no answer is reported as unknown, never as "no codes"', async () => {
  const scan = await scripted(() => 'NO DATA\r\r>').scan();
  assert.equal(scan.stored, null);
  assert.equal(scan.status, null);
});

test('a refused clear is an error, even after a "please wait"', async () => {
  await assert.rejects(scripted(() => '7E8037F0422\r>').clearCodes(), { key: 'REFUSED' });
  await scripted(() => '7E8037F0478\r7E80144\r>').clearCodes();
});

test('a late reply is not mistaken for the next answer', async () => {
  const elm = scripted((cmd, t) => {
    if (cmd === '010C') { setTimeout(() => t.onData('7E804410C1AF8\r>'), 60); return null; }
    return cmd ? '7E803410D32\r>' : null;
  });
  const slow = elm.send('010C', 20);
  const next = elm.readPid(0x0d);
  await assert.rejects(slow, { key: 'TIMEOUT' });
  assert.equal(await next, 50);
});

test('every explained code is complete', () => {
  Object.keys(CODES).forEach((code) => {
    const e = explain(code);
    assert.ok(e.title && e.meaning && URGENCY[e.urgency] && e.causes.length && e.checks.length && e.drive && e.effort, code);
  });
  assert.match(explain('P0304').title, /cylinder 4/);
  assert.match(explain('P0141').title, /bank 1, sensor 2/);
  assert.match(explain('P0155').title, /bank 2, sensor 1/);
  assert.match(explain('P1234').title, /maker/);
  ['P0A80', 'B1ABC', 'U3000', 'P0149', 'P3400', 'C0035'].forEach((c) => assert.equal(explain(c).known, false));
});

const check = (values, codes = []) => health((k) => (values[k] === undefined ? null : values[k]), (k, v) => String(v), codes);
const levels = (list) => list.map((x) => x.level);

test('health summary is calm for a healthy car and honest when it knows nothing', () => {
  assert.deepEqual(levels(check({ 0x0c: 800, 0x05: 92, volts: 14.1, 0x07: 2 })), ['ok', 'ok', 'ok', 'ok']);
  assert.deepEqual(levels(check({}, null)), ['unknown', 'unknown', 'unknown', 'unknown']);
  assert.equal(check({ 0x0c: 0, volts: 12.6 })[3].level, 'ok');
});

test('health summary flags live problems and stored codes', () => {
  assert.deepEqual(levels(check({ 0x0c: 800, 0x05: 118, volts: 12.1, 0x07: 15 })), ['ok', 'soon', 'stop', 'soon']);
  assert.equal(check({ 0x0c: 800, 0x07: -14, 0x09: 3 })[1].status, 'Running rich');
  const [engine, fuel, cooling] = check({ 0x0c: 800, 0x05: 118, 0x07: 1 }, ['P0171', 'P0442', 'P0128']);
  assert.deepEqual([engine.level, engine.status], ['watch', 'P0442']);
  assert.deepEqual([fuel.level, fuel.status], ['soon', 'P0171']);
  assert.equal(cooling.level, 'stop'); // a mild code never hides overheating
  assert.deepEqual(['P0217', 'P0562', 'P0301', 'U0100'].map(systemFor), ['Cooling', 'Battery', 'Engine', 'Engine']);
});

test('tells whether a repair held', () => {
  const repair = { t: 10, code: 'P0171' };
  const scan = (id, stored) => ({ id, stored });
  assert.equal(repairStatus(repair, [scan(5, []), scan(12, ['P0171']), scan(13, null)]).state, 'waiting');
  assert.deepEqual(repairStatus(repair, [scan(12, ['P0171']), scan(14, []), scan(15, [])]), { state: 'holding', scans: 2 });
  assert.deepEqual(repairStatus(repair, [scan(14, []), scan(16, ['P0171'])]), { state: 'returned', t: 16 });
});

test('trends use warm readings, skip old trips and spot drift', () => {
  const trip = (start, trim, minutes = 10) => ({ start, end: start + minutes * 60000, stats: [{ t: 0, v: { 0x05: 20, 0x07: 90 } }, { t: 1, v: { 0x05: 90, 0x07: trim } }].reduce(addSample, emptyStats()) });
  const old = { start: 0, end: 600000, stats: { maxCoolant: null } };
  const [trim] = trends([trip(4, 9), old, trip(1, 1), trip(5, 50, 2), trip(2, 2), trip(3, 8)]);
  assert.deepEqual(trim.points.map((p) => p.value), [1, 2, 8, 9]);
  assert.match(trendNote(0x07, trim.points), /^Climbing/);
  assert.equal(trendNote(0x07, trim.points.map((p) => ({ ...p, value: 2 }))), 'Steady.');
});

test('trip distance ignores gaps in the data', () => {
  const at = (s, speed) => ({ t: s * 1000, v: { 0x0d: speed } });
  const stats = [at(0, 60), at(1, 60), at(2, 60), at(600, 60)].reduce(addSample, emptyStats());
  assert.ok(Math.abs(stats.distance - 2 / 60) < 1e-9);
});

test('tracks when a code first appeared', () => {
  const scan = (id, stored) => ({ id, stored });
  const history = [scan(1, ['P0171']), scan(2, []), scan(3, ['P0171']), scan(4, null), scan(5, ['P0171'])];
  assert.deepEqual(firstSeen(scan(6, ['P0171', 'P0420']), history), { P0171: 3, P0420: null });
});

const at = (y, m, d) => new Date(y, m - 1, d, 9).getTime();

test('reminders come due by distance or time, whichever is first', () => {
  const oil = { id: 1, name: 'Oil', km: 8000, months: 6, lastKm: 100000, lastT: at(2026, 1, 31) };
  assert.equal(addMonths(at(2026, 1, 31), 1), at(2026, 2, 28));
  assert.equal(dueState(oil, 101000, at(2026, 2, 5)).state, 'ok');
  assert.equal(dueState(oil, 107300, at(2026, 2, 5)).state, 'soon');
  assert.equal(dueState(oil, 108000, at(2026, 2, 5)).state, 'due');
  assert.equal(dueState(oil, 101000, at(2026, 7, 10)).state, 'soon');
  assert.equal(dueState(oil, 101000, at(2026, 7, 31)).state, 'due');
  assert.equal(dueState(oil, null, at(2026, 2, 5)).state, 'ok'); // time still counts without a reading
  assert.equal(dueState({ ...oil, months: null }, null).state, 'unknown');
});

test('notifies on the due date, or now if the distance has run out', () => {
  const oil = { id: 1, name: 'Oil', km: 8000, months: 6, lastKm: 100000, lastT: at(2026, 1, 15) };
  const now = at(2026, 2, 5);
  assert.deepEqual(notifications([oil], 101000, now), [{ key: `1-${oil.lastT}`, title: 'Oil is due', at: at(2026, 7, 15) }]);
  assert.equal(notifications([oil], 109000, now)[0].at, now);
  assert.deepEqual(notifications([{ ...oil, months: null }], 101000, now), []);
});

test('odometer adds only trips since the last reading', () => {
  const trip = (start, distance) => ({ start, stats: { distance } });
  assert.equal(odometer({ odometer: { km: 1000, t: 50 } }, [trip(10, 99), trip(50, 5), trip(60, 7)]), 1012);
  assert.equal(odometer(null, []), null);
});

test('backup survives leftovers from a longer old file, and rejects anything incomplete', () => {
  const empty = { app: 'dashlight', version: 1, scans: [], trips: [], cars: [], repairs: [], reminders: [], samples: [] };
  const text = `${JSON.stringify(empty).slice(0, -1)},"end":"dashlight"}`;
  assert.ok(parseBackup(text));
  assert.ok(parseBackup(`${text}[1,2],"end":"dashlight"}`));
  [text.slice(0, -3), '', '{}', text.replace('"scans":[],', ''), text.replace('"dashlight"', '"other"')].forEach((bad) => assert.equal(parseBackup(bad), null));
  assert.notEqual(fingerprint('ab'), fingerprint('ba'));
});

test('connection log hides the VIN and keeps both ends', () => {
  resetLog();
  logReply('0902', '7E8 31 48');
  for (let i = 0; i < 1000; i += 1) log(`line ${i}.`);
  const text = logText();
  assert.ok(!text.includes('31 48') && text.includes('line 0.') && text.includes('line 999.') && !text.includes('line 500.'));
});
