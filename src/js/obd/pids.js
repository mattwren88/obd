// Values are always decoded to metric. ui/units.js converts for display.
// `normal` is a rough warmed-up range for a typical gasoline car, for context only.
const temp = ([a]) => a - 40;
const percent = ([a]) => (a * 100) / 255;
const trim = ([a]) => (a * 100) / 128 - 100;
const word = ([a, b]) => a * 256 + b;

export const VOLTAGE = 'volts';

export const PIDS = {
  0x0c: { name: 'Engine speed', unit: 'rpm', bytes: 2, min: 0, max: 7000, decode: (d) => word(d) / 4, about: 'How fast the engine is turning. A warm engine usually idles steadily between 600 and 900.' },
  0x0d: { name: 'Speed', unit: 'speed', bytes: 1, min: 0, max: 200, decode: ([a]) => a, about: 'Road speed as the engine computer sees it. It often reads slightly lower than the dash.' },
  0x05: { name: 'Coolant', unit: 'temp', bytes: 1, min: -10, max: 130, normal: [80, 108], decode: temp, about: 'Engine temperature. It should climb for 5 to 15 minutes, then hold steady. Falling at highway speed points to the thermostat; climbing in traffic points to the fan or coolant level.' },
  [VOLTAGE]: { name: 'Battery', unit: 'V', min: 10, max: 16, digits: 1, normal: [12.4, 14.9], about: 'Voltage at the OBD port. About 12.6 with the engine off and 13.5 to 14.7 running. Some newer cars drop lower on purpose to save fuel.' },
  0x04: { name: 'Engine load', unit: '%', bytes: 1, min: 0, max: 100, decode: percent, about: 'How hard the engine is working out of what it could do at this speed. Usually 15 to 35% at a warm idle.' },
  0x11: { name: 'Throttle', unit: '%', bytes: 1, min: 0, max: 100, decode: percent, about: 'How far the throttle is open. It rarely reads zero, even with your foot off the pedal.' },
  0x06: { name: 'Short fuel trim', unit: '%', bytes: 1, min: -30, max: 30, digits: 1, signed: true, normal: [-10, 10], decode: trim, about: 'Moment-to-moment fuel correction. It should flicker around zero. Positive means the computer is adding fuel.' },
  0x07: { name: 'Long fuel trim', unit: '%', bytes: 1, min: -30, max: 30, digits: 1, signed: true, normal: [-10, 10], decode: trim, about: 'The learned fuel correction. Steadily above +10% suggests an air leak or weak fuel supply. Below -10% suggests too much fuel.' },
  0x08: { name: 'Short trim, bank 2', unit: '%', bytes: 1, min: -30, max: 30, digits: 1, signed: true, normal: [-10, 10], decode: trim, about: 'Moment-to-moment fuel correction for the second cylinder bank.' },
  0x09: { name: 'Long trim, bank 2', unit: '%', bytes: 1, min: -30, max: 30, digits: 1, signed: true, normal: [-10, 10], decode: trim, about: 'Learned fuel correction for the second bank. If only one bank is off, the fault is on that side of the engine.' },
  0x0a: { name: 'Fuel pressure', unit: 'pressure', bytes: 1, min: 0, max: 765, decode: ([a]) => a * 3, about: 'Fuel pressure at the rail. The right figure depends on the car.' },
  0x0b: { name: 'Manifold pressure', unit: 'pressure', bytes: 1, min: 0, max: 255, decode: ([a]) => a, about: 'Pressure in the intake. Low at idle (about 25 to 45 kPa), near 100 at full throttle, and higher under boost on a turbo.' },
  0x0e: { name: 'Ignition timing', unit: '°', bytes: 1, min: -20, max: 60, digits: 1, decode: ([a]) => a / 2 - 64, about: 'How early the spark fires. Sudden drops under load can mean the engine is protecting itself from knock.' },
  0x0f: { name: 'Intake air', unit: 'temp', bytes: 1, min: -30, max: 80, decode: temp, about: 'Temperature of the air going in. On a cold engine it should be close to the outside temperature.' },
  0x10: { name: 'Air flow', unit: 'g/s', bytes: 2, min: 0, max: 200, digits: 1, decode: (d) => word(d) / 100, about: 'Air entering the engine. At a warm idle, expect very roughly 1 g/s per liter of engine size.' },
  0x1f: { name: 'Time running', unit: 'min', bytes: 2, min: 0, max: 120, decode: (d) => word(d) / 60, about: 'Time since the engine was started.' },
  0x2f: { name: 'Fuel level', unit: '%', bytes: 1, min: 0, max: 100, decode: percent, about: 'Fuel left in the tank. It moves around as fuel sloshes.' },
  0x33: { name: 'Outside pressure', unit: 'pressure', bytes: 1, min: 60, max: 110, decode: ([a]) => a, about: 'Air pressure outside. It drops as you climb.' },
  0x42: { name: 'Computer voltage', unit: 'V', bytes: 2, min: 10, max: 16, digits: 1, normal: [12.4, 14.9], decode: (d) => word(d) / 1000, about: 'Voltage reaching the engine computer. Much lower than the battery reading suggests a wiring or ground problem.' },
  0x46: { name: 'Outside air', unit: 'temp', bytes: 1, min: -30, max: 50, decode: temp, about: 'Outside temperature.' },
  0x5c: { name: 'Engine oil', unit: 'temp', bytes: 1, min: -10, max: 150, normal: [75, 125], decode: temp, about: 'Oil temperature. It warms more slowly than coolant, so go easy until it catches up.' },
};

export const pidKey = (key) => (key === VOLTAGE ? VOLTAGE : Number(key));

export const DEFAULT_GAUGES = [0x0d, 0x0c, 0x05, VOLTAGE, 0x07, 0x04, 0x0f, 0x11];
