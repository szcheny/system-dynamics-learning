/**
 * network.js —— 案例精读 ②：区域多店 · 多品类供应链网络
 *
 * 结构（三级网络 + 跨品类耦合 + 跨店调剂）：
 *
 *   终端客户 → 门店(多店 × 多品类) → 区域仓 DC(按品类合并库存) → 工厂(跨品类共享产能)
 *                              ↑ 配送延迟 dcLead      ↑ 供货提前期 factoryLead
 *
 * 三种模式（库存位置 + 信息结构不同）：
 *   pooled        区域集中备货：库存集中在 DC；DC 掌握终端需求汇总信号，按需求量比例向各店配货；
 *                DC 缺货时按需求量比例 rationing；DC 停摆 = 全网断货（单点故障）
 *   decentralized 门店分散备货：每店按自己观察到的需求自行决策、自持安全库存；DC 只当供应商；
 *                DC 停摆只影响配送在途，各店靠自己的库存硬扛
 *   hybrid        DC 集中补货 + 门店保留少量前置库存
 *
 * 关键机制（都能在本页用真实数值验证）：
 *   · 集中 vs 分散：安全库存由 N 份降到 1 份（合并方差的 √N 效应）；但需求相关性越高，合并收益越小
 *   · 多品类：跨品类替代（换货）能救一部分缺货，代价是换货损失与库存结构错配
 *   · 产能争抢：工厂产能被所有品类共享，分配策略决定谁被饿死
 *   · 三级牛鞭：工厂只看到 DC 的订单，看不到终端需求
 *
 * 纯计算模块，无 DOM 依赖，可在 node 中直接 require 做数值断言。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NetworkLab = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------ 工具 ------------------------------ */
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
  function mean(a) { return a && a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0; }
  function sd(a) {
    if (!a || a.length < 2) return 0;
    const m = mean(a);
    return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1));
  }
  function variance(a) { const s = sd(a); return s * s; }
  function fmt(v, d) {
    if (v === undefined || v === null || isNaN(v)) return '—';
    const n = Number(v);
    if (Math.abs(n) >= 10000) return (n / 10000).toFixed(d === undefined ? 2 : d) + ' 万';
    return n.toFixed(d === undefined ? 1 : d);
  }
  function money(v) {
    if (v === undefined || v === null || isNaN(v)) return '—';
    const n = Math.round(Number(v));
    if (Math.abs(n) >= 10000) return (n / 10000).toFixed(2) + ' 万元';
    return n.toLocaleString('zh-CN') + ' 元';
  }
  function quantile(a, q) {
    if (!a || !a.length) return 0;
    const s = a.slice().sort((x, y) => x - y);
    const p = (s.length - 1) * q;
    const lo = Math.floor(p), hi = Math.ceil(p);
    return s[lo] + (s[hi] - s[lo]) * (p - lo);
  }
  function pendingOf(arr, t) {
    let p = 0;
    for (const k in arr) { if (+k > t) p += arr[k]; }
    return p;
  }

  /* 产能分配：按权重做「注水式」分配，未被吸收的产能再回填给还有欠单的品类
   * 权重：margin → 毛利^3（高毛利优先，但不会把低毛利品类彻底饿死形成正反馈螺旋）
   *       equal → 每品类等额（超出自身需求的份额回填）
   *       proportional → 与需求同比例 */
  function allocateCapacity(reqC, policy, cap, cats) {
    const C = reqC.length;
    const alloc = new Array(C).fill(0);
    const rem = reqC.slice();
    let left = cap;
    for (let round = 0; round < 12 && left > 1e-9; round++) {
      let tot = 0;
      for (let c = 0; c < C; c++) {
        if (rem[c] <= 0) continue;
        let w = 1;
        if (policy === 'margin') w = Math.pow(cats[c].margin, 3);
        else if (policy === 'equal') w = 1;
        tot += rem[c] * w;
      }
      if (tot <= 1e-9) break;
      let used = 0;
      for (let c = 0; c < C; c++) {
        if (rem[c] <= 0) continue;
        let w = 1;
        if (policy === 'margin') w = Math.pow(cats[c].margin, 3);
        const take = Math.min(rem[c], left * (rem[c] * w) / tot);
        alloc[c] += take; rem[c] -= take; used += take;
      }
      left -= used;
      if (used <= 1e-9) break;
    }
    return alloc;
  }

  /* --------------------------- 默认参数 --------------------------- */
  const DEFAULTS = {
    days: 120,
    stores: 6,             // 门店数
    categories: 4,         // 品类数
    mode: 'pooled',        // pooled | decentralized | hybrid
    allocPolicy: 'margin', // margin | equal | proportional（工厂产能分给品类的规则）
    dcLead: 2,             // 区域仓 → 门店 配送延迟（天）
    factoryLead: 7,        // 工厂 → 区域仓 供货提前期（天）
    cover: 5,              // 目标库存覆盖天数（两种模式统一口径，保证可比）
    frontDays: 1,          // 集中模式下门店前置库存额外天数
    dcSafetyZ: 1.28,       // 集中模式：区域仓安全库存系数
    storeSafetyZ: 1.28,    // 分散模式：门店安全库存系数
    capacity: 1000,        // 工厂日产能（件/天，跨品类共享）
    demandBase: 40,        // 单店单品类日均需求（件/天）
    demandVol: 12,         // 单店单品类需求标准差
    autocorr: 0.3,         // 需求自相关
    storeCorr: 0,          // 门店需求共同因子（0=完全独立，1=完全同步）→ 合并库存收益的边界
    subProb: 0.6,          // 缺货时被替代品类满足的概率
    subLoss: 4,            // 换货损失（元/件）
    holdingCost: 0.6,      // 单位持有成本（元/件·天）
    stockoutCost: 12,      // 单位缺货惩罚（元/件）：客户流失 / 罚赔 / 声誉损失
    lostSaleCost: 8,       // 未满足需求造成的销售损失（元/件）
    orderCost: 40,         // 门店每次下单固定成本（分散模式）
    dcOrderCost: 200,      // 区域仓每次向工厂下单固定成本
    shipCost: 1.5,         // 配送成本（元/件，DC→门店）
    backlogCarry: 0.3,     // 未满足需求中顺延到下一天的比例
    dcOutage: 0,           // DC 停摆天数（0=不设故障；停摆期间 DC 无法发货）
    outageAt: 0.5,         // 停摆发生时刻（仿真进度的比例）
    seed: 20260904,
  };

  const MODES = {
    pooled: {
      label: '区域集中备货',
      desc: '库存集中在区域仓。DC 掌握终端需求汇总信号，按需求量比例向各店配货；DC 断货时按需求量比例 rationing。' +
        '安全库存只有一份（合并方差，√N 效应），但 DC 一旦停摆，全网一起断货——单点故障风险被放大。',
    },
    decentralized: {
      label: '门店分散备货',
      desc: '每店按自己观察到的需求自行决策、自持安全库存，区域仓只当供应商。门店自主、单店故障不连坐，' +
        '但安全库存是门店数的倍数，总库存高，且门店订单叠加会一路放大到工厂。',
    },
    hybrid: {
      label: '混合模式',
      desc: '区域仓集中补货 + 门店保留少量前置库存。既压低总库存，又缓解配送延迟与 DC 故障造成的门店空窗；代价是两处都要备货。',
    },
  };

  const ALLOC_POLICIES = {
    margin: { label: '按毛利优先', desc: '产能紧张时优先生产高毛利品类，牺牲低毛利品类的供应——常见的商业取舍，会造成品类间服务水平差异。' },
    equal: { label: '平均分配', desc: '各品类均分产能，看似公平，但忽略需求差异，会让畅销品与滞销品同时不足。' },
    proportional: { label: '按订单比例', desc: '按各品类订单量比例分配产能，对下游最公平，但优质产能可能被低价值订单占据。' },
  };

  const CATEGORY_TEMPLATES = [
    { name: '品类A·生鲜', short: '生鲜', mult: 1.25, margin: 8,  sub: 1 },
    { name: '品类B·日用', short: '日用', mult: 1.00, margin: 12, sub: 2 },
    { name: '品类C·干货', short: '干货', mult: 0.70, margin: 16, sub: 3 },
    { name: '品类D·冷链', short: '冷链', mult: 0.45, margin: 20, sub: 0 },
    { name: '品类E·家清', short: '家清', mult: 1.10, margin: 10, sub: 1 },
    { name: '品类F·零食', short: '零食', mult: 0.85, margin: 14, sub: 2 },
  ];

  const STORE_FACTORS = [1.30, 1.05, 0.85, 1.15, 0.65, 1.40, 0.95, 1.10, 0.75, 1.22, 0.90, 1.00];

  /* 门店名：与 STORE_FACTORS 一一对应（规模因子决定该店的体量）。
   * 门店不是一个抽象的编号——每家的选址、客群、规模都不同，
   * 后面所有「分店」指标都必须按名字读出来，而不是「店1、店2」。 */
  const STORE_NAMES = [
    '中央广场店',   // 1.30 核心商圈
    '老城店',       // 1.05 老社区
    '新城店',       // 0.85 新交付社区
    '大学城店',     // 1.15 校园商圈
    '机场快线店',   // 0.65 交通枢纽
    '城东旗舰店',   // 1.40 区域最大店
    '科技园店',     // 0.95 写字楼商圈
    '滨江店',       // 1.10 商业街
    '工业园区店',   // 0.75 厂区
    '高铁站店',     // 1.22 交通枢纽
    '西城店',       // 0.90 成熟社区
    '南湖店',       // 1.00 标准店
  ];

  function storeName(i) { return STORE_NAMES[i % STORE_NAMES.length]; }

  function buildCats(cfg) {
    const out = [];
    for (let c = 0; c < cfg.categories; c++) {
      const t = CATEGORY_TEMPLATES[c % CATEGORY_TEMPLATES.length];
      out.push({
        name: t.name, short: t.short, mult: t.mult, margin: t.margin,
        subIndex: c < CATEGORY_TEMPLATES.length ? t.sub : (c + 1) % cfg.categories,
      });
    }
    return out;
  }

  /* =================================================================
   *  simulateNetwork(cfg) —— 三级网络仿真
   * ================================================================= */
  function simulateNetwork(over) {
    const cfg = Object.assign({}, DEFAULTS, over || {});
    const days = Math.max(10, Math.round(cfg.days));
    // 启动预热：网络刚建立时管道还没转起来，开局会有一轮「补库存」的假冲击。
    // 先跑 WARMUP 天把系统带到稳态，再开始正式记录，指标与图表才干净。
    const WARMUP = 45;
    const total = days + WARMUP;
    const N = Math.max(1, Math.min(12, Math.round(cfg.stores)));
    const C = Math.max(2, Math.min(6, Math.round(cfg.categories)));
    const cats = buildCats(cfg);
    const rnd = mulberry32(cfg.seed >>> 0);
    const mode = MODES[cfg.mode] ? cfg.mode : 'pooled';

    const sF = [];
    for (let s = 0; s < N; s++) sF.push(STORE_FACTORS[s % STORE_FACTORS.length]);

    const meanSC = [];
    for (let s = 0; s < N; s++) {
      const row = [];
      for (let c = 0; c < C; c++) row.push(cfg.demandBase * sF[s] * cats[c].mult);
      meanSC.push(row);
    }
    const catRateMean = [];
    for (let c = 0; c < C; c++) {
      let r = 0;
      for (let s = 0; s < N; s++) r += meanSC[s][c];
      catRateMean.push(r);
    }
    const totalRateMean = catRateMean.reduce((a, b) => a + b, 0);

    /* ---------------------------- 状态 ---------------------------- */
    const storeOH = [], storeBL = [], storeArr = [], storeOpen = [];
    for (let s = 0; s < N; s++) {
      storeOH.push(new Array(C).fill(0));
      storeBL.push(new Array(C).fill(0));
      storeOpen.push(new Array(C).fill(0));   // 已向 DC 下单但还没发出的部分（欠货台账）
      storeArr.push(Array.from({ length: C }, () => ({})));
    }
    const dcOH = new Array(C).fill(0);
    const dcBacklog = new Array(C).fill(0);   // 工厂欠交（产能不足未生产的部分）
    const dcArr = [];
    for (let c = 0; c < C; c++) dcArr.push({});

    // 初始库存（按 base-stock 逻辑给一个合理起点）
    // decentralized：门店自持 base-stock（DC 提前期 + 覆盖天数 + 安全库存）
    // pooled / hybrid：门店只留「实物前置库存」，必须覆盖配送提前期，否则每次到货前都有缺口
    for (let s = 0; s < N; s++) {
      for (let c = 0; c < C; c++) {
        const front = mode === 'decentralized'
          ? (cfg.dcLead + cfg.cover)
          : (cfg.dcLead + (mode === 'hybrid' ? Math.max(cfg.frontDays, 2) : cfg.frontDays));
        storeOH[s][c] = meanSC[s][c] * front;
      }
    }
    const dcCover = mode === 'hybrid' ? cfg.cover * 0.5 : cfg.cover;
    for (let c = 0; c < C; c++) {
      dcOH[c] = catRateMean[c] * (mode === 'decentralized'
        ? (cfg.factoryLead + cfg.dcLead) * 0.8
        : dcCover);
    }
    // 预置工厂→DC 的在途管道（等于「已排产在路上」的货），
    // 否则开局 DC 会一次性下单 7 天的量，撞上产能上限并造成启动期假断货
    for (let c = 0; c < C; c++) {
      for (let k = 1; k <= cfg.factoryLead + 1; k++) {
        dcArr[c][k] = (dcArr[c][k] || 0) + catRateMean[c];
      }
    }
    // 集中/混合模式：预置 DC→门店 的在途（DC 的补货已经在路上）
    // 这样开局的补货节奏就是稳态节奏，不会出现一次性大额补货
    if (mode !== 'decentralized') {
      for (let s = 0; s < N; s++) {
        for (let c = 0; c < C; c++) {
          for (let k = 1; k <= cfg.dcLead + 1; k++) {
            storeArr[s][c][k] = (storeArr[s][c][k] || 0) + meanSC[s][c];
          }
        }
      }
      // 已经发出去的货从 DC 现货里扣除
      for (let c = 0; c < C; c++) {
        dcOH[c] = Math.max(0, catRateMean[c] * (dcCover - cfg.dcLead));
      }
    }

    const devSC = [];
    for (let s = 0; s < N; s++) devSC.push(new Array(C).fill(0));

    /* ---------------------------- 历史 ---------------------------- */
    const histTotal = [], histStore = [], histStoreCat = [], histCatTotal = [];
    const histDcOrder = [], histProd = [], histStoreOrder = [], histShip = [], histFill = [];
    const histProdCat = [], histDcInvCat = [], histDcOrderCat = [], histBacklogCat = [];

    let cumHold = 0, cumLost = 0, cumLostSale = 0, cumSub = 0, cumOrder = 0, cumDcOrder = 0, cumShip = 0;
    let cumDemandUnits = 0, cumServedUnits = 0;
    let orderCount = 0, dcOrderCount = 0;
    let lostUnits = 0, subUnits = 0, capShortUnits = 0, unmetTotal = 0;

    const rows = [];
    const catFillOwn = new Array(C).fill(0), catDemand = new Array(C).fill(0);
    const catSub = new Array(C).fill(0);
    const storeFill = new Array(N).fill(0), storeDemand = new Array(N).fill(0);
    const catInvSum = new Array(C).fill(0), catInvN = new Array(C).fill(0);
    const catInvPipeSum = new Array(C).fill(0);   // 各品类门店侧库存（含在途）

    /* ---- 分品类 / 分门店的独立账本 ----
     * 品类不是「一个总数」：每个品类有自己的需求、满足率、缺货、库存、
     * DC 订单、产量、欠交与成本；门店同理。下面的账本保证这些数字
     * 都能被单独读出来，而不是先加总再平均。 */
    const catLost = new Array(C).fill(0);            // 各品类缺货件数
    const catLostSale = new Array(C).fill(0);         // 各品类销售损失（元）
    const catOwnShip = new Array(C).fill(0);          // 各品类用自己库存交付的件数
    const catDcInvSum = new Array(C).fill(0), catDcInvN = new Array(C).fill(0);
    const catDcOrder = new Array(C).fill(0);          // 各品类 DC 向工厂下单量
    const catProd = new Array(C).fill(0);             // 各品类工厂产量
    const catBacklogSum = new Array(C).fill(0);       // 各品类工厂欠交（按天累计）
    const catShip = new Array(C).fill(0);             // 各品类 DC→门店 发货量
    const storeLost = new Array(N).fill(0);           // 各门店缺货件数
    const storeLostSale = new Array(N).fill(0);        // 各门店销售损失（元）
    const storeSub = new Array(N).fill(0);            // 各门店换货救回件数
    const storeInvSum = new Array(N).fill(0), storeInvN = new Array(N).fill(0);
    const storeOrderUnits = new Array(N).fill(0);     // 各门店下单件数（分散模式）
    const storeShip = new Array(N).fill(0);           // 各门店收货件数
    const scFill = [], scLost = [], scDemand = [], scTotal = [];   // 门店 × 品类 的满足率 / 缺货 / 需求 / 含换货满足
    for (let s = 0; s < N; s++) {
      scFill.push(new Array(C).fill(0));
      scLost.push(new Array(C).fill(0));
      scDemand.push(new Array(C).fill(0));
      scTotal.push(new Array(C).fill(0));
    }
    const catFillTime = Array.from({ length: C }, () => []);   // 各品类每日满足率
    const storeFillTime = Array.from({ length: N }, () => []); // 各门店每日满足率
    const catSubTime = Array.from({ length: C }, () => []);

    const rho = cfg.autocorr;
    const innov = Math.sqrt(Math.max(0, 1 - rho * rho));
    const corr = Math.max(0, Math.min(1, cfg.storeCorr));
    const idioW = Math.sqrt(Math.max(0, 1 - corr * corr));

    const outageStart = WARMUP + Math.floor(days * cfg.outageAt);
    const outageEnd = outageStart + Math.max(0, Math.round(cfg.dcOutage));
    let outageDemand = 0, outageServed = 0;

    for (let t = 0; t < total; t++) {
      if (t === WARMUP) {
        // 预热结束：累计量清零，只统计正式记录窗口（days 天）
        cumHold = cumLost = cumSub = cumOrder = cumDcOrder = cumShip = 0;
        cumDemandUnits = cumServedUnits = 0;
        lostUnits = 0; subUnits = 0; unmetTotal = 0;
        orderCount = 0; dcOrderCount = 0;
        outageDemand = 0; outageServed = 0;
        for (let c = 0; c < C; c++) { catFillOwn[c] = 0; catDemand[c] = 0; catSub[c] = 0; catInvSum[c] = 0; catInvN[c] = 0; catInvPipeSum[c] = 0; catLost[c] = 0; catLostSale[c] = 0; catOwnShip[c] = 0; catDcInvSum[c] = 0; catDcInvN[c] = 0; catDcOrder[c] = 0; catProd[c] = 0; catBacklogSum[c] = 0; catShip[c] = 0; }
        for (let s = 0; s < N; s++) {
          storeFill[s] = 0; storeDemand[s] = 0; storeLost[s] = 0; storeLostSale[s] = 0; storeSub[s] = 0;
          storeInvSum[s] = 0; storeInvN[s] = 0; storeOrderUnits[s] = 0; storeShip[s] = 0;
          for (let c = 0; c < C; c++) { scFill[s][c] = 0; scLost[s][c] = 0; scDemand[s][c] = 0; scTotal[s][c] = 0; }
        }
      }
      const inOutage = cfg.dcOutage > 0 && t >= outageStart && t < outageEnd;

      /* --- 0. 到货入库 --- */
      for (let s = 0; s < N; s++) {
        for (let c = 0; c < C; c++) {
          const q = storeArr[s][c][t];
          if (q) { storeOH[s][c] += q; delete storeArr[s][c][t]; }
        }
      }
      for (let c = 0; c < C; c++) {
        const q = dcArr[c][t];
        if (q) { dcOH[c] += q; delete dcArr[c][t]; }
      }

      /* --- 1. 需求（AR(1) + 门店共同因子）--- */
      const demSC = [];
      const demStoreCat = [];
      const zCommon = [];
      for (let c = 0; c < C; c++) zCommon.push(gauss(rnd));
      let totalDemand = 0;
      const storeDemandToday = new Array(N).fill(0);
      const catDemandToday = new Array(C).fill(0);
      for (let s = 0; s < N; s++) {
        const row = [], rowC = [];
        for (let c = 0; c < C; c++) {
          const zIdio = gauss(rnd);
          devSC[s][c] = rho * devSC[s][c] + innov * (corr * zCommon[c] + idioW * zIdio);
          const sigma = cfg.demandVol * sF[s] * cats[c].mult;
          let d = meanSC[s][c] + sigma * devSC[s][c];
          if (d < 0) d = 0;
          row.push(d); rowC.push(d);
          totalDemand += d; storeDemandToday[s] += d; catDemandToday[c] += d;
          catDemand[c] += d;
          scDemand[s][c] += d;
        }
        demSC.push(row); demStoreCat.push(rowC);
      }
      histTotal.push(totalDemand);
      cumDemandUnits += totalDemand;
      histStore.push(storeDemandToday);
      histStoreCat.push(demStoreCat);
      histCatTotal.push(catDemandToday);

      /* --- 2. 门店满足需求（含跨品类替代）--- */
      let servedTotal = 0, unmetToday = 0, subbedToday = 0;
      const catOwnShipToday = new Array(C).fill(0);
      const catSubToday = new Array(C).fill(0);
      const storeServedToday = new Array(N).fill(0);
      for (let s = 0; s < N; s++) {
        for (let c = 0; c < C; c++) {
          const want = demSC[s][c] + storeBL[s][c];
          storeBL[s][c] = 0;
          let shippedOwn = Math.min(storeOH[s][c], want);
          storeOH[s][c] -= shippedOwn;
          let short = want - shippedOwn;

          // 跨品类替代：缺货时用替代品类的现货顶上
          const subCat = cats[c].subIndex;
          let subbed = 0;
          if (short > 0 && subCat !== c && storeOH[s][subCat] > 0) {
            const canSub = Math.min(short, storeOH[s][subCat]);
            for (let k = 0; k < canSub; k++) {
              if (rnd() < cfg.subProb) { storeOH[s][subCat] -= 1; subbed++; subUnits++; }
            }
            short -= subbed;
          }

          const lostNow = short * (1 - cfg.backlogCarry);
          storeBL[s][c] = short * cfg.backlogCarry;
          lostUnits += lostNow;
          cumLost += lostNow * cfg.stockoutCost;
          // 销售损失：没能交付给顾客的需求 = 丢掉的营业额 + 顾客流失。
          // 只算「缺货惩罚」而不算销售损失，会让模型认为「缺货比囤货便宜」，
          // 于是产能一紧张就出现总成本反而下降的反常结论。
          cumLostSale += lostNow * cfg.lostSaleCost;
          unmetToday += short;
          servedTotal += shippedOwn + subbed;

          catFillOwn[c] += shippedOwn;
          catSub[c] += subbed;
          subbedToday += subbed;
          storeFill[s] += shippedOwn + subbed;

          // 分品类 / 分门店的独立账本
          catOwnShip[c] += shippedOwn;
          catLost[c] += lostNow;
          catLostSale[c] += lostNow * cfg.lostSaleCost;
          storeLost[s] += lostNow;
          storeLostSale[s] += lostNow * cfg.lostSaleCost;
          storeSub[s] += subbed;
          scFill[s][c] += shippedOwn;
          scTotal[s][c] += shippedOwn + subbed;
          scLost[s][c] += lostNow;
          catOwnShipToday[c] += shippedOwn;
          catSubToday[c] += subbed;
          storeServedToday[s] += shippedOwn + subbed;
        }
      }
      unmetTotal += unmetToday;
      cumServedUnits += servedTotal;
      for (let s = 0; s < N; s++) storeDemand[s] += storeDemandToday[s];
      histFill.push(totalDemand > 0 ? servedTotal / totalDemand : 1);
      if (inOutage) { outageDemand += totalDemand; outageServed += servedTotal; }

      // 逐品类、逐门店的每日满足率（只记录正式窗口）
      if (t >= WARMUP) {
        for (let c = 0; c < C; c++) {
          const own = catDemandToday[c] > 0 ? catOwnShipToday[c] / catDemandToday[c] : 1;
          catFillTime[c].push(Math.min(1, own));
          catSubTime[c].push(catDemandToday[c] > 0 ? catSubToday[c] / catDemandToday[c] : 0);
        }
        for (let s = 0; s < N; s++) {
          storeFillTime[s].push(storeDemandToday[s] > 0 ? storeServedToday[s] / storeDemandToday[s] : 1);
        }
      }

      /* --- 3. 门店补货决策（仅分散模式由门店发起）--- */
      const orderSC = [];
      let ordersToday = 0;
      for (let s = 0; s < N; s++) {
        const row = [];
        for (let c = 0; c < C; c++) {
          let q = 0;
          if (mode === 'decentralized') {
            // 门店只看自己的历史需求（信息受限）→ 估计带噪 → 订单被放大
            const series = [];
            for (let k = Math.max(0, histStoreCat.length - 21); k < histStoreCat.length; k++) series.push(histStoreCat[k][s][c]);
            const est = series.length ? mean(series.slice(-7)) : meanSC[s][c];
            const sigmaEst = Math.max(1, sd(series) || cfg.demandVol * sF[s]);
            const target = est * (cfg.dcLead + cfg.cover) + cfg.storeSafetyZ * sigmaEst * Math.sqrt(cfg.dcLead + 1);
            const pipe = pendingOf(storeArr[s][c], t);
            // 库存位置 = 现货 + 在途 + 已下单未发出（后者是欠 DC 的货，不能重复下单）
            q = Math.max(0, target - storeOH[s][c] - pipe - storeOpen[s][c]);
          }
          row.push(q);
          ordersToday += q;
        }
        storeOrderUnits[s] += row.reduce((a, b) => a + b, 0);
        orderSC.push(row);
      }
      histStoreOrder.push(ordersToday);
      if (mode === 'decentralized' && ordersToday > 0) { orderCount++; cumOrder += cfg.orderCost; }

      /* --- 4. 区域仓向工厂下单（base-stock + 库存位置）--- */
      // 先下单再看库存位置：DC 的库存位置 = 现货 + 在途 + 工厂欠交
      // 欠交必须占位，否则同一个缺口会被重复下单，把订单量放大好几倍
      const dcOrderC = new Array(C).fill(0);
      for (let c = 0; c < C; c++) {
        const series = [];
        for (let k = Math.max(0, histCatTotal.length - 21); k < histCatTotal.length; k++) series.push(histCatTotal[k][c]);
        const rate = series.length ? mean(series.slice(-7)) : catRateMean[c];
        const sigmaAgg = Math.max(1, sd(series) || cfg.demandVol * Math.sqrt(N));
        let target;
        if (mode === 'decentralized') {
          // 安全库存分散在门店，DC 只维持「在途流水线」所需库存位
          target = rate * (cfg.factoryLead + cfg.dcLead);
        } else {
          // 集中：DC 持有周期库存 + 合并后的安全库存（一份，不是 N 份）
          // DC 的实物周期库存 = cover 天（门店侧已备好前置库存，不在 DC 这里重复计算）
          const coverFactor = mode === 'hybrid' ? cfg.cover * 0.5 : cfg.cover;
          target = rate * (cfg.factoryLead + coverFactor)
            + cfg.dcSafetyZ * sigmaAgg * Math.sqrt(cfg.factoryLead + 1);
        }
        const pipe = pendingOf(dcArr[c], t);
        // 已经发给门店、还在配送途中的货同样占用 DC 的库存位置，否则会重复补货
        let storePipe = 0;
        for (let s = 0; s < N; s++) storePipe += pendingOf(storeArr[s][c], t);
        // 注意：门店未满足的订单（storeOpen）不占 DC 的库存位置——那是「欠门店的货」，
        // 由 DC 的现货去发货；若把它算进位置，DC 会因欠单而停止补货，形成死锁
        dcOrderC[c] = Math.max(0, target - dcOH[c] - pipe - storePipe - dcBacklog[c]);
      }
      let dcOrderTotal = 0;
      for (let c = 0; c < C; c++) { dcOrderTotal += dcOrderC[c]; catDcOrder[c] += dcOrderC[c]; }
      histDcOrder.push(dcOrderTotal);
      if (dcOrderTotal > 0) { dcOrderCount++; cumDcOrder += cfg.dcOrderCost; }

      /* --- 5. 区域仓向门店发货 --- */
      let shippedFromDC = 0;
      if (mode === 'decentralized') {
        // DC 按订单履约；库存不足时按订单量比例 rationing
        // 关键：未被满足的订单要留在「在途未发」台账上（storeOpen），
        // 否则门店会把它当成没下过单、第二天再下一遍，订单量被凭空放大好几倍
        for (let c = 0; c < C; c++) {
          const wantSC = [];
          let want = 0;
          for (let s = 0; s < N; s++) { wantSC[s] = orderSC[s][c] + storeOpen[s][c]; want += wantSC[s]; }
          if (want <= 0) continue;
          const give = inOutage ? 0 : Math.min(dcOH[c], want);
          for (let s = 0; s < N; s++) {
            if (wantSC[s] <= 0) { storeOpen[s][c] = 0; continue; }
            const q = give * (wantSC[s] / want);
            if (q > 0) {
              // 同上：到货键至少 t+1，避免 dcLead=0 时这批货被漏在入库检查之外
              const eta = t + Math.max(1, cfg.dcLead);
              storeArr[s][c][eta] = (storeArr[s][c][eta] || 0) + q;
              shippedFromDC += q;
              storeShip[s] += q;
            }
            storeOpen[s][c] = wantSC[s] - q;   // 尚未发出的部分继续挂在账上
          }
          dcOH[c] -= give;
          catShip[c] += give;
          cumShip += give * cfg.shipCost;
        }
      } else {
        // 集中/混合：DC 统一配货（push）
        // 关键 1：DC 用「近 7 天的实际需求率」推货，而不是平均值——否则波动大的店必然断货
        // 关键 2：门店手里要留的是「实物库存」，不能把在途算成覆盖；在途只能覆盖它自己那几天的消耗
        //         → 发货量 q = 目标实物库存 + 配送期消耗 − 现有 − 在途
        for (let c = 0; c < C; c++) {
          const needs = [];
          let totalNeed = 0;
          for (let s = 0; s < N; s++) {
            const frontDays = mode === 'hybrid'
              ? Math.max(cfg.frontDays, 2)
              : cfg.frontDays;
            let rate = meanSC[s][c];
            if (histStoreCat.length > 0) {
              const from = Math.max(0, histStoreCat.length - 7);
              let sum = 0, n = 0;
              for (let k = from; k < histStoreCat.length; k++) { sum += histStoreCat[k][s][c]; n++; }
              if (n) rate = sum / n;
            }
            // 门店应当持有的实物库存（覆盖配送提前期 + 前置库存天数）
            // 注意：配送提前期与前置库存天数都可能为 0，此时 targetPhys 会变成 0，
            // 门店要货量为 0 → DC 永远不发一箱货 → 死锁（满足率 0%）。
            // 所以目标实物库存至少要覆盖「1 天」的消耗：哪怕当天到货，也得先把货送出来。
            const targetPhys = rate * (Math.max(1, cfg.dcLead + frontDays));
            const pipe = pendingOf(storeArr[s][c], t);
            // 配送期内的消耗要单独加上（dcLead=0 时为 0）
            const need = Math.max(0, targetPhys + rate * cfg.dcLead - storeOH[s][c] - pipe);
            needs.push(need); totalNeed += need;
          }
          if (totalNeed <= 0) continue;
          const give = inOutage ? 0 : Math.min(dcOH[c], totalNeed);
          for (let s = 0; s < N; s++) {
            if (needs[s] <= 0) continue;
            const q = give * (needs[s] / totalNeed);   // 按需求量比例配货
            if (q > 0) {
              // 到货键至少是 t+1：入库发生在每天的第 0 步，而发货在后面的第 5 步，
              // 若 dcLead=0 把货写进 storeArr[t]，入库检查已经过去了，这批货会被漏掉。
              const eta = t + Math.max(1, cfg.dcLead);
              storeArr[s][c][eta] = (storeArr[s][c][eta] || 0) + q;
              shippedFromDC += q;
              storeShip[s] += q;
            }
          }
          dcOH[c] -= give;
          catShip[c] += give;
          cumShip += give * cfg.shipCost;
        }
      }
      histShip.push(shippedFromDC);

      /* --- 6. 工厂生产（跨品类共享产能 + 分配策略）--- */
      // 工厂先补历史欠交，再按产能分配；分配不到的部分转为欠交（不是丢掉，也不是重复下单）
      const prodC = new Array(C).fill(0);
      let produced = 0;
      const reqC = dcOrderC.map((v, i) => v + dcBacklog[i]);
      let reqTotal = 0;
      for (let c = 0; c < C; c++) reqTotal += reqC[c];
      if (reqTotal > 0) {
        const cap = cfg.capacity;
        if (cap >= reqTotal) {
          for (let c = 0; c < C; c++) prodC[c] = reqC[c];
        } else if (cfg.allocPolicy === 'equal') {
          // 等额分配：每品类先拿 cap/C，吸收不完的份额再回填
          const each = cap / C;
          let left = cap;
          for (let c = 0; c < C; c++) {
            const p = Math.min(reqC[c], each);
            prodC[c] = p; left -= p;
          }
          const rest = allocateCapacity(reqC.map((v, i) => v - prodC[i]), 'proportional', Math.max(0, left), cats);
          for (let c = 0; c < C; c++) prodC[c] += rest[c];
        } else {
          const alloc = allocateCapacity(reqC, cfg.allocPolicy === 'margin' ? 'margin' : 'proportional', cap, cats);
          for (let c = 0; c < C; c++) prodC[c] = alloc[c];
        }
      }
      for (let c = 0; c < C; c++) {
        produced += prodC[c];
        // 到货键至少 t+1：入库在第 0 步、生产在第 6 步，factoryLead=0 时同理会漏货
        if (prodC[c] > 0) {
          const eta = t + Math.max(1, cfg.factoryLead);
          dcArr[c][eta] = (dcArr[c][eta] || 0) + prodC[c];
        }
        // 欠交 = 已下单但产能不足没生产出来的部分（不能重复计入，否则会正反馈爆炸）
        dcBacklog[c] = Math.max(0, reqC[c] - prodC[c]);
        catProd[c] += prodC[c];
        catBacklogSum[c] += dcBacklog[c];
      }
      // 「产能不足」只统计今天新下的订单里没被生产出来的部分。
      // 不能把历史欠交也算进来：欠交会一直挂在账上，逐日累加会把同一个缺口重复计几十次。
      capShortUnits += Math.max(0, dcOrderTotal - produced);
      histProd.push(produced);
      histProdCat.push(prodC.slice());
      histDcOrderCat.push(dcOrderC.slice());
      histDcInvCat.push(dcOH.slice());
      histBacklogCat.push(dcBacklog.slice());

      /* --- 7. 成本与统计 --- */
      let ohStore = 0, ohDC = 0, pipeStore = 0, pipeDC = 0;
      for (let s = 0; s < N; s++) {
        for (let c = 0; c < C; c++) {
          ohStore += storeOH[s][c];
          catInvSum[c] += storeOH[s][c]; catInvN[c]++;
          const pipe = pendingOf(storeArr[s][c], t);   // DC → 门店 在途（同样是公司自有库存）
          pipeStore += pipe;
          // 分品类 / 分门店的库存口径统一为「在库 + 在途」
          catInvPipeSum[c] += storeOH[s][c] + pipe;
          storeInvSum[s] += storeOH[s][c] + pipe;
        }
        storeInvN[s]++;
      }
      for (let c = 0; c < C; c++) {
        const dpipe = pendingOf(dcArr[c], t);
        ohDC += dcOH[c]; pipeDC += dpipe;   // 工厂 → DC 在途
        catDcInvSum[c] += dcOH[c] + dpipe;
        catDcInvN[c]++;
      }
      // 库存口径统一为「在库 + 在途」，否则集中模式（货压在 DC 与在途）和分散模式（货压在门店）
      // 的比较会被口径差异误导
      const invStore = ohStore + pipeStore;
      const invDC = ohDC + pipeDC;
      cumHold += (invStore + invDC) * cfg.holdingCost;
      cumSub += subbedToday * cfg.subLoss;

      rows.push({
        t: t + 1,
        demand: totalDemand,
        served: servedTotal,
        unmet: unmetToday,
        orders: ordersToday,
        dcOrder: dcOrderTotal,
        prod: produced,
        ship: shippedFromDC,
        storeInv: invStore,
        dcInv: invDC,
        inv: invStore + invDC,
        outage: inOutage ? 1 : 0,
        fill: totalDemand > 0 ? servedTotal / totalDemand : 1,
      });
    }

    /* ------------------------- 去掉预热期，只保留正式记录窗口 ------------------------- */
    const trim = (arr) => { arr.splice(0, WARMUP); return arr; };
    trim(histTotal); trim(histStore); trim(histStoreCat); trim(histCatTotal);
    trim(histDcOrder); trim(histProd); trim(histStoreOrder); trim(histShip); trim(histFill);
    trim(histProdCat); trim(histDcInvCat); trim(histDcOrderCat); trim(histBacklogCat);
    trim(rows);
    for (let i = 0; i < rows.length; i++) rows[i].t = i + 1;

    /* ------------------------- 指标（去启动暂态）------------------------- */
    const warm = Math.floor(days * 0.3);
    const tail = (arr) => arr.slice(warm);
    const histTotalT = tail(histTotal);
    const histDcOrderT = tail(histDcOrder);
    const histProdT = tail(histProd);
    const histStoreOrderT = tail(histStoreOrder);
    const rowsT = tail(rows);

    const totalDemandAll = histTotal.reduce((a, b) => a + b, 0);
    const totalServed = cumServedUnits;          // 实际交付给顾客的件数（含补交的历史缺口）
    const fillRate = totalDemandAll > 0 ? totalServed / totalDemandAll : 1;
    const storeFillRates = storeFill.map((v, i) => (storeDemand[i] > 0 ? Math.min(1, v / storeDemand[i]) : 1));
    const catFillOwnRates = catFillOwn.map((v, i) => (catDemand[i] > 0 ? Math.min(1, v / catDemand[i]) : 1));
    const catSubRates = catSub.map((v, i) => (catDemand[i] > 0 ? v / catDemand[i] : 0));
    const avgInvStore = mean(rowsT.map((r) => r.storeInv));
    const avgInvDC = mean(rowsT.map((r) => r.dcInv));
    const avgInvTotal = mean(rowsT.map((r) => r.inv));
    const sdDemand = sd(histTotalT);
    const sdDcOrder = sd(histDcOrderT);
    const sdProd = sd(histProdT);
    const varDemand = variance(histTotalT);
    const totalCost = cumHold + cumLost + cumLostSale + cumOrder + cumDcOrder + cumShip + cumSub;

    // 安全库存：同一服务位置（DC→门店）口径对比，才能看清「合并（√N）」的收益
    const storeSd = [];
    for (let s = 0; s < N; s++) {
      const ser = [];
      for (let k = warm; k < histStore.length; k++) ser.push(histStore[k][s]);
      storeSd.push(sd(ser));
    }
    const safetyStoreSamePos = storeSd.reduce((a, v) => a + cfg.storeSafetyZ * v * Math.sqrt(cfg.dcLead + 1), 0);
    const safetyDCSamePos = cfg.dcSafetyZ * sdDemand * Math.sqrt(cfg.dcLead + 1);
    const upstreamRisk = cfg.dcSafetyZ * sdDemand * Math.sqrt(cfg.factoryLead + 1);

    /* =================================================================
     * 分品类 / 分门店 的独立指标
     * -----------------------------------------------------------------
     * 品类与门店都不是「一个总数」：每个品类有自己的需求结构、满足率、
     * 缺货、库存位置、DC 订单、工厂产量与欠交；每家店有自己的规模、
     * 缺货与成本。这里把它们逐个算出来，页面上才能按名字读数。
     * ================================================================= */
    const totalDcOrderUnits = catDcOrder.reduce((a, b) => a + b, 0);
    const totalStoreOrderUnits = storeOrderUnits.reduce((a, b) => a + b, 0);

    const catMetrics = cats.map((cat, c) => {
      const dem = catDemand[c];
      const ownFill = dem > 0 ? Math.min(1, catFillOwn[c] / dem) : 1;
      const subRate = dem > 0 ? catSub[c] / dem : 0;
      const invStore = days > 0 ? catInvPipeSum[c] / days : 0;   // 门店侧（在库+在途）
      const invDC = catDcInvN[c] ? catDcInvSum[c] / catDcInvN[c] : 0;
      const invTotal = invStore + invDC;
      const dailyDem = dem / Math.max(1, days);
      const holdCost = (catInvPipeSum[c] + catDcInvSum[c]) * cfg.holdingCost;
      const lostCost = catLost[c] * cfg.stockoutCost;
      const lostSaleCost = catLostSale[c];
      const subCost = catSub[c] * cfg.subLoss;
      const shipCost = catShip[c] * cfg.shipCost;
      const dcOrderCost = totalDcOrderUnits > 0
        ? cumDcOrder * (catDcOrder[c] / totalDcOrderUnits) : 0;
      const total = holdCost + lostCost + lostSaleCost + subCost + shipCost + dcOrderCost;
      return {
        index: c,
        name: cat.name,
        short: cat.short || cat.name,
        mult: cat.mult,
        margin: cat.margin,
        demand: dem,
        dailyDemand: dailyDem,
        served: catOwnShip[c],
        ownFill: ownFill,
        subUnits: catSub[c],
        subRate: subRate,
        totalFill: Math.min(1, ownFill + subRate),
        lost: catLost[c],
        lostRate: dem > 0 ? catLost[c] / dem : 0,
        invStore: invStore,
        invDC: invDC,
        invTotal: invTotal,
        invDays: dailyDem > 0 ? invTotal / dailyDem : 0,
        dcOrder: catDcOrder[c],
        prod: catProd[c],
        prodRate: catDcOrder[c] > 0 ? catProd[c] / catDcOrder[c] : 1,
        backlog: catBacklogSum[c],
        ship: catShip[c],
        holdCost: holdCost,
        lostCost: lostCost,
        lostSaleCost: lostSaleCost,
        subCost: subCost,
        shipCost: shipCost,
        dcOrderCost: dcOrderCost,
        totalCost: total,
        costPerUnit: catOwnShip[c] > 0 ? total / catOwnShip[c] : 0,
        demandShare: totalDemandAll > 0 ? dem / totalDemandAll : 0,
        costShare: totalCost > 0 ? total / totalCost : 0,
      };
    });

    const storeMetrics = [];
    for (let s = 0; s < N; s++) {
      const dem = storeDemand[s];
      const fill = dem > 0 ? Math.min(1, storeFill[s] / dem) : 1;
      const inv = storeInvN[s] ? storeInvSum[s] / storeInvN[s] : 0;
      const dailyDem = dem / Math.max(1, days);
      const holdCost = storeInvSum[s] * cfg.holdingCost;
      const lostCost = storeLost[s] * cfg.stockoutCost;
      const lostSaleCost = storeLostSale[s];
      const subCost = storeSub[s] * cfg.subLoss;
      const shipCost = storeShip[s] * cfg.shipCost;
      const orderCost = totalStoreOrderUnits > 0
        ? cumOrder * (storeOrderUnits[s] / totalStoreOrderUnits) : 0;
      const total = holdCost + lostCost + lostSaleCost + subCost + shipCost + orderCost;
      storeMetrics.push({
        index: s,
        name: storeName(s),
        factor: sF[s],
        demand: dem,
        dailyDemand: dailyDem,
        served: storeFill[s],
        fillRate: fill,
        lost: storeLost[s],
        lostRate: dem > 0 ? storeLost[s] / dem : 0,
        sub: storeSub[s],
        subRate: dem > 0 ? storeSub[s] / dem : 0,
        inv: inv,
        invDays: dailyDem > 0 ? inv / dailyDem : 0,
        orderUnits: storeOrderUnits[s],
        ship: storeShip[s],
        holdCost: holdCost,
        lostCost: lostCost,
        lostSaleCost: lostSaleCost,
        subCost: subCost,
        shipCost: shipCost,
        orderCost: orderCost,
        totalCost: total,
        demandShare: totalDemandAll > 0 ? dem / totalDemandAll : 0,
        costShare: totalCost > 0 ? total / totalCost : 0,
      });
    }

    // 门店 × 品类 的满足率矩阵（自身满足 / 含跨品类替代）
    const scMatrix = [];
    for (let s = 0; s < N; s++) {
      const rowOwn = [], rowTotal = [], rowLost = [], rowDem = [];
      for (let c = 0; c < C; c++) {
        const d = scDemand[s][c];
        rowOwn.push(d > 0 ? Math.min(1, scFill[s][c] / d) : 1);
        rowTotal.push(d > 0 ? Math.min(1, scTotal[s][c] / d) : 1);
        rowLost.push(scLost[s][c]);
        rowDem.push(d);
      }
      scMatrix.push({ own: rowOwn, total: rowTotal, lost: rowLost, demand: rowDem });
    }

    const sortedStores = storeMetrics.slice().sort((a, b) => a.fillRate - b.fillRate);
    const sortedCats = catMetrics.slice().sort((a, b) => a.ownFill - b.ownFill);

    const metrics = {
      fillRate: fillRate,
      lostUnits: lostUnits,
      subUnits: subUnits,
      subRate: totalDemandAll > 0 ? subUnits / totalDemandAll : 0,
      totalCost: totalCost,
      holdingCost: cumHold,
      stockoutCost: cumLost,
      lostSaleCost: cumLostSale,
      orderCost: cumOrder,
      dcOrderCost: cumDcOrder,
      shipCost: cumShip,
      subCost: cumSub,
      avgInvStore: avgInvStore,
      avgInvDC: avgInvDC,
      avgInvTotal: avgInvTotal,
      invDays: totalRateMean > 0 ? avgInvTotal / totalRateMean : 0,
      turnover: avgInvTotal > 0 ? (totalServed / days) / avgInvTotal : 0,
      sdDemand: sdDemand,
      sdDcOrder: sdDcOrder,
      sdProd: sdProd,
      bullwhipDC: varDemand > 0 ? variance(histDcOrderT) / varDemand : 0,
      bullwhipProd: varDemand > 0 ? variance(histProdT) / varDemand : 0,
      bullwhipStore: varDemand > 0 ? variance(histStoreOrderT) / varDemand : 0,
      capShortUnits: capShortUnits,
      factoryBacklog: dcBacklog.reduce((a, b) => a + b, 0),
      capacityUtil: mean(rowsT.map((r) => r.dcOrder)) > 0 ? mean(rowsT.map((r) => r.prod)) / cfg.capacity : 0,
      orderCount: orderCount,
      dcOrderCount: dcOrderCount,
      totalDemand: totalDemandAll,
      storeFillRates: storeFillRates,
      catFillOwnRates: catFillOwnRates,
      catSubRates: catSubRates,
      fillSpread: Math.max.apply(null, storeFillRates) - Math.min.apply(null, storeFillRates),
      invByCat: catInvSum.map((v, i) => (catInvN[i] ? v / catInvN[i] : 0)),
      demandByCat: catDemand,
      unmetTotal: unmetTotal,
      q95Demand: quantile(histTotalT, 0.95),
      safetyPooled: safetyDCSamePos,
      safetyDecentral: safetyStoreSamePos,
      safetyStoreSamePos: safetyStoreSamePos,
      safetyDCSamePos: safetyDCSamePos,
      safetyRatio: safetyStoreSamePos > 0 ? safetyDCSamePos / safetyStoreSamePos : 0,
      upstreamRisk: upstreamRisk,
      storeSd: storeSd,
      outageFill: outageDemand > 0 ? outageServed / outageDemand : null,
      outageDays: cfg.dcOutage,
      totalRateMean: totalRateMean,

      /* ---- 分品类 / 分门店（不合并、不平均，逐个列出来）---- */
      catMetrics: catMetrics,
      storeMetrics: storeMetrics,
      scMatrix: scMatrix,
      catFillTime: catFillTime,
      catSubTime: catSubTime,
      storeFillTime: storeFillTime,
      worstStore: sortedStores[0],
      bestStore: sortedStores[sortedStores.length - 1],
      worstCat: sortedCats[0],
      bestCat: sortedCats[sortedCats.length - 1],
      storeNames: Array.from({ length: N }, (_, i) => storeName(i)),
    };

    return {
      days: days, rows: rows, metrics: metrics, params: cfg, mode: mode,
      cats: cats, storeFactors: sF,
      storeNames: Array.from({ length: N }, (_, i) => storeName(i)),
      history: {
        demand: histTotal, storeDemand: histStore, catDemand: histCatTotal,
        dcOrder: histDcOrder, prod: histProd, orders: histStoreOrder,
        ship: histShip, fill: histFill,
        prodCat: histProdCat, dcInvCat: histDcInvCat, dcOrderCat: histDcOrderCat,
        backlogCat: histBacklogCat,
      },
    };
  }

  /* =================================================================
   *  情景对比：集中 vs 分散（不同门店数下的合并效应）
   * ================================================================= */
  /* 口径对齐：牛鞭倍数要对着「真正的决策流」算。
   * 集中/混合模式 → DC 给工厂的订单（bullwhipDC）；
   * 分散模式 → 门店给 DC 的订单合计（bullwhipStore），DC 只是履约方。 */
  function bwOf(metrics, mode) {
    return mode === 'decentralized' ? metrics.bullwhipStore : metrics.bullwhipDC;
  }

  function scenarioCompare(over) {
    const cfg = Object.assign({}, DEFAULTS, over || {});
    const storeCounts = cfg.stores >= 8 ? [1, 2, 4, 8] : [1, 2, 4, cfg.stores];
    const uniq = Array.from(new Set(storeCounts));
    const out = [];
    uniq.forEach((n) => {
      const pooled = simulateNetwork(Object.assign({}, cfg, { stores: n, mode: 'pooled' }));
      const dec = simulateNetwork(Object.assign({}, cfg, { stores: n, mode: 'decentralized' }));
      out.push({
        stores: n,
        pooled: { fill: pooled.metrics.fillRate, inv: pooled.metrics.avgInvTotal, cost: pooled.metrics.totalCost, bw: bwOf(pooled.metrics, 'pooled'), spread: pooled.metrics.fillSpread },
        dec: { fill: dec.metrics.fillRate, inv: dec.metrics.avgInvTotal, cost: dec.metrics.totalCost, bw: bwOf(dec.metrics, 'decentralized'), spread: dec.metrics.fillSpread },
        invRatio: dec.metrics.avgInvTotal > 0 ? pooled.metrics.avgInvTotal / dec.metrics.avgInvTotal : 0,
        fillGap: pooled.metrics.fillRate - dec.metrics.fillRate,
        bwGap: bwOf(dec.metrics, 'decentralized') - bwOf(pooled.metrics, 'pooled'),
      });
    });
    return out;
  }

  /* =================================================================
   *  需求相关性扫描：合并（√N）收益的边界
   * ================================================================= */
  function correlationScan(over) {
    const cfg = Object.assign({}, DEFAULTS, over || {});
    const out = [];
    [0, 0.25, 0.5, 0.75, 1].forEach((rc) => {
      const pooled = simulateNetwork(Object.assign({}, cfg, { storeCorr: rc, mode: 'pooled' }));
      const dec = simulateNetwork(Object.assign({}, cfg, { storeCorr: rc, mode: 'decentralized' }));
      out.push({
        corr: rc,
        pooledFill: pooled.metrics.fillRate,
        decFill: dec.metrics.fillRate,
        pooledInv: pooled.metrics.avgInvTotal,
        decInv: dec.metrics.avgInvTotal,
        safetyPooled: pooled.metrics.safetyPooled,
        safetyDec: dec.metrics.safetyDecentral,
      });
    });
    return out;
  }

  /* =================================================================
   *  品类产能争抢：固定产能下三种分配策略的结果
   * ================================================================= */
  function capacityCompare(over) {
    const cfg = Object.assign({}, DEFAULTS, over || {});
    const out = [];
    ['margin', 'equal', 'proportional'].forEach((pol) => {
      const r = simulateNetwork(Object.assign({}, cfg, { allocPolicy: pol, mode: 'pooled' }));
      out.push({
        policy: pol,
        label: ALLOC_POLICIES[pol].label,
        fill: r.metrics.fillRate,
        catFill: r.metrics.catFillOwnRates,
        catNames: r.metrics.catMetrics.map((c) => c.short),
        catLost: r.metrics.catMetrics.map((c) => c.lost),
        catProd: r.metrics.catMetrics.map((c) => c.prod),
        catBacklog: r.metrics.catMetrics.map((c) => c.backlog),
        catTotalFill: r.metrics.catMetrics.map((c) => c.totalFill),
        cost: r.metrics.totalCost,
        stockoutCost: r.metrics.stockoutCost,
        capShort: r.metrics.capShortUnits,
        util: r.metrics.capacityUtil,
      });
    });
    return out;
  }

  /* =================================================================
   *  韧性对比：DC 停摆时，集中与分散谁更抗打
   * ================================================================= */
  function resilienceCompare(over) {
    const cfg = Object.assign({}, DEFAULTS, over || {});
    const out = [];
    ['pooled', 'decentralized'].forEach((mode) => {
      const normal = simulateNetwork(Object.assign({}, cfg, { dcOutage: 0, mode: mode }));
      const broken = simulateNetwork(Object.assign({}, cfg, { dcOutage: 5, mode: mode }));
      out.push({
        mode: mode,
        label: MODES[mode].label,
        fill: normal.metrics.fillRate,
        outageFill: broken.metrics.outageFill,
        outageLost: broken.metrics.lostUnits - normal.metrics.lostUnits,
        inv: normal.metrics.avgInvTotal,
      });
    });
    return out;
  }

  return {
    DEFAULTS: DEFAULTS,
    MODES: MODES,
    ALLOC_POLICIES: ALLOC_POLICIES,
    CATEGORY_TEMPLATES: CATEGORY_TEMPLATES,
    STORE_NAMES: STORE_NAMES,
    storeName: storeName,
    bwOf: bwOf,
    simulateNetwork: simulateNetwork,
    scenarioCompare: scenarioCompare,
    correlationScan: correlationScan,
    capacityCompare: capacityCompare,
    resilienceCompare: resilienceCompare,
    fmt: fmt,
    money: money,
    mean: mean,
    sd: sd,
    variance: variance,
  };
});
