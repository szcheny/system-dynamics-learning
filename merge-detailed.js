'use strict';
/**
 * 把"详细展示"所需的结构化字段（研究背景 / 存量流量 / 情景结果 /
 * 数据说明 / 学习要点）合并进案例库。
 *
 * 数据来源：
 *   data-detailed.js   —— 5 个原始种子案例的补充内容
 *   data-research-a.json / data-research-b.json —— 13 个最新研究案例的补充内容
 *
 * 合并方式：读取现有案例 → 合并补充字段 → 以同一 id 回写 POST /api/cases
 * （服务端对已存在 id 执行更新，因此不会产生重复案例）。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const DIR = __dirname;
const PORT = Number(process.env.PORT || 8030);

function readJson(file) {
  const p = path.join(DIR, file);
  if (!fs.existsSync(p)) return null;
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) {
    console.error('PARSE_ERROR ' + file + ': ' + e.message);
    return null;
  }
}

function get(p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (res) => {
      let b = '';
      res.on('data', (c) => (b += c));
      res.on('end', () => resolve(JSON.parse(b)));
    }).on('error', reject);
  });
}

function post(obj) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(obj);
    const req = http.request(
      { host: '127.0.0.1', port: PORT, path: '/api/cases', method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(payload) } },
      (res) => {
        let b = '';
        res.on('data', (c) => (b += c));
        res.on('end', () => resolve({ code: res.statusCode, body: b }));
      }
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

(async () => {
  const current = await get('/api/cases');
  const byId = {};
  current.cases.forEach((c) => { byId[c.id] = c; });

  const patches = [];
  const seeds = require('./data-detailed.js');
  seeds.forEach((p) => patches.push(p));

  ['data-research-a.json', 'data-research-b.json'].forEach((f) => {
    const arr = readJson(f);
    if (!arr) { console.log('SKIP (missing/invalid): ' + f); return; }
    if (!Array.isArray(arr)) { console.log('SKIP (not an array): ' + f); return; }
    arr.forEach((p) => patches.push(p));
    console.log('LOADED ' + f + ' -> ' + arr.length + ' cases');
  });

  let merged = 0;
  let missing = 0;
  let dangling = 0;
  for (const p of patches) {
    const base = byId[p.id];
    if (!base) { console.log('MISSING_IN_STORE ' + p.id); missing++; continue; }

    // 校验：流量的 from/to 必须指向已定义的存量，否则结构图会出现悬空引用。
    const stockNames = (p.stocks || []).map((s) => s.name);
    (p.flows || []).forEach((f) => {
      [f.from, f.to].forEach((ref) => {
        if (ref && stockNames.indexOf(ref) < 0) {
          console.log('DANGLING_REF  ' + p.id + ' | ' + f.name + ' | ' + ref + '（未列入存量）');
          dangling++;
        }
      });
    });

    const payload = Object.assign({}, base, {
      background: p.background,
      stocks: p.stocks,
      flows: p.flows,
      scenarios: p.scenarios,
      dataNote: p.dataNote,
      lesson: p.lesson,
    });
    const r = await post(payload);
    if (r.code === 200 && r.body.includes('"ok":true')) merged++;
    else console.log('FAIL ' + p.id + ' ' + r.code + ' ' + r.body);
  }

  const after = await get('/api/cases');
  const full = after.cases.filter((c) =>
    c.background && c.lesson && c.dataNote &&
    Array.isArray(c.stocks) && c.stocks.length &&
    Array.isArray(c.flows) && c.flows.length &&
    Array.isArray(c.scenarios) && c.scenarios.length);
  console.log('\nPATCHED=' + merged + '/' + patches.length + '  MISSING=' + missing + '  DANGLING_REFS=' + dangling);
  console.log('TOTAL_CASES=' + after.count + '  FULLY_DETAILED=' + full.length);
  const avg = after.cases.reduce((a, c) =>
    a + (c.stocks ? c.stocks.length : 0) + (c.flows ? c.flows.length : 0) +
        (c.scenarios ? c.scenarios.length : 0) + (c.learningPoints ? c.learningPoints.length : 0), 0);
  console.log('TOTAL_STRUCTURED_ITEMS=' + avg);
  process.exit(merged === patches.length && missing === 0 ? 0 : 1);
})().catch((e) => { console.error('MERGE_ERROR ' + (e && e.message)); process.exit(1); });
