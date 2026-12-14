/**
 * netlab.js —— 案例精读 ②：区域多店 · 多品类网络仿真
 *
 * 职责：
 *   1) 网络结构图：终端 → 门店 → 区域仓 → 工厂（存量与流量、延迟标在图上）
 *   2) 网络实验台：模式切换（集中/分散/混合）+ 产能分配策略 + 14 个参数滑块
 *      → 真实三级网络仿真 → 指标卡 + 5 张图 + 5 张对比表
 *   3) 参数概念详解：网络参数逐个解释（与案例精读 ① 的单店参数说明同一套体例）
 *
 * 所有数字来自 public/assets/js/network.js 的真实仿真，不是写死的文案。
 */
(function () {
  'use strict';

  const N = window.NetworkLab;
  const L = window.InventoryLab;
  if (!N || !L) { console.warn('[netlab] NetworkLab / InventoryLab 未加载'); return; }

  /* ============================ DOM 工具 ============================ */
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  };
  const pct = (v, d) => (v * 100).toFixed(d === undefined ? 2 : d) + '%';
  const fmtN = (v, d) => L.fmt(v, d === undefined ? 0 : d);
  const money = (v) => L.money(v);

  /* ============================ 控件定义 ============================ */
  const CTRL_GROUPS = [
    {
      title: '① 网络结构',
      items: [
        { key: 'stores', label: '门店数', min: 1, max: 12, step: 1, unit: '家' },
        { key: 'categories', label: '品类数', min: 2, max: 6, step: 1, unit: '个' },
        { key: 'demandBase', label: '单店单品类日均需求', min: 10, max: 80, step: 2, unit: '件/天' },
        { key: 'demandVol', label: '需求标准差', min: 0, max: 30, step: 1, unit: '件/天' },
        { key: 'autocorr', label: '需求自相关 ρ', min: 0, max: 0.9, step: 0.05, dec: 2 },
        { key: 'storeCorr', label: '门店需求共同因子', min: 0, max: 1, step: 0.05, dec: 2 },
      ],
    },
    {
      title: '② 补货节奏与前置期',
      items: [
        { key: 'cover', label: '目标覆盖天数', min: 1, max: 20, step: 1, unit: '天' },
        { key: 'frontDays', label: '门店前置库存天数', min: 0, max: 6, step: 0.5, dec: 1, unit: '天' },
        { key: 'dcLead', label: 'DC → 门店 配送延迟', min: 0, max: 10, step: 1, unit: '天' },
        { key: 'factoryLead', label: '工厂 → DC 供货提前期', min: 1, max: 21, step: 1, unit: '天' },
        { key: 'capacity', label: '工厂日产能', min: 200, max: 2000, step: 20, unit: '件/天' },
      ],
    },
    {
      title: '③ 服务水平与成本',
      items: [
        { key: 'dcSafetyZ', label: '区域仓安全库存系数 z', min: 0, max: 3, step: 0.05, dec: 2 },
        { key: 'storeSafetyZ', label: '门店安全库存系数 z', min: 0, max: 3, step: 0.05, dec: 2 },
        { key: 'holdingCost', label: '单位持有成本', min: 0, max: 3, step: 0.1, dec: 1, unit: '元/件·天' },
        { key: 'stockoutCost', label: '单位缺货惩罚', min: 0, max: 50, step: 1, unit: '元/件' },
        { key: 'lostSaleCost', label: '销售损失（未满足需求）', min: 0, max: 40, step: 1, unit: '元/件' },
        { key: 'shipCost', label: '配送成本', min: 0, max: 10, step: 0.5, dec: 1, unit: '元/件' },
        { key: 'dcOutage', label: 'DC 停摆天数', min: 0, max: 20, step: 1, unit: '天' },
      ],
    },
  ];

  const ALL_CTRL = CTRL_GROUPS.reduce((a, g) => a.concat(g.items), []);

  /* ============================ 参数概念详解 ============================ */
  const NET_PARAM_DOC = [
    {
      key: 'mode', group: '① 决策结构', symbol: 'mode', unit: '三种', name: '备货模式',
      def: '库存放在哪里、谁来做补货决策：<b>区域集中备货</b>（DC 统一配货）、<b>门店分散备货</b>（门店自己订货）、<b>混合模式</b>（DC 集中补货 + 门店保留前置库存）。',
      where: '决定了库存位置、决策者数量与信息可见范围——这是模型里最「结构」的一个参数，换模式等于换一整套决策规则。',
      typical: '连锁商超的 DC 配送中心 + 前置仓通常是集中或混合；便利店、夫妻店则偏分散。',
      effect: '集中 → 安全库存合并（√N 效应）、服务水平均匀，但 DC 停摆时全网同时断货；分散 → 单店故障不连坐，但安全库存是门店数的倍数、订单逐级放大。',
    },
    {
      key: 'allocPolicy', group: '① 决策结构', symbol: 'policy', unit: '三种', name: '产能分配策略',
      def: '工厂产能不够分给多个品类时的规则：<b>按毛利优先</b>、<b>平均分配</b>、<b>按订单比例</b>。',
      where: '出现在工厂生产环节：每个品类的订单 q<sub>c</sub> 汇总后按权重分配总产能 capacity。',
      typical: '消费品企业常按毛利或战略品类分配；快消按订单比例更常见。',
      effect: '按毛利优先会让高毛利低销量的品类吃掉产能，畅销低毛利品类断货（但可用替代品救回一部分）；平均分配忽略需求差异；按订单比例对下游最公平。',
    },
    {
      key: 'stores', group: '② 网络结构', symbol: 'N', unit: '家', name: '门店数',
      def: '区域内的零售门店数量。每家店有<b>自己的店名与规模因子</b>（城东旗舰店 1.40、中央广场店 1.30、机场快线店 0.65……），不是完全同质的复制品。',
      where: '决定需求规模 N·d、安全库存的合并程度 √N，以及订货信号的叠加层数；每一家的名字都会出现在分门店明细表与「门店 × 品类」满足率矩阵里。',
      typical: '一个区域 DC 覆盖 5～30 家门店。',
      effect: '门店越多，需求波动被合并得越充分（安全库存按 1/√N 下降），但订单信号也更容易被逐级放大；同时店与店之间的服务差异（极差）会更值得单独盯。',
    },
    {
      key: 'categories', group: '② 网络结构', symbol: 'C', unit: '个', name: '品类数',
      def: '同时经营的商品品类数量（生鲜 / 日用 / 干货 / 冷链 / 家清 / 零食），每个品类有不同的销量倍率与毛利。',
      where: '进入需求生成、库存分配与产能分配三个环节；也决定「跨品类替代」是否可用。每个品类在表 N6、表 N4 与满足率矩阵里都单独成行。',
      typical: '商超 4～6 个主力品类。',
      effect: '品类越多，工厂产能被抢占的冲突越明显，品类间服务水平差异越大；替代机制能救回一部分缺口但有换货损失。',
    },
    {
      key: 'demandBase', group: '③ 需求', symbol: 'd', unit: '件/天', name: '单店单品类日均需求',
      def: '一家店、一个品类一天卖出的平均件数。区域总需求 ≈ N·C·d·倍率。',
      where: '需求生成：Demand(s,c,t) = d·mult(c)·storeFactor(s)·AR(1) 波动。',
      typical: '便利店单品 20～60 件/天。',
      effect: '需求越大，固定成本（订货、配送）被摊薄，但产能成为瓶颈的可能性上升。',
    },
    {
      key: 'demandVol', group: '③ 需求', symbol: 'σ', unit: '件/天', name: '需求标准差',
      def: '日需求围绕均值的波动幅度。',
      where: '需求生成与安全库存：安全库存 = z·σ·√(L+1)。',
      typical: 'σ 通常是均值的 20%～40%。',
      effect: '波动越大安全库存越高；σ 与 √L 相乘，提前期越长放大越厉害。',
    },
    {
      key: 'autocorr', group: '③ 需求', symbol: 'ρ', unit: '0～1', name: '需求自相关',
      def: '今天的高需求会让明天也偏高（旺季、天气、促销）。ρ=0 表示每天独立。',
      where: '需求生成：AR(1)，D<sub>t</sub> = ρ·D<sub>t-1</sub> + 噪声。',
      typical: '0.2～0.5。',
      effect: '自相关越高，库存越难用「安全库存」覆盖——同样的 σ 会造成更大的缺货，因为缺货往往连着发生。',
    },
    {
      key: 'storeCorr', group: '③ 需求', symbol: 'ρ<sub>店</sub>', unit: '0～1', name: '门店需求共同因子',
      def: '所有门店共享的那一部分需求波动（区域促销、天气、节假日）。0 = 各店完全独立，1 = 所有店同时涨跌。',
      where: '需求生成：把共同因子加进每家店的需求里。',
      typical: '真实区域通常 0.3～0.7。',
      effect: '这是「合并库存收益」的边界：需求越同步，√N 的合并收益越小（ρ=1 时集中备货几乎没有安全库存优势）。',
    },
    {
      key: 'cover', group: '④ 补货策略', symbol: 'c', unit: '天', name: '目标覆盖天数',
      def: '希望手上（DC 或门店）持有多少天的需求作为周期库存。',
      where: '订货规则：目标库存 = 需求率 × (提前期 + cover) + 安全库存。',
      typical: '3～7 天。',
      effect: 'cover 越大库存越多、缺货越少，但持有成本线性上升；这正是服务水平与成本的权衡旋钮。',
    },
    {
      key: 'frontDays', group: '④ 补货策略', symbol: 'f', unit: '天', name: '门店前置库存天数',
      def: '集中模式下，允许门店自己先留着的库存天数（DC 送货前的「缓冲垫」）。',
      where: '集中配货目标：门店实物库存 = 需求率 × (配送延迟 + frontDays)。',
      typical: '1～2 天。',
      effect: '前置库存越大，DC 停摆时门店越能撑住；但意味着库存被切碎，合并收益下降。',
    },
    {
      key: 'dcLead', group: '⑤ 延迟', symbol: 'L<sub>dc</sub>', unit: '天', name: 'DC → 门店 配送延迟',
      def: '从区域仓发货到门店收货的时间。',
      where: '安全库存 √(L+1)、在途管道、门店缺口窗口。',
      typical: '1～3 天。',
      effect: '延迟不直接制造波动（方差比不变），但会抬高安全库存与持有成本，并放大 DC 故障的影响半径。',
    },
    {
      key: 'factoryLead', group: '⑤ 延迟', symbol: 'L<sub>f</sub>', unit: '天', name: '工厂 → DC 供货提前期',
      def: '工厂接到订单后把货送到区域仓所需的时间（生产 + 运输）。',
      where: 'DC 库存位置、在途管道、上游风险安全库存 √(L<sub>f</sub>+1)。',
      typical: '5～15 天。',
      effect: '提前期越长，DC 必须把更多的钱压在「在途」上，且需求预测误差的放大倍数按 √L 增长。',
    },
    {
      key: 'capacity', group: '⑥ 产能', symbol: 'K', unit: '件/天', name: '工厂日产能',
      def: '工厂一天最多能生产多少件（所有品类共享，不能重复使用）。',
      where: '工厂生产环节：Σ生产 ≤ capacity，不足部分记为「工厂欠交」。',
      typical: '应略高于日均需求，峰值时打满。',
      effect: '产能是全网的服务水平天花板：产能 < 需求时，无论怎么调参数都必然缺货，且分配策略直接决定「谁先断货」。',
    },
    {
      key: 'dcSafetyZ', group: '⑦ 服务水平', symbol: 'z', unit: '倍 σ', name: '区域仓安全库存系数',
      def: '在目标库存之上额外留多少个标准差作为安全库存。',
      where: '安全库存 = z·σ<sub>合并</sub>·√(L+1)。',
      typical: '1.28（90%）～1.65（95%）。',
      effect: 'z 越大服务水平越高、缺货越少，但库存与持有成本同步上升；集中模式下 z 作用在「合并后的 σ」上，这是合并收益的来源。',
    },
    {
      key: 'storeSafetyZ', group: '⑦ 服务水平', symbol: 'z<sub>店</sub>', unit: '倍 σ', name: '门店安全库存系数',
      def: '分散模式下每家门店各自留的安全库存倍数。',
      where: '安全库存 = z·σ<sub>店</sub>·√(L<sub>dc</sub>+1)，每店各留一份。',
      typical: '1.28～1.65。',
      effect: '门店越多，这份「重复的安全库存」越多——它正是集中备货要合并掉的那部分。',
    },
    {
      key: 'holdingCost', group: '⑧ 成本', symbol: 'h', unit: '元/件·天', name: '单位持有成本',
      def: '每件货每天压占的资金与管理成本。',
      where: '成本 = Σ(在库 + 在途) × h。',
      typical: '年化 20%～30% 的货值 → 日均 0.05%～0.1%，本模型按件计价便于观察。',
      effect: '持有成本越高，系统越倾向于「少备货、多订货」，牛鞭与缺货风险都会放大。',
    },
    {
      key: 'stockoutCost', group: '⑧ 成本', symbol: 'p', unit: '元/件', name: '单位缺货惩罚',
      def: '客户没买到货造成的<b>额外</b>损失（紧急采购、替代品差价、声誉罚赔）。',
      where: '成本 += 缺货件数 × p。',
      typical: '通常远高于单件毛利，否则企业会理性地缺货。',
      effect: 'p 越高，系统越愿意用库存换服务水平，缺货率下降但库存上升。',
    },
    {
      key: 'lostSaleCost', group: '⑧ 成本', symbol: 'L', unit: '元/件', name: '销售损失（未满足需求）',
      def: '没能交付给顾客的那部分需求，直接等于<b>丢掉的营业额 + 顾客流失</b>。',
      where: '成本 += 未满足件数 × L。它与「缺货惩罚」是<b>两笔账</b>：惩罚是额外代价，销售损失是本来会赚到的钱没了。',
      typical: '约等于单件毛利（8～15 元/件）。',
      effect: '这一项不能省。若只算缺货惩罚而不算销售损失，模型会得出「缺货比囤货便宜」的荒谬结论——产能一收紧，总成本反而下降。',
    },
    {
      key: 'shipCost', group: '⑧ 成本', symbol: 'c<sub>ship</sub>', unit: '元/件', name: '配送成本',
      def: '从区域仓运到门店的每件成本。',
      where: '成本 += 发货件数 × c<sub>ship</sub>。',
      typical: '0.5～3 元/件。',
      effect: '配送成本高 → 更倾向「大批量少批次」配送 → 库存与订单波动上升。',
    },
    {
      key: 'dcOutage', group: '⑨ 故障', symbol: 'T<sub>out</sub>', unit: '天', name: 'DC 停摆天数',
      def: '区域仓完全无法发货的天数（系统故障、罢工、系统宕机）。',
      where: '仿真进度 50% 处开始，持续 T<sub>out</sub> 天，期间 DC 发货量 = 0。',
      typical: '情景分析：0 / 3 / 5 / 10 天。',
      effect: '集中备货时是单点故障：全网一起断货；分散备货时库存就在门店，冲击被吸收，但订单积压会在恢复后造成二次冲击。',
    },
  ];

  const NET_METRIC_DOC = [
    ['满足率 fillRate', '实际交付件数 ÷ 总需求件数（含跨品类替代救回的部分）', '越高越好。低于 99% 意味着每 100 件需求里有 1 件拿不到。'],
    ['缺货件数 lostUnits', '因缺货未满足的需求量（按 30% 顺延后仍缺的部分计入）', '最刺眼的指标：它只增不减，是这段历史留下的「欠账」。'],
    ['换货率 subRate', '跨品类替代救回的件数 ÷ 总需求', '真实的零售业里「买不到 A 就买 B」，但有换货损失与品牌损耗。'],
    ['总成本 totalCost', '持有 + 缺货惩罚 + 销售损失 + 门店订货 + DC 订货 + 配送 + 换货', '结构性的成本对比，才是策略选择的依据。注意「销售损失」是没能交付给顾客的需求（丢掉的营业额），不能省——省掉它模型就会认为缺货比囤货便宜。'],
    ['平均库存天数 invDays', '（在库 + 在途）平均库存 ÷ 日均需求', '资金占用的直观尺度。提前期 7 天意味着至少有 7 天的货在路上。'],
    ['牛鞭倍数 bullwhipDC / bullwhipStore', 'Var(决策流订单) ÷ Var(总需求)。集中与混合模式看 DC 给工厂的订单，分散模式看门店给 DC 的订单合计', '>1 说明订单比需求更抖。批量订货与凑整会成倍放大它；分散模式下每个门店各自估计需求，放大最严重。'],
    ['产能利用率 capacityUtil', '实际生产 ÷ 总产能', '接近 100% 表示产能是当前瓶颈，任何波动都会直接变成缺货。'],
    ['工厂欠交 capShortUnits', '因产能不足没生产出来的累计件数', '产能瓶颈的量化证据，也是品类间争夺产能的代价。'],
    ['门店满足率极差 fillSpread', '各门店满足率的最大值 − 最小值', '衡量「服务水平是否均匀」。集中备货追求的正是消除这个差距。'],
    ['安全库存合并比 safetyRatio', 'z·σ<sub>合并</sub>·√(L+1) ÷ Σ z·σ<sub>店</sub>·√(L+1)', '同一服务位置口径下的集中 vs 分散安全库存之比，理论值 ≈ 1/√N。'],
  ];

  /* ============================ 状态 ============================ */
  const state = {
    p: Object.assign({}, N.DEFAULTS),
    mode: 'pooled',
    alloc: 'margin',
    res: null,
    compared: null,
  };

  /* ============================ 网络结构图 ============================ */
  function renderNetworkDiagram(host, cfg) {
    if (!host) return;
    const stores = Math.max(1, Math.min(12, Math.round(cfg.stores)));
    const shown = Math.min(stores, 6);
    const W = 900, H = 330;
    const svg = ['<svg viewBox="0 0 ' + W + ' ' + H + '" class="net-svg" preserveAspectRatio="xMidYMid meet">'];
    svg.push('<defs><marker id="netArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
      '<path d="M 0 0 L 10 5 L 0 10 z" fill="#2563eb"/></marker></defs>');
    const cols = [
      { x: 60, label: '终端顾客', sub: '需求 AR(1)' },
      { x: 300, label: '门店 × ' + stores, sub: '现货 / 在途' },
      { x: 560, label: '区域仓 DC', sub: '现货 / 在途 / 欠交' },
      { x: 800, label: '工厂', sub: '共享产能 ' + cfg.capacity + ' 件/天' },
    ];
    // 列标题
    cols.forEach((c) => {
      svg.push('<text x="' + c.x + '" y="28" class="net-col-title" text-anchor="middle">' + c.label + '</text>');
      svg.push('<text x="' + c.x + '" y="46" class="net-col-sub" text-anchor="middle">' + c.sub + '</text>');
    });

    // 门店方块（按店名标注，不写「门店 1」这种编号）
    const boxH = 30, gap = 12;
    const totalH = shown * boxH + (shown - 1) * gap;
    const topY = (H - 60 - totalH) / 2 + 60;
    for (let i = 0; i < shown; i++) {
      const y = topY + i * (boxH + gap);
      svg.push('<rect x="' + (cols[1].x - 52) + '" y="' + y + '" width="104" height="' + boxH + '" rx="7" class="net-box"/>');
      svg.push('<text x="' + cols[1].x + '" y="' + (y + 19) + '" class="net-box-txt" text-anchor="middle">' + N.storeName(i) + '</text>');
      // 终端 → 门店
      svg.push('<path d="M ' + (cols[0].x + 42) + ' ' + (y + boxH / 2) + ' C ' + (cols[0].x + 110) + ' ' + (y + boxH / 2) + ', ' + (cols[1].x - 110) + ' ' + (y + boxH / 2) + ', ' + (cols[1].x - 54) + ' ' + (y + boxH / 2) + '" class="net-arrow net-flow"/>');
    }
    if (stores > shown) {
      svg.push('<text x="' + cols[1].x + '" y="' + (topY + shown * (boxH + gap) + 6) + '" class="net-box-txt" text-anchor="middle">… 另有 ' + (stores - shown) + ' 家</text>');
    }

    // 门店 → DC（汇总成一条）
    const midY = 190;
    svg.push('<path d="M ' + (cols[1].x + 54) + ' ' + midY + ' L ' + (cols[2].x - 60) + ' ' + midY + '" class="net-arrow net-flow"/>');
    svg.push('<text x="' + ((cols[1].x + cols[2].x) / 2) + '" y="' + (midY - 10) + '" class="net-edge-label" text-anchor="middle">配送 ' + cfg.dcLead + ' 天</text>');
    // DC → 工厂
    svg.push('<path d="M ' + (cols[2].x + 60) + ' ' + midY + ' L ' + (cols[3].x - 62) + ' ' + midY + '" class="net-arrow net-flow"/>');
    svg.push('<text x="' + ((cols[2].x + cols[3].x) / 2) + '" y="' + (midY - 10) + '" class="net-edge-label" text-anchor="middle">供货提前期 ' + cfg.factoryLead + ' 天</text>');
    // 终端 → 门店 汇总标注
    svg.push('<text x="' + ((cols[0].x + cols[1].x) / 2) + '" y="' + (midY - 10) + '" class="net-edge-label" text-anchor="middle">日常需求</text>');

    // 存量标注
    svg.push('<text x="' + cols[1].x + '" y="' + (H - 12) + '" class="net-stock-note" text-anchor="middle">存量：门店现货 · 门店在途 · 门店累计缺口</text>');
    svg.push('<text x="' + cols[2].x + '" y="' + (H - 12) + '" class="net-stock-note" text-anchor="middle">存量：DC 现货 · 工厂在途 · 工厂欠交</text>');
    svg.push('</svg>');
    host.innerHTML = svg.join('');
  }

  /* ============================ 控件 ============================ */
  function buildControls() {
    const host = $('#net-controls');
    if (!host) return;
    host.innerHTML = '';

    host.appendChild(el('div', 'ctrl-group-title', '① 备货模式（决策结构）'));
    const mg = el('div', 'ctrl-strategy');
    Object.keys(N.MODES).forEach((k) => {
      const b = el('button', 'ctrl-strategy-btn' + (k === state.mode ? ' is-active' : ''), N.MODES[k].label);
      b.type = 'button';
      b.dataset.mode = k;
      b.title = N.MODES[k].desc;
      b.addEventListener('click', () => {
        state.mode = k;
        state.p.mode = k;
        syncControls();
        renderNet();
      });
      mg.appendChild(b);
    });
    host.appendChild(mg);
    const desc = el('p', 'ctrl-strategy-desc', N.MODES[state.mode].desc);
    desc.id = 'net-mode-desc';
    host.appendChild(desc);

    host.appendChild(el('div', 'ctrl-group-title', '② 工厂产能分配策略'));
    const ag = el('div', 'ctrl-strategy');
    Object.keys(N.ALLOC_POLICIES).forEach((k) => {
      const b = el('button', 'ctrl-strategy-btn' + (k === state.alloc ? ' is-active' : ''), N.ALLOC_POLICIES[k].label);
      b.type = 'button';
      b.dataset.alloc = k;
      b.title = N.ALLOC_POLICIES[k].desc;
      b.addEventListener('click', () => {
        state.alloc = k;
        state.p.allocPolicy = k;
        syncControls();
        renderNet();
      });
      ag.appendChild(b);
    });
    host.appendChild(ag);
    const adesc = el('p', 'ctrl-strategy-desc', N.ALLOC_POLICIES[state.alloc].desc);
    adesc.id = 'net-alloc-desc';
    host.appendChild(adesc);

    CTRL_GROUPS.forEach((g) => {
      host.appendChild(el('div', 'ctrl-group-title', g.title));
      const grid = el('div', 'ctrl-grid');
      g.items.forEach((c) => {
        const wrap = el('div', 'ctrl');
        const id = 'net-ctl-' + c.key;
        wrap.innerHTML =
          '<label for="' + id + '">' + c.label + '<span class="ctrl-val" id="' + id + '-v"></span></label>' +
          '<div class="ctrl-bar"><input type="range" id="' + id + '" min="' + c.min + '" max="' + c.max + '" step="' + c.step + '" />' +
          '<button type="button" class="ctrl-info" data-doc-key="' + c.key + '" title="查看该参数的概念详解">ⓘ</button></div>';
        const input = wrap.querySelector('input');
        input.value = String(state.p[c.key]);
        input.addEventListener('input', () => {
          state.p[c.key] = parseFloat(input.value);
          renderNet();
        });
        grid.appendChild(wrap);
      });
      host.appendChild(grid);
    });

    // 情景预设
    host.appendChild(el('div', 'ctrl-group-title', '③ 情景预设（一键施压）'));
    const pg = el('div', 'ctrl-presets');
    const presets = [
      { label: '默认基线', p: {} },
      { label: '产能吃紧 80%', p: { capacity: Math.round(N.DEFAULTS.capacity * 0.8) } },
      { label: '需求完全同步', p: { storeCorr: 1 } },
      { label: 'DC 停摆 5 天', p: { dcOutage: 5 } },
      { label: '12 店 6 品类', p: { stores: 12, categories: 6 } },
      { label: '单店单品类', p: { stores: 1, categories: 2 } },
    ];
    presets.forEach((pre) => {
      const b = el('button', 'btn btn-ghost btn-mini', pre.label);
      b.type = 'button';
      b.addEventListener('click', () => {
        state.p = Object.assign({}, N.DEFAULTS, pre.p);
        state.p.mode = state.mode;
        state.p.allocPolicy = state.alloc;
        syncControls();
        renderNet();
      });
      pg.appendChild(b);
    });
    host.appendChild(pg);

    const reset = el('button', 'btn btn-ghost btn-mini', '↺ 恢复默认参数');
    reset.type = 'button';
    reset.addEventListener('click', () => {
      state.p = Object.assign({}, N.DEFAULTS);
      state.mode = 'pooled';
      state.alloc = 'margin';
      syncControls();
      renderNet();
    });
    host.appendChild(reset);
  }

  function syncControls() {
    ALL_CTRL.forEach((c) => {
      const input = document.getElementById('net-ctl-' + c.key);
      if (input) input.value = String(state.p[c.key]);
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-mode]'), (b) => {
      b.classList.toggle('is-active', b.dataset.mode === state.mode);
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-alloc]'), (b) => {
      b.classList.toggle('is-active', b.dataset.alloc === state.alloc);
    });
    const md = $('#net-mode-desc');
    if (md) md.textContent = N.MODES[state.mode].desc;
    const ad = $('#net-alloc-desc');
    if (ad) ad.textContent = N.ALLOC_POLICIES[state.alloc].desc;
    updateControlValues();
  }

  function updateControlValues() {
    ALL_CTRL.forEach((c) => {
      const v = document.getElementById('net-ctl-' + c.key + '-v');
      if (!v) return;
      const val = state.p[c.key];
      v.textContent = (c.dec !== undefined ? val.toFixed(c.dec) : String(val)) + (c.unit ? ' ' + c.unit : '');
    });
  }

  /* ============================ 指标卡 ============================ */
  function metricCard(label, value, sub, tone) {
    return '<div class="metric-card' + (tone ? ' tone-' + tone : '') + '">' +
      '<span class="metric-label">' + label + '</span>' +
      '<span class="metric-value">' + value + '</span>' +
      '<span class="metric-sub">' + (sub || '') + '</span></div>';
  }

  function renderMetrics(res) {
    const m = res.metrics;
    const host = $('#net-metrics');
    if (!host) return;
    const worst = m.worstStore;
    // 牛鞭要看「真正的决策流」：集中模式看 DC 给工厂的订单，分散模式看门店给 DC 的订单
    const bw = (res.mode === 'decentralized') ? m.bullwhipStore : m.bullwhipDC;
    const bwSub = res.mode === 'decentralized'
      ? '门店订单方差 ÷ 需求方差'
      : 'DC 订单方差 ÷ 需求方差';
    host.innerHTML = [
      metricCard('满足率', pct(m.fillRate), '缺货 ' + fmtN(m.lostUnits) + ' 件 · 换货 ' + pct(m.subRate, 1),
        m.fillRate > 0.995 ? 'good' : m.fillRate > 0.98 ? 'warn' : 'bad'),
      metricCard('总成本', money(m.totalCost), '持有 ' + money(m.holdingCost) + ' + 缺货 ' + money(m.stockoutCost) +
        ' + 销售损失 ' + money(m.lostSaleCost), 'neutral'),
      metricCard('总库存', fmtN(m.avgInvTotal) + ' 件', fmtN(m.invDays, 1) + ' 天 · 门店 ' + fmtN(m.avgInvStore) + ' / DC ' + fmtN(m.avgInvDC), 'neutral'),
      metricCard('牛鞭倍数', '×' + bw.toFixed(1), bwSub, bw > 8 ? 'bad' : bw > 3 ? 'warn' : 'good'),
      metricCard('产能利用率', pct(m.capacityUtil, 1), '欠交 ' + fmtN(m.capShortUnits) + ' 件', m.capacityUtil > 0.97 ? 'warn' : 'neutral'),
      metricCard('最差门店', pct(worst.fillRate, 2), worst.name + '（极差 ' + pct(m.fillSpread, 2) + '）', m.fillSpread > 0.02 ? 'warn' : 'good'),
      metricCard('最差品类', pct(m.worstCat.ownFill, 2), m.worstCat.short + '（最好 ' + m.bestCat.short + ' ' + pct(m.bestCat.ownFill, 1) + '）',
        m.worstCat.ownFill < 0.98 ? 'bad' : m.worstCat.ownFill < 0.999 ? 'warn' : 'good'),
      metricCard('安全库存合并比', '×' + m.safetyRatio.toFixed(2), '集中 ' + fmtN(m.safetyDCSamePos) + ' vs 分散 ' + fmtN(m.safetyStoreSamePos) + ' 件', 'good'),
      metricCard('门店 / 品类', m.storeMetrics.length + ' 店 / ' + res.cats.length + ' 类', '单店需求 ' + fmtN(m.totalDemand / res.rows.length / m.storeMetrics.length) + ' 件/天', 'neutral'),
    ].join('');
  }

  /* ============================ 图表 ============================ */
  const SERIES_COLORS = ['#2563eb', '#0f766e', '#b45309', '#7c3aed', '#0891b2', '#be123c',
    '#4d7c0f', '#c2410c', '#4338ca', '#047857', '#a21caf', '#0369a1'];

  function buildChartHosts() {
    const host = $('#net-charts');
    if (!host) return;
    const cards = [
      { id: 'net-chart-signal', title: '图 N1 · 终端需求 → DC 订单 → 工厂产出（同一根需求，三条不同的信号）', note: '灰虚线是终端真实需求；橙线是区域仓向工厂下的订单；绿线是工厂实际产出。订单比需求更抖，就是牛鞭效应在区域网络里的样子。' },
      { id: 'net-chart-stock', title: '图 N2 · 库存位置：门店库存 vs 区域仓库存', note: '集中备货把货压在 DC，门店只有一点点；分散备货把货铺在门店。两种模式的总库存接近，但风险分布完全不同。' },
      { id: 'net-chart-store', title: '图 N3 · 各门店满足率（按店名逐家列）', note: '每根柱子是一家门店的满足率（柱子下方是店名）。集中配货按需求比例 rationing，目标是让所有柱子一样高——这就是「服务均匀」。' },
      { id: 'net-chart-cat', title: '图 N4 · 各品类满足率：自身满足 vs 换货救回', note: '柱子 = 卖自己品类的满足率；折线 = 加上跨品类替代后的总满足率。产能吃紧时高毛利低销量的品类会挤占产能，畅销品类反而缺货。' },
      { id: 'net-chart-short', title: '图 N5 · 工厂欠交：产能不足造成的缺口', note: '柱子 = 当天因产能不够而没生产出来的件数。只要它是红的，说明当前瓶颈在产能而不是库存策略。' },
      { id: 'net-chart-cat-time', title: '图 N6 · 各品类满足率随时间（每个品类一条线）', note: '每个品类单独一条线，不做加总。哪条线先掉下去，就是那个品类先被产能或配送卡住了；线的疏密还能看出这个品类的波动有多大。' },
      { id: 'net-chart-store-time', title: '图 N7 · 各门店满足率随时间（每家店一条线）', note: '每家店单独一条线。集中备货时这些线几乎叠在一起（服务均匀）；分散备货时线会明显分叉——每家店只看见自己那点需求，估计误差无法互相抵消。' },
    ];
    host.innerHTML = '';
    cards.forEach((c) => {
      const card = el('div', 'chart-card wide');
      card.innerHTML = '<h4>' + c.title + '</h4><div class="chart-host" id="' + c.id + '"></div><p class="chart-note">' + c.note + '</p>';
      host.appendChild(card);
    });
  }

  function renderCharts(res) {
    const h = res.history, m = res.metrics;
    const x = h.demand.map((_, i) => String(i + 1));

    L.timeChart($('#net-chart-signal'), {
      x: x, height: 250, yLabel: '件/天',
      series: [
        { name: '终端需求', data: h.demand, color: '#94a3b8', dash: '6 5', width: 1.8 },
        { name: 'DC 订单', data: h.dcOrder, color: '#f59e0b', width: 2 },
        { name: '工厂产出', data: h.prod, color: '#10b981', width: 2 },
      ],
    });

    L.timeChart($('#net-chart-stock'), {
      x: x, height: 250, yLabel: '件',
      series: [
        { name: '门店库存（含在途）', data: res.rows.map((r) => r.storeInv), color: '#6366f1', fill: true },
        { name: 'DC 库存（含在途）', data: res.rows.map((r) => r.dcInv), color: '#0ea5e9', fill: true },
      ],
    });

    const storeNames = m.storeMetrics.map((s) => s.name);
    L.timeChart($('#net-chart-store'), {
      x: storeNames, height: 240, yLabel: '满足率', xPrefix: '', xSuffix: '',
      series: [
        { name: '门店满足率', data: m.storeFillRates, color: '#8b5cf6', type: 'bar', digits: 3 },
      ],
      refLines: [{ value: 1, label: '100%', color: '#16a34a' }],
    });

    const catNames = res.cats.map((c) => c.name.replace('品类', '').replace('·', ''));
    const catTotal = m.catFillOwnRates.map((v, i) => Math.min(1, v + m.catSubRates[i]));
    L.timeChart($('#net-chart-cat'), {
      x: catNames, height: 240, yLabel: '满足率', xPrefix: '', xSuffix: '',
      series: [
        { name: '自身满足率', data: m.catFillOwnRates, color: '#f97316', type: 'bar', digits: 3 },
        { name: '含跨品类替代', data: catTotal, color: '#16a34a', width: 2, digits: 3 },
      ],
      refLines: [{ value: 1, label: '100%', color: '#16a34a' }],
    });

    const backlog = h.backlogCat.map((row) => row.reduce((a, b) => a + b, 0));
    L.timeChart($('#net-chart-short'), {
      x: x, height: 230, yLabel: '件',
      series: [
        { name: '工厂欠交（当天）', data: backlog, color: '#ef4444', type: 'bar', digits: 0 },
      ],
      bands: backlog.some((v) => v > 0) ? [{ from: 0, to: Math.max.apply(null, backlog) * 1.05, color: '#ef4444', opacity: 0.07, label: '产能瓶颈区' }] : [],
    });

    // 图 N6：每个品类一条线（品类不合并）
    const catSeries = m.catMetrics.map((c, i) => ({
      name: c.short, data: m.catFillTime[i] || [], color: SERIES_COLORS[i % SERIES_COLORS.length], width: 2, digits: 3,
    }));
    L.timeChart($('#net-chart-cat-time'), {
      x: x, height: 260, yLabel: '满足率', xPrefix: '第 ', xSuffix: ' 天',
      series: catSeries,
      refLines: [{ value: 1, label: '100%', color: '#16a34a' }],
    });

    // 图 N7：每家店一条线（门店不合并）
    const storeSeries = m.storeMetrics.map((s, i) => ({
      name: s.name, data: m.storeFillTime[i] || [], color: SERIES_COLORS[i % SERIES_COLORS.length], width: 1.6, digits: 3,
    }));
    L.timeChart($('#net-chart-store-time'), {
      x: x, height: 260, yLabel: '满足率', xPrefix: '第 ', xSuffix: ' 天',
      series: storeSeries,
      refLines: [{ value: 1, label: '100%', color: '#16a34a' }],
    });
  }

  /* ============================ 表格 ============================ */
  function table(hostId, head, rows, foot) {
    const host = document.getElementById(hostId);
    if (!host) return;
    let html = '<table class="lab-table"><thead><tr>';
    head.forEach((h) => { html += '<th>' + h + '</th>'; });
    html += '</tr></thead><tbody>';
    rows.forEach((r) => {
      html += '<tr>';
      r.forEach((cell, i) => {
        const cls = (i === 0 ? 'td-key' : 'td-val') + (cell && cell.tone ? ' tone-' + cell.tone : '');
        const v = (cell && typeof cell === 'object') ? cell.v : cell;
        html += '<td class="' + cls + '">' + v + '</td>';
      });
      html += '</tr>';
    });
    html += '</tbody>';
    if (foot) {
      html += '<tfoot><tr>';
      foot.forEach((f) => { html += '<td>' + f + '</td>'; });
      html += '</tr></tfoot>';
    }
    html += '</table>';
    host.innerHTML = html;
  }

  function buildTableHosts() {
    const host = $('#net-tables');
    if (!host) return;
    const cards = [
      { id: 'net-t-modes', title: '表 N1 · 三种备货模式在当前参数下对比（同一份需求、同一颗种子）' },
      { id: 'net-t-scenario', title: '表 N2 · 门店数扩展：集中备货的「合并收益」与订单放大的拉锯' },
      { id: 'net-t-corr', title: '表 N3 · 需求相关性扫描：合并收益的边界在哪里' },
      { id: 'net-t-cap', title: '表 N4 · 工厂产能分配策略：产能吃紧时「谁先断货」' },
      { id: 'net-t-res', title: '表 N5 · 韧性：区域仓停摆 5 天，集中与分散谁更抗打' },
    ];
    host.innerHTML = '';
    cards.forEach((c) => {
      const card = el('div', 'table-card wide');
      card.innerHTML = '<h4>' + c.title + '</h4><div id="' + c.id + '"></div></h4>';
      host.appendChild(card);
    });
    const bar = el('button', 'btn btn-ghost btn-mini', '⟳ 重跑 5 组对比实验（约 0.7 秒）');
    bar.type = 'button';
    bar.id = 'net-rerun';
    bar.addEventListener('click', () => { renderComparisons(true); });
    host.appendChild(bar);
  }

  function renderModeTable() {
    const cfg = Object.assign({}, state.p, { mode: state.mode, allocPolicy: state.alloc });
    const rows = [];
    ['pooled', 'decentralized', 'hybrid'].forEach((mode) => {
      const r = N.simulateNetwork(Object.assign({}, cfg, { mode: mode }));
      const m = r.metrics;
      const cur = mode === state.mode;
      rows.push([
        (cur ? '▶ ' : '') + N.MODES[mode].label,
        pct(m.fillRate),
        fmtN(m.avgInvTotal) + ' 件 / ' + fmtN(m.invDays, 1) + ' 天',
        money(m.totalCost),
        '×' + N.bwOf(m, mode).toFixed(1),
        pct(m.fillSpread, 2),
        pct(m.capacityUtil, 0),
      ]);
    });
    table('net-t-modes',
      ['模式', '满足率', '平均库存', '总成本', '牛鞭倍数', '门店极差', '产能利用率'],
      rows);
  }

  function renderComparisons(force) {
    if (state.compared && !force) return;
    const cfg = Object.assign({}, state.p, { mode: state.mode, allocPolicy: state.alloc });

    // 表 N2：门店数扩展
    const sc = N.scenarioCompare(cfg);
    table('net-t-scenario',
      ['门店数', '集中：库存', '集中：满足率', '集中：牛鞭', '分散：库存', '分散：满足率', '分散：牛鞭', '库存比'],
      sc.map((s) => [
        s.stores + ' 家',
        fmtN(s.pooled.inv) + ' 件',
        pct(s.pooled.fill),
        '×' + s.pooled.bw.toFixed(1),
        fmtN(s.dec.inv) + ' 件',
        pct(s.dec.fill),
        '×' + s.dec.bw.toFixed(1),
        '×' + s.invRatio.toFixed(2),
      ]));

    // 表 N3：需求相关性
    const cs = N.correlationScan(cfg);
    table('net-t-corr',
      ['门店需求共同因子 ρ', '集中：满足率', '分散：满足率', '集中安全库存', '分散安全库存', '合并比'],
      cs.map((c) => [
        c.corr.toFixed(2),
        pct(c.pooledFill),
        pct(c.decFill),
        fmtN(c.safetyPooled) + ' 件',
        fmtN(c.safetyDec) + ' 件',
        '×' + (c.safetyPooled / Math.max(1, c.safetyDec)).toFixed(2),
      ]));

    // 表 N4：产能分配策略 —— 逐品类列出，不把品类满足率拼成一个总数
    const cap = Math.round(cfg.capacity * 0.8);
    const cc = N.capacityCompare(Object.assign({}, cfg, { capacity: cap }));
    const capRows = [];
    cc.forEach((c) => {
      c.catNames.forEach((name, ci) => {
        capRows.push([
          c.label,
          '<b>' + name + '</b>',
          { v: pct(c.catFill[ci], 2), tone: fillTone(c.catFill[ci]) },
          { v: pct(c.catTotalFill[ci], 2), tone: fillTone(c.catTotalFill[ci]) },
          fmtN(c.catLost[ci]) + ' 件',
          fmtN(c.catProd[ci]) + ' 件',
          fmtN(c.catBacklog[ci]) + ' 件',
        ]);
      });
    });
    table('net-t-cap',
      ['分配策略', '品类', '自身满足率', '含换货满足率', '缺货件数', '工厂产量', '累计欠交'],
      capRows,
      ['压力产能', cap + ' 件/天', '总体满足率', pct(cc[0].fill, 2), '—', '—', '—']);

    // 表 N5：韧性
    const rc = N.resilienceCompare(Object.assign({}, cfg, { dcOutage: 5 }));
    table('net-t-res',
      ['备货模式', '正常满足率', '停摆期满足率', '停摆额外缺货', '平均库存'],
      rc.map((c) => [
        c.label,
        pct(c.fill),
        pct(c.outageFill),
        fmtN(c.outageLost) + ' 件',
        fmtN(c.inv) + ' 件',
      ]));

    state.compared = true;
  }

  /* ============================ 分品类 / 分门店 明细表 ============================ */
  function buildDetailTables() {
    const host = $('#net-t-detail');
    if (!host) return;
    host.innerHTML = '';
    const cards = [
      { id: 'net-t-cat-detail', title: '表 N6 · 分品类明细：每个品类单独一行（不做合并、不做平均）',
        note: '每个品类有自己的需求结构、满足率、缺货、库存位置、DC 订单与工厂产量。' +
          '注意「自身满足率」与「含换货满足率」的差别：前者是卖自己卖成了多少，后者是顾客最终有没有拿到货。' },
      { id: 'net-t-store-detail', title: '表 N7 · 分门店明细：每家店单独一行（按店名，不按编号）',
        note: '门店规模因子决定了这家店的体量（1.40 是城东旗舰店，0.65 是机场快线店）。' +
          '门店成本按该店的订货量、配送量与缺货量分摊，不含区域仓的固定订货成本。' },
      { id: 'net-t-matrix', title: '表 N8 · 门店 × 品类 满足率矩阵：谁在哪个品类上缺货',
        note: '行是门店、列是品类，单元格是这家店卖这个品类的满足率。' +
          '对角线附近普遍偏低，说明缺货来自系统性的产能/配送约束；某一列整列偏低，说明是那个品类本身的问题。' },
    ];
    cards.forEach((c) => {
      const card = el('div', 'table-card wide');
      card.innerHTML = '<h4>' + c.title + '</h4><div id="' + c.id + '"></div><p class="chart-note">' + c.note + '</p>';
      host.appendChild(card);
    });
  }

  function fillTone(v) {
    if (v >= 0.999) return 'good';
    if (v >= 0.98) return 'warn';
    return 'bad';
  }

  function renderDetailTables(res) {
    const m = res.metrics;

    // 表 N6：分品类
    table('net-t-cat-detail',
      ['品类', '需求件数', '需求占比', '自身满足率', '含换货满足率', '缺货件数', '门店库存', 'DC 库存', '库存天数', 'DC 订单', '工厂产量', '累计欠交', '总成本'],
      m.catMetrics.map((c) => [
        '<b>' + c.short + '</b>',
        fmtN(c.demand),
        pct(c.demandShare, 1),
        { v: pct(c.ownFill, 2), tone: fillTone(c.ownFill) },
        { v: pct(c.totalFill, 2), tone: fillTone(c.totalFill) },
        fmtN(c.lost) + ' 件',
        fmtN(c.invStore) + ' 件',
        fmtN(c.invDC) + ' 件',
        fmtN(c.invDays, 1) + ' 天',
        fmtN(c.dcOrder) + ' 件',
        fmtN(c.prod) + ' 件',
        fmtN(c.backlog) + ' 件',
        money(c.totalCost),
      ]),
      ['合计', fmtN(m.totalDemand), '100%', pct(m.fillRate, 2), pct(m.fillRate, 2), fmtN(m.lostUnits) + ' 件',
        fmtN(m.avgInvStore) + ' 件', fmtN(m.avgInvDC) + ' 件', fmtN(m.invDays, 1) + ' 天', '—', '—', fmtN(m.capShortUnits) + ' 件', money(m.totalCost)]);

    // 表 N7：分门店
    table('net-t-store-detail',
      ['门店', '规模因子', '需求件数', '需求占比', '满足率', '缺货件数', '换货件数', '门店库存', '库存天数', '下单件数', '收货件数', '总成本'],
      m.storeMetrics.map((s) => [
        '<b>' + s.name + '</b>',
        '×' + s.factor.toFixed(2),
        fmtN(s.demand) + ' 件',
        pct(s.demandShare, 1),
        { v: pct(s.fillRate, 2), tone: fillTone(s.fillRate) },
        fmtN(s.lost) + ' 件',
        fmtN(s.sub) + ' 件',
        fmtN(s.inv) + ' 件',
        fmtN(s.invDays, 1) + ' 天',
        fmtN(s.orderUnits) + ' 件',
        fmtN(s.ship) + ' 件',
        money(s.totalCost),
      ]),
      ['合计 / 均值', '—', fmtN(m.totalDemand) + ' 件', '100%', pct(m.fillRate, 2), fmtN(m.lostUnits) + ' 件',
        fmtN(m.subUnits) + ' 件', fmtN(m.avgInvStore) + ' 件', fmtN(m.avgInvStore / Math.max(1e-9, m.totalDemand / m.days / m.storeMetrics.length), 1) + ' 天',
        '—', '—', '—']);

    // 表 N8：门店 × 品类 矩阵
    const host = document.getElementById('net-t-matrix');
    if (!host) return;
    let html = '<table class="lab-table matrix-table"><thead><tr><th>门店 \\ 品类</th>';
    m.catMetrics.forEach((c) => { html += '<th>' + c.short + '</th>'; });
    html += '<th>整店满足率</th></tr></thead><tbody>';
    m.storeMetrics.forEach((s, si) => {
      const row = m.scMatrix[si];
      html += '<tr><td class="tl-first">' + s.name + '</td>';
      row.own.forEach((v, ci) => {
        const tot = row.total[ci];
        html += '<td class="matrix-cell mx-' + fillTone(v) + '" title="' + m.catMetrics[ci].short + ' @ ' + s.name +
          '：自身满足 ' + pct(v, 2) + '，含换货 ' + pct(tot, 2) + '，需求 ' + fmtN(row.demand[ci]) + ' 件，缺货 ' + fmtN(row.lost[ci]) + ' 件">' +
          pct(v, 1) + '</td>';
      });
      html += '<td class="matrix-cell mx-' + fillTone(s.fillRate) + '"><b>' + pct(s.fillRate, 1) + '</b></td></tr>';
    });
    html += '<tr><td class="tl-first">整品类满足率</td>';
    m.catMetrics.forEach((c) => {
      html += '<td class="matrix-cell mx-' + fillTone(c.ownFill) + '"><b>' + pct(c.ownFill, 1) + '</b></td>';
    });
    html += '<td class="matrix-cell mx-' + fillTone(m.fillRate) + '"><b>' + pct(m.fillRate, 1) + '</b></td></tr>';
    html += '</tbody></table>';
    host.innerHTML = html;
  }

  /* ============================ 参数详解 ============================ */
  function docCardHtml(d) {
    return '<div class="doc-card-head"><span class="doc-sym">' + d.symbol + '</span>' +
      '<span class="doc-name">' + d.name + '</span><span class="doc-unit">' + d.unit + '</span></div>' +
      '<p class="doc-def">' + d.def + '</p>' +
      '<div class="doc-row"><span class="doc-tag">在模型中的位置</span><p>' + d.where + '</p></div>' +
      '<div class="doc-row"><span class="doc-tag">经验取值</span><p>' + d.typical + '</p></div>' +
      '<div class="doc-row"><span class="doc-tag">调参会怎样</span><p>' + d.effect + '</p></div>';
  }

  function buildParamDocs() {
    const host = $('#net-doc-groups');
    if (!host) return;
    host.innerHTML = '';
    const groups = [];
    NET_PARAM_DOC.forEach((d) => {
      let g = groups.filter((x) => x.title === d.group)[0];
      if (!g) { g = { title: d.group, items: [] }; groups.push(g); }
      g.items.push(d);
    });
    groups.forEach((g) => {
      const sec = el('section', 'doc-group');
      sec.appendChild(el('h4', 'doc-group-title', g.title));
      const grid = el('div', 'doc-grid');
      g.items.forEach((d) => {
        const card = el('div', 'doc-card');
        card.dataset.key = d.key;
        card.innerHTML = docCardHtml(d);
        grid.appendChild(card);
      });
      sec.appendChild(grid);
      host.appendChild(sec);
    });
    table('net-t-metrics', ['指标', '计算方式', '怎么读'], NET_METRIC_DOC.map((m) => [m[0], m[1], m[2]]));
  }

  /* ============================ 渲染主流程 ============================ */
  function renderNet() {
    const cfg = Object.assign({}, state.p, { mode: state.mode, allocPolicy: state.alloc });
    const res = N.simulateNetwork(cfg);
    state.res = res;
    renderNetworkDiagram($('#net-diagram'), cfg);
    renderMetrics(res);
    renderCharts(res);
    renderDetailTables(res);
    renderModeTable();
    updateControlValues();
  }

  /* ============================ 启动 ============================ */
  function boot() {
    buildControls();
    buildChartHosts();
    buildTableHosts();
    buildDetailTables();
    buildParamDocs();
    syncControls();
    renderNet();

    // 对比实验较重（5 组 × 多模式），第一次进入本标签时再算
    const panel = document.querySelector('[data-panel="network"]');
    if (panel) {
      if (panel.classList.contains('is-active')) {
        // 首屏就停在 #network：面板已经是激活态，class 不会再变，观察器不会触发
        setTimeout(() => renderComparisons(true), 0);
      } else {
        const io = new MutationObserver(() => {
          if (panel.classList.contains('is-active') && !state.compared) {
            renderComparisons(true);
            io.disconnect();
          }
        });
        io.observe(panel, { attributes: true, attributeFilter: ['class'] });
      }
    }

    // ⓘ 按钮 → 跳到参数详解并高亮
    document.addEventListener('click', (ev) => {
      const btn = ev.target.closest ? ev.target.closest('.ctrl-info') : null;
      if (!btn) return;
      const key = btn.getAttribute('data-doc-key');
      const doc = $('#net-param-doc');
      const card = document.querySelector('#net-doc-groups .doc-card[data-key="' + key + '"]');
      if (!doc || !card) return;
      doc.scrollIntoView({ behavior: 'smooth', block: 'start' });
      card.classList.add('doc-flash');
      setTimeout(() => card.classList.remove('doc-flash'), 1600);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.NetLab = { state: state, render: renderNet, renderComparisons: renderComparisons };
})();
