/**
 * inventory.js —— 「进销存」系统动力学实验台（零依赖）
 *
 * 1) simulate():  真实数值推演 —— 存量（现货库存 / 在途库存 / 退货待处理 / 累计缺货）
 *                  流量（采购下单 / 采购到货 / 销售出库 / 客户退货 / 退货处理 / 缺货损失）
 *                  全部按离散时间（天）积分，可复现（种子化随机数）。
 * 2) timeChart(): 纯 SVG 时序图（折线 + 柱状 + 悬停十字线与数值提示）。
 * 3) DOM 层：把参数滑块、策略按钮、指标卡、图表与「十步精读」讲解联动起来。
 */
(function (root) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';

  /* ============================ 工具 ============================ */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(rnd) {
    let u = 0, v = 0;
    while (u === 0) u = rnd();
    while (v === 0) v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  function mean(a) { return a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0; }
  function variance(a) {
    if (!a.length) return 0;
    const m = mean(a);
    return mean(a.map((x) => (x - m) * (x - m)));
  }
  function svgEl(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    if (attrs) {
      for (const k in attrs) {
        if (attrs[k] === null || attrs[k] === undefined) continue;
        e.setAttribute(k, String(attrs[k]));
      }
    }
    if (parent) parent.appendChild(e);
    return e;
  }
  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }
  function num(v, d) { return isFinite(v) ? v : (d || 0); }
  function fmt(v, digits) {
    const n = Number(v) || 0;
    const d = digits === undefined ? 1 : digits;
    if (Math.abs(n) >= 100000) return (n / 10000).toFixed(1) + '万';
    if (Math.abs(n) >= 10000) return (n / 10000).toFixed(2) + '万';
    return n.toFixed(d);
  }
  function money(v) {
    const n = Math.round(Number(v) || 0);
    if (Math.abs(n) >= 10000) return (n / 10000).toFixed(2) + ' 万元';
    return n.toLocaleString('zh-CN') + ' 元';
  }

  /* ============================ 模型参数 ============================ */
  const DEFAULTS = {
    days: 90,             // 推演天数
    demandMean: 100,      // 日均需求（件/天）
    demandVol: 25,        // 需求标准差（件/天）
    autocorr: 0.35,       // 需求自相关系数（0=纯随机，接近1=可预测）
    leadTime: 7,          // 采购提前期（天）—— 延迟是结构的一部分
    coverDays: 3,         // 覆盖天数（库存目标中的缓冲）
    safetyZ: 0,           // 安全库存 = z × σ × √(提前期+1)
    holdingCost: 1.2,     // 每件每天的持有成本
    stockoutCost: 8,      // 每件缺货的惩罚（利润损失 + 客户流失）
    returnRate: 0.03,     // 客户退货率
    scrapRate: 0.2,       // 退货中无法再销售的报废比例
    orderCost: 60,        // 每次下单的固定成本
    maWindow: 5,          // 移动平均窗口（平滑策略）
    weeklyInterval: 7,    // 批量订货周期（周策略）
    moq: 0,              // 最小起订量（件）：凑整订货 → 锯齿振荡
    strategy: 'daily',    // daily | ma | weekly
    seed: 20260904,
  };

  const STRATEGIES = {
    daily:  { label: '每日订货（基准）', desc: '每天按「库存位置缺口」补货到目标水位。信息即时，反应最快 —— 但也最容易过度反应。' },
    ma:     { label: '移动平均平滑', desc: '订货依据最近若干天的平均需求，而不是今天的瞬时库存缺口。改的是「信息结构」，不是参数。' },
    weekly: { label: '每周批量订货', desc: '每 7 天才下一次单，一次补足缺口。把「决策节奏」变慢，库存与订货的波动被放大。' },
  };

  /* ============================ 数值仿真 ============================ */
  /**
   * @param {object} over 覆盖 DEFAULTS 的参数
   * @returns {object} { days, rows, metrics, params }
   */
  function simulate(over) {
    const cfg = Object.assign({}, DEFAULTS, over || {});
    const days = Math.max(7, Math.round(cfg.days));
    const L = Math.max(1, Math.round(cfg.leadTime));   // 实物供货不可能 0 天到货
    const rnd = mulberry32(cfg.seed >>> 0);

    /* --- 外生需求：AR(1) 波动过程 --- */
    const demand = [];
    let dev = 0;
    const rho = Math.max(-0.95, Math.min(0.95, cfg.autocorr));
    const innov = cfg.demandVol * Math.sqrt(Math.max(1e-6, 1 - rho * rho));
    for (let t = 0; t < days; t++) {
      dev = rho * dev + gauss(rnd) * innov;
      demand.push(Math.max(0, cfg.demandMean + dev));
    }

    const st = cfg.strategy;
    const safety = cfg.safetyZ * cfg.demandVol * Math.sqrt(L + 1);
    const targetBase = cfg.demandMean * (L + cfg.coverDays);

    /* --- 初始状态：按目标水位起步（系统处在平衡态） --- */
    let onHand = targetBase + safety;
    let onOrder = 0;            // 在途（已下单未到货）
    let returnsStock = 0;       // 退货待处理
    let lostCum = 0;            // 累计缺货
    let shippedCum = 0;
    let shippedPrev = 0;
    const arrivals = new Array(days + L + 4).fill(0);

    let cumHold = 0, cumStockout = 0, cumOrder = 0;
    let orderCount = 0, stockoutDays = 0, zeroOrderDays = 0;
    const rows = [];

    for (let t = 0; t < days; t++) {
      const D = demand[t];

      /* 流量①：采购到货 —— 延迟 L 天后到达 */
      const arrival = arrivals[t];
      onHand += arrival;
      onOrder -= arrival;

      /* 流量②：退货处理 —— 退货待处理当周期结清（1 天处理期），其中报废部分损失 */
      const processed = returnsStock;
      returnsStock = 0;
      onHand += processed * (1 - cfg.scrapRate);

      /* 流量③：销售出库 / 流量④：缺货损失 */
      const shipped = Math.min(onHand, D);
      onHand -= shipped;
      const lost = D - shipped;
      lostCum += lost;
      shippedCum += shipped;
      if (lost > 0.001) stockoutDays++;
      cumStockout += lost * cfg.stockoutCost;

      /* 流量⑤：客户退货入库（基于昨日销量，1 天回程） */
      returnsStock += cfg.returnRate * shippedPrev;
      shippedPrev = shipped;

      /* --- 决策：订货量（信息结构差异体现在这里） --- */
      const IP = onHand + onOrder;           // 库存位置
      let target = targetBase + safety;
      let order = 0;

      if (st === 'ma') {
        const w = Math.max(1, Math.round(cfg.maWindow));
        const from = Math.max(0, t - w);
        const slice = demand.slice(from, t);   // 只用「已经发生过」的需求
        const fc = slice.length ? mean(slice) : cfg.demandMean;
        target = fc * (L + cfg.coverDays) + safety;
        order = Math.max(0, target - IP);
      } else if (st === 'weekly') {
        const iv = Math.max(1, Math.round(cfg.weeklyInterval));
        if (t % iv === 0) {
          target = cfg.demandMean * (L + cfg.coverDays + iv - 1) + safety;
          order = Math.max(0, target - IP);
        }
      } else {
        order = Math.max(0, target - IP);
      }

      order = Math.max(0, Math.round(order));
      const moq = Math.max(0, Math.round(cfg.moq || 0));
      if (moq > 0 && order > 0) order = Math.ceil(order / moq) * moq;   // 凑整起订量 → 锯齿振荡
      if (order > 0) { orderCount++; cumOrder += cfg.orderCost; }
      else zeroOrderDays++;
      arrivals[t + L] += order;
      onOrder += order;

      /* --- 成本与记录 --- */
      cumHold += onHand * cfg.holdingCost;
      rows.push({
        t: t + 1,
        demand: D,
        shipped,
        lost,
        order,
        arrival,
        onHand,
        onOrder,
        returnsStock,
        lostCum,
        inventoryPosition: IP,
        target,
        cumHold,
        cumStockout,
        cumOrder,
        cumTotal: cumHold + cumStockout + cumOrder,
      });
    }

    const orders = rows.map((r) => r.order);
    const dem = rows.map((r) => r.demand);
    const avgInv = mean(rows.map((r) => r.onHand));
    const totalDemand = dem.reduce((s, x) => s + x, 0);
    const varD = variance(dem);
    const varO = variance(orders);
    const fill = totalDemand > 0 ? shippedCum / totalDemand : 1;

    const metrics = {
      totalCost: cumHold + cumStockout + cumOrder,
      holdingCost: cumHold,
      stockoutCost: cumStockout,
      orderCost: cumOrder,
      fillRate: fill,
      stockoutRate: 1 - fill,
      lostUnits: lostCum,
      avgInventory: avgInv,
      turnover: avgInv > 0 ? totalDemand / avgInv : 0,
      bullwhip: varD > 0 ? varO / varD : 1,
      orderCount,
      stockoutDays,
      zeroOrderDays,
      totalDemand,
      shipped: shippedCum,
      avgOrder: mean(orders),
    };

    return { days, rows, metrics, params: cfg, strategy: st };
  }

  /* ============================ 时序图 ============================ */
  /**
   * @param {HTMLElement} host
   * @param {object} spec {
   *   series: [{name, color, data:[], type:'line'|'bar', dash, fill, width}],
   *   x: [labels], height, yLabel, refLines:[{value,label,color}], bands:[{from,to,color,label}]
   * }
   */
  function timeChart(host, spec) {
    if (!host) return;
    clear(host);
    const W = 780, H = spec.height || 250;
    const padL = 56, padR = 18, padT = 16, padB = 32;
    const iw = W - padL - padR, ih = H - padT - padB;
    const n = (spec.x && spec.x.length) || 0;
    if (!n) return;

    const series = spec.series || [];
    let ymin = 0, ymax = 0;
    series.forEach((s) => {
      s.data.forEach((v) => {
        if (!isFinite(v)) return;
        if (v < ymin) ymin = v;
        if (v > ymax) ymax = v;
      });
    });
    if (ymax === ymin) ymax = ymin + 1;
    const span = ymax - ymin;
    ymax += span * 0.08;
    if (ymin < 0) ymin -= span * 0.08;

    const X = (i) => padL + (n === 1 ? iw / 2 : (i * iw) / (n - 1));
    const Y = (v) => padT + ih - ((v - ymin) / (ymax - ymin)) * ih;

    const svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'inv-svg', preserveAspectRatio: 'xMidYMid meet' }, host);

    /* 背景带（如「缺货区」） */
    (spec.bands || []).forEach((b) => {
      const y1 = Y(b.to), y2 = Y(b.from);
      svgEl('rect', { x: padL, y: Math.min(y1, y2), width: iw, height: Math.abs(y2 - y1), fill: b.color, opacity: b.opacity || 0.14 }, svg);
      if (b.label) {
        svgEl('text', { x: padL + 6, y: Math.min(y1, y2) + 13, class: 'inv-band-label' }, svg).textContent = b.label;
      }
    });

    /* 网格与 Y 轴刻度 */
    const ticks = 4;
    for (let k = 0; k <= ticks; k++) {
      const v = ymin + ((ymax - ymin) * k) / ticks;
      const y = Y(v);
      svgEl('line', { x1: padL, y1: y, x2: padL + iw, y2: y, class: 'inv-grid' }, svg);
      svgEl('text', { x: padL - 8, y: y + 4, class: 'inv-axis', 'text-anchor': 'end' }, svg).textContent = fmt(v, 0);
    }
    svgEl('line', { x1: padL, y1: padT, x2: padL, y2: padT + ih, class: 'inv-axis-line' }, svg);
    svgEl('line', { x1: padL, y1: padT + ih, x2: padL + iw, y2: padT + ih, class: 'inv-axis-line' }, svg);
    if (spec.yLabel) {
      svgEl('text', { x: 12, y: padT + ih / 2, class: 'inv-axis-title', transform: 'rotate(-90 12 ' + (padT + ih / 2) + ')' }, svg).textContent = spec.yLabel;
    }

    /* 参考线（目标水位等） */
    (spec.refLines || []).forEach((rl) => {
      const y = Y(rl.value);
      svgEl('line', { x1: padL, y1: y, x2: padL + iw, y2: y, class: 'inv-ref', stroke: rl.color || '#94a3b8' }, svg);
      if (rl.label) {
        svgEl('text', { x: padL + iw - 4, y: y - 5, class: 'inv-ref-label', 'text-anchor': 'end', fill: rl.color || '#94a3b8' }, svg).textContent = rl.label;
      }
    });

    /* 柱状系列（先画，压在折线之下） */
    const barSeries = series.filter((s) => s.type === 'bar');
    barSeries.forEach((s) => {
      const bw = Math.max(1.5, Math.min(16, (iw / n) * 0.62));
      s.data.forEach((v, i) => {
        if (!isFinite(v)) return;
        const y = Y(v), y0 = Y(Math.max(0, ymin));
        svgEl('rect', {
          x: X(i) - bw / 2, y: Math.min(y, y0), width: bw,
          height: Math.max(0.5, Math.abs(y0 - y)), fill: s.color, opacity: s.opacity || 0.72, rx: 1.5,
        }, svg);
      });
    });

    /* 折线系列 */
    series.filter((s) => s.type !== 'bar').forEach((s) => {
      let d = '';
      s.data.forEach((v, i) => {
        if (!isFinite(v)) return;
        d += (d ? ' L ' : 'M ') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1);
      });
      if (s.fill) {
        const area = d + ' L ' + X(n - 1).toFixed(1) + ' ' + Y(Math.max(0, ymin)).toFixed(1) + ' L ' + X(0).toFixed(1) + ' ' + Y(Math.max(0, ymin)).toFixed(1) + ' Z';
        svgEl('path', { d: area, fill: s.color, opacity: 0.12 }, svg);
      }
      svgEl('path', { d: d, fill: 'none', stroke: s.color, 'stroke-width': s.width || 2, 'stroke-dasharray': s.dash || null, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
    });

    /* X 轴刻度 */
    const stepX = Math.max(1, Math.round(n / 8));
    for (let i = 0; i < n; i += stepX) {
      svgEl('text', { x: X(i), y: padT + ih + 16, class: 'inv-axis', 'text-anchor': 'middle' }, svg).textContent = spec.x[i];
    }

    /* 图例 */
    let lx = padL + 4;
    series.forEach((s) => {
      const g = svgEl('g', { class: 'inv-legend-item' }, svg);
      if (s.type === 'bar') svgEl('rect', { x: lx, y: 4, width: 10, height: 10, fill: s.color, rx: 2, opacity: 0.8 }, g);
      else svgEl('line', { x1: lx, y1: 9, x2: lx + 14, y2: 9, stroke: s.color, 'stroke-width': 2.5, 'stroke-dasharray': s.dash || null }, g);
      const t = svgEl('text', { x: lx + (s.type === 'bar' ? 15 : 20), y: 13, class: 'inv-legend' }, g);
      t.textContent = s.name;
      lx += (s.type === 'bar' ? 15 : 20) + textWidthApprox(s.name) + 22;
    });

    /* 悬停十字线 + 数值提示 */
    const cross = svgEl('line', { x1: 0, y1: padT, x2: 0, y2: padT + ih, class: 'inv-cross', opacity: 0 }, svg);
    const dots = series.filter((s) => s.type !== 'bar').map((s) => svgEl('circle', { r: 3.5, fill: s.color, opacity: 0, class: 'inv-dot' }, svg));
    const hit = svgEl('rect', { x: padL, y: padT, width: iw, height: ih, fill: 'transparent', class: 'inv-hit' }, svg);

    let tip = host.querySelector('.inv-tip');
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'inv-tip';
      host.appendChild(tip);
    }

    function onMove(ev) {
      const rect = svg.getBoundingClientRect();
      const scale = W / rect.width;
      const px = (ev.clientX - rect.left) * scale;
      let i = Math.round(((px - padL) / iw) * (n - 1));
      i = Math.max(0, Math.min(n - 1, i));
      const x = X(i);
      cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('opacity', 1);
      let html = '<b>' + (spec.xPrefix || '第 ') + spec.x[i] + (spec.xSuffix === undefined ? ' 天' : spec.xSuffix) + '</b>';
      series.forEach((s, si) => {
        const v = s.data[i];
        if (!isFinite(v)) return;
        html += '<span class="tip-row"><i style="background:' + s.color + '"></i>' + s.name + '：<b>' + fmt(v, s.digits === undefined ? 1 : s.digits) + '</b></span>';
        if (dots[si - 0] && s.type !== 'bar') {
          const dot = dots.filter((d, k) => series.filter((x2) => x2.type !== 'bar')[k] === s)[0];
          if (dot) { dot.setAttribute('cx', x); dot.setAttribute('cy', Y(v)); dot.setAttribute('opacity', 1); }
        }
      });
      tip.innerHTML = html;
      tip.style.display = 'block';
      const hostRect = host.getBoundingClientRect();
      const rel = (x / scale) / rect.width * hostRect.width;
      tip.style.left = Math.max(4, Math.min(hostRect.width - 150, rel - 70)) + 'px';
      tip.style.top = '6px';
    }
    function onLeave() {
      cross.setAttribute('opacity', 0);
      dots.forEach((d) => d.setAttribute('opacity', 0));
      tip.style.display = 'none';
    }
    hit.addEventListener('pointermove', onMove);
    hit.addEventListener('pointerleave', onLeave);
    hit.addEventListener('pointerdown', onMove);

    return { svg };
  }

  function textWidthApprox(str) {
    let w = 0;
    for (const ch of String(str || '')) {
      w += /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch) ? 12 : 6.7;
    }
    return w;
  }

  /* ============================ 多级链路：牛鞭效应 ============================ */
  /*
   * 三级链路：客户 → 门店 → 区域仓 → 工厂
   * 每级只按「自己收到的订单信号」决策（信息逐级衰减、延迟逐级累加），
   * 这正是啤酒游戏（Beer Game）背后的结构，也是牛鞭效应的经典机制。
   */
  const CHAIN_DEFAULTS = {
    days: 150,
    demandMean: 100,
    demandVol: 18,
    autocorr: 0.20,
    cover: 20,        // 目标覆盖天数（啤酒游戏≈4 周在手）
    tau: 5,           // 指数平滑时间常数（天）
    d2: 5,            // 区域仓 → 门店 的发货延迟（天）
    d3: 7,            // 工厂 → 区域仓 的供货提前期（天）
    useBacklog: true, // 订货时是否把「欠下游的量」计入目标
    seed: 20260904,
  };

  function simulateChain(over) {
    const cfg = Object.assign({}, CHAIN_DEFAULTS, over || {});
    const N = Math.max(20, Math.round(cfg.days));
    const rnd = mulberry32(cfg.seed >>> 0);
    const rho = Math.max(-0.95, Math.min(0.95, cfg.autocorr));
    const innov = cfg.demandVol * Math.sqrt(Math.max(1e-6, 1 - rho * rho));
    const demand = [];
    let dev = 0;
    for (let t = 0; t < N; t++) {
      dev = rho * dev + gauss(rnd) * innov;
      demand.push(Math.max(0, cfg.demandMean + dev));
    }

    const alpha = Math.min(1, 1 / Math.max(1, cfg.tau));
    let stock1 = cfg.cover * cfg.demandMean;   // 门店初始库存（≈4 周在手，啤酒游戏的经典初值）
    let stock2 = cfg.cover * cfg.demandMean;   // 区域仓初始库存
    let inTransit1 = 0;                          // 门店已下单未到货
    let inTransit2 = 0;                          // 区域仓已下单未到货
    let backlog1 = 0;                            // 门店未满足的客户订单
    const q2 = [];                               // 区域仓欠门店的货
    const q3 = [];                               // 工厂欠区域仓的货
    let F1 = cfg.demandMean, F2 = cfg.demandMean, F3 = cfg.demandMean;

    const rows = [];
    for (let t = 0; t < N; t++) {
      /* 工厂交货 → 区域仓 */
      for (let k = q3.length - 1; k >= 0; k--) {
        if (q3[k].ready <= t) {
          stock2 += q3[k].qty; inTransit2 -= q3[k].qty; q3.splice(k, 1);
        }
      }
      /* 区域仓交货 → 门店（库存不足则欠着） */
      for (let k = q2.length - 1; k >= 0; k--) {
        if (q2[k].ready <= t) {
          const q = q2[k];
          const ship = Math.min(stock2, q.qty);
          stock2 -= ship; stock1 += ship; inTransit1 -= ship;
          q.qty -= ship;
          if (q.qty <= 1e-9) q2.splice(k, 1);
        }
      }
      /* 门店对客户 */
      const D = demand[t] + backlog1;
      const shipped = Math.min(stock1, D);
      stock1 -= shipped;
      const lost = D - shipped;
      backlog1 = D - shipped;

      /* 信号平滑（每级只看得见下一级的订单） */
      F1 = F1 + alpha * (D - F1);

      /* 门店订货（送区域仓） */
      const back2 = q2.reduce((s, q) => s + q.qty, 0);
      const o1 = Math.max(0, cfg.cover * F1 + (cfg.useBacklog ? backlog1 : 0) - (stock1 + inTransit1));
      F2 = F2 + alpha * (o1 - F2);

      /* 区域仓订货（送工厂） */
      const back3 = q3.reduce((s, q) => s + q.qty, 0);
      const o2 = Math.max(0, cfg.cover * F2 + (cfg.useBacklog ? back2 : 0) - (stock2 + inTransit2));
      F3 = F3 + alpha * (o2 - F3);

      /* 工厂生产：产能无限，按预期流量生产，在途 d3 天后到货 */
      const prod = Math.max(0, F3);
      q3.push({ ready: t + Math.max(1, cfg.d3), qty: prod });
      inTransit2 += prod;

      /* 门店的订单交给区域仓 */
      q2.push({ ready: t + Math.max(1, cfg.d2), qty: o1 });
      inTransit1 += o1;

      rows.push({
        t: t + 1, demand: demand[t], shipped, lost,
        o1, o2, prod,
        stock1, stock2, inTransit1, inTransit2,
        backlog: backlog1,
      });
    }

    /* 指标：去掉前 20% 的启动暂态，只看稳态波动 */
    const warm = Math.floor(rows.length * 0.2);
    const tail = rows.slice(warm);
    const arr = (k) => tail.map((r) => r[k]);
    const vD = variance(tail.map((r) => r.demand)), v1 = variance(arr('o1')), v2 = variance(arr('o2')), vP = variance(arr('prod'));
    const metrics = {
      varDemand: vD, varO1: v1, varO2: v2, varProd: vP,
      sdDemand: Math.sqrt(vD), sdO1: Math.sqrt(v1), sdO2: Math.sqrt(v2), sdProd: Math.sqrt(vP),
      ratio1: vD > 0 ? v1 / vD : 1,
      ratio2: v1 > 0 ? v2 / v1 : 1,
      ratio3: v2 > 0 ? vP / v2 : 1,
      totalRatio: vD > 0 ? vP / vD : 1,
      sdRatio: vD > 0 ? Math.sqrt(vP / vD) : 1,
      fillRate: (() => {
        const td = demand.reduce((s, x) => s + x, 0);
        const sh = rows.reduce((s, r) => s + r.shipped, 0);
        return td > 0 ? sh / td : 1;
      })(),
    };
    return { days: N, rows, metrics, params: cfg };
  }

  /* ============================ 导出 ============================ */
  const api = { DEFAULTS, STRATEGIES, CHAIN_DEFAULTS, simulate, simulateChain, timeChart, fmt, money, mean, variance };
  root.InventoryLab = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
