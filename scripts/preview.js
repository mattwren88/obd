// Builds preview.html: the whole interface in one file, with a pretend phone
// and car, for reviewing the app in any browser. Nothing is saved.
const fs = require('fs');
const path = require('path');
const { buildSync } = require('esbuild');

const root = path.join(__dirname, '..');
const read = (file, encoding) => fs.readFileSync(path.join(root, file), encoding);
const css = read('assets/css/main.css', 'utf8').replace(/url\(["']?\.\.\/fonts\/([\w-]+\.woff2)["']?\)/g,
  (_, name) => `url(data:font/woff2;base64,${read(`assets/fonts/${name}`).toString('base64')})`);
const js = buildSync({
  entryPoints: [path.join(root, 'src/js/preview.js')], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false,
}).outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

const html = read('index.html', 'utf8')
  .replace(/<title>.*<\/title>/, `<title>Dashlight preview</title>\n  <meta name="claude:search" content="Interactive preview of Dashlight, an Android car diagnostics (OBD-II) app. Connect to a simulated car, read explained trouble codes, watch live gauges and browse scan and trip history. Nothing is saved.">`)
  .replace(', viewport-fit=cover', '')
  .replace(/\s*<link rel="(manifest|icon)"[^>]*>/g, '')
  .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${css}</style>`)
  .replace(/<script src[^>]*><\/script>/, () => `<script>${js}</script>`);
fs.writeFileSync(path.join(root, 'preview.html'), html);
