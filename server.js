'use strict';

/**
 * Static file + JSON API server for the System Dynamics learning page.
 *
 * Endpoints:
 *   GET    /              -> public/index.html (the learning page)
 *   GET    /api/cases     -> { ok: true, count, cases[] }
 *   GET    /api/cases/:id -> { ok: true, case }
 *   POST   /api/cases     -> add a case, or update it when the id already exists
 *   DELETE /api/cases/:id -> remove a case (admin token required)
 *
 * Web root is public/, so the page and its relative assets
 * (assets/css/styles.css, assets/js/app.js) resolve as expected.
 *
 * Persistence: added cases are written to data/uploads/cases.json and merged
 * over the seed catalogue (data.js) on every boot.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const { all: allSeedCases } = require('./data');

const ROOT = __dirname;                       // project root
const PUBLIC = path.join(ROOT, 'public');     // web root
const UPLOADS = path.join(ROOT, 'data', 'uploads');
const DATA_FILE = path.join(UPLOADS, 'cases.json');
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'admin-secret-token';

// --- Static file serving with MIME types --------------------------------
const REXT = /\.(?:html?|css|js|mjs|map|json|svg|png|jpe?g|gif|webp|ico|woff2?)$/i;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function readFileSyncSafe(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch (_) { return null; }
}

function serveStatic(res, reqUrl) {
  let pathname;
  try { pathname = decodeURIComponent(url.parse(reqUrl).pathname || '/'); } catch (_) { pathname = '/'; }
  if (pathname === '/' || pathname === '') pathname = '/index.html';

  // Resolve strictly inside PUBLIC (no traversal).
  const abs = path.resolve(PUBLIC, '.' + pathname);
  if (abs !== PUBLIC && !abs.startsWith(PUBLIC + path.sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  fs.stat(abs, (err, stat) => {
    if (err || !stat.isFile() || !REXT.test(abs)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(abs).pipe(res);
  });
}

// --- Persistence: merge added cases over the seed on boot ----------------
const stored = readFileSyncSafe(DATA_FILE);
let persisted = [];
if (stored) {
  try {
    const parsed = JSON.parse(stored);
    persisted = Array.isArray(parsed) ? parsed : Array.isArray(parsed.cases) ? parsed.cases : [];
  } catch (_) { persisted = []; }
}

const SEED = allSeedCases();

function loadStore() {
  const byId = {};
  const merged = [];
  SEED.forEach((r) => { byId[r.id] = r; merged.push(r); });
  persisted.forEach((r) => {
    if (!r || !r.id) return;
    if (byId[r.id]) {
      Object.assign(byId[r.id], r);          // persisted version wins
    } else {
      byId[r.id] = r;
      merged.push(r);                         // newly added case survives restart
    }
  });
  return merged;
}

function saveStore(list) {
  try {
    fs.mkdirSync(UPLOADS, { recursive: true });
    const tmp = path.join(UPLOADS, 'cases.' + Date.now() + '.tmp');
    fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
    try { fs.renameSync(tmp, DATA_FILE); } catch (_) { try { fs.writeFileSync(DATA_FILE, JSON.stringify(list, null, 2)); } catch (__) {} }
  } catch (_) { /* keep serving from memory */ }
}

let cases = loadStore();

// --- POST body reader ---------------------------------------------------
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString().trim();
      if (!raw) return resolve({ ok: false, errors: [['msg', 'Empty request body.']] });
      try { resolve(JSON.parse(raw)); } catch (_) { resolve({ ok: false, errors: [['msg', 'Body is not valid JSON.']] }); }
    });
    req.on('error', reject);
  });
}

// --- API: add / update a case --------------------------------------------
function handleAddCase(body) {
  if (!body || typeof body !== 'object') {
    return { ok: false, errors: [['msg', 'Request body must be a JSON object (the case record).']] };
  }

  const id =
    body.id === undefined || body.id === null ? '' : typeof body.id === 'string' ? body.id : String(body.id);
  if (!id.trim()) return { ok: false, errors: [['id', 'An id is required (string, unique).']] };
  if (typeof body.title !== 'string' || !String(body.title).trim()) {
    return { ok: false, errors: [['title', 'Title is required (string).']] };
  }

  const dynamics =
    body.dynamics === undefined || body.dynamics === null ? [] : Array.isArray(body.dynamics) ? body.dynamics : [];
  for (const step of dynamics) {
    if (!step || typeof step.name !== 'string' || typeof step.diagram !== 'string') {
      return { ok: false, errors: [['dynamics', 'Each step needs a string "name" and "diagram".']] };
    }
  }
  if (dynamics.length === 0) {
    return { ok: false, errors: [['dynamics', 'Provide at least one dynamics step.']] };
  }

  const existing = cases.find((c) => c.id === id);
  if (existing) {
    if (typeof body.title === 'string') existing.title = body.title;
    if (typeof body.titleEn === 'string') existing.titleEn = body.titleEn;
    if (typeof body.category === 'string') existing.category = body.category;
    if (typeof body.emoji === 'string') existing.emoji = body.emoji;
    if (typeof body.short === 'string') existing.short = body.short;
    if (typeof body.detail === 'string') existing.detail = body.detail;
    if (typeof body.source === 'string') existing.source = body.source;
    if (typeof body.sourceUrl === 'string') existing.sourceUrl = body.sourceUrl;
    if (typeof body.background === 'string') existing.background = body.background;
    if (typeof body.dataNote === 'string') existing.dataNote = body.dataNote;
    if (typeof body.lesson === 'string') existing.lesson = body.lesson;
    if (Array.isArray(body.stocks)) existing.stocks = body.stocks;
    if (Array.isArray(body.flows)) existing.flows = body.flows;
    if (Array.isArray(body.scenarios)) existing.scenarios = body.scenarios;
    existing.learningPoints = Array.isArray(body.learningPoints) ? body.learningPoints : [];
    existing.dynamics = dynamics;
    existing.updatedAt = Date.now();
  } else {
    cases.push({
      id,
      title: String(body.title),
      titleEn: typeof body.titleEn === 'string' ? body.titleEn : String(body.title),
      category: typeof body.category === 'string' ? body.category : '未分类 / Uncategorized',
      emoji: typeof body.emoji === 'string' ? body.emoji : '📌',
      short: typeof body.short === 'string' ? body.short : '',
      detail: typeof body.detail === 'string' ? body.detail : '',
      source: typeof body.source === 'string' ? body.source : '',
      sourceUrl: typeof body.sourceUrl === 'string' ? body.sourceUrl : '',
      background: typeof body.background === 'string' ? body.background : '',
      dataNote: typeof body.dataNote === 'string' ? body.dataNote : '',
      lesson: typeof body.lesson === 'string' ? body.lesson : '',
      stocks: Array.isArray(body.stocks) ? body.stocks : [],
      flows: Array.isArray(body.flows) ? body.flows : [],
      scenarios: Array.isArray(body.scenarios) ? body.scenarios : [],
      learningPoints: Array.isArray(body.learningPoints) ? body.learningPoints : [],
      dynamics,
      createdAt: typeof body.createdAt === 'number' ? body.createdAt : Date.now(),
    });
  }

  saveStore(cases);
  return { ok: true, id, count: cases.length, updated: !!existing };
}

// --- HTTP handler -------------------------------------------------------
const server = http.createServer(async (req, res) => {
  const reqUrl = url.parse(req.url, '');
  const method = req.method.toUpperCase();
  const pathname = reqUrl.pathname || '/';
  res.setHeader('X-Powered-By', 'Node.js');

  // ---- API routes first (must not be swallowed by the static handler) ----
  if (pathname === '/api/cases' && method === 'GET') {
    return send(res, 200, { ok: true, count: cases.length, cases });
  }

  if (pathname === '/api/cases' && method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const result = handleAddCase(body);
      return send(res, result.ok ? 200 : 400, result);
    } catch (e) {
      return send(res, 400, { ok: false, errors: [['msg', 'Bad request: ' + (e && e.message)]] });
    }
  }

  if (pathname.startsWith('/api/cases/') && (method === 'GET' || method === 'DELETE')) {
    const id = decodeURIComponent(pathname.slice('/api/cases/'.length));
    if (method === 'GET') {
      const found = cases.find((c) => c.id === id);
      return found ? send(res, 200, { ok: true, id, case: found }) : send(res, 404, { ok: false, errors: [['msg', 'Not found: ' + id]] });
    }
    const token = req.headers['x-admin-token'] || req.headers['admin-token'];
    if (token !== ADMIN_TOKEN) return send(res, 401, { ok: false, errors: [['msg', 'Admin token required.']] });
    const idx = cases.findIndex((c) => c.id === id);
    if (idx === -1) return send(res, 404, { ok: false, errors: [['msg', 'Not found: ' + id]] });
    cases.splice(idx, 1);
    saveStore(cases);
    return send(res, 200, { ok: true, deleted: id, count: cases.length });
  }

  if (pathname.startsWith('/api/')) {
    return send(res, 404, { ok: false, errors: [['msg', 'Not found: ' + pathname]] });
  }

  // ---- Static assets ----
  if (method === 'GET' || method === 'HEAD') return serveStatic(res, req.url);

  return send(res, 404, { ok: false, errors: [['msg', 'Not found: ' + pathname]] });
});

function send(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

if (require.main === module) {
  const port = process.env.PORT || 8030;
  server.listen(port, () => {
    console.log('System Dynamics learning server: http://localhost:' + port);
    console.log('Cases loaded: ' + cases.length);
  });
}

module.exports = { server, cases, ADMIN_TOKEN, loadStore, saveStore };
