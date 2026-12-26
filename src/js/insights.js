import { VOLTAGE } from './obd/pids.js';

// Turns raw readings into plain-English observations. `get` returns the latest
// fresh metric value for a sensor, or null.
export function insights(get, format) {
  const notes = [];
  const add = (urgency, title, text) => notes.push({ urgency, title, text });
  const rpm = get(0x0c);
  const running = rpm !== null && rpm > 400;
  const coolant = get(0x05);
  const volts = get(VOLTAGE);
  const minutes = get(0x1f);

  if (coolant !== null && coolant >= 115) {
    add('stop', 'Engine is running hot', `Coolant is at ${format(0x05, coolant)}. Pull over when it’s safe and let the engine cool. Don’t open the coolant cap while it’s hot.`);
  }
  if (volts !== null && running && volts < 12.8) {
    add('soon', 'Battery may not be charging', `${format(VOLTAGE, volts)} with the engine running is low. Some newer cars do this on purpose for short periods, but if it stays there, have the alternator tested.`);
  } else if (volts !== null && running && volts > 15.2) {
    add('soon', 'Charging voltage is high', `${format(VOLTAGE, volts)} is more than most cars should see. Have the alternator checked.`);
  } else if (volts !== null && rpm === 0 && volts < 11.9) {
    add('soon', 'Battery is low', `${format(VOLTAGE, volts)} with the engine off. It may struggle to start the car.`);
  }
  if (running) {
    const trims = [get(0x07), get(0x09)].filter((v) => v !== null);
    const worst = trims.sort((a, b) => Math.abs(b) - Math.abs(a))[0];
    if (worst > 10) add('soon', 'Running lean', `The computer is adding ${format(0x07, worst).replace('+', '')} extra fuel to compensate. Look for a vacuum leak or a dirty air flow sensor.`);
    if (worst < -10) add('soon', 'Running rich', `The computer is cutting fuel by ${format(0x07, Math.abs(worst)).replace('+', '')}. A leaking injector or dirty air flow sensor are common causes.`);
    if (coolant !== null && minutes !== null && minutes > 20 && coolant < 70) {
      add('watch', 'Slow to warm up', `The engine has run for ${Math.round(minutes)} minutes and is only at ${format(0x05, coolant)}. The thermostat may be stuck open.`);
    }
  }
  return notes;
}
