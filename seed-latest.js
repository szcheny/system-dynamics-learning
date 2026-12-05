'use strict';
/**
 * 将检索到的最新系统动力学研究案例，通过 POST /api/cases 写入案例库。
 *
 * 数据来源（均为 2026 年公开出版物）：
 *   - System Dynamics Review (Wiley), ISSN 1099-1727 — 2026 年 6/7/9/10 月刊
 *   - arXiv 预印本 (cs.CE / math-ph / cs.AI)
 */
const http = require('http');
const PORT = Number(process.env.PORT || 8030);

const CASES = [
  {
    id: 'sd-zero-emission-truck-fleet',
    title: '零排放重型卡车车队转型',
    titleEn: 'A System Dynamics Model for Zero-emission Heavy Vehicle Transition in Australia',
    category: '能源与交通 / Energy & Mobility',
    emoji: '🚛',
    short: '即使电池卡车全生命周期成本更低，也不足以加速替代 —— 真正卡住转型的是车队更新速度与运营者对充电网络的信任。',
    detail:
      '研究建立了一个覆盖刚性卡车与铰接卡车车队的系统动力学模型，并用澳大利亚实际车队数据校准。结果显示：在现行政策下，到 2050 年仍有超过三分之一的车队运行在柴油上。电池与燃料电池卡车要到 2031—2032 年才在吸引力上追平柴油车，受制于缓慢的车队更新周期，以及运营者需要多长时间才能信任充电网络 —— 后者是本研究测试过的所有假设中影响最大的一个。在政治可行的水平上对柴油征税几乎无效：按燃油税上限补齐电卡成本，零排放份额只提升 1 个百分点；若要提升 10 个百分点，需要约 5 澳元/升的道路使用者收费，是 2025—26 年费率的 15 倍。70 澳元/吨的碳价、以及覆盖 60% 价格差的购置补贴，效果也好不了多少。敏感度分析显示：按每 1% 成本变动计算，运行成本支持的有效性是购置支持的 5—6 倍，但最好的单一工具也只带来 2 个百分点的提升。只有"推拉组合"（加税 + 补贴）才能实质性改变市场格局，而这仍然增加了燃油税收入。政策建议是：不要继续依赖柴油价格，而应着力建设运营者对网络的信心、压低运行成本，并把道路收费收入循环投入基础设施。',
    learningPoints: [
      '存量锁定效应：车队更新周期长，使新技术即使更优也无法快速替换存量',
      '信任是隐性存量——运营者对充电网络的信心是模型中影响最大的假设',
      '杠杆效率排序：运行成本支持每 1% 成本变动的效力是购置补贴的 5—6 倍',
      '单一政策的天花板：最好的一种工具也只提升 2 个百分点',
      '推拉组合才有效：加税与补贴协同才能实质性改变市场',
    ],
    source: 'arXiv:2610.41042 · Irannezhad, Hosseini & Hensher（2026-10-29）',
    sourceUrl: 'https://arxiv.org/abs/2610.41042',
    dynamics: [
      { name: '成本差形成吸引力', diagram: '电池/燃料电池车购置价高但运行成本低 → 全生命周期成本在 2031—2032 年才追平柴油 → 替代吸引力形成缓慢爬升。' },
      { name: '车队更新锁定存量', diagram: '车队以约 15 年周期更换 → 新技术渗透率每年提升极慢 → 即使 2050 年仍超过三分之一车队跑柴油，锁定效应持续。' },
      { name: '信任缺口延后决策', diagram: '充电网络覆盖与可靠性不确定 → 运营者对残值与可用性打折 → TCO 感知恶化 → 采购推迟，形成负向自我实现。' },
      { name: '政策杠杆触顶', diagram: '油税/碳价/购置补贴各自推动 +1~2 个百分点 → 相对巨大存量杯水车薪 → 单工具路径失效。' },
      { name: '推拉组合破局', diagram: '加税抬高柴油成本 + 补贴压低零排放成本 + 收费收入回流基建 → 充电网络可靠性提升 → 信任回升 → 存量加速替换。' },
    ],
  },
  {
    id: 'sd-architecture-of-catastrophe',
    title: '灾难的结构：飞行员错误的内生解释',
    titleEn: 'The Architecture of Catastrophe: A Structural Explanation for Endogenous Pilot Error',
    category: '安全与航空 / Safety & Aviation',
    emoji: '✈️',
    short: '把飞行看作势能与动能存量之间的管理，模型显示致命失误不是个人判断问题，而是反馈架构的内生产物。',
    detail:
      '气动失速仍是商业航空事故的主要死因之一，往往源于飞行员在紧急状态下的不当处置。传统安全调查用静态错误分类法归因，把事故归结为飞行员个人判断失误。本文提出挑战：用系统动力学建模飞行员与飞机状态之间的高频战术互动，把飞行表示为对相互联系的势能与动能存量的管理。模型揭示，不当行为是反馈架构的**内生结果**。对 Colgan Air 3407 的仿真表明，legacy 训练标准在无意中把飞行员校准进了一个高增益的"高度平衡回路"——飞行员持续追求维持高度，而空速悄悄衰减。当物理失速阈值被触发，一次结构性相变（phase transition）发生，形成致命的增强回路。该框架验证了向"失控预防与恢复训练"（UPRT）转型的必要性：重新安排反馈优先级，让空速优先于高度保持。这为那些看似反直觉的飞行员动作提供了结构性解释，并指导有人机界面设计走向更具韧性的方向。',
    learningPoints: [
      '错误是结构的内生结果，而非个人判断的孤立失误',
      '存量视角：飞行即对势能与动能两个耦合存量的管理',
      '高增益反馈放大偏差：训练标准无意中固化了"高度优先"回路',
      '相变（phase transition）：越过物理阈值后系统跳入致命增强回路',
      '干预点在于重排反馈优先级：空速优先于高度保持（UPRT）',
    ],
    source: 'System Dynamics Review 2026(10) · doi:10.1002/sdr.70039',
    sourceUrl: 'https://doi.org/10.1002/sdr.70039',
    dynamics: [
      { name: '高度优先的控制回路', diagram: '飞行员以维持高度为主要目标 → 控制动作不断修正高度偏差 → 回路增益偏高，成为系统主导回路。' },
      { name: '动能存量悄悄衰减', diagram: '空速被高度控制动作持续消耗 → 动能存量下滑但无告警 → 延迟使飞行员察觉时已接近阈值。' },
      { name: '触发结构性相变', diagram: '动能越过物理失速阈值 → 系统状态发生相变而非渐变 → 原回路不再适用，操作空间骤然收窄。' },
      { name: '致命增强回路成型', diagram: '失速后本能的拉杆动作进一步损失动能 → 推力/姿态补偿又引入新延迟 → 增强回路自我维持，坠毁不可避免。' },
      { name: '重构反馈优先级', diagram: '以 UPRT 重新排序反馈优先级：空速优先于高度 → 高增益回路被削弱 → 恢复窗口被保留。' },
    ],
  },
  {
    id: 'sd-circular-economy-pet',
    title: 'PET 行业循环经济转型',
    titleEn: 'Understanding the Circular Economy Shifts for the PET Sector Using a System Dynamics Model',
    category: '循环经济 / Circular Economy',
    emoji: '🔁',
    short: '再生 PET、生物基 PET 与 PLA 能否取代原生 PET？模型给出 2020—2045 的采纳路径与政策组合。',
    detail:
      '全球 PET（聚对苯二甲酸乙二醇酯）行业正在向 rPET（再生 PET）、bPET（生物基 PET）与 PLA（聚乳酸）等可持续方案转型。本研究建立系统动力学模型，用 Multinomial LOGIT 从供应商视角依据价格与温室气体排放分配市场份额，并应用于印度，模拟期为 2020—2045 年，共跑了 5 个情景（含基准 BAU 与循环经济干预情景）。结果显示 PLA、bPET 与 rPET 在未来显著降低了对原生 PET（vPET）的依赖：与基准情景相比，激进的循环经济实施使 2045 年 vPET 份额降至 30%（基准为 60%），部门温室气体排放减少 5.8%。总体建议是：政策应通过强化回收基础设施来激励 rPET 的采纳，从而推动塑料行业的可持续化。',
    learningPoints: [
      '存量—流量视角处理材料循环：再生料是"存量"，回收率是"流量"',
      'Multinomial LOGIT 用价格与碳排双因子分配市场份额',
      '基准情景 vPET 份额仍占 60%，激进干预才能压到 30%',
      '激进循环经济实施使部门温室气体排放减少 5.8%',
      '政策杠杆指向回收基础设施，而非单纯需求侧激励',
    ],
    source: 'System Dynamics Review 2026(9) · doi:10.1002/sdr.70035（IIT Bombay）',
    sourceUrl: 'https://doi.org/10.1002/sdr.70035',
    dynamics: [
      { name: '材料库存与流量平衡', diagram: '原生 PET 产能 → 消费存�� → 回收流量 → rPET 供给；任何一环的失衡都会让循环比例停在低位。' },
      { name: '价格与碳排双因子选择', diagram: '采购方按价格与单位碳排做多项 Logit 选择 → 价格优势与环保优势共同决定份额 → 政策改变其中一项即可移动市场。' },
      { name: '基准情景锁定', diagram: '缺乏回收基础设施 → vPET 份额维持约 60% → 减排效果微弱，锁定在原有材料体系。' },
      { name: '激进干预撬动循环', diagram: '回收基础设施投入 + 政策激励 → rPET/bPET/PLA 加速替代 → 2045 年 vPET 份额降至 30%。' },
      { name: '减排结果', diagram: '材料结构改变 → 单位产品碳足迹下降 → 部门温室气体排放较基准减少 5.8%。' },
    ],
  },
  {
    id: 'sd-gender-equality-carbon',
    title: '性别平等对碳排放的影响',
    titleEn: 'The Impact of Gender Equality on Carbon Emissions: An Exploratory Simulation Study',
    category: '气候与公平 / Climate & Equity',
    emoji: '⚖️',
    short: '碳足迹之外还有"气候阴影"：把六类社会角色纳入模型，性别平等如何系统性影响排放？',
    detail:
      '本文提出一个模型，探索人类决策对碳排放的系统性影响，特别关注性别不平等。研究超越了单纯���碳足迹核算，纳入了被称为"气候阴影"（climate shadow）的广泛行为影响，从而补充了此前被部分视角主导的性别与气候研究。模型为风格化模型，纳入个体的六个关键角色：对意见与生活方式的社会影响、投票行为、政治参与、企业管理与消费选择。每个角色由性别特定的参与率与影响力共同刻画。分析的情形包括：不同性别平等水平的社会、性别份额随时间变化、政治家角色中女性代表比例的临界质量阈值、剩余碳预算对社会影响者角色的反馈，以及性别收入差距的中介效应。结果表明，在多个角色上实现更高性别均等，可能促成排放量的轻微下降。作为该方向的首个研究，作者同时给出了若干后续研究建议。',
    learningPoints: [
      '"气候阴影"：碳足迹之外还有一整套行为影响的因果链',
      '六角色模型：社会影响、投票、政治参与、企业管理、消费选择，以及其中的影响力',
      '临界质量阈值：政治家角色的女性代表比例存在阈值效应',
      '中介变量：性别收入差距是平等影响排放的传导渠道',
      '反馈回路：剩余碳预算反过来约束社会影响者角色的行为',
    ],
    source: 'System Dynamics Review 2026(10) · doi:10.1002/sdr.70040（UAB / Vrije Universiteit）',
    sourceUrl: 'https://doi.org/10.1002/sdr.70040',
    dynamics: [
      { name: '性别份额随时间演变', diagram: '各角色中的性别参与率存量发生缓慢迁移 → 参与结构改变 → 影响系数随之改变。' },
      { name: '投票与政治参与', diagram: '政治参与率上升 → 政策对性别议题的敏感度提高 → 排放相关政策出台概率上升。' },
      { name: '政治家角色的临界质量', diagram: '女性代表比例低于阈值时难以形成实质政策；越过阈值后出现非线性跃升，形成增强回路。' },
      { name: '碳预算反馈', diagram: '剩余碳预算收紧 → 社会影响者角色的舆论压力上升 → 生活方式与消费选择转向低碳。' },
      { name: '收入差距的中介', diagram: '性别收入差距扩大 → 消费结构与职业分布改变 → 经由消费选择放大或抵消排放效应。' },
    ],
  },
  {
    id: 'sd-earthquake-istanbul',
    title: '预期地震对伊斯坦布尔的经济影响',
    titleEn: 'Analyzing the Economic Impacts of the Expected İstanbul Earthquake: An Input-Output Model Integrated with a System Dynamics Model',
    category: '城市与灾害 / City & Disaster',
    emoji: '🏙️',
    short: '首次构建双区域需求侧投入产出表，并与系统动力学模型耦合，评估震后经济恢复政策。',
    detail:
      '伊斯坦布尔在土耳其经济中占据举足轻重的地位，但它长期面临重大地震风险，可能对生命与区域乃至国民经济造成毁灭性影响。关于地震经济损失的科学研究长期有限，多依赖专家意见式评估。本文提出一种**混合方法**来估算可能影响伊斯坦布尔的地震的经济冲击：把投入产出模型与系统动力学模型整合，既能评估各类政策对缓解负面经济影响的 effectiveness，又能在不同地震情景下展开检验。研究首次以非调查方法生成了伊斯坦布尔地区与土耳其其他地区的双区域需求侧投入产出表，并用系统动力学方法建模经济系统基本组成部分之间的动态关系。随后通过耦合机制把双区域投入产出表与 SD 模型整合，在 4 种地震情景、3 个政策族（共 6 个政策变体）下评估经济影响。结论表明，该混合框架能够揭示地震带来的部门特定与动态经济后果，并有助于识别可促进灾后恢复的政策。',
    learningPoints: [
      '混合方法论：投入产出表（结构）+ 系统动力学（时间动态）耦合',
      '双区域 IO 表让"本地冲击如何外溢到全国"可被量化',
      '4 个地震情景 × 3 个政策族 × 6 个变体的政策空间搜索',
      '重建不是瞬时恢复，而是有反馈、有延迟的存量演化',
      '政策评估从"总量损失"下沉到"部门特定 + 时间路径"',
    ],
    source: 'System Dynamics Review 2026(7) · doi:10.1002/sdr.70033（Yeditepe / İstanbul Kültür）',
    sourceUrl: 'https://doi.org/10.1002/sdr.70033',
    dynamics: [
      { name: '地震冲击破坏产能存量', diagram: '建筑与基础设施存量受损 → 部门产出骤降 → 区域增加值与就业同步下滑。' },
      { name: '外溢至全国经济', diagram: '伊斯坦布尔作为产业中心停摆 → 双区域 IO 表显示需求缺口外溢 → 其他地区产能被迫调整。' },
      { name: '重建需求形成新流量', diagram: '重建投资成为新的需求流量注入 → 部分部门短期反弹，但可能与恢复产能形成竞争性挤占。' },
      { name: '恢复速度受存量约束', diagram: '资本存量与熟练劳动力的修复都需要时间 → 恢复曲线呈 S 形并带延迟，而非线性回升。' },
      { name: '政策族改变恢复轨迹', diagram: '3 个政策族、6 个变体分别作用于重建速度、结构转换或需求托底 → 不同组合导致显著不同的长期经济路径。' },
    ],
  },
  {
    id: 'sd-archetypes-public-health',
    title: '公共健康中的系统原型',
    titleEn: 'Using Systems Archetypes in Public Health: A Review Connecting System Dynamics Literature and Public Health Applications',
    category: '公共健康 / Public Health',
    emoji: '🏥',
    short: '系统原型是"可诊断"的通用结构模板 —— 综述 29 项公共健康研究，揭示假设生成与证据检验之间的落差。',
    detail:
      '系统原型（systems archetypes）代表典型的"结构—行为"组合，可以跨系统被"诊断"，从而识别潜在杠杆点与干预的意外后果。该综述基于系统动力学的奠基文献，梳理原型的历史与价值，并回望其在公共健康领域的应用。核心发现有两条方法论警示：第一，原型有助于生成关于杠杆点与干预意外后果的**可辩护假设**，促使研究者系统性地审视故事线（storyline）、系统随时间的行为与系统结构；但这些假设**仍需检验**。全部 29 项公共健康研究都承认原型的假设生成功能，并建议通过定量系统动力学建模或现实实验来检验。第二，原型支持把关于系统行为的假设与（定性或定量的）经验数据做交叉核对；但若省略这一步，就容易草率下结论。数据上，全部 29 项研究都曾借助故事线与系统结构识别原型，但只有 9 项讨论了系统随时间的行为，其中仅 4 项与经验数据做了交叉核对。结论是：原型有潜力产出关于行为、杠杆点与意外后果的循证假设，但公共健康领域若要与系统动力学理论对齐，需要更 disciplined 的应用方式。',
    learningPoints: [
      '原型 = 可跨系统"诊断"的结构—行为模板，是识别杠杆点的工具',
      '原型的价值是**生成可辩护的假设**，而不是直接给出结论',
      '29 项研究全部承认假设生成功能，但都还需要后续检验',
      '只有 9/29 讨论了系统随时间的行为，仅 4/29 与经验数据交叉核对',
      '省略"用时间序列数据交叉核对"这一步，就会跳向结论',
    ],
    source: 'System Dynamics Review 2026(9) · doi:10.1002/sdr.70032（Amsterdam UMC）',
    sourceUrl: 'https://doi.org/10.1002/sdr.70032',
    dynamics: [
      { name: '识别结构模式', diagram: '从故事线与系统结构中辨认出典型原型（如"转移负担"）→ 把个案问题归入可复用的结构类别。' },
      { name: '生成干预假设', diagram: '原型提示杠杆点与意外后果 → 形成"若干预 X 则可能产生 Y"的可辩护假设。' },
      { name: '停留在结构层', diagram: '多数研究止步于结构讨论（29/29）→ 仅有 9 项进一步考察系统随时间的行为模式。' },
      { name: '缺少数据交叉核对', diagram: '9 项中仅 4 项用经验数据核对行为时间序列 → 假设与现实脱节的风险显著。' },
      { name: '闭环检验', diagram: '用定量 SD 模型或准实验检验假设 → 反馈原型库 → 提升后续诊断的准确度。' },
    ],
  },
  {
    id: 'sd-cld-quantitative-bridge',
    title: '弥合系统思考与系统动力学的鸿沟',
    titleEn: 'Bridging the Divide Between Systems Thinking and System Dynamics: Reconciling Qualitative CLDs and Quantitative SD Models',
    category: '方法论 / Methodology',
    emoji: '🌉',
    short: '定性因果回路图与定量系统动力学模型，本质上是否同一种科学方法？作者给出"桥梁"隐喻与共享结构秩序。',
    detail:
      '本研究提出两个处于长期分歧核心的问题。第一：起源于彼此分离、后来勉强汇合的定性系统思考 CLD 与定量系统动力学模型，本质上是否相同？——它们是否只是同一科学方法的定性版与定量版，即通过抽象表示的模型研究复杂系统现象。第二：两者是否共享一组界定性特征与一个共享的结构秩序？作者认为两个问题的答案都是肯定的。研究梳理了这一分歧的历史，以及它如何映射到定性方法与定量方法之间更大的科学辩论——其中态度历经轻蔑、缓和与合作的阶段转变。作者把发现提炼为一个隐喻和一个类比：跨越鸿沟的"桥"隐喻，两端锚定于一组共同的界定性特征；以及如何在一个共享的结构秩序上严谨地"建桥"的类比。所提出的调和后的结构秩序为克服两类方法的局限奠定了坚实基础，并分享了五点关键洞见。',
    learningPoints: [
      '定性与定量 SD 是同一科学方法的两个版本，而非两门学科',
      '分歧史映射了定性/定量之争的轻蔑 → 缓和 → 合作三阶段',
      '"桥"隐喻：桥的两端锚定于一组共同的界定性特征',
      '"建桥"类比：调和后的结构秩序可被严格地搭建',
      'CLD 并非 SD 的对立面，而是其定性子集',
    ],
    source: 'System Dynamics Review 2026(10) · doi:10.1002/sdr.70041（ARLIS / JMU）',
    sourceUrl: 'https://doi.org/10.1002/sdr.70041',
    dynamics: [
      { name: '历史性分离', diagram: '定性 CLD 与定量 SD 源于不同学术传统 → 长期各自发展 → 形成方法论鸿沟。' },
      { name: '阶段转变', diagram: '轻蔑 → 缓和 → 合作：学界态度随时间迁移 → 鸿沟逐步被重新审视。' },
      { name: '识别共同特征', diagram: '比较两者的界定性特征 → 找到共享内核（抽象建模 + 反馈结构 + 行为模式）。' },
      { name: '确立共享结构秩序', diagram: '提出统一的"结构秩序"作为建桥的地基 → 使两类方法的局限可被共同克服。' },
      { name: '统一研究纲领', diagram: '以调和后的秩序指导实践 → 定性快速探索与定量严格检验可互补而非互斥。' },
    ],
  },
  {
    id: 'sd-conceptualization-approaches',
    title: '系统动力学建模的概念化方法',
    titleEn: 'Exploring Approaches to Conceptualization in System Dynamics Modeling',
    category: '方法论 / Methodology',
    emoji: '🧩',
    short: '概念化是 SD 建模中最关键却最未被充分研究的环节 —— 本文梳理出 10 种不同路径并系统比较。',
    detail:
      '系统动力学中的模型概念化是建模流程中最关键、却相对被忽视的阶段，常被同时描述为"艺术"与"科学"。实践者使用的路径非常多样，且经常把多种方法组合起来处理复杂或陌生的问题。相关文献仍然零散，使得这一过程对新手和来自其他领域的实践者尤其困难。本研究针对这种碎片化，提供了系统动力学概念化路径的结构化综述：识别出 **10 种不同路径**，逐一以代表性示例加以说明，并系统比较它们的视角、优势与局限。研究进一步识别出这些路径彼此差异的关键维度，为更有结构地选择与组合方法提供了依据。结论为建模者（尤其是新手）提供了结构化指引，突出互补方法如何被组合使用，同时指出了文献中的空白并建议了未来研究方向。',
    learningPoints: [
      '概念化是 SD 建模的核心难点，且长期缺乏系统梳理',
      '文献零散导致新手难以进入该领域',
      '本文识别出 10 种概念化路径，并逐一给出代表性示例',
      '比较维度包括视角、优势与局限，可用于结构化选型',
      '实践建议：组合互补路径，而不是迷信单一"最佳方法"',
    ],
    source: 'System Dynamics Review 2026(7) · doi:10.1002/sdr.70034（Washington State University）',
    sourceUrl: 'https://doi.org/10.1002/sdr.70034',
    dynamics: [
      { name: '问题情境涌现', diagram: '面对陌生复杂问题，先做情境扫描与变量识别 → 候选结构空间过大 → 需要有方法的概念化路径。' },
      { name: '选定概念化路径', diagram: '从 10 种路径中依问题类型选型（如经验驱动、文献驱动、原型驱动、事件驱动）→ 决定后续模型形态。' },
      { name: '组合互补方法', diagram: '单一路径难以覆盖全部机制 → 组合互补方法（如定性因果图 + 定量校准）→ 兼顾结构与参数。' },
      { name: '固化为结构假设', diagram: '概念化结果固化为可辩护的结构假设 → 后续仿真只是在检验这些假设，而非自动"发现"真相。' },
      { name: '回到文献补充', diagram: '文献空白与失败案例 → 反哺概念化方法库 → 提升下一轮建模的起点质量。' },
    ],
  },
  {
    id: 'sd-abm-is-system-dynamics',
    title: '代理式建模是不是系统动力学？',
    titleEn: 'Is Agent-Based Modeling System Dynamics? Revisiting the Restaurant With Questions to the Manager',
    category: '方法论 / Methodology',
    emoji: '🤝',
    short: '访谈 13 位来自 SD 与 ABM 领域的资深学者，为这个持续数十年的"身份之争"提供新证据。',
    detail:
      '这篇短文旨在为系统动力学界持续进行的身份讨论贡献力量。尽管讨论已持续多年，领域内部仍没有公认的定义。过去十年出现两条路线：一条把系统动力学视为分析动态复杂系统的方法论；另一条则认为系统动力学是一种统摄性的建模哲学，可以运用多种建模架构来实现——包括 Compart（舱室）模型、个体（代理式）模型、动态网络模型与离散事件仿真模型。基于 Sterman 关于"把系统动力学与代理式建模对立起来是一种虚假对立"的论断，本研究访谈了来自系统动力学与代理式建模两个学界的 13 位资深学者，以提供更多视角与论据输入。',
    learningPoints: [
      '两种流派：方法论派 vs. 建模哲学派',
      'SD 可用多种架构实现：舱室模型、代理式模型、动态网络、离散仿真',
      'Sterman：SD 与 ABM 的对立是"虚假对立"',
      '13 位跨领域资深学者的访谈提供了实证视角',
      '领域尚无公认定义 —— 这既是问题也是研究机会',
    ],
    source: 'System Dynamics Review 2026(10) · doi:10.1002/sdr.70037',
    sourceUrl: 'https://doi.org/10.1002/sdr.70037',
    dynamics: [
      { name: '方法论之争', diagram: '一派认为 SD 是分析动态复杂系统的专用方法论 → 与 ABM 争夺"正统"边界。' },
      { name: '哲学统摄之争', diagram: '另一派认为 SD 是统摄性建模哲学 → ABM 只是其架构之一 → 争论从"对立"转为"包含"。' },
      { name: '虚假对立', diagram: 'Sterman 提出 SD 与 ABM 的比较是虚假对立 → 争论焦点从"谁更高级"转向"何时用哪种结构"。' },
      { name: '跨界访谈', diagram: '访谈 13 位资深学者 → 汇集双方对结构、个体与时间的不同理解 → 修正社区自我认知。' },
      { name: '定义仍悬置', diagram: '缺乏公认定义 → 实践标准不一 → 教育、评审与工具链各自为政。' },
    ],
  },
  {
    id: 'sd-keynesian-multiplier-flight-simulator',
    title: '把凯恩斯乘数教成反馈系统',
    titleEn: 'Teaching the Keynesian Multiplier as a Feedback System: A System Dynamics Flight Simulator for Economics Instruction',
    category: '方法论 / Methodology',
    emoji: '🎓',
    short: '用因果回路图 + 预建仿真"飞行模拟器"，把课本里的乘数讲成可探索的反馈结构。',
    detail:
      '这篇教学札记提出一个简约的系统动力学形式来表达凯恩斯乘数，并展示如何将其部署为大学宏观经济学课程中的"飞行模拟器"。在先前提出的"把系统动力学整合进经济学教学"的分阶段框架基础上，本文聚焦该分层的第一层：通过因果回路图引入反馈思维，并用一个简单预建的仿真来探索动态行为。三次由**未受系统动力学正规训练**的教师主持的课堂试点，证明了该方法的可行性与可用性。作者强调，因果图与飞行模拟器并非要取代传统教科书分析，而是充当主流教科书中凯恩斯乘数表述的**结构性复盘**，把反馈回路、延迟与调整过程显式化。',
    learningPoints: [
      '反馈思维入门：先画因果回路图，再上仿真',
      '简约模型即可支撑教学（凯恩斯乘数可被写成最小 SD 结构）',
      '"飞行模拟器"教学法：让学习者在安全环境中试错',
      '结构复盘：用显式的回路与延迟批判课本表述',
      '可行性已验证：3 次由无 SD 背景教师主持的课堂试点',
    ],
    source: 'System Dynamics Review 2026(7) · doi:10.1002/sdr.70030（WPI / UConn）',
    sourceUrl: 'https://doi.org/10.1002/sdr.70030',
    dynamics: [
      { name: '呈现课本乘数', diagram: '主流教材把乘数写成静态倍数关系 → 学习者形成"倍增即全部"的直觉。' },
      { name: '画出因果回路图', diagram: '引入反馈回路与延迟 → 乘数被重新表述为循环的支出—收入反馈过程。' },
      { name: '进入飞行模拟器', diagram: '在预建仿真中调参数 → 观察乘数如何随漏出、延迟与行为系数变化。' },
      { name: '结构复盘', diagram: '对照课本表述复盘 → 显式指出反馈、延迟与调整过程被省略之处。' },
      { name: '迁移到新问题', diagram: '结构化直觉形成 → 学习者可自行推演未教过的政策情景。' },
    ],
  },
  {
    id: 'sd-relational-capital-agile',
    title: '敏捷开发中的关系资本',
    titleEn: 'Strategies to Improve Project Results Using Relational Capital in Agile and Hybrid Agile Software Development',
    category: '软件与组织 / Software & Organization',
    emoji: '💻',
    short: '客户—开发者持续互动会积累"关系资本"，它显著影响成本、进度与质量，并反过来塑造自身积累。',
    detail:
      '敏捷与混合敏捷项目管理的改进蕴含巨大潜力，可带来可观的成本节约。这些方法把客户置于软件开发过程的中心，提供宝贵的商业洞察以及反馈、验证与指导。这种持续互动促进了**关系资本**的积累，而关系资本至今仍是项目成功中研究不足的一环。本研究填补这一空白，在敏捷与混合敏捷项目中考察关系资本的发展过程，聚焦关系资本与项目结果之间的交互作用。研究发现：关系资本对项目成果（成本、进度、质量）有显著影响，而这些成果最终又会反过来影响关系资本自身的持续积累过程。研究为软件开发情境中关系资本的形成原因与后果提供了动态视角，并给出理论与管理建议。',
    learningPoints: [
      '关系资本是被低估的存量：由持续客户互动积累而成',
      '对项目成本、进度、质量有显著影响',
      '关键在于回路：项目成果反过来影响关系资本的继续积累',
      '混合敏捷同样需要显式管理关系资本，而非默认它存在',
      '管理含义：把客户互动视为需要"养护"的资本存量',
    ],
    source: 'System Dynamics Review 2026(9) · doi:10.1002/sdr.70036（Radboud University）',
    sourceUrl: 'https://doi.org/10.1002/sdr.70036',
    dynamics: [
      { name: '持续客户互动', diagram: '高频反馈、验证与指导 → 商业洞察流入开发过程 → 需求理解偏差下降。' },
      { name: '关系资本存量积累', diagram: '互动频率与信任度提高 → 关系资本存量上升 → 这是后续绩效改善的来源。' },
      { name: '成果改善', diagram: '关系资本提升 → 返工减少、成本下降、进度更准、质量更稳。' },
      { name: '成果反哺资本', diagram: '项目成功体验 → 客户信任与互动意愿上升 → 关系资本继续积累（增强回路）。' },
      { name: '恶性反向回路', diagram: '若互动质量下降 → 误解增多 → 绩效下滑 → 客户减少互动 → 资本进一步流失。' },
    ],
  },
  {
    id: 'sd-tripartite-commons-regulation',
    title: '合作—生态资源—适应性规制三元系统',
    titleEn: 'Tripartite System Dynamics of Cooperation, Ecological Resources and Adaptive Regulation',
    category: '公共池塘与治理 / Commons & Governance',
    emoji: '🌿',
    short: '公共池塘治理中，干预强度会随偏离目标而自动上调——却可能陷入"严打—反弹"的政策陷阱。',
    detail:
      '为应对高成本的社会合作困境下的公地困境，本文发展出一个三元协同演化系统，把社会行为、生态资源动态与制度规制整合在一起。制度干预被建模为一种**自适应反馈机制**：其强度会响应合作程度与生态目标之间的偏离。通过均衡分析、稳定性分析与相空间刻画，研究识别出耦合系统的主要运行机制与转移机制。结果表明，系统存在一个可持续运行均衡——合作、生态资源与制度规制三者共存。研究进一步建立了"理想运行状态"的结构稳定性：完全合作、资源可用性达到峰值、且干预持续保持在最低水平。除了这些稳定机制，系统还表现出**双稳态**与**极限环**，意味着不同的初始条件与参数配置会导致不同的长期结果。这些非线性机制产生了一个持续存在的"严打—反弹"政策陷阱：强化的干预暂时改善了合作与资源状况，但最终产生反复震荡，并阻止形成全系统共识。该框架为治理失败提供了系统层面的解释，并为设计耦合人类—环境系统中的自适应制度规制提供了分析洞见。',
    learningPoints: [
      '三元耦合：社会行为 × 生态资源 × 制度规制',
      '干预强度是自适应反馈：随偏离合作/生态目标的程度自动上调',
      '存在可持续均衡：完全合作 + 资源峰值 + 最低干预并存',
      '非线性导致双稳态与极限环：不同初始条件通向不同长期结局',
      '"严打—反弹"政策陷阱：干预暂时奏效却制造长期震荡',
    ],
    source: 'arXiv:2609.37333 · Liu, Li & Hua（2026-09-29，math-ph）',
    sourceUrl: 'https://arxiv.org/abs/2609.37333',
    dynamics: [
      { name: '合作成本困境', diagram: '个体合作需付出成本而收益共享 → 搭便车激励上升 → 合作率下滑 → 生态资源过度消耗。' },
      { name: '生态资源退化', diagram: '合作率下降 → 资源存量被过度提取 → 资源可用性下降，反过来削弱合作的物质基础。' },
      { name: '自适应干预启动', diagram: '制度规制强度响应偏离程度自动上调 → 执法与激励增强 → 合作率回升、资源恢复。' },
      { name: '严打—反弹陷阱', diagram: '强干预短期改善 → 市场与行为适应后偏离再次出现 → 干预再度加码 → 振幅加大并持续震荡。' },
      { name: '走向可持续均衡', diagram: '把干预强度调到"最低必要"并维持完全合作 → 资源保持峰值 → 系统锁定在低干预、高合作状态。' },
    ],
  },
  {
    id: 'sd-ai-assistants-cld-benchmark',
    title: '系统动力学 AI 助手基准测试',
    titleEn: 'Benchmarking System Dynamics AI Assistants: Cloud Versus Local LLMs on CLD Extraction and Discussion',
    category: 'AI 与建模 / AI & Modeling',
    emoji: '🤖',
    short: '让大模型从文本里抽取因果回路图（CLD）——云端模型 77—89% 通过率，本地模型最高 77%。',
    detail:
      '本文对大语言模型家族（涵盖专有云端 API 与本地开源模型）进行系统评测，针对系统动力学 AI 辅助的两个专用基准：**CLD 排行榜**（53 项测试，结构化因果回路图抽取）与**讨论排行榜**（交互式模型讨论、反馈解释与建模辅导）。在 CLD 抽取上，云端模型取得 77—89% 的总体通过率；最佳本地模型达到 77%（Kimi K2.5 GGUF Q3，零样本引擎），与中端云端模型持平。在讨论任务上，最佳本地模型在建模步骤上达到 50—100%，在反馈解释上达到 47—75%，但在**错误修复**上只有 0—50% —— 这一类任务由长上下文提示主导，暴露了本地部署的记忆限制。论文的一项核心贡献是对"模型类型效应"的系统分析：比较推理型与指令微调架构、GGUF（llama.cpp）与 MLX（mlx_lm）后端、以及不同量化等级（Q3 / Q4_K_M / MLX-3bit / MLX-4bit / MLX-6bit）在同一模型家族下的表现。结论是：**后端选择的影响大于量化等级**。mlx_lm 不强制 JSON schema 约束，需要在提示层显式给出 JSON 指令；而 llama.cpp 的语法约束采样能可靠处理 JSON，但在长上下文提示下会让稠密模型无限生成。作者记录了完整参数扫描、清洗后的时序数据，并提供了在 Apple Silicon 上运行 671B—123B 参数模型的实践指南。',
    learningPoints: [
      'CLD 抽取基准：53 项测试，评估 LLM 从文本生成结构化因果回路图的能力',
      '云端模型 77—89% 通过率；最佳本地模型 77%，已追平中端云端',
      '短板在错误修复：长上下文提示暴露本地部署的记忆限制（0—50%）',
      '后端选择比量化等级更重要：llama.cpp 语法约束 vs MLX 的 JSON 兼容性',
      '稠密模型 + 长上下文会导致无限生成，需要超时与流式截断防护',
    ],
    source: 'arXiv:2604.18566 · Terry Leitch（2026-04-20，cs.AI / cs.HC）',
    sourceUrl: 'https://arxiv.org/abs/2604.18566',
    dynamics: [
      { name: '输入文本与抽取任务', diagram: '政策叙述/研究段落作为输入 → LLM 被要求抽取变量与因果关系 → 输出结构化 CLD。' },
      { name: '结构正确性检验', diagram: '53 项测试逐项比对变量集、回路方向与极性 → 云端 77—89% 通过，本地最高 77%。' },
      { name: '讨论式建模辅导', diagram: '从抽取升级到交互：解释反馈、引导建模 → 建模步骤 50—100%，反馈解释 47—75%。' },
      { name: '长上下文瓶颈', diagram: '错误修复需回忆长对话历史 → 本地部署记忆不足 → 通过率骤降至 0—50%。' },
      { name: '后端与量化取舍', diagram: 'llama.cpp 语法约束可靠但长文易无限生成；MLX 需提示层 JSON 指令 → 工程取舍成为关键杠杆。' },
    ],
  },
];

function post(caseObj) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(caseObj);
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
  let ok = 0;
  for (const c of CASES) {
    const r = await post(c);
    const good = r.code === 200 && r.body.includes('"ok":true');
    if (good) ok++;
    console.log((good ? 'OK   ' : 'FAIL ') + r.code + '  ' + c.id + '  ' + c.title);
    if (!good) console.log('      ' + r.body);
  }
  const list = await new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: PORT, path: '/api/cases' }, (res) => {
      let b = '';
      res.on('data', (c) => (b += c));
      res.on('end', () => resolve(JSON.parse(b)));
    }).on('error', reject);
  });
  console.log('\nPOSTED=' + ok + '/' + CASES.length + '  TOTAL_CASES=' + list.count);
  const withSource = list.cases.filter((c) => c.source).length;
  console.log('WITH_SOURCE=' + withSource);
})().catch((e) => { console.error('SEED_ERROR ' + (e && e.message)); process.exit(1); });
