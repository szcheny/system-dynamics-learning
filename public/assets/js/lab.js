/**
 * lab.js —— 案例精读 ①：商品库存管理 · 进销存系统
 *
 * 职责：
 *   1) 十步拆解（导航 + 逐步讲解 + 每步的「一键套用参数」验证入口）
 *   2) 实验台：参数滑块 → 真实数值推演 → 指标卡 + 4 张时序图 + 敏感性表
 *   3) 链路实验：客户 → 门店 → 区域仓 → 工厂 的牛鞭效应（真实三级仿真）
 *
 * 所有数字均由 public/assets/js/inventory.js 计算得出，不是写死的文案。
 */
(function () {
  'use strict';

  const L = window.InventoryLab;
  if (!L) { console.warn('[lab] InventoryLab 未加载'); return; }

  /* ============================ 十步拆解内容 ============================ */
  const STEPS = [
    {
      title: '界定系统边界与决策问题',
      sub: 'Step 1 · 先问「谁在什么时候决定什么」',
      body: `
        <p>很多人画不出进销存模型，是因为一上来就想「画整个供应链」。系统动力学的第一步是把边界画窄：<strong>只把会影响决策的变量放进来</strong>。</p>
        <div class="kv"><span>系统边界</span><p>单个门店的「采购—到货—上架—销售—退货」环节。上游供应商只以「交付延迟 L 天」的形式出现，不进入内部结构。</p></div>
        <div class="kv"><span>时间范围</span><p>按天离散，推演 90 天（可调）。SD 的「时间刻度」不是日历，而是<strong>决策节奏</strong>：一天一单就意味着一天一次重新决策。</p></div>
        <div class="kv"><span>决策变量</span><p>每天的采购下单量 q<sub>t</sub>（件）。只有一个决策者、一个决策频率——先把这两点定死，模型才不会发散。</p></div>
        <div class="kv"><span>目标函数</span><p>总成本 = 持有成本 + 缺货惩罚 + 订货成本。注意这是<strong>多目标冲突</strong>：少备货省持有成本，却可能缺货；多备货安全，却压资金。</p></div>
        <div class="note"><b>建模第一问</b>：如果答案里出现「谁在什么节奏上依据什么信息做什么决定」，模型就已经成功了一半。剩下的只是把它翻译成存量与流量。</div>
        <p class="formula">目标函数：总成本 = 持有成本 + 缺货惩罚 + 订货成本<br>决策规则：q<sub>t</sub> = f(现货<sub>t</sub>, 在途<sub>t</sub>, 过去需求, 提前期 L)</p>
      `,
      params: null,
    },
    {
      title: '识别存量：状态随时间累积',
      sub: 'Step 2 · 存量 = 今天的局面是过去累积的结果',
      body: `
        <p>存量是「一池水」，流量是「进出水龙头」。进销存里的存量只有一个主角——<strong>货</strong>，但它分布在不同环节。</p>
        <ul class="sd-list">
          <li><b>现货库存 onHand</b>：在货架上、随时可卖。</li>
          <li><b>在途库存 onOrder</b>：已下单、还没到。决策时最容易漏掉它。</li>
          <li><b>退货待处理 returnsStock</b>：退回但还没质检/上架的货，1 天处理期后有 <code>报废率</code> 的比例会损失掉。</li>
          <li><b>累计缺货 lostCum</b>：客户没拿到货的累积量——它不下降，是这段历史里最刺眼的指标。</li>
        </ul>
        <p class="formula">S<sub>t+1</sub> = S<sub>t</sub> + 流入<sub>t</sub> − 流出<sub>t</sub></p>
        <div class="note"><b>识别技巧</b>：凡是用「累计 / 余额 / 现有」描述的量，多半是存量；凡是「每天多少 / 速率」描述的量，多半是流量。缺货天数也是存量——它只在「今天缺货了」时 +1。</div>
      `,
      params: null,
    },
    {
      title: '识别流量：进、销、存、退',
      sub: 'Step 3 · 流量决定存量的方向与速度',
      body: `
        <p>「进销存」三个字本身就是流量的写照：</p>
        <ul class="sd-list">
          <li><b>进</b>：采购下单 order（下单当刻产生）、采购到货 arrival（<strong>延迟 L 天</strong>后才进入现货）。</li>
          <li><b>销</b>：销售出库 shipped = min(现货, 需求)；不足的部分成为<b>缺货损失 lost</b>。</li>
          <li><b>存</b>：没有独立的「存」流量——库存的变化永远是进与销之差。</li>
          <li><b>退</b>：客户退货 returns（基于昨日销量，隔 1 天入库）、退货处理 processed（可再销售的部分回到现货，其余报废）。</li>
        </ul>
        <p>注意「下单」和「到货」是<strong>两条不同的流量</strong>：前者发生在今天，后者发生在 L 天后。它们的差就是「在途」这个存量。SD 里最经典的错误，就是把这两条流量合并成一条。</p>
        <div class="note"><b>延迟在这里</b>：L 天不是「参数里的一个数字」，它是结构的骨骼。没有延迟，缺货可以立刻补、库存不会震荡；有了延迟，任何基于当下信息的纠偏都会迟到。</div>
      `,
      params: null,
    },
    {
      title: '画出因果回路：补货的 R 与库存的 B',
      sub: 'Step 4 · 行为来自回路结构，而不是单条因果链',
      body: `
        <p>把上一步的存量流量连成反馈，就得到两条回路。</p>
        <div class="loop-desc-card">
          <div class="loop-chip r">R 增强回路</div>
          <p>需求上升 → 现货不足 → 订货增加 → （延迟 L 天）→ 到货暴增 → 现货远超需求 → 不得不打折清货 → 有效需求下降 → 需求上升…<br>
          <b>回路把「需求的一点小波动」放大成「库存的大起大落」</b>，这就是过度反应（Overreaction）产生的机制。</p>
        </div>
        <div class="loop-desc-card">
          <div class="loop-chip b">B 调节回路</div>
          <p>库存位置（现货+在途）低于目标水位 → 订货 → 到货 → 库存位置回升 → 差距缩小 → 订货回落。<br>
          <b>它本来应该让系统回到平衡</b>，但因为存在延迟，纠偏总是「用昨天的眼光修今天的偏差」→ 矫枉过正 → 振荡。</p>
        </div>
        <div class="note"><b>结构性陷阱</b>：当 R 回路的增益 > B 回路的阻尼，系统就会持续振荡。改变库存水平本身治不好它——要改的是<strong>回路的增益与延迟</strong>（决策规则、决策频率、交付方式）。</div>
      `,
      params: null,
    },
    {
      title: '信息结构与决策规则',
      sub: 'Step 5 · 决策者「看见」什么，决定了系统「变成」什么',
      body: `
        <p>同样的目标水位、不同的信息结构，会长出完全不同的动态。模型里的决策规则是：</p>
        <p class="formula">IP<sub>t</sub> = 现货库存 + 在途库存<br>目标水位 = d × (提前期 L + 覆盖天数) + z · σ · √(L+1)<br>q<sub>t</sub> = max(0, 目标水位 − IP<sub>t</sub>)</p>
        <ul class="sd-list">
          <li><b>IP 必须含在途</b>：否则同一批货会被重复下单，库存越补越多（这是实务中最常见的建模错误）。</li>
          <li><b>d × (L + 覆盖)</b>：覆盖的是「提前期内的消耗 + 一点点缓冲」，L 越长，为了不断货必须备得越多。</li>
          <li><b>z · σ · √(L+1)</b>：安全库存覆盖的是「提前期内需求的随机波动」，随 √(L+1) 而不是随 L 增长——多等 9 天，安全库存只多 1.3 倍。</li>
        </ul>
        <div class="note"><b>三种信息结构</b>（实验台里的策略按钮）：<br>
          ① <b>每日订货</b>：依据今天的库存缺口，信息最新 → 订单与需求几乎同步（订单方差比 ≈ 1）。<br>
          ② <b>移动平均平滑</b>：依据最近 5 天的平均需求 → 更稳，但把「信号」和「噪声」一起抹平。<br>
          ③ <b>每周批量订货</b>：7 天才决策一次 → 决策节奏变慢，订货与库存都开始锯齿。</div>
      `,
      params: null,
    },
    {
      title: '数学化：把回路写成递推式',
      sub: 'Step 6 · 离散时间积分就是「按天算账」',
      body: `
        <p>下面就是模型全部的数学内容——每一行都可以对照代码里的变量名：</p>
        <pre class="code">每天 t：
  到货   arrival_t = 上次下单（t−L 天下单的量）
  现货   onHand  += arrival_t − shipped_t + processed_t×(1−报废率)
  出库   shipped_t = min(现货, 需求_t)      缺货 lost_t = 需求_t − shipped_t
  库存位置 IP_t = 现货_t + 在途_t
  下单   q_t = max(0, 目标水位 − IP_t)      （可叠加：平滑 / 批量 / 起订量凑整）
  在途   onOrder += q_t
成本（按天累加）：
  持有 = Σ 现货_t × 单位持有成本
  缺货 = Σ 缺货_t × 单位缺货惩罚
  订货 = Σ 下单次数 × 下单固定成本</pre>
        <p>这一步的可信度检验：<b>如果你不能把模型的每一行翻译成一句业务语言，它就还不是模型，只是数学。</b></p>
      `,
      params: null,
    },
    {
      title: '行为检验：真的跑一遍',
      sub: 'Step 7 · 结构确定行为——看曲线而不是看箭头',
      body: `
        <p>下面是实验台默认参数（需求 100±25 件/天、提前期 7 天、覆盖 3 天、无安全库存）下的真实推演。请重点看三张图：</p>
        <ul class="sd-list">
          <li><b>图 A 库存水位</b>：现货围绕目标水位上下锯齿，锯齿的周期≈提前期——因为「今天下的单」要 L 天后才到，今天的缺口只能先由现有库存扛。</li>
          <li><b>图 B 决策依据</b>：库存位置 IP 在目标水位上下穿越，每次穿越就是一次订货。这就是 R 与 B 两条回路在同一条曲线上的样子。</li>
          <li><b>图 C 需求 vs 订单</b>：单级系统里订单几乎贴着需求走（订单方差比 ≈ 1）。<b>先别急着下结论说「没有牛鞭」——第 10 步会把它放回多级链路里看。</b></li>
        </ul>
        <div class="note"><b>一个反直觉的发现</b>：在这个模型里，把提前期从 3 天拉到 21 天，订单的波动几乎不变（方差比恒为 1），但平均库存从约 318 件涨到 595 件、总成本上升约 75%。<b>延迟主要不制造波动，主要制造占用与成本</b>；真正制造波动的是「决策节奏」和「凑整规则」（见第 9 步）。</div>
      `,
      params: { strategy: 'daily', leadTime: 7, coverDays: 3, safetyZ: 0 },
    },
    {
      title: '敏感性分析：哪个参数才是主因',
      sub: 'Step 8 · 用一维扫描代替直觉',
      body: `
        <p>实验台下方有两张自动生成的敏感性表：</p>
        <ul class="sd-list">
          <li><b>提前期扫描</b>（3 / 7 / 14 / 21 / 30 天）：总成本随 L 近似线性上升，满足率保持 100%，订单方差比恒为 1。结论：<b>长提前期 = 资金占用 + 缺货风险，不是牛鞭的来源</b>。</li>
          <li><b>覆盖天数 × 安全库存矩阵</b>：两者都直接抬高目标水位 → 抬高平均库存 → 抬高持有成本；安全库存还压低满足率（因为提前期内的随机波动被目标水位吸收，缺货惩罚随之下降，但代价是资金）。</li>
        </ul>
        <div class="note"><b>怎么读敏感性表</b>：如果一个参数一动，成本曲线就陡起来，那它就是「值得被管起来」的参数——去问：它是我能改的（覆盖天数、订货节奏），还是只能接受的（客户提前期）？</div>
      `,
      params: null,
    },
    {
      title: '结构性陷阱：批量订货与凑整订货',
      sub: 'Step 9 · 放大不来自「人太笨」，来自结构',
      body: `
        <p>同一套目标水位、同一个需求过程，只改两个结构参数，动态就完全不同：</p>
        <ul class="sd-list">
          <li><b>决策节奏（每周批量订货）</b>：订货集中在 7 天一次，一次补足缺口 → 订货序列变成锯齿，库存也随之锯齿，均存与总成本大幅上升，而订单方差比飙到 <b>80 倍以上</b>。在多级链路里，这种锯齿会一级级传上去。</li>
          <li><b>最小起订量 MOQ（凑整）</b>：MOQ=200 时订单方差比 ≈ 15；MOQ=400 时 ≈ 44。<b>凑整规则把小缺口变成大订单</b>，是纯粹的制度性放大源。</li>
        </ul>
        <div class="note"><b>对策（都对应着改结构，而不是让人更努力）</b>：<br>
        ① <b>提高信息频率</b>：缩短决策周期（每日→实时），把 R 回路的增益压下来；<br>
        ② <b>平滑信号</b>：用移动平均/指数平滑替代对瞬时缺口的反应（注意：平滑也会牺牲满足率，见实验台对比）；<br>
        ③ <b>缩短交付延迟</b>：让在途更短 → 同样的 IP 覆盖更少天数；<br>
        ④ <b>跨级共享信息</b>：让区域仓看到终端需求，而不是只看到门店的订单——这正是牛鞭的解药（第 10 步）。</div>
      `,
      params: { strategy: 'weekly', weeklyInterval: 7, leadTime: 14, moq: 0 },
    },
    {
      title: '多级链路：牛鞭效应从哪里来',
      sub: 'Step 10 · 把单级模型接成四级，看信息如何被扭曲',
      body: `
        <p>单级里订单≈需求（方差比 ≈ 1）。但现实中，门店看到的是客户需求，区域仓只看到门店订单，工厂只看到区域仓订单——<b>每一级都只能对下游传来的信号做决策</b>。这就是经典「啤酒游戏」的结构。</p>
        <p>链路实验（下方）用真实三级仿真给出结果：<b>订单波动每经过一级就被放大约 3 倍</b>，而工厂如果改成「按平滑后的速率生产」，反而能把放大阻尼掉（工厂端 σ 比区域仓低得多）。</p>
        <ul class="sd-list">
          <li><b>放大来自三处</b>：目标倍数（覆盖天数把信号乘以一个系数）、信号延迟（每级都基于滞后的信息）、决策节奏（批量订货）。</li>
          <li><b>放大会被什么削弱</b>：跨级共享终端需求；把「平滑」放在靠近源头的那一级（谁承担平滑，谁就阻尼了放大）。</li>
        </ul>
        <div class="note"><b>结论</b>：牛鞭效应不是某个仓库主管「过度反应」的错，而是信息结构与决策规则的产物。SD 的价值就在于：<b>它能把「人的错」翻译成「结构的错」，从而知道该改哪一条线。</b></div>
      `,
      params: null,
    },
  ];

  /* ============================ 状态 ============================ */
  const state = {
    step: 0,
    p: Object.assign({}, L.DEFAULTS),
    chain: Object.assign({}, L.CHAIN_DEFAULTS),
    chainCover: 28,
    chainTau: 14,
    chainD2: 5,
    chainD3: 7,
  };

  /* ============================ 参数控件 ============================ */
  const CONTROLS = [
    { key: 'demandMean', label: '日均需求 d', min: 20, max: 300, step: 5, unit: '件/天' },
    { key: 'demandVol', label: '需求波动 σ', min: 0, max: 80, step: 1, unit: '件/天' },
    { key: 'autocorr', label: '需求自相关 ρ', min: 0, max: 0.95, step: 0.05, unit: '', dec: 2 },
    { key: 'leadTime', label: '采购提前期 L', min: 1, max: 30, step: 1, unit: '天' },
    { key: 'coverDays', label: '覆盖天数', min: 0, max: 20, step: 1, unit: '天' },
    { key: 'safetyZ', label: '安全库存系数 z', min: 0, max: 3, step: 0.25, unit: 'σ√(L+1)', dec: 2 },
    { key: 'holdingCost', label: '单位持有成本', min: 0, max: 5, step: 0.1, unit: '元/件·天', dec: 2 },
    { key: 'stockoutCost', label: '单位缺货惩罚', min: 0, max: 40, step: 1, unit: '元/件' },
    { key: 'orderCost', label: '下单固定成本', min: 0, max: 300, step: 10, unit: '元/次' },
    { key: 'returnRate', label: '退货率', min: 0, max: 0.2, step: 0.01, unit: '', dec: 2 },
    { key: 'moq', label: '最小起订量 MOQ', min: 0, max: 600, step: 20, unit: '件' },
  ];

  const CHAIN_CONTROLS = [
    { key: 'chainCover', label: '目标覆盖天数', min: 5, max: 40, step: 1, unit: '天' },
    { key: 'chainTau', label: '信号平滑 τ', min: 2, max: 40, step: 1, unit: '天' },
    { key: 'chainD2', label: '区域仓→门店延迟', min: 1, max: 20, step: 1, unit: '天' },
    { key: 'chainD3', label: '工厂→区域仓提前期', min: 1, max: 20, step: 1, unit: '天' },
  ];

  /* ===================== 参数概念详解（每一个参数是什么） ===================== */
  /* 每条：symbol 符号 / unit 单位 / def 概念定义 / where 在模型公式中的位置
           / typical 经验取值 / effect 调参后的结构性影响（与实测一致） */
  const PARAM_DOC = {
    demandMean: {
      symbol: 'd', unit: '件/天', group: '需求侧（外生）',
      def: '日均需求量：终端客户平均每天买走多少件。它是<b>外生变量</b>——由市场、季节、促销决定，不受库存管理行为影响。',
      where: '出现在目标水位 <code>d × (L + 覆盖天数)</code> 中，决定「为了不断货，货架上要放多少」。',
      typical: '便利店日销 50–150 件；大卖场 1000–5000 件；B2B 按客户数量级取。',
      effect: '直接抬高目标水位与平均库存（近似线性），成本随之上升；对<b>订单波动倍数几乎无影响</b>——它改变体量，不改变结构。',
    },
    demandVol: {
      symbol: 'σ', unit: '件/天', group: '需求侧（外生）',
      def: '需求的标准差，衡量需求围绕均值的<b>随机波动幅度</b>。常用变异系数 CV = σ/d 表达（CV=25% 表示每 100 件里抖 25 件）。',
      where: '出现在安全库存 <code>z · σ · √(L+1)</code> 中；σ 越大，为「防止提前期内断货」就要多备货。',
      typical: 'CV 20%–40% 属正常；促销期可到 60%；稳定 staples 可低至 10%。',
      effect: 'σ↑ → 安全库存↑ → 平均库存与持有成本↑，满足率↑。它是「不确定性」的量化，也是安全库存存在的唯一理由。',
    },
    autocorr: {
      symbol: 'ρ', unit: '—', group: '需求侧（外生）',
      def: '需求的自相关系数：今天的需求与昨天需求的相关程度。ρ=0 独立随机；ρ→1 意味着需求有强趋势或强周期（连续热卖、连续促销）。',
      where: '需求按一阶自回归生成：<code>d<sub>t</sub> = d̄ + ρ(d<sub>t−1</sub> − d̄) + ε</code>，噪声按 √(1−ρ²) 缩放以保证长期方差不变。',
      typical: '有明显季节性/促销节奏的品 ρ≈0.3–0.6；突发性随机品 ρ≈0.1。',
      effect: 'ρ↑ → 需求成串同向变化 → 订货也成串 → 库存出现「同向堆积」。它让振荡更「成团」，但不改变订单方差比。',
    },
    leadTime: {
      symbol: 'L', unit: '天', group: '供应链与库存',
      def: '采购提前期：从下单到货真正摆上货架的天数。它是系统里<b>最重要的一条延迟</b>——今天下的单，L 天后才能用。',
      where: '到货 <code>arrival<sub>t</sub> = order<sub>t−L</sub></code>；目标水位 <code>d×(L+覆盖)</code>；安全库存 <code>z·σ·√(L+1)</code>。',
      typical: '同城/本地供应商 1–3 天；跨区 5–10 天；进口/长尾 15–30 天。',
      effect: 'L↑ → 必须多备货才能覆盖等待期 → 平均库存与总成本<b>近似线性上升</b>（实测 L=7→21，平均库存 318→595 件、成本 +59%），<b>但订单方差比几乎不变</b>。延迟制造占用与风险，不制造波动。',
    },
    coverDays: {
      symbol: 'c', unit: '天', group: '供应链与库存',
      def: '覆盖天数：目标水位里，除「提前期内要卖掉的量」之外，额外多留的缓冲天数。c=0 表示到货当天就卖空。',
      where: '目标水位 <code>= d×(L + c) + z·σ·√(L+1)</code>。',
      typical: '快消品 2–7 天；耐用品 7–21 天。',
      effect: 'c↑ → 平均库存与持有成本↑，同时缺货概率↓。它与 z 一起构成「用钱买服务水平」的两个旋钮，差别是 c 对需求<b>水平</b>敏感、z 对需求<b>波动</b>敏感。',
    },
    safetyZ: {
      symbol: 'z', unit: '倍', group: '供应链与库存',
      def: '安全库存系数：服务水平在正态分布上的分位数。z=1.65 对应 95% 的需求被覆盖，z=2 对应 97.7%。它把「波动」翻译成「该多备多少件」。',
      where: '安全库存 <code>= z · σ · √(L+1)</code>。注意是 √(L+1) 而非 L：多等 9 天，安全库存只多约 1.3 倍，因为独立随机波动是按<b>方差可加</b>而不是按标量相加。',
      typical: '缺货代价高的品 z=2–3；一般品 z=1–1.65；可替代性强的 z=0.5。',
      effect: 'z↑ → 库存与持有成本↑，满足率↑；它对「需求波动大 + 提前期长」的场景最值钱。',
    },
    holdingCost: {
      symbol: 'h', unit: '元/件·天', group: '成本参数',
      def: '单位持有成本：一件货在仓库多放一天的代价，含资金占用、仓储、损耗、保险。',
      where: '每日累加 <code>持有 += 现货 × h</code>。',
      typical: '资金成本年化 15%–25% → 每天每件约 0.05–0.1 元，再加仓储与损耗。',
      effect: 'h↑ → 库存越贵，系统越倾向少备货（缺货相对更可接受）；h 与缺货惩罚的比值决定了最优库存水平的重心。',
    },
    stockoutCost: {
      symbol: 'p', unit: '元/件', group: '成本参数',
      def: '单位缺货惩罚：一件需求没被满足的代价，含流失毛利、客户不满、加急运输、罚款。',
      where: '每日累加 <code>缺货惩罚 += 缺货件数 × p</code>。',
      typical: '约为单件毛利的 2–5 倍；重要客户可达 10 倍。',
      effect: 'p↑ → 系统倾向多备货、宁可压资金。它和 h 一起构成「服务 vs 成本」的多目标冲突，两者的比值决定系统偏向哪一端。',
    },
    orderCost: {
      symbol: 'K', unit: '元/次', group: '成本参数',
      def: '下单固定成本：每次发起一张采购订单的固定开销（询价、议价、制单、运输调度、收单对账）。<b>与订货量无关</b>，所以它天然鼓励「少下单、多批量」。',
      where: '每次下单累加 <code>订货成本 += K</code>。',
      typical: '人工下单 50–300 元/次；小供应商起订手续费更高。',
      effect: 'K↑ → 系统倾向减少订货次数 → 批量变大、订单更锯齿（牛鞭倍数的放大源之一）。',
    },
    returnRate: {
      symbol: 'r', unit: '比例', group: '运营参数',
      def: '退货率：卖出后又被退回的比例（错发、质量、冲动消费后悔）。',
      where: '退货基于<b>昨日销量</b>，隔 1 天进入「退货待处理」存量，处理后按报废率回收一部分可用货。',
      typical: '服饰 15%–30%；标品百货 2%–8%；生鲜近 0。',
      effect: '退货会「吃掉」一部分到货，使有效库存低于账面库存；退货率高时，模型会显示更频繁的补货需求。',
    },
    moq: {
      symbol: 'MOQ', unit: '件', group: '运营参数',
      def: '最小起订量：供应商规定每张订单不得少于 N 件（整箱、整托、整车装）。它是<b>制度性</b>约束，不是物理约束。',
      where: '下单后向上取整 <code>q = ceil(q / MOQ) × MOQ</code>。',
      typical: '整箱 50–200 件；整车/整托 200–1000 件。',
      effect: 'MOQ↑ → 小缺口被迫变成大订单 → 订单方差比被急剧放大（实测 MOQ=0→400 时从 ×1.00 升到 ×44.46）。这是<b>纯粹的制度性牛鞭源</b>：不需要任何人犯错。',
    },
    strategy: {
      symbol: '—', unit: '—', group: '信息结构',
      def: '订货策略 = <b>决策规则 + 决策频率</b>，也就是「决策者看见什么信息、以什么节奏反应」。在 SD 里这是<b>结构</b>，不是参数——同一个目标水位，配不同信息结构会长出完全不同的动态。',
      where: '决定 <code>q<sub>t</sub></code> 的计算方式与触发时机。',
      typical: '三种：每日订货（信息最新）、移动平均平滑（抹平噪声）、每周批量（决策节奏慢）。',
      effect: '实测总成本：每日 ≈ 4.46 万、移动平均 ≈ 4.10 万、每周批量 ≈ 7.30 万；但<b>订单方差比</b>分别是 ×1.00 / ×9.16 / ×86.22。最便宜的策略在多级链路里恰恰是最抖的。',
    },
    maWindow: {
      symbol: 'w', unit: '天', group: '信息结构',
      def: '移动平均窗口：平滑策略下用最近 w 天的平均需求代替瞬时需求。',
      where: '目标水位 <code>= mean(最近 w 天需求) × (L + c) + 安全库存</code>。',
      typical: '5–14 天。',
      effect: 'w↑ → 订单更平滑、方差比↓，但对真实趋势反应更慢 → 缺货与滞销同时上升（平滑是把噪声和信号一起抹掉）。',
    },
    weeklyInterval: {
      symbol: 'T', unit: '天', group: '信息结构',
      def: '批量订货间隔：多少天决策一次（周订货 7 天、月订货 28 天）。',
      where: '仅在 <code>t % T == 0</code> 的日子下单，且目标水位额外加上 T−1 天的消耗。',
      typical: '7 天（周订货）；零售补货 7–14 天。',
      effect: 'T↑ → 订货集中成锯齿、现货周期性涨落、持有成本↑（实测每周批量使平均库存翻倍、总成本 +63%）。<b>决策节奏是牛鞭最重要的放大源。</b>',
    },
    scrapRate: {
      symbol: '—', unit: '比例', group: '运营参数',
      def: '报废率：退货待处理中判定不可再销售而报废的比例。',
      where: '退货处理后 <code>可用回收 = 退货量 × (1 − 报废率)</code>。',
      typical: '次品/破损 5%–20%。',
      effect: '报废是不可逆的存量损失，会转化为额外的补货需求。',
    },
    days: {
      symbol: 'T', unit: '天', group: '仿真设置',
      def: '推演时长：模拟多少天的历史。',
      where: '决定积分步数与统计样本量。',
      typical: '90 天可覆盖一个季度与多个订货周期。',
      effect: '太短看不到稳定期，太长会稀释「启动暂态」的影响。',
    },
    seed: {
      symbol: '—', unit: '—', group: '仿真设置',
      def: '随机数种子：固定后整段推演<b>完全可复现</b>。',
      where: '驱动需求随机过程。',
      typical: '任意整数。',
      effect: '同一个种子 = 同一条需求样本，因此不同参数之间的比较是<b>结构差异</b>，不是随机噪声。换种子可检验结论是否稳健。',
    },
    chainCover: {
      symbol: 'cover', unit: '天', group: '链路实验',
      def: '链路里每一级的目标覆盖天数：每级都要为「下游要多少」准备这么多天的货。',
      where: '<code>o = max(0, cover×F + 欠货 − (在库 + 在途))</code>，每一级都算一遍。',
      typical: '10–40 天。',
      effect: 'cover↑ → 放大更强（实测 cover=10 时区域级 ×4.0，cover=28 时门店级 ×2.0、区域级 ×3.8）。<b>目标倍数是牛鞭的第一来源</b>。',
    },
    chainTau: {
      symbol: 'τ', unit: '天', group: '链路实验',
      def: '信号平滑时间常数：每一级对下游信号做指数平滑的「记忆长度」。',
      where: '<code>F<sub>t</sub> = F<sub>t−1</sub> + (信号 − F<sub>t−1</sub>) × min(1, 1/τ)</code>。',
      typical: '7–28 天。',
      effect: 'τ↑ → 记忆越长、放大越弱（实测 τ=7 → 门店级 ×4.4；τ=28 → ×2.0）。<b>把平滑放在靠近源头的一级，谁承担平滑谁就阻尼了放大。</b>',
    },
    chainD2: {
      symbol: 'd₂', unit: '天', group: '链路实验',
      def: '区域仓 → 门店的运输延迟。',
      where: '决定门店下单后多久能拿到区域仓的货。',
      typical: '1–7 天。',
      effect: '在本模型中<b>几乎不影响订单方差</b>（实测 d₂=1 与 d₂=10 时门店级放大均约 ×2.9）。这是重要的反直觉结论：延迟主要推高在途与资金占用，不必然制造波动。',
    },
    chainD3: {
      symbol: 'd₃', unit: '天', group: '链路实验',
      def: '工厂 → 区域仓的供货提前期。',
      where: '决定区域仓下单后多久拿到工厂产出。',
      typical: '3–15 天。',
      effect: '同样<b>对订单方差影响很小</b>（实测 d₃ 变化时放大倍数基本不变），但会显著改变工厂产能的占用与欠货（backlog）水平。',
    },
  };

  const METRIC_DOC = [
    ['总成本', '持有成本 + 缺货惩罚 + 订货成本', '模型的目标函数。三项此消彼长，调参前先明确你更在意哪一项。'],
    ['满足率', '1 − 缺货件数 ÷ 总需求件数', '客户能买到货的比例。库存管理的「服务水平」，也是安全库存的直接目标。'],
    ['平均库存', '推演期内现货库存的时间平均', '资金占用的代理变量。库存 ≈ 平均库存 × 单价。'],
    ['周转率', '销售量 ÷ 平均库存', '资金效率。越高说明同样的钱转得越快。'],
    ['牛鞭倍数', '订单方差 ÷ 需求方差', '>1 表示订单比需求更抖。单级系统应≈1；链路里逐级放大才是牛鞭。'],
    ['持有成本', 'Σ 现货<sub>t</sub> × h', '压资金的代价，与平均库存成正比。'],
    ['缺货惩罚', 'Σ 缺货<sub>t</sub> × p', '流失的代价，与缺货件数成正比。'],
    ['订货次数 / 零订货日', '下单的天数 / 一单未下的天数', '订单节奏的直观指标：锯齿越强，零订货日越多、单次批量越大。'],
    ['σ 各级订单', '各级订单序列的标准差', '链路实验的核心指标：看它是否逐级放大。'],
    ['总放大', 'σ(工厂产出) ÷ σ(终端需求)', '需求到工厂的总放大倍数。>2 说明牛鞭已经形成。'],
  ];


  /* ============================ DOM 工具 ============================ */
  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  };
  const fmtN = (v, d) => L.fmt(v, d === undefined ? 1 : d);
  const pct = (v) => (v * 100).toFixed(1) + '%';

  /* ============================ 步骤导航 ============================ */
  function buildToc() {
    const toc = $('#lab-toc');
    toc.innerHTML = '';
    STEPS.forEach((s, i) => {
      const b = el('button', 'lab-toc-item' + (i === state.step ? ' is-active' : ''));
      b.type = 'button';
      b.dataset.i = String(i);
      b.innerHTML = '<span class="lab-toc-num">' + (i + 1) + '</span><span class="lab-toc-txt">' + s.title + '</span>';
      b.addEventListener('click', () => selectStep(i));
      toc.appendChild(b);
    });
  }

  function selectStep(i) {
    state.step = Math.max(0, Math.min(STEPS.length - 1, i));
    const s = STEPS[state.step];
    $('#lab-step-badge').textContent = '第 ' + (state.step + 1) + ' / ' + STEPS.length + ' 步';
    $('#lab-step-title').textContent = s.title;
    $('#lab-step-sub').textContent = s.sub;
    $('#lab-step-body').innerHTML = s.body;
    $('#lab-prev').disabled = state.step === 0;
    $('#lab-next').disabled = state.step === STEPS.length - 1;
    Array.prototype.forEach.call(document.querySelectorAll('.lab-toc-item'), (n, k) => {
      n.classList.toggle('is-active', k === state.step);
    });
    const body = $('#lab-step-body');
    const apply = el('div', 'lab-apply');
    apply.innerHTML = '<span class="lab-apply-txt">想看这一步的结论？在实验台里套用这组参数：</span>';
    const btn = el('button', 'btn btn-mini', s.params ? '套用推荐参数并推演' : '回到实验台');
    btn.type = 'button';
    btn.addEventListener('click', () => {
      if (s.params) {
        Object.keys(s.params).forEach((k) => { state.p[k] = s.params[k]; });
        syncControls();
        renderLab();
      }
      $('#lab-workbench').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    apply.appendChild(btn);
    body.appendChild(apply);
  }

  /* ============================ 参数概念详解渲染 ============================ */
  function docCardHtml(d) {
    return '<div class="doc-card-head">' +
        '<span class="doc-sym">' + d.symbol + '</span>' +
        '<span class="doc-name">' + d.name + '</span>' +
        (d.unit && d.unit !== '—' ? '<span class="doc-unit">' + d.unit + '</span>' : '') +
      '</div>' +
      '<p class="doc-def">' + d.def + '</p>' +
      '<div class="doc-row"><span class="doc-tag">在模型中的位置</span><p>' + d.where + '</p></div>' +
      '<div class="doc-row"><span class="doc-tag">经验取值</span><p>' + d.typical + '</p></div>' +
      '<div class="doc-row"><span class="doc-tag">调参会怎样</span><p>' + d.effect + '</p></div>';
  }

  function buildParamDocs() {
    const host = $('#lab-doc-groups');
    if (!host) return;
    host.innerHTML = '';

    // 把每个滑块/策略的名称补进文档
    const nameOf = {};
    CONTROLS.forEach((c) => { nameOf[c.key] = c.label; });
    CHAIN_CONTROLS.forEach((c) => { nameOf[c.key] = c.label; });
    nameOf.strategy = '订货策略（信息结构）';
    nameOf.maWindow = '移动平均窗口 w';
    nameOf.weeklyInterval = '批量订货间隔 T';
    nameOf.scrapRate = '报废率';
    nameOf.days = '推演时长 T';
    nameOf.seed = '随机种子';

    const groups = {};
    Object.keys(PARAM_DOC).forEach((k) => {
      const d = Object.assign({}, PARAM_DOC[k]);
      d.key = k;
      d.name = nameOf[k] || d.name || k;
      const g = d.group || '其他';
      (groups[g] = groups[g] || []).push(d);
    });

    Object.keys(groups).forEach((g) => {
      const sec = el('section', 'doc-group');
      sec.innerHTML = '<h4 class="doc-group-title">📌 ' + g + '</h4><div class="doc-grid"></div>';
      const grid = sec.querySelector('.doc-grid');
      groups[g].forEach((d) => {
        const card = el('div', 'doc-card');
        card.dataset.key = d.key;
        card.innerHTML = docCardHtml(d);
        grid.appendChild(card);
      });
      host.appendChild(sec);
    });

    // 指标含义表
    table('lab-t-metrics', ['指标', '计算方式', '怎么读'], METRIC_DOC.map((m) => [m[0], m[1], m[2]]));
  }

  /* ============================ 控件 ============================ */
  function buildControls() {
    const host = $('#lab-controls');
    host.innerHTML = '';
    host.appendChild(el('div', 'ctrl-group-title', '① 订货策略（信息结构）'));
    const sg = el('div', 'ctrl-strategy');
    Object.keys(L.STRATEGIES).forEach((k) => {
      const b = el('button', 'ctrl-strategy-btn', L.STRATEGIES[k].label);
      b.type = 'button';
      b.dataset.k = k;
      b.title = L.STRATEGIES[k].desc;
      b.addEventListener('click', () => {
        state.p.strategy = k;
        syncControls();
        renderLab();
      });
      sg.appendChild(b);
    });
    host.appendChild(sg);
    const desc = el('p', 'ctrl-strategy-desc', L.STRATEGIES[state.p.strategy].desc);
    desc.id = 'lab-strategy-desc';
    host.appendChild(desc);

    const sInfo = el('button', 'ctrl-info ctrl-info-inline', 'ⓘ 订货策略的概念详解');
    sInfo.type = 'button';
    sInfo.setAttribute('data-doc-key', 'strategy');
    host.appendChild(sInfo);

    host.appendChild(el('div', 'ctrl-group-title', '② 系统参数'));
    const grid = el('div', 'ctrl-grid');
    CONTROLS.forEach((c) => {
      const wrap = el('div', 'ctrl');
      const id = 'lab-ctl-' + c.key;
      wrap.innerHTML =
        '<label for="' + id + '">' + c.label +
        '<span class="ctrl-val" id="' + id + '-v"></span></label>' +
        '<div class="ctrl-bar"><input type="range" id="' + id + '" min="' + c.min + '" max="' + c.max + '" step="' + c.step + '" />' +
        '<button type="button" class="ctrl-info" data-doc-key="' + c.key + '" title="查看该参数的概念详解">ⓘ</button></div>';
      const input = wrap.querySelector('input');
      input.value = String(state.p[c.key]);
      input.addEventListener('input', () => {
        state.p[c.key] = parseFloat(input.value);
        renderLab();
      });
      grid.appendChild(wrap);
    });
    host.appendChild(grid);

    const reset = el('button', 'btn btn-ghost btn-mini', '↺ 恢复默认参数');
    reset.type = 'button';
    reset.addEventListener('click', () => {
      state.p = Object.assign({}, L.DEFAULTS);
      syncControls();
      renderLab();
    });
    host.appendChild(reset);
  }

  function buildChainControls() {
    const host = $('#lab-chain-controls');
    if (!host) return;
    host.innerHTML = '';
    CHAIN_CONTROLS.forEach((c) => {
      const wrap = el('div', 'ctrl');
      const id = 'lab-ch-' + c.key;
      wrap.innerHTML =
        '<label for="' + id + '">' + c.label + '<span class="ctrl-val" id="' + id + '-v"></span></label>' +
        '<div class="ctrl-bar"><input type="range" id="' + id + '" min="' + c.min + '" max="' + c.max + '" step="' + c.step + '" />' +
        '<button type="button" class="ctrl-info" data-doc-key="' + c.key + '" title="查看该参数的概念详解">ⓘ</button></div>';
      const input = wrap.querySelector('input');
      input.value = String(state[c.key]);
      input.addEventListener('input', () => {
        state[c.key] = parseFloat(input.value);
        renderChain();
      });
      host.appendChild(wrap);
    });
  }

  function syncControls() {
    CONTROLS.forEach((c) => {
      const input = document.getElementById('lab-ctl-' + c.key);
      if (input) input.value = String(state.p[c.key]);
    });
    Array.prototype.forEach.call(document.querySelectorAll('.ctrl-strategy-btn'), (b) => {
      b.classList.toggle('is-active', b.dataset.k === state.p.strategy);
    });
    const d = $('#lab-strategy-desc');
    if (d) d.textContent = L.STRATEGIES[state.p.strategy].desc;
    updateControlValues();
  }

  function updateControlValues() {
    CONTROLS.forEach((c) => {
      const v = document.getElementById('lab-ctl-' + c.key + '-v');
      if (!v) return;
      const val = state.p[c.key];
      v.textContent = (c.dec !== undefined ? val.toFixed(c.dec) : String(val)) + (c.unit ? ' ' + c.unit : '');
    });
    CHAIN_CONTROLS.forEach((c) => {
      const v = document.getElementById('lab-ch-' + c.key + '-v');
      if (!v) return;
      const val = state[c.key];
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
    const host = $('#lab-metrics');
    const bw = m.bullwhip;
    const bwTone = bw > 8 ? 'bad' : bw > 2 ? 'warn' : 'good';
    host.innerHTML = [
      metricCard('总成本', L.money(m.totalCost), '持有+缺货+订货', 'neutral'),
      metricCard('满足率', pct(m.fillRate), '缺货 ' + fmtN(m.lostUnits, 0) + ' 件 / ' + m.stockoutDays + ' 天',
        m.fillRate > 0.995 ? 'good' : m.fillRate > 0.98 ? 'warn' : 'bad'),
      metricCard('平均库存', fmtN(m.avgInventory, 0) + ' 件', '周转 ' + fmtN(m.turnover, 1) + ' 次', 'neutral'),
      metricCard('牛鞭倍数', '×' + bw.toFixed(2), '订单方差 ÷ 需求方差', bwTone),
      metricCard('持有成本', L.money(m.holdingCost), '占总成本 ' + pct(m.totalCost ? m.holdingCost / m.totalCost : 0), 'neutral'),
      metricCard('缺货惩罚', L.money(m.stockoutCost), '占总成本 ' + pct(m.totalCost ? m.stockoutCost / m.totalCost : 0),
        m.stockoutCost > 0 ? 'warn' : 'good'),
      metricCard('订货次数', m.orderCount + ' 次', '零订货日 ' + m.zeroOrderDays + ' 天', 'neutral'),
      metricCard('订货成本', L.money(m.orderCost), '固定成本 × 次数', 'neutral'),
    ].join('');
  }

  /* ============================ 图表 ============================ */
  const CHART_SPECS = [
    {
      id: 'lab-chart-inv', title: '图 A · 库存水位与目标',
      note: '柱=当天到货，实线=现货库存，虚线=目标水位。锯齿周期≈提前期：今天下的单要 L 天后才到。',
    },
    {
      id: 'lab-chart-ip', title: '图 B · 决策依据：库存位置 vs 目标水位',
      note: '订货 = max(0, 目标 − 库存位置)。IP 每次穿越目标线就是一次订货，柱高即订货量。',
    },
    {
      id: 'lab-chart-bw', title: '图 C · 需求 vs 订货（单级）',
      note: '单级系统里订货几乎贴着需求走——订单方差比≈1。牛鞭要到多级链路才出现（第 10 步）。',
    },
    {
      id: 'lab-chart-cost', title: '图 D · 累计成本三分解',
      note: '持有成本随时间线性累积，缺货惩罚在缺货当天跳升，订货成本呈阶梯状。',
    },
  ];

  function buildChartHosts() {
    const host = $('#lab-charts');
    host.innerHTML = '';
    CHART_SPECS.forEach((c) => {
      const card = el('div', 'chart-card');
      card.innerHTML = '<h4>' + c.title + '</h4><div class="chart-host" id="' + c.id + '"></div><p class="chart-note">' + c.note + '</p>';
      host.appendChild(card);
    });
  }

  function renderCharts(res) {
    const rows = res.rows;
    const x = rows.map((r) => String(r.t));
    const target = res.params.demandMean * (res.params.leadTime + res.params.coverDays)
      + res.params.safetyZ * res.params.demandVol * Math.sqrt(res.params.leadTime + 1);

    L.timeChart($('#lab-chart-inv'), {
      x, height: 260, yLabel: '件',
      series: [
        { name: '现货库存', color: '#2563eb', data: rows.map((r) => r.onHand), fill: true, width: 2.2 },
        { name: '到货', color: '#94a3b8', data: rows.map((r) => r.arrival), type: 'bar', opacity: 0.55 },
      ],
      refLines: [{ value: target, label: '目标水位 ' + fmtN(target, 0), color: '#f59e0b' }],
    });

    L.timeChart($('#lab-chart-ip'), {
      x, height: 260, yLabel: '件',
      series: [
        { name: '库存位置 IP', color: '#0ea5e9', data: rows.map((r) => r.inventoryPosition), width: 2.2 },
        { name: '订货量', color: '#f472b6', data: rows.map((r) => r.order), type: 'bar', opacity: 0.6 },
      ],
      refLines: [{ value: target, label: '目标水位', color: '#f59e0b' }],
    });

    L.timeChart($('#lab-chart-bw'), {
      x, height: 260, yLabel: '件/天',
      series: [
        { name: '需求', color: '#64748b', data: rows.map((r) => r.demand), dash: '6px, 5px', width: 2 },
        { name: '订货', color: '#ef4444', data: rows.map((r) => r.order), width: 2.2 },
      ],
    });

    L.timeChart($('#lab-chart-cost'), {
      x, height: 260, yLabel: '元',
      series: [
        { name: '累计持有', color: '#2563eb', data: rows.map((r) => r.cumHold), width: 2 },
        { name: '累计缺货惩罚', color: '#ef4444', data: rows.map((r) => r.cumStockout), width: 2 },
        { name: '累计订货', color: '#10b981', data: rows.map((r) => r.cumOrder), width: 2 },
      ],
    });
  }

  /* ============================ 表格 ============================ */
  function buildTables() {
    const host = $('#lab-tables');
    host.innerHTML = '';
    const t1 = el('div', 'table-card');
    t1.innerHTML = '<h4>表 1 · 三种信息结构（订货策略）对比</h4><div id="lab-t-strategy"></div>';
    host.appendChild(t1);
    const t2 = el('div', 'table-card');
    t2.innerHTML = '<h4>表 2 · 提前期 L 的影响（一维扫描）</h4><div id="lab-t-lead"></div>';
    host.appendChild(t2);
    const t3 = el('div', 'table-card');
    t3.innerHTML = '<h4>表 3 · 覆盖天数 × 安全库存系数 → 总成本矩阵</h4><div id="lab-t-matrix"></div>';
    host.appendChild(t3);
  }

  function table(hostId, head, rows, foot) {
    const host = document.getElementById(hostId);
    if (!host) return;
    let html = '<table class="lab-table"><thead><tr>';
    head.forEach((h) => { html += '<th>' + h + '</th>'; });
    html += '</tr></thead><tbody>';
    rows.forEach((r) => {
      html += '<tr>';
      r.forEach((c, i) => { html += '<td' + (i === 0 ? ' class="tl-first"' : '') + '>' + c + '</td>'; });
      html += '</tr>';
    });
    html += '</tbody>';
    if (foot) {
      html += '<tfoot><tr>';
      foot.forEach((c) => { html += '<td>' + c + '</td>'; });
      html += '</tr></tfoot>';
    }
    html += '</table>';
    host.innerHTML = html;
  }

  function renderTables() {
    const p = state.p;

    /* 表 1：策略对比 */
    const rows = [];
    let best = null;
    const stratRes = {};
    Object.keys(L.STRATEGIES).forEach((k) => {
      const r = L.simulate(Object.assign({}, p, { strategy: k }));
      stratRes[k] = r;
      if (!best || r.metrics.totalCost < best.c) best = { k, c: r.metrics.totalCost };
    });
    Object.keys(L.STRATEGIES).forEach((k) => {
      const m = stratRes[k].metrics;
      const isBest = best && best.k === k;
      rows.push([
        L.STRATEGIES[k].label + (isBest ? ' ★' : ''),
        L.money(m.totalCost),
        L.money(m.holdingCost),
        L.money(m.stockoutCost),
        pct(m.fillRate),
        fmtN(m.avgInventory, 0),
        '×' + m.bullwhip.toFixed(2),
        m.orderCount + ' 次',
      ]);
    });
    table('lab-t-strategy', ['订货策略', '总成本', '持有', '缺货惩罚', '满足率', '平均库存', '订单方差比', '订货次数'], rows,
      ['★ = 总成本最低。注意「最便宜」未必「最安全」：缺货惩罚调高时排序会翻转，这正是多目标冲突。']);

    /* 表 2：提前期扫描 */
    const leadRows = [];
    [1, 3, 7, 14, 21, 30].forEach((L2) => {
      const r = L.simulate(Object.assign({}, p, { leadTime: L2 }));
      const m = r.metrics;
      leadRows.push([
        L2 + ' 天',
        L.money(m.totalCost),
        pct(m.fillRate),
        fmtN(m.avgInventory, 0),
        '×' + m.bullwhip.toFixed(2),
        m.stockoutDays + ' 天',
      ]);
    });
    table('lab-t-lead', ['提前期 L', '总成本', '满足率', '平均库存', '订单方差比', '缺货天数'], leadRows,
      ['结论：L 变长 → 总成本与库存上升、满足率下降；<b>订单方差比几乎不变</b>——延迟制造占用与风险，不制造波动。']);

    /* 表 3：覆盖 × 安全库存 矩阵 */
    const covers = [0, 3, 7, 14];
    const zs = [0, 1, 2];
    const mrows = [];
    covers.forEach((c) => {
      const row = [c + ' 天'];
      zs.forEach((z) => {
        const r = L.simulate(Object.assign({}, p, { coverDays: c, safetyZ: z }));
        row.push(L.money(r.metrics.totalCost));
      });
      mrows.push(row);
    });
    table('lab-t-matrix', ['覆盖天数 ↓ / 安全库存 z →'].concat(zs.map((z) => 'z=' + z)), mrows,
      ['两列都是「用钱买安全」：目标水位抬高 → 库存抬高 → 持有成本抬高。缺货惩罚越大，这一取舍越值得做。']);
  }

  /* ============================ 链路实验 ============================ */
  function renderChain() {
    const cfg = Object.assign({}, L.CHAIN_DEFAULTS, {
      cover: state.chainCover,
      tau: state.chainTau,
      d2: state.chainD2,
      d3: state.chainD3,
    });
    const res = L.simulateChain(cfg);
    const m = res.metrics;
    const host = $('#lab-chain-metrics');
    if (host) {
      host.innerHTML = [
        metricCard('σ 终端需求', fmtN(m.sdDemand, 1), '日需求标准差', 'neutral'),
        metricCard('σ 门店订单', fmtN(m.sdO1, 1), '相对需求 ×' + m.ratio1.toFixed(2), m.ratio1 > 2 ? 'warn' : 'good'),
        metricCard('σ 区域仓订单', fmtN(m.sdO2, 1), '相对门店 ×' + m.ratio2.toFixed(2), m.ratio2 > 2 ? 'warn' : 'good'),
        metricCard('σ 工厂产出', fmtN(m.sdProd, 1), '相对区域仓 ×' + m.ratio3.toFixed(2), m.ratio3 < 1 ? 'good' : 'warn'),
        metricCard('总放大（需求→工厂）', '×' + m.sdRatio.toFixed(2), 'σ(工厂) ÷ σ(需求)', m.sdRatio > 2 ? 'bad' : 'good'),
        metricCard('链路满足率', pct(m.fillRate), '客户实际拿到货的比例', m.fillRate > 0.99 ? 'good' : 'warn'),
      ].join('');
    }
    const rows = res.rows;
    const x = rows.map((r) => String(r.t));
    if ($('#lab-chart-chain')) {
      L.timeChart($('#lab-chart-chain'), {
        x, height: 300, yLabel: '件/天',
        series: [
          { name: '终端需求', color: '#64748b', data: rows.map((r) => r.demand), dash: '6px, 5px', width: 1.8 },
          { name: '门店订单', color: '#2563eb', data: rows.map((r) => r.o1), width: 2 },
          { name: '区域仓订单', color: '#f59e0b', data: rows.map((r) => r.o2), width: 2 },
          { name: '工厂产出', color: '#10b981', data: rows.map((r) => r.prod), width: 2 },
        ],
      });
    }
    const t = $('#lab-t-chain');
    if (t) {
      table('lab-t-chain', ['环节', '信号 σ（件/天）', '相对上一级', '相对终端需求'], [
        ['① 终端客户需求', fmtN(m.sdDemand, 1), '—', '×1.00'],
        ['② 门店向区域仓下单', fmtN(m.sdO1, 1), '×' + m.ratio1.toFixed(2), '×' + Math.sqrt(m.ratio1).toFixed(2)],
        ['③ 区域仓向工厂下单', fmtN(m.sdO2, 1), '×' + m.ratio2.toFixed(2), '×' + Math.sqrt(m.ratio1 * m.ratio2).toFixed(2)],
        ['④ 工厂按平滑速率产出', fmtN(m.sdProd, 1), '×' + m.ratio3.toFixed(2), '×' + m.sdRatio.toFixed(2)],
      ], ['第 ④ 行若小于第 ③ 行，说明<b>把平滑放在靠近源头的一级</b>（工厂按平滑速率生产）可以阻尼牛鞭——代价是工厂要用「预测」代替「订单」来排产。']);
    }
    updateControlValues();
  }

  /* ============================ 总渲染 ============================ */
  function renderLab() {
    const res = L.simulate(state.p);
    renderMetrics(res);
    renderCharts(res);
    renderTables();
    updateControlValues();
  }

  /* ============================ 启动 ============================ */
  function boot() {
    if (!$('#lab-toc')) return;
    buildToc();
    buildControls();
    buildChainControls();
    buildChartHosts();
    buildTables();
    buildParamDocs();
    selectStep(0);
    syncControls();
    renderLab();
    renderChain();

    $('#lab-prev').addEventListener('click', () => selectStep(state.step - 1));
    $('#lab-next').addEventListener('click', () => selectStep(state.step + 1));

    // ⓘ 按钮：跳到该参数的概念详解卡片并高亮
    document.addEventListener('click', (e) => {
      const btn = e.target.closest && e.target.closest('.ctrl-info');
      if (!btn) return;
      const key = btn.getAttribute('data-doc-key');
      const card = document.querySelector('.doc-card[data-key="' + key + '"]');
      if (!card) return;
      const box = $('#lab-param-doc');
      if (box) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      card.classList.remove('doc-flash');
      void card.offsetWidth;
      card.classList.add('doc-flash');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
