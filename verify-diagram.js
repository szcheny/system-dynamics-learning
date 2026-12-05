'use strict';
/** 校验图示功能：静态资源、元素挂载点、CSS 动画规则。 */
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
  const dj = await get('/assets/js/diagram.js');
  ck('diagram.js 可访问', dj.code === 200, dj.code + ' / ' + dj.body.length + ' bytes');
  ck('diagram.js 导出 SDDiagram', dj.body.includes('global.SDDiagram'));
  ck('diagram.js 含 stockFlow', dj.body.includes('function stockFlow'));
  ck('diagram.js 含 behavior', dj.body.includes('function behavior'));
  ck('diagram.js 含 loop', dj.body.includes('function loop'));

  const html = await get('/');
  ['cm-diagram-block', 'cm-sf', 'cm-bh', 'cm-loop-r', 'cm-loop-b', 'cm-play', 'cm-play-reset', 'cm-diag-stage']
    .forEach((id) => ck('HTML 挂载点 ' + id, html.body.includes('id="' + id + '"')));
  ck('HTML 引入 diagram.js', html.body.includes('assets/js/diagram.js'));
  ck('HTML 引入顺序正确（diagram 在 app 之前）',
    html.body.indexOf('assets/js/diagram.js') > -1 &&
    html.body.indexOf('assets/js/diagram.js') < html.body.indexOf('assets/js/app.js'));
  ck('HTML SVG 下载按钮', html.body.includes('id="cm-svg-dl"'));
  ck('HTML 旧的静态回路区块已移除（由动态回路取代）', !html.body.includes('class="study-loop"'));

  const app = await get('/assets/js/app.js');
  ck('app.js 调用 renderDiagrams', app.body.includes('renderDiagrams(c)'));
  ck('app.js 调用 stockFlow', app.body.includes('SDDiagram.stockFlow'));
  ck('app.js 调用 behavior', app.body.includes('SDDiagram.behavior'));
  ck('app.js 调用 loop', app.body.includes('SDDiagram.loop'));
  ck('app.js 播放控制 togglePlayback', app.body.includes('function togglePlayback'));
  ck('app.js 停止播放 stopPlayback', app.body.includes('function stopPlayback'));
  ck('app.js 播放按钮已绑定', app.body.includes("getElementById('cm-play')"));
  ck('app.js 关闭弹窗停止播放', app.body.includes('stopPlayback();'));
  ck('app.js 阶段切换同步图示', app.body.includes('state.sf.setStage'));
  ck('app.js 支持导出 SVG', app.body.includes('cm-svg-dl') && app.body.includes('XMLSerializer'));

  const css = await get('/assets/css/styles.css');
  ['.sf-node', '.sf-trace', '.sf-box', '.sf-flow.hot', '.bh-line', '.bh-cursor', '.lp-spin', '.lp-trace', '.diag-block', '@keyframes sfFlow', '@keyframes lpSpin']
    .forEach((s) => ck('CSS 规则 ' + s, css.body.includes(s)));

  console.log('\nFAILURES=' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('VERIFY_ERROR ' + (e && e.message)); process.exit(1); });
