const fs = require('fs');
const path = require('path');

// Fonts are bundled so the app works with no signal.
const files = [
  ['barlow', 400], ['barlow', 600],
  ['barlow-semi-condensed', 500], ['barlow-semi-condensed', 600],
];
const out = path.join(__dirname, '../assets/fonts');
fs.mkdirSync(out, { recursive: true });
for (const [family, weight] of files) {
  const name = `${family}-latin-${weight}-normal.woff2`;
  const src = path.join(__dirname, `../node_modules/@fontsource/${family}/files/${name}`);
  fs.copyFileSync(src, path.join(out, `${family}-${weight}.woff2`));
}
