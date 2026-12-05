const { spawnSync } = require('child_process');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const BASE = 'http://127.0.0.1:8030';
const r = spawnSync(EDGE, ['--headless=old', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
  '--virtual-time-budget=15000', '--dump-dom', BASE + '/dev-param-check.html'],
  { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const out = (r.stdout || '') + (r.stderr || '');
const m = out.match(/RESULT\|([^<]*)/);
if (!m) { console.log('NO RESULT\n' + out.slice(-1500)); process.exit(1); }
m[1].split('|').forEach((p) => console.log('  ' + p));
