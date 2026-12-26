# Dashlight

Car diagnostics in the browser: plain-English trouble codes, live gauges, and scan and trip history. No ads, no account; data stays on the phone.

## What you need

- An Android phone with Chrome 138 or newer (the first version that can use classic Bluetooth serial devices)
- An ELM327-compatible classic Bluetooth adapter, paired in Android's Bluetooth settings
- The app served over HTTPS. Chrome blocks Bluetooth on plain HTTP pages

No car handy? Choose "Try a demo car".

## Develop

```bash
npm install
npm run dev
```

`npm test` runs the protocol and logic tests, `npm run lint` the linters, `npm run build` the production build.

| Path | What it does |
| --- | --- |
| `src/js/obd/` | Adapter connection, ELM327 commands, reply parsing, demo car |
| `src/js/data/codes.js` | Trouble code explanations |
| `src/js/insights.js` | Observations drawn from live readings |
| `src/js/car.js` | Connection state, polling, trip recording |
| `src/js/ui/` | Screens |

## Publish

Pushing to `main` builds and deploys to GitHub Pages, once Pages is set to "GitHub Actions" in the repository settings.

## Limits

- Reads the engine side only (standard OBD-II). ABS, airbag and other maker-specific modules aren't covered.
- Trips record only while the app is open on screen.
