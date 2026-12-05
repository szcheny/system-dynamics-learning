// 用无头 Edge 跑 dev-ui-check.html，抓取 RESULT 行
const { spawnSync } = require('child_process');
const http = require('http');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const URL = 'http://127.0.0.1:8030/dev-ui-check.html';

function get(path) {
  return new Promise((resolve, reject) => {
    http.get('http://127.0.0.1:8030' + path, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => resolve(d));
    }).on('error', reject);
  });
}

(async () => {
  const html = await get('/dev-ui-check.html');
  console.log('dev page bytes =', html.length);

  const args = [
    '--headless=old', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    '--virtual-time-budget=15000', '--dump-dom', URL,
  ];
  const r = spawnSync(EDGE, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = (r.stdout || '') + (r.stderr || '');
  const m = out.match(/RESULT\|([^<]*)/);
  if (!m) {
    console.log('NO RESULT FOUND. tail:\n' + out.slice(-2000));
    process.exit(1);
  }
  const parts = m[1].split('|');
  parts.forEach((p) => console.log('  ' + p));
})();
