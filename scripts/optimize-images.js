const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const src = path.join(__dirname, '../src/img/icon.svg');
const out = path.join(__dirname, '../assets/img');
fs.mkdirSync(out, { recursive: true });
fs.copyFileSync(src, path.join(out, 'icon.svg'));

Promise.all([192, 512].map((size) => sharp(src, { density: 300 })
  .resize(size, size)
  .png({ compressionLevel: 9 })
  .toFile(path.join(out, `icon-${size}.png`))))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
