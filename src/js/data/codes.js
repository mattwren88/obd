// Plain-English notes on trouble codes, written for this app.
// Urgency: stop = don't keep driving, soon = book it in, watch = no rush.
// Entry: [title, urgency, meaning, likely causes (most common first), what to check first]

const LEAN_CAUSES = ['Cracked or loose vacuum hose or intake boot', 'Dirty air flow (MAF) sensor', 'Weak fuel pump or clogged fuel filter', 'Exhaust leak ahead of the oxygen sensor'];
const LEAN_CHECKS = ['With the engine idling, listen for hissing around the intake hoses', 'Clean the MAF sensor with proper MAF cleaner (cheap and often enough)', 'Look at long fuel trim on the Live tab: high at idle but normal at 2,500 rpm suggests a vacuum leak'];
const RICH_CAUSES = ['Leaking fuel injector', 'Dirty or failing air flow (MAF) sensor', 'Fuel pressure too high', 'Stuck-open purge valve'];
const RICH_CHECKS = ['Check the air filter isn’t clogged', 'Smell the dipstick: a strong gas smell means fuel is getting into the oil', 'Clean the MAF sensor'];
const CAT_CAUSES = ['Worn-out catalytic converter', 'Exhaust leak near the sensors', 'Failing rear oxygen sensor', 'An earlier misfire or oil burning that damaged the converter'];
const CAT_CHECKS = ['Fix any misfire or fuel codes first, as they can cause this one', 'Listen for a ticking exhaust leak when cold', 'Have the diagnosis confirmed before buying a converter: they’re expensive'];
const EVAP_CAUSES = ['Loose, worn or missing fuel cap', 'Cracked vapor hose', 'Faulty purge or vent valve', 'Leaking charcoal canister'];
const EVAP_CHECKS = ['Tighten the fuel cap until it clicks and look for cracks in its seal', 'Drive for a few days: the light can take several trips to go out', 'If it returns, a shop can find the leak with a smoke test'];
const VVT_CAUSES = ['Low, old or wrong-grade engine oil', 'Sticking or clogged oil control valve', 'Worn cam phaser or timing chain'];
const VVT_CHECKS = ['Check the oil level now and top it up if low', 'If an oil change is due, do that first with the grade in your manual', 'A rattle at cold start points to the timing chain'];
const SHIFT_CHECKS = ['Check transmission fluid level and color if your car has a dipstick', 'Get the transmission computer scanned: this app only reads the engine side', 'Go easy, and avoid towing until it’s looked at'];

export const CODES = {
  P0010: ['Intake cam timing control circuit, bank 1', 'soon', 'The computer sees an electrical fault in the valve that adjusts intake cam timing.', ['Faulty oil control valve', 'Damaged wiring or connector'], ['Check the connector on the oil control valve', 'Check the oil level']],
  P0011: ['Intake cam timing too advanced, bank 1', 'soon', 'The intake camshaft is further ahead than the computer asked for.', VVT_CAUSES, VVT_CHECKS],
  P0012: ['Intake cam timing too retarded, bank 1', 'soon', 'The intake camshaft is lagging behind where the computer wants it.', VVT_CAUSES, VVT_CHECKS],
  P0014: ['Exhaust cam timing too advanced, bank 1', 'soon', 'The exhaust camshaft is further ahead than the computer asked for.', VVT_CAUSES, VVT_CHECKS],
  P0016: ['Crankshaft and camshaft out of step', 'stop', 'The two main shafts don’t line up. If the timing chain or belt has slipped, continuing to drive can wreck the engine.', ['Stretched timing chain or slipped belt', 'Failing cam or crank sensor', 'Oil control valve stuck'], ['Check the oil level', 'Listen for rattling at start-up', 'Have the timing checked before driving further']],
  P0030: ['Oxygen sensor heater, bank 1 sensor 1', 'watch', 'The heater in the front oxygen sensor isn’t working, so fuel control is slow to settle when cold.', ['Failed oxygen sensor', 'Blown fuse', 'Damaged wiring'], ['Check the fuse', 'Look for melted wiring near the exhaust']],
  P0068: ['Air flow doesn’t match throttle position', 'soon', 'More or less air is entering than the throttle opening should allow.', ['Vacuum leak', 'Dirty throttle body', 'Dirty air flow sensor'], ['Inspect the hose between the air filter and throttle', 'Clean the throttle body and MAF sensor']],
  P0087: ['Fuel pressure too low', 'soon', 'Fuel isn’t reaching the engine at the pressure it needs. It may hesitate or stall.', ['Clogged fuel filter', 'Weak fuel pump', 'Leaking fuel line'], ['Check for fuel smells or drips. If you find any, don’t drive', 'Replace the fuel filter if it’s overdue']],
  P0101: ['Air flow sensor reading looks wrong', 'soon', 'The MAF sensor’s reading doesn’t fit with the rest of the engine data.', ['Dirty MAF sensor', 'Air leak after the sensor', 'Clogged air filter'], ['Clean the sensor with MAF cleaner', 'Check the air filter and intake hose clamps']],
  P0102: ['Air flow sensor signal low', 'soon', 'The MAF sensor is reporting too little air, or has lost its connection.', ['Unplugged or damaged connector', 'Dirty or failed MAF sensor', 'Intake leak'], ['Check the sensor is plugged in, especially after an air filter change', 'Clean the sensor']],
  P0103: ['Air flow sensor signal high', 'soon', 'The MAF sensor is reporting more air than seems possible.', ['Failed MAF sensor', 'Wiring short'], ['Check the connector and wiring', 'Clean the sensor']],
  P0106: ['Manifold pressure reading looks wrong', 'soon', 'The intake pressure sensor doesn’t agree with throttle and engine speed.', ['Vacuum leak', 'Faulty MAP sensor', 'Split sensor hose'], ['Inspect vacuum hoses', 'Check the sensor connector']],
  P0113: ['Intake air temperature signal high', 'watch', 'The computer thinks the incoming air is implausibly cold, usually because a connection is open.', ['Unplugged sensor', 'Failed sensor (often part of the MAF)', 'Broken wire'], ['Check the connector near the air filter box']],
  P0116: ['Coolant temperature reading looks wrong', 'soon', 'The coolant sensor’s reading isn’t changing the way it should.', ['Low coolant', 'Failing coolant sensor', 'Stuck thermostat'], ['With the engine cold, check the coolant level', 'Watch the Coolant gauge on the Live tab while it warms up']],
  P0117: ['Coolant temperature signal low', 'soon', 'The sensor claims the engine is implausibly hot, usually an electrical short.', ['Failed coolant sensor', 'Shorted wiring'], ['Compare the Coolant gauge with a cold engine: it should match the outside temperature']],
  P0118: ['Coolant temperature signal high', 'soon', 'The sensor claims the engine is implausibly cold, usually a broken connection.', ['Unplugged or failed coolant sensor', 'Broken wire'], ['Check the sensor’s connector', 'The dash temperature gauge may be wrong too, so watch for overheating']],
  P0121: ['Throttle position reading looks wrong', 'soon', 'The throttle sensor doesn’t agree with the engine’s other readings.', ['Dirty throttle body', 'Worn throttle position sensor', 'Poor connection'], ['Clean the throttle body', 'Check the connector']],
  P0125: ['Engine too cool for normal fuel control', 'watch', 'The engine is taking too long to warm up.', ['Thermostat stuck open', 'Low coolant', 'Coolant sensor fault'], ['With the engine cold, check the coolant level', 'Watch how long the Coolant gauge takes to pass 80°C / 175°F']],
  P0128: ['Engine running cooler than it should', 'watch', 'The engine isn’t reaching its proper temperature. It costs fuel and adds wear, but it isn’t an emergency.', ['Thermostat stuck open (by far the most common)', 'Low coolant', 'Coolant sensor fault'], ['With the engine cold, check the coolant level', 'Replacing the thermostat is usually a modest job']],
  P0171: ['Too much air, not enough fuel (bank 1)', 'soon', 'The computer is adding extra fuel to keep the mixture right and has run out of adjustment. This is called running lean.', LEAN_CAUSES, LEAN_CHECKS],
  P0172: ['Too much fuel, not enough air (bank 1)', 'soon', 'The computer is cutting fuel as far as it can and the mixture is still rich. Left alone, it can ruin the catalytic converter.', RICH_CAUSES, RICH_CHECKS],
  P0174: ['Too much air, not enough fuel (bank 2)', 'soon', 'The second cylinder bank is running lean. If P0171 is here too, look for something both banks share.', LEAN_CAUSES, LEAN_CHECKS],
  P0175: ['Too much fuel, not enough air (bank 2)', 'soon', 'The second cylinder bank is running rich. Left alone, it can ruin the catalytic converter.', RICH_CAUSES, RICH_CHECKS],
  P0217: ['Engine overheated', 'stop', 'The engine got dangerously hot. Driving on can warp the cylinder head.', ['Low coolant or a leak', 'Failed cooling fan', 'Stuck thermostat', 'Failed water pump'], ['Stop and let it cool for at least 30 minutes', 'Never open the coolant cap while hot', 'Check the coolant level once it’s cold']],
  P0234: ['Too much turbo boost', 'soon', 'The turbo is making more pressure than the computer asked for. Avoid hard acceleration.', ['Stuck wastegate', 'Split boost control hose', 'Faulty boost control valve'], ['Inspect the small hoses around the turbo']],
  P0299: ['Not enough turbo boost', 'soon', 'The turbo isn’t making the pressure it should, so the car will feel slow.', ['Split or loose boost hose', 'Wastegate or boost control valve fault', 'Worn turbo'], ['Check the large hoses for splits and loose clamps', 'Check the oil level: a turbo depends on it']],
  P0300: ['Misfire on several cylinders', 'soon', 'More than one cylinder isn’t burning its fuel properly. If the check engine light is flashing, stop driving: unburnt fuel is damaging the catalytic converter.', ['Worn spark plugs', 'Vacuum leak', 'Low fuel pressure', 'Failing ignition coils'], ['If the light is flashing, pull over', 'Check when the spark plugs were last changed', 'Look for fuel or vacuum codes alongside this one']],
  P0325: ['Knock sensor circuit, bank 1', 'soon', 'The computer can’t hear engine knock, so it may cut power to be safe.', ['Failed knock sensor', 'Damaged wiring'], ['Use the fuel grade in your manual', 'Check the sensor wiring']],
  P0335: ['Crankshaft position sensor circuit', 'soon', 'The computer is losing track of engine rotation. The car may stall or refuse to start.', ['Failed crankshaft sensor', 'Damaged wiring or connector'], ['Fix this promptly: it can leave you stranded', 'Check the connector for oil or damage']],
  P0340: ['Camshaft position sensor circuit', 'soon', 'The computer isn’t getting a good camshaft signal. Expect hard starting or stalling.', ['Failed camshaft sensor', 'Damaged wiring', 'Stretched timing chain'], ['Check the sensor connector', 'Listen for rattling at start-up']],
  P0401: ['Not enough exhaust recirculation', 'watch', 'Too little exhaust gas is being fed back into the engine, which raises emissions.', ['Carbon-clogged EGR valve or passages', 'Failed EGR valve'], ['Cleaning the EGR valve often fixes it']],
  P0402: ['Too much exhaust recirculation', 'soon', 'Too much exhaust gas is entering the engine. It may idle roughly or stall.', ['EGR valve stuck open', 'Carbon build-up'], ['Clean or replace the EGR valve']],
  P0411: ['Secondary air injection flow wrong', 'watch', 'The pump that cleans up cold-start emissions isn’t moving the right amount of air.', ['Failed air pump', 'Stuck check valve', 'Cracked hose'], ['Listen for the pump humming just after a cold start']],
  P0420: ['Catalytic converter not cleaning well enough (bank 1)', 'watch', 'The converter isn’t cleaning the exhaust as well as it should. The car is normally fine to drive, but it will fail an emissions test.', CAT_CAUSES, CAT_CHECKS],
  P0430: ['Catalytic converter not cleaning well enough (bank 2)', 'watch', 'The converter on the second bank isn’t cleaning as well as it should. It’s normally fine to drive, but it will fail an emissions test.', CAT_CAUSES, CAT_CHECKS],
  P0440: ['Fuel vapor system fault', 'watch', 'The system that stops gas fumes escaping isn’t working properly. It won’t affect how the car drives.', EVAP_CAUSES, EVAP_CHECKS],
  P0441: ['Fuel vapor purge flow wrong', 'watch', 'Fuel vapor isn’t being drawn into the engine as expected.', ['Faulty purge valve', 'Blocked or cracked hose'], ['If the car starts badly right after refuelling, suspect the purge valve']],
  P0442: ['Small fuel vapor leak', 'watch', 'Gas fumes are escaping through a small leak. It won’t affect how the car drives.', EVAP_CAUSES, EVAP_CHECKS],
  P0446: ['Fuel vapor vent control', 'watch', 'The vapor system’s vent isn’t opening or closing properly.', ['Faulty vent valve', 'Blocked vent', 'Wiring fault'], ['If the fuel pump nozzle keeps clicking off when you fill up, suspect the vent valve']],
  P0455: ['Large fuel vapor leak', 'watch', 'Gas fumes are escaping through a large leak, very often just a loose fuel cap. If you can smell or see fuel, don’t drive.', EVAP_CAUSES, EVAP_CHECKS],
  P0456: ['Very small fuel vapor leak', 'watch', 'A pinhole-sized leak in the fuel vapor system. It won’t affect how the car drives.', EVAP_CAUSES, EVAP_CHECKS],
  P0457: ['Fuel cap loose or off', 'watch', 'A vapor leak was noticed right after refuelling, which points to the cap.', EVAP_CAUSES, EVAP_CHECKS],
  P0500: ['Vehicle speed sensor', 'soon', 'The computer isn’t getting a reliable road speed. The speedometer, cruise control or shifting may misbehave.', ['Failed speed sensor', 'Damaged wiring', 'ABS wheel sensor fault'], ['Check if the speedometer works', 'If the ABS light is on too, have the wheel sensors scanned']],
  P0505: ['Idle speed control', 'soon', 'The engine can’t hold a steady idle.', ['Dirty throttle body or idle valve', 'Vacuum leak'], ['Clean the throttle body', 'Listen for a vacuum hiss']],
  P0506: ['Idle too slow', 'soon', 'The engine is idling below its target and may stall.', ['Dirty throttle body', 'Vacuum leak'], ['Clean the throttle body']],
  P0507: ['Idle too fast', 'watch', 'The engine is idling above its target.', ['Vacuum leak', 'Dirty throttle body', 'Throttle needs relearning after a battery change'], ['Listen for a vacuum hiss', 'If the battery was just replaced, look up the idle relearn steps for your car']],
  P0520: ['Oil pressure sensor circuit', 'soon', 'The oil pressure signal is faulty. It’s often only the sensor, but treat it as real until you’ve checked.', ['Failed oil pressure sensor', 'Wiring fault', 'Low oil'], ['Check the oil level before driving', 'If the red oil light is on, don’t run the engine']],
  P0524: ['Oil pressure too low', 'stop', 'The engine may not be getting enough oil. Running it can destroy it within minutes.', ['Low oil level', 'Failing oil pump', 'Worn engine bearings', 'Faulty sensor'], ['Switch the engine off', 'Check the oil level and top up', 'If the level was fine, have it towed']],
  P0562: ['System voltage low', 'soon', 'The car’s electrics aren’t getting enough voltage. You could be left with a dead battery.', ['Failing alternator', 'Worn battery', 'Corroded terminals or loose belt'], ['Watch the Battery gauge with the engine running: under 13 V suggests a charging problem', 'Clean and tighten the battery terminals']],
  P0563: ['System voltage high', 'soon', 'The alternator is overcharging, which can damage the battery and electronics.', ['Faulty voltage regulator or alternator'], ['Watch the Battery gauge: over 15 V running is too high']],
  P0606: ['Engine computer internal fault', 'soon', 'The engine computer failed one of its own checks.', ['Failing engine computer', 'Low battery voltage', 'Outdated software'], ['Test the battery first', 'Ask a dealer about software updates before replacing the computer']],
  P0700: ['Transmission has its own fault stored', 'soon', 'This is only a messenger: the transmission computer has a more specific code of its own.', ['Any transmission fault'], SHIFT_CHECKS],
  P0715: ['Transmission input speed sensor', 'soon', 'The transmission has lost its input speed signal and may shift harshly.', ['Failed speed sensor', 'Wiring fault'], SHIFT_CHECKS],
  P0730: ['Transmission in the wrong gear ratio', 'soon', 'The gearbox isn’t delivering the ratio it was asked for, which usually means it is slipping.', ['Low or worn fluid', 'Faulty shift solenoid', 'Worn clutches'], SHIFT_CHECKS],
  P0741: ['Torque converter lock-up not working', 'soon', 'The torque converter isn’t locking at cruising speed. Fuel use rises and the fluid runs hot.', ['Faulty lock-up solenoid', 'Worn fluid', 'Worn torque converter'], SHIFT_CHECKS],
  P2096: ['Mixture too lean after the converter, bank 1', 'soon', 'The rear oxygen sensor sees more oxygen than expected.', ['Exhaust leak', 'Vacuum leak', 'Failing oxygen sensor'], ['Listen for exhaust ticking on a cold start', 'Fix any other fuel codes first']],
  P2097: ['Mixture too rich after the converter, bank 1', 'soon', 'The rear oxygen sensor sees less oxygen than expected.', ['Leaking injector', 'Failing oxygen sensor', 'High fuel pressure'], ['Fix any other fuel codes first']],
  P2135: ['Throttle sensors disagree', 'soon', 'The two throttle sensors give different answers. The car may suddenly limit its power, so avoid busy highways.', ['Faulty throttle body', 'Poor connector'], ['Check the throttle body connector', 'Cleaning may help, but replacement is common']],
  P2187: ['Too lean at idle, bank 1', 'soon', 'The mixture is lean mainly at idle, which is the classic sign of a vacuum leak.', LEAN_CAUSES, LEAN_CHECKS],
  U0100: ['Lost contact with the engine computer', 'soon', 'Other modules couldn’t reach the engine computer. The car may cut out or not start.', ['Weak battery', 'Loose connector or ground', 'Wiring fault'], ['Test the battery and clean its terminals', 'If the car runs badly, don’t drive it far']],
  U0101: ['Lost contact with the transmission computer', 'soon', 'The transmission computer went quiet.', ['Weak battery', 'Wiring or connector fault'], ['Test the battery and clean its terminals']],
  U0121: ['Lost contact with the ABS computer', 'soon', 'The brake computer went quiet. Normal braking usually still works, but anti-lock and stability control may not.', ['Blown fuse', 'Wiring fault', 'Failed ABS module'], ['Check the ABS fuse', 'Leave extra stopping distance']],
};

const SENSOR_NAMES = { 0: 'Bank 1, sensor 1', 1: 'Bank 1, sensor 2', 2: 'Bank 1, sensor 3', 3: 'Bank 2, sensor 1', 4: 'Bank 2, sensor 2', 5: 'Bank 2, sensor 3' };

function family(code) {
  const n = Number(code.slice(1));
  if (!code.startsWith('P') || Number.isNaN(n)) return null;
  if (n >= 301 && n <= 312) {
    const c = n - 300;
    return [`Misfire on cylinder ${c}`, 'soon', `Cylinder ${c} isn’t burning its fuel properly. If the check engine light is flashing, stop driving: unburnt fuel is damaging the catalytic converter.`,
      ['Worn spark plug', 'Failing ignition coil', 'Clogged fuel injector', 'Low compression'],
      ['If the light is flashing, pull over', `Swap cylinder ${c}’s coil with its neighbour and rescan. If the code moves to the other cylinder, the coil is bad`, 'Check the spark plug’s condition']];
  }
  if (n >= 351 && n <= 362) {
    const c = n - 350;
    return [`Ignition coil ${c} circuit`, 'soon', `The computer sees an electrical fault with ignition coil ${c}, so that cylinder may misfire.`,
      ['Failed ignition coil', 'Damaged wiring or connector'], [`Check coil ${c}’s connector`, 'Swap it with another coil and see if the code moves']];
  }
  if (n >= 201 && n <= 212) {
    const c = n - 200;
    return [`Fuel injector ${c} circuit`, 'soon', `The computer sees an electrical fault with fuel injector ${c}.`,
      ['Damaged wiring or connector', 'Failed injector'], [`Check injector ${c}’s connector`]];
  }
  if (n >= 130 && n <= 167) {
    if (n === 148 || n === 149) return null; // fuel delivery, not sensors
    // P0130-P0147 covers bank 1, P0150-P0167 covers bank 2, six codes per sensor.
    const index = n >= 150 ? 3 + Math.floor((n - 150) / 6) : Math.floor((n - 130) / 6);
    return [`Oxygen sensor fault (${SENSOR_NAMES[index].toLowerCase()})`, 'watch', 'An oxygen sensor isn’t reporting properly. Fuel use may rise, but the car is normally safe to drive.',
      ['Worn oxygen sensor', 'Damaged wiring near the exhaust', 'Exhaust leak'], ['Look for melted or rubbed-through wiring', 'Sensor 1 sits before the catalytic converter, sensor 2 after it']];
  }
  return null;
}

const AREAS = {
  0: 'fuel, air or emissions control', 1: 'fuel and air metering', 2: 'fuel and air metering', 3: 'ignition or misfire detection',
  4: 'emissions control', 5: 'speed, idle or electrical supply', 6: 'the car’s computers', 7: 'the transmission', 8: 'the transmission', 9: 'the transmission',
};

function fallback(code) {
  const second = code[1];
  const manufacturer = second === '1' || (code[0] === 'P' && second === '3' && Number(code[2]) < 4) || (code[0] !== 'P' && second === '2');
  const area = {
    P: second === '0' || second === '2' ? AREAS[code[2]] || 'the engine or hybrid system' : 'the engine or transmission',
    B: 'the body electrics (airbags, locks, lights or climate)',
    C: 'the chassis (brakes, steering or suspension)',
    U: 'communication between the car’s computers',
  }[code[0]];
  return {
    title: manufacturer ? 'Code specific to your car’s maker' : `Fault in ${area}`,
    urgency: 'soon',
    meaning: `${manufacturer ? `Each manufacturer defines this one differently. It relates to ${area}.` : `This code relates to ${area}.`} I don’t have detailed notes on it, so look it up together with your car’s make and model.`,
    causes: [],
    checks: [],
    known: false,
  };
}

const DRIVE = {
  stop: 'No. Stop and check it first',
  soon: 'Yes, gently. Get it looked at soon',
  watch: 'Yes, as normal',
};
const MISFIRE = 'Only if the light isn’t flashing';
const DRIVE_NOTES = {
  P0087: 'Short trips only. It may stall',
  P0217: 'No. Let the engine cool first',
  P0335: 'Short trips only. It may stall',
  P0340: 'Short trips only. It may stall',
  P0455: 'Yes, unless you smell or see gas',
  P0520: 'Not until you’ve checked the oil',
  P0524: 'No. Switch the engine off',
  P0562: 'Yes, but it may not restart',
  P2135: 'Avoid highways. Power may drop suddenly',
  U0100: 'Short trips only. It may cut out',
};

// How hard the most common fix usually is. Anything unlisted depends on the cause.
const EFFORT_TEXT = {
  easy: 'Often an easy DIY fix',
  home: 'Doable at home with basic tools',
  shop: 'Usually a job for a shop',
  depends: 'Depends on the cause',
};
const EFFORT = {
  easy: ['P0440', 'P0455', 'P0456', 'P0457', 'P0442', 'P0101', 'P0102'],
  home: ['P0068', 'P0113', 'P0116', 'P0117', 'P0118', 'P0121', 'P0125', 'P0128', 'P0171', 'P0174', 'P0401', 'P0441', 'P0505', 'P0506', 'P0507', 'P0562', 'P2187'],
  shop: ['P0016', 'P0087', 'P0217', 'P0234', 'P0299', 'P0325', 'P0420', 'P0430', 'P0524', 'P0563', 'P0606', 'P0700', 'P0715', 'P0730', 'P0741', 'U0100', 'U0101', 'U0121'],
};

function effort(code) {
  if (/^P03(0[1-9]|1[0-2]|5[1-9]|6[0-2])$/.test(code) || code === 'P0300') return EFFORT_TEXT.home;
  const level = Object.keys(EFFORT).find((key) => EFFORT[key].includes(code));
  return EFFORT_TEXT[level || 'depends'];
}

export function explain(code) {
  const entry = CODES[code] || family(code);
  if (!entry) {
    return { ...fallback(code), drive: 'If it drives normally, yes. Take it easy', effort: EFFORT_TEXT.depends };
  }
  const [title, urgency, meaning, causes, checks] = entry;
  const drive = /^P03(0\d|1[0-2])$/.test(code) ? MISFIRE : DRIVE_NOTES[code] || DRIVE[urgency];
  return { title, urgency, meaning, causes, checks, drive, effort: effort(code), known: true };
}

export const URGENCY = {
  stop: { label: 'Stop driving', rank: 0 },
  soon: { label: 'Fix soon', rank: 1 },
  watch: { label: 'No rush', rank: 2 },
};
