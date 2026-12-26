# Dashlight

Car diagnostics for Android: plain-English trouble codes, a health summary, live gauges with a drive mode, trends across trips, a repair log, maintenance reminders, and automatic backup to Google Drive. No ads, no account; data stays on the phone.

**Install:** open [dashlight-1.2.apk](https://github.com/mattwren88/obd/raw/claude/kind-brown-itzifv/download/dashlight-1.2.apk) on an Android 10 or newer phone.

## What you need

- An Android phone (Android 10 or newer)
- An ELM327-compatible classic Bluetooth adapter, paired in Android's Bluetooth settings

No car handy? Choose "Try a demo car".

## Develop

```bash
npm install
npm run dev
```

That runs the interface in a desktop browser, demo car included. To build the app (needs the Android SDK and Gradle 8.13+):

```bash
npm run android
```

`npm run preview` builds `preview.html`, a single file with a simulated phone and car for reviewing the app in any browser.

The APK lands in `android/app/build/outputs/apk/debug/`. Updates only install over an app signed with the same key, so keep `android/signing.jks` backed up. It is deliberately not in the repository.

`npm test` runs the protocol and logic tests, `npm run lint` the linters, `npm run build` the production build.

| Path | What it does |
| --- | --- |
| `src/js/obd/` | Adapter connection, ELM327 commands, reply parsing, demo car |
| `src/js/data/codes.js` | Trouble code explanations |
| `src/js/health.js` | Health summary from live readings and codes |
| `src/js/trips.js`, `src/js/repairs.js` | Trip statistics, trends, and whether repairs held |
| `src/js/car.js` | Connection state, polling, trip recording |
| `src/js/ui/` | Screens |
| `src/js/native.js`, `android/` | The Android app: Bluetooth, background recording, files |

## Limits

- Reads the engine side only (standard OBD-II). ABS, airbag and other maker-specific modules aren't covered.
- Trips record while connected, including with the screen off. Swiping the app away ends the connection.
- After ten minutes with the car switched off, it disconnects by itself.
