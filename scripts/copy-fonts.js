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
const modules = path.join(__dirname, '../node_modules');
fs.copyFileSync(path.join(modules, '@fontsource/barlow-condensed/files/barlow-condensed-latin-700-italic.woff2'), path.join(out, 'barlow-condensed-700-italic.woff2'));
fs.copyFileSync(path.join(modules, 'dseg/fonts/DSEG7-Classic/DSEG7Classic-BoldItalic.woff2'), path.join(out, 'dseg7.woff2'));
// Both font licenses ask to travel with the fonts.
fs.copyFileSync(path.join(modules, '@fontsource/barlow-condensed/LICENSE'), path.join(out, 'barlow-LICENSE.txt'));
fs.copyFileSync(path.join(modules, 'dseg/DSEG-LICENSE.txt'), path.join(out, 'dseg-LICENSE.txt'));
