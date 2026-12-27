// Updates the token tally in README.md from Claude Code session logs:
//   npm run tally -- ~/.claude/projects/<project>/<session>.jsonl
// Totals per session and day live in tally.json, so past sessions still count
// after their logs are gone. Only counts are stored, never any text.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dataFile = path.join(root, 'tally.json');
const readme = path.join(root, 'README.md');

// Rough guesses: the maker publishes no figures for this model. Wh per token.
const WH = { written: 0.0015, read: 0.0002, cached: 0.00002 };
const LITERS_PER_KWH = 5; // cooling plus power generation
const BEEF_G_PER_KWH = 80; // farm and feed energy
const BEEF_G_PER_LITER = 1 / 15; // about 15,000 L per kg, mostly rain

const data = fs.existsSync(dataFile) ? JSON.parse(fs.readFileSync(dataFile, 'utf8')) : {};

for (const file of process.argv.slice(2)) {
  const requests = new Map(); // one reply can span several lines with the same id
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue; // blank, or still being written
    }
    const { id, usage } = entry.message || {};
    if (!usage || !entry.timestamp) continue;
    const key = id || entry.uuid;
    const old = requests.get(key);
    if (!old || usage.output_tokens >= old.usage.output_tokens) requests.set(key, { usage, day: entry.timestamp.slice(0, 10) });
  }
  const days = {};
  for (const { usage, day } of requests.values()) {
    const sum = days[day] || (days[day] = { written: 0, read: 0, cached: 0 });
    sum.written += usage.output_tokens || 0;
    sum.read += (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0);
    sum.cached += usage.cache_read_input_tokens || 0;
  }
  const session = crypto.createHash('sha256').update(path.basename(file)).digest('hex').slice(0, 12);
  data[session] = days;
}
fs.writeFileSync(dataFile, `${JSON.stringify(data, null, 2)}\n`);

const byDay = {};
const total = { written: 0, read: 0, cached: 0 };
for (const days of Object.values(data)) {
  for (const [day, sum] of Object.entries(days)) {
    byDay[day] = byDay[day] || { written: 0, read: 0, cached: 0 };
    for (const kind of Object.keys(total)) {
      byDay[day][kind] += sum[kind];
      total[kind] += sum[kind];
    }
  }
}

const tokens = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1000)}K`);
const round = (n) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));
const row = (name, s) => {
  const kwh = Object.keys(WH).reduce((sum, kind) => sum + s[kind] * WH[kind], 0) / 1000;
  const liters = kwh * LITERS_PER_KWH;
  const cells = [name, tokens(s.written), tokens(s.read), tokens(s.cached), `${kwh.toFixed(1)} kWh`, `${round(liters)} L`,
    `${Math.round(kwh * BEEF_G_PER_KWH)} g`, `${round(liters * BEEF_G_PER_LITER)} g`];
  return `| ${cells.join(' | ')} |`;
};

const table = [
  '| Day (UTC) | Tokens written | New tokens read | Reread from cache | Electricity | Water | Beef, same energy | Beef, same water |',
  '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ...Object.keys(byDay).sort().map((day) => row(day, byDay[day])),
  row('**Total**', total),
].join('\n');

const text = fs.readFileSync(readme, 'utf8');
const marks = /(<!-- tally -->\n)[\s\S]*?(\n<!-- \/tally -->)/;
if (!marks.test(text)) throw new Error('README.md has no tally markers');
fs.writeFileSync(readme, text.replace(marks, (_, start, end) => start + table + end));
console.log(table);
