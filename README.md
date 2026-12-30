# Dashlight

Car diagnostics for Android: plain-English trouble codes, a health summary, live gauges with a drive mode, trends across trips, a repair log, maintenance reminders, three themes, automatic connection, and automatic backup to Google Drive. No ads, no account; data stays on the phone.

**Install:** open [dashlight-1.5.apk](https://github.com/mattwren88/obd/raw/claude/kind-brown-itzifv/download/dashlight-1.5.apk) on an Android 10 or newer phone.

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
| `src/scss/main.scss` | Styles; each theme is an entry in `$looks` |
| `src/js/native.js`, `android/` | The Android app: Bluetooth, background recording, files |

## Limits

- Reads the engine side only (standard OBD-II). ABS, airbag and other maker-specific modules aren't covered.
- Trips record while connected, including with the screen off. Swiping the app away ends the connection, unless a stereo is picked under automatic connection.
- After ten minutes with the car switched off, it disconnects by itself.

## What it took to build

Dashlight is written with Claude Code. This is a running tally of the AI work behind it.

<!-- tally -->
| Day (UTC) | Tokens written | New tokens read | Reread from cache | Electricity | Water | Beef, same energy | Beef, same water |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-26 | 235K | 1.1M | 17.1M | 0.9 kWh | 4.6 L | 73 g | 0.3 g |
| 2026-12-27 | 26K | 774K | 5.1M | 0.3 kWh | 1.5 L | 24 g | 0.1 g |
| 2026-12-28 | 1K | 292K | 409K | 0.1 kWh | 0.3 L | 5 g | 0.0 g |
| 2026-12-29 | 1K | 302K | 412K | 0.1 kWh | 0.3 L | 6 g | 0.0 g |
| 2026-12-30 | 12K | 138K | 1.5M | 0.1 kWh | 0.4 L | 6 g | 0.0 g |
| **Total** | 274K | 2.6M | 24.5M | 1.4 kWh | 7.1 L | 113 g | 0.5 g |
<!-- /tally -->

Token counts come from the session logs. The rest is a rough estimate that could be off several times over, since there are no published energy figures for the model: it assumes 1.5 Wh per 1,000 tokens written, 0.2 Wh per 1,000 read, 0.02 Wh per 1,000 reread from cache, and 5 L of water per kWh. Beef is counted at about 80 g per kWh of farm and feed energy, and 15,000 L of water per kg, most of it rain. App builds and tests aren't included.

To update it: `npm run tally -- path/to/session.jsonl`. Counts from earlier sessions are kept in `tally.json`.
