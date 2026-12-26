import { VOLTAGE } from './obd/pids.js';
import { explain, URGENCY } from './data/codes.js';

const FUEL = /^P(008[7-9]|017[0-9]|019[0-4]|02(0[0-9]|1[0-2])|2(09[67]|18[789]|19[0-6]))$/;
const COOLING = /^P(011[5-9]|012[568]|0217|048[0-5])$/;
const BATTERY = /^P(056[0-3]|062[0-2])$/;

export function systemFor(code) {
  if (FUEL.test(code)) return 'Fuel';
  if (COOLING.test(code)) return 'Cooling';
  return BATTERY.test(code) ? 'Battery' : 'Engine';
}

const rank = (level) => ({ stop: 0, soon: 1, watch: 2, ok: 3, unknown: 4 }[level]);

function fuel(get, format, running) {
  const trims = [0x07, 0x09].map(get).filter((v) => v !== null);
  if (!trims.length) return ['unknown', 'No reading yet'];
  if (!running) return ['unknown', 'Start the engine to check'];
  const worst = trims.sort((a, b) => Math.abs(b) - Math.abs(a))[0];
  const amount = format(0x07, Math.abs(worst)).replace('+', '');
  if (worst > 10) return ['soon', 'Running lean', `The computer is adding ${amount} extra fuel to compensate. Look for a vacuum leak or a dirty air flow sensor.`];
  if (worst < -10) return ['soon', 'Running rich', `The computer is cutting fuel by ${amount}. A leaking injector or dirty air flow sensor are common causes.`];
  return ['ok', 'Mixture is balanced'];
}

function cooling(get, format, running) {
  const coolant = get(0x05);
  const minutes = get(0x1f);
  if (coolant === null) return ['unknown', 'No reading yet'];
  const now = format(0x05, coolant);
  if (coolant >= 115) return ['stop', `Running hot, ${now}`, 'Pull over when it’s safe and let the engine cool. Don’t open the coolant cap while it’s hot.'];
  if (running && minutes !== null && minutes > 20 && coolant < 70) {
    return ['watch', `Slow to warm up, ${now}`, `The engine has run for ${Math.round(minutes)} minutes and should be warmer by now. The thermostat may be stuck open.`];
  }
  if (coolant >= 80) return ['ok', `Normal, ${now}`];
  return ['ok', running ? `Warming up, ${now}` : `Cool, ${now}`];
}

function battery(get, format, running) {
  const volts = get(VOLTAGE);
  if (volts === null) return ['unknown', 'No reading yet'];
  const now = format(VOLTAGE, volts);
  if (running && volts < 12.8) return ['soon', `May not be charging, ${now}`, 'That’s low with the engine running. Some newer cars do this on purpose for short periods, but if it stays there, have the alternator tested.'];
  if (running && volts > 15.2) return ['soon', `Charging too high, ${now}`, 'That’s more than most cars should see. Have the alternator checked.'];
  if (running) return ['ok', `Charging, ${now}`];
  if (volts < 11.9) return ['soon', `Low, ${now}`, 'It may struggle to start the car.'];
  return ['ok', `Resting, ${now}`];
}

// One plain status per system. `get` returns the latest fresh metric value for
// a sensor, or null. `codes` is null when the car hasn't answered a scan.
export function health(get, format, codes) {
  const running = get(0x0c) > 400;
  const engine = codes ? ['ok', 'No faults reported'] : ['unknown', 'Not scanned yet'];
  return [
    ['Engine', 0x0c, engine],
    ['Fuel', 0x07, fuel(get, format, running)],
    ['Cooling', 0x05, cooling(get, format, running)],
    ['Battery', VOLTAGE, battery(get, format, running)],
  ].map(([name, key, [level, status, advice = '']]) => {
    const mine = (codes || []).filter((code) => systemFor(code) === name);
    if (!mine.length) return { name, key, level, status, advice };
    const worst = mine.map((code) => explain(code).urgency).sort((a, b) => URGENCY[a].rank - URGENCY[b].rank)[0];
    const list = mine.length > 2 ? `${mine.length} codes` : mine.join(', ');
    return {
      name,
      key,
      level: rank(worst) < rank(level) ? worst : level,
      status: advice ? `${status}, ${list}` : list, // a live problem outranks a calm reading
      advice: `${advice} ${mine.length > 1 ? 'These codes are' : 'This code is'} stored: ${mine.join(', ')}. ${mine.length > 1 ? 'Their cards' : 'Its card'} on the Check tab ${mine.length > 1 ? 'explain' : 'explains'} what to do.`.trim(),
    };
  });
}
