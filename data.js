'use strict';

/**
 * Seed catalogue of system-dynamics case studies.
 * This file is the initial dataset loaded into memory. In a production app
 * this would live in user-supplied JSON under the data/uploads folder so the
 * "add case" operation persists on disk.
 */
const CASE_LIBRARIES = [
  {
    id: 'inventory-management',
    title: '商品库存管理',
    titleEn: 'Inventory Management',
    category: '运营 / Operations',
    emoji: '📦',
    short:
      '企业因订货过多造成库存积压，或因订货过少造成缺货损失，如何平衡两者找到总成本最低的最优订货策略？',
    detail:
      '商品库存管理是最经典的系统动力学示例之一。企业为了降低订货成本而大批量进货，于是占用大量资金、增加仓库成本与商品贬值，形成“积压型库存”；反之，小批量采购虽然减少了库存成本，却因频繁订货、常常缺货而造成销售损失，形成“缺料型库存”。两种策略看起来都对、都部分正确，却总是陷入高成本的困境。',
    learningPoints: [
      '时间延迟 Feedback delay：订货后到货之间存在采购与物流延迟。',
      '寻找“目标寻求回路” Balancing loop：通过库存水平调节订货量。',
      '调节回路延迟造成决策错位 Regulation seeking delay。',
      '情绪化决策 Emotional decision：制造恐慌、盲目订货。',
    ],
    dynamics: [
      {
        name: '正常状态',
        diagram:
          '初始库存接近需求，订货量与需求匹配，系统运行平稳，总成本较低。',
      },
      {
        name: '过度反应',
        diagram:
          '因需求预测偏差而超量订货，库存积压形成缓冲，企业误以为“有备无患”，进一步追加订单。',
      },
      {
        name: '剧烈波动',
        diagram:
          '由于延迟，追加的订单姗姗来迟，到达后库存严重过剩，被迫打折清货甚至停止采购，系统开始剧烈震荡。',
      },
      {
        name: '恶性循环',
        diagram:
          '过度反应制造恐慌 → 追加订单 → 货物延迟到达 → 库存过剩 → 恐慌加剧，总成本持续攀升，形成结构陷阱。',
      },
    ],
  },
  {
    id: 'production-forecasting',
    title: '生产系统预测',
    titleEn: 'Production Forecasting',
    category: '制造 / Manufacturing',
    emoji: '⚙️',
    short:
      '生产计划如何因交货延迟和过度反应，在订单量与实际产能之间形成库存的“波浪”，造成成本失控？',
    detail:
      '生产系统预测研究制造企业中生产计划与库存之间的关系。当需求出现波动时，企业往往因为交货延迟而采取过度反应，例如为了赶工而临时增加人手、加急生产，又因产能瓶颈而推迟交付。这些行为相互反馈，使得实际库存远远偏离生产计划，形成层层叠叠的库存“波浪”。',
    learningPoints: [
      '目标寻求回路 Balancing loop：生产水平调节以追上订单 backlog。',
      '调节回路延迟 Regulation seeking delay：产能变化滞后于需求变化。',
      '情绪化决策 Emotional decision：在订单高峰时过度投入、恐慌式赶工。',
      '结构陷阱 Structural trap：库存“波浪”在交付延迟后以更大的幅度返还。',
    ],
    dynamics: [
      {
        name: '平稳生产',
        diagram: '订单量稳定，生产计划排满但节奏平稳，交期按时达成，库存处于健康水位。',
      },
      {
        name: '需求激增',
        diagram: '客户订单突然涌入，生产计划无法立即跟上，出现“交货延迟”，企业担心失去客户。',
      },
      {
        name: '赶工超产',
        diagram: '为了弥补延迟，企业临时扩产、加班赶制，采购大量原料，生产规模骤然放大。',
      },
      {
        name: '库存反弹',
        diagram: '由于延迟，超产的成品在后期集中到货，叠加积压订单一起压垮资金流与仓库。',
      },
      {
        name: '产能收缩',
        diagram: '订单回落，企业收缩产能，但又因“需求仍旺盛”的判断而再度扩张，波浪反复出现。',
      },
    ],
  },
  {
    id: 'business-forecasting',
    title: '经营预测',
    titleEn: 'Business Performance Forecasting',
    category: '战略 / Strategy',
    emoji: '📈',
    short:
      '企业的经营表现常因高层的直觉判断与过度反应，在“扩张乐观”与“收缩悲观”之间周期性摇摆，为何预测屡次失灵？',
    detail:
      '经营预测关注企业管理层对企业未来表现的判断与企业经营行为之间的关系。管理层通常在经营良好时过于乐观、盲目扩张，在经营下滑时又因悲观而收缩投资，这种“过度反应”使得企业的经营投入与实际表现脱节，形成周期性的扩张与收缩循环，也使得财务预测屡屡落空。',
    learningPoints: [
      '调节回路 Balancing loop：管理层目标与经营实现的差距调节企业投入。',
      '情绪化决策 Emotional decision：对经营数据做出极化、夸张的反应。',
      '直觉决策 / 想象现实 Intuitive forecasting：依赖印象而非数据。',
      '过度反应 amplification：小波动被放大成大的投资变更。',
    ],
    dynamics: [
      {
        name: '经营上行',
        diagram: '盈利与增长亮眼，管理层判断行业前景良好，果断追加投资、扩大规模，预期回报更佳。',
      },
      {
        name: '过度乐观',
        diagram: '乐观情绪推动资本开支快速增长，员工士气高涨，但投入增长快于实际需求与市场增长。',
      },
      {
        name: '收益放缓',
        diagram: '由于前期过度扩张与延迟，回报出现回落，管理层开始重新评估，预期随之转悲观。',
      },
      {
        name: '收缩悲观',
        diagram: '悲观判断下削减投资、裁减团队，但业务惯性仍依赖前期的投入，下滑速度被放大。',
      },
    ],
  },
  {
    id: 'customer-satisfaction',
    title: '客户满意度系统',
    titleEn: 'Customer Satisfaction System',
    category: '服务 / Service',
    emoji: '😊',
    short:
      '企业满意度提升行动如何因为过度反应，反而造成资源浪费或服务质量下降，形成“越改善越恶化”的陷阱？',
    detail:
      '客户满意度系统研究企业的满意度提升行动与客户满意度之间的关系。企业为了提升满意度而采取一系列改善措施，例如增加服务投入、优化流程、提供更多保障措施等。然而，过度反应式的投入不仅难以立即见效，还可能带来流程复杂化、成本上升或服务体验下降，反而削弱了客户满意度，形成结构性的负反馈陷阱。',
    learningPoints: [
      '寻找“目标寻求回路” Balancing loop：满意度现状与目标的差距驱动改善。',
      '调节回路延迟 Regulation seeking delay：改善行动的效果需要时间才能显现。',
      '情绪化决策 Emotional decision：为了立竿见影而采取激进、不切实际的措施。',
      '补偿行为 / 替代选择 Compensatory behaviour：短期“面子工程”损害长期满意度。',
    ],
    dynamics: [
      {
        name: '满意基线',
        diagram: '客户处于可接受的满意水平，企业保持现有服务水准，形成相对稳定的良性循环。',
      },
      {
        name: '启动改善',
        diagram: '面对竞争对手或客户反馈，企业启动满意度提升项目，增加投入与整改力度。',
      },
      {
        name: '过度投入',
        diagram: '为了快速见效，企业采取激进措施，流程变得更复杂、成本上升、一线员工应对负担加重。',
      },
      {
        name: '效果背离',
        diagram: '改善行动因延迟而未能即时提升满意度，复杂的流程反而降低服务体验，满意度不升反降。',
      },
    ],
  },
  {
    id: 'park-visitor-traffic',
    title: '公园客流管理',
    titleEn: 'Park Visitor Management',
    category: '公共服务 / Public Service',
    emoji: '🏞️',
    short:
      '公园如何应季预测客流，因过度反应导致设施挤兑、体验下降，又如何建立稳定的容量平衡？',
    detail:
      '公园客流管理研究公园在季节性高峰时段的管理。客流在旅游旺季急剧上升，管理者为了应对高峰而临时增派人员、延长开放、扩容设施；但由于游客到访的预测与实际到园时间之间存在显著延迟，这些应对行动往往在高峰来临后才到位，从而造成设施挤兑、排队过长、游客体验下降。体验下降又会降低满意度与口碑，影响后续客流，形成管理困境。',
    learningPoints: [
      '调节回路 Balancing loop：在可接受容量与最大容量之间调节管理强度。',
      '延迟 Lead time：天气、节假日和宣传等对客流的影响具有明显的时间提前期。',
      '情绪化决策 Emotional decision：高峰来临后的应急反应缺乏一致性。',
      '结构陷阱 Structural trap：旺季挤兑与淡季闲置交替，形成无效波动。',
    ],
    dynamics: [
      {
        name: '平稳期',
        diagram: '客流量稳定，园内设施与人力匹配，游客体验良好，管理者维持常规管理节奏。',
      },
      {
        name: '旺季高峰',
        diagram: '旅游旺季与节假日到来，客流量骤增，园内迅速出现拥挤、排队与体验下降。',
      },
      {
        name: '临时应对',
        diagram: '管理者临时增派人力、开放更多区域、加强引导，但这些措施难以即时到位。',
      },
      {
        name: '延迟效应',
        diagram: '客流高峰仍持续，临时措施尚未见效，园方为“安全”而进一步限制开放、限流。',
      },
      {
        name: '挤兑低谷',
        diagram: '过度限流与游客体验下降叠加，口碑受损，淡季客流偏低，资源再次闲置，循环往复。',
      },
    ],
  },
];

module.exports = {
  /** Return the list of case studies exactly as given (read-only seed data). */
  all: () => JSON.parse(JSON.stringify(CASE_LIBRARIES)),
};
