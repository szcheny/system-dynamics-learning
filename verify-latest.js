'use strict';
/** 校验前端资源与新案例的完整性。 */
const http = require('http');

function get(p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: 8030, path: p }, (res) => {
      let b = '';
      res.on('data', (c) => (b += c));
      res.on('end', () => resolve({ code: res.statusCode, body: b }));
    }).on('error', reject);
  });
}

let fail = 0;
const ck = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '  [' + x + ']' : '')); if (!c) fail++; };

(async () => {
  const html = await get('/');
  ck('modal has source box', html.body.includes('cm-source'));
  ck('modal has phase box', html.body.includes('cm-phase-box'));

  const js = await get('/assets/js/app.js');
  ck('app.js renders source', js.body.includes('cm-source-text'));
  ck('app.js rebuilds timeline', js.body.includes("querySelector('#case-modal .timeline')"));
  ck('app.js shows per-stage diagram', js.body.includes('cm-diagram'));
  ck('app.js has no stale buildForm call', !js.body.includes('buildForm('));

  const css = await get('/assets/css/styles.css');
  ck('css styles .phase-box', css.body.includes('.phase-box'));
  ck('css styles .case-source', css.body.includes('.case-source'));

  const api = JSON.parse((await get('/api/cases')).body);
  ck('total cases = 18', api.count === 18, 'count=' + api.count);
  ck('13 cases carry a source', api.cases.filter((c) => c.source).length === 13);
  ck('13 cases carry a sourceUrl', api.cases.filter((c) => c.sourceUrl).length === 13);

  api.cases.filter((c) => c.source).forEach((c) => {
    const okStages = c.dynamics.length >= 4 && c.dynamics.every((d) => d.name && d.diagram);
    const okPts = Array.isArray(c.learningPoints) && c.learningPoints.length >= 4;
    ck('detail complete: ' + c.title, okStages && okPts,
      'stages=' + c.dynamics.length + ' points=' + (c.learningPoints || []).length);
  });

  const cats = Array.from(new Set(api.cases.map((c) => c.category)));
  console.log('\nCATEGORIES (' + cats.length + '): ' + cats.join(' | '));
  console.log('FAILURES=' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('VERIFY_ERROR ' + (e && e.message)); process.exit(1); });
