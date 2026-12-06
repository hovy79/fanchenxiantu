/* ===========================================================================
 *  凡尘仙途 · data.js —— 全部数值与配置常量（无逻辑）
 *  引入方式：xiuxian.html 的 <script src="data.js"></script> 必须在主逻辑脚本之前，
 *  这样主脚本的顶层作用域即可直接读取这些常量。
 *  目录：一、境界  二、灵根  三、丹药  四、灵根专属文案  五、装备（法宝）  六、番外（Tab/称号/日常任务）  七、战斗技能  八、历练事件
 *  修改数值只需改本文件，不需动 xiuxian.html。
 * =========================================================================== */

/* ============================ 一、境界配置（REALMS / YEAR_EXP / LIFE_MAX / BREAK_PILL / COMBAT） ============================ */
/* ============================ 数据与配置 ============================ */
const REALMS = [
  {name:"炼气期", kind:"layer", max:9},
  {name:"筑基期", kind:"stage", subs:["初期","中期","后期","大圆满"], need:[3000,6000,10000,16000]},
  {name:"结丹期", kind:"stage", subs:["初期","中期","后期","大圆满"], need:[9000,18000,30000,50000]},
  {name:"元婴期", kind:"stage", subs:["初期","中期","后期","大圆满"], need:[22000,44000,72000,120000]},
  {name:"化神期", kind:"stage", subs:["初期","中期","后期","大圆满"], need:[60000,120000,200000,320000]},
  {name:"炼虚期", kind:"stage", subs:["初期","中期","后期","大圆满"], need:[160000,320000,520000,840000]},
  {name:"合体期", kind:"stage", subs:["初期","中期","后期","大圆满"], need:[420000,840000,1380000,2200000]},
  {name:"大乘期", kind:"stage", subs:["初期"], need:[6000000]},
  {name:"渡劫期", kind:"stage", subs:[""], need:[20000000]},
];
// 各境界每年基础修为（吐纳）
/* 炼气 100→110（2026-10-10 B10 新手保护：炼气期年修为 +10%，伪灵根首世死亡率 38.6%→26%） */
const YEAR_EXP = [110,400,1200,3000,8000,20000,50000,100000,200000];
// 突破后寿命上限
const LIFE_MAX = [100,300,500,1000,2000,5000,10000,15000,30000];
// 突破丹需求（索引对应 realmIdx，0无）
const BREAK_PILL = ["", "筑基丹","结丹丹","破婴丹","化神丹","炼虚丹","合体丹","大乘丹","渡仙丹"];
// 战斗基础攻防（按 realmIdx）
const COMBAT = [
  {hp:200,atk:18},{hp:380,atk:40},{hp:760,atk:95},{hp:1600,atk:240},
  {hp:3400,atk:558},{hp:7200,atk:1440},{hp:15000,atk:4200},
  {hp:32000,atk:11000},{hp:70000,atk:28000}
];
// ★ 2026-11-01 Phase2（拉锯）：纯普攻流中期洼地填充 —— 化神/炼虚敌方攻击下调约一成
//   （620→558、1600→1440）。2026-11-12 晚间复核：当时「纯普攻胜率 40.6%→52%+」的结论
//   系漂移探针多乘 0.9 造出来的假数；真实口径（probe_phase2_tune.js，N=3000/格）填充前
//   化神 42%/炼虚 40%，填充后 40%/38%，差值在蒙特卡罗噪声内，技能流胜率几乎不动。
//   2026-11-22 上午复跑：化神 40%/炼虚 37%，与 11-12 口径一致，数值不动。


/* ============================ 二、灵根配置（ROOTS / ROOT_TIER_CONFIG / ROLL_*） ============================ */
/* 灵根（5 档）：键与 ROOT_TIER_CONFIG 的 id 完全同名、一一对应（tian / variant / zhen / wei / fei）。
 * 修炼倍率不在此定义：唯一来源是 ROOT_TIER_CONFIG.rate（旧字段 coef 已删除，杜绝两套系数打架）。 */
const ROOTS = {
  tian:    {name:"天灵根（单灵根）",       brk:18,  desc:"万里挑一，修炼一日千里，突破亦顺畅。", rarity:"罕见",
            trait:"天生道体，叩关如饮水，突破成功率额外提升两成。"},
  variant: {name:"变异灵根",               brk:14,  desc:"雷/冰/风等异种灵根，天地异数，修行奇速，突破亦顺——万中难遇其一。", rarity:"异数",
            trait:"天地异数，斗法时灵力充盈，技能威力更盛三分。"},
  zhen:    {name:"真灵根（双灵根）",       brk:10,  desc:"天资聪颖，双灵根相辅相成，进境远胜常人。", rarity:"少见",
            trait:"道基稳固，纵使叩关失败，修为折损亦减半。"},
  wei:     {name:"伪灵根（三/四/五灵根）", brk:-2,  desc:"资质由平庸至驳杂（三、四、五灵根俱归此档），然历练者多出于此。", rarity:"常见",
            trait:"勤能补拙，丹道亲和，炼丹更易成，灵田产量亦丰。"},
  fei:     {name:"废灵根（无灵根）",       brk:-14, desc:"测灵石黯淡无光，灵气如石沉大海，此生仙途几乎断绝——除非，你掌中还有那只瓶子。", rarity:"万中无一",
            trait:"天生废灵根，宝瓶降奇缘，灵草多生一株。"},
};


/* ============================ 灵根档次配置（v2 · 修炼倍率唯一来源） ============================
 * 用途：五档灵根配置——既是开局「测灵根」页的颜色/文案来源，也是**全项目唯一的修炼倍率来源**
 *      （ROOTS 里的旧 coef 已删除；吐纳、挂机、丹药一律读本表的 rate）。
 * 结构：数组顺序即档次从高到低；每档含 6 项——
 *   id    档次唯一标识（与 ROOTS 的键一一对应，逻辑按此取用）
 *   name  档次名称（主界面标签文案）
 *   desc  档次说明（单/双/三、变异属性等）
 *   rate  修炼倍率（唯一来源，1.8 / 1.5 / 1.2 / 0.7 / 0.4）
 *   color 主界面标签颜色（具体色值，界面可直接 style="color:..." 引用）
 *   icon  主界面标签图标（Emoji）
 * 便捷取用：ROOT_TIER_MAP.tian -> 天灵根配置对象 */
const ROOT_TIER_CONFIG = [
  { id: "tian",    name: "天灵根",   desc: "单灵根",             rate: 1.8, color: "#FFD700", icon: "\uD83C\uDF1F" },  /* 亮金 */
  { id: "variant", name: "变异灵根", desc: "雷/冰/风等变异属性",  rate: 1.5, color: "#B560FF", icon: "\uD83C\uDF00\uFE0F" },  /* 变异紫 */
  { id: "zhen",    name: "真灵根",   desc: "双灵根",             rate: 1.2, color: "#4FA8FF", icon: "\uD83D\uDD37" },  /* 蓝 */
  { id: "wei",     name: "伪灵根",   desc: "三/四/五灵根",        rate: 0.7, color: "#AAAAAA", icon: "\uD83E\uDEA8" },  /* 浅灰 */
  { id: "fei",     name: "废灵根",   desc: "无灵根",             rate: 0.4, color: "#666666", icon: "\uD83D\uDD73\uFE0F" },  /* 暗灰 */
];
const ROOT_TIER_MAP = {};
ROOT_TIER_CONFIG.forEach(function(t){ ROOT_TIER_MAP[t.id] = t; });
// 天灵根权重由 1 → 0.5（0.5%）：腾出的 0.5% 归入伪灵根，其余档次概率分毫未动，总和仍为 100
const ROLL_WEIGHTS = [ ["tian",0.5], ["variant",5], ["zhen",20], ["wei",60.5], ["fei",14] ];

const ROLL_FREE_MAX = 5;

const ROLL_PITY_MAX = 50; // 天灵根保底阈值（次）：广告重Roll 满 50 次必出天灵根

/* ============================ 三、丹药配置（RECIPES） ============================
 * 字段：herb=耗灵草株数 / minYear=灵草年份门槛 / rate=成丹率 / desc=说明
 *      expMul=**服食**后立得修为倍数：立得修为 = YEAR_EXP[当前境界] × ROOT_TIER_CONFIG.rate × expMul
 *             （缺省 0 表示该丹不可作修为丹服食，只保留突破/疗伤用途）
 * 说明：低阶丹（聚气丹/筑基丹/结丹丹）已带 expMul，玩家在炼气、筑基、结丹期均有药可吃，
 *      突破丹类同时兼具「日常修为丹 + 突破之助」两用。 */
const RECIPES = {
  "聚气丹":{herb:1, minYear:1,  rate:0.85, expMul:2, desc:"炼气期日常服食，立增修为（约抵 2 年吐纳）。"},
  "筑基丹":{herb:3, minYear:2,  rate:0.7,  expMul:3, desc:"筑基期日常服食可涨修为（约抵 3 年吐纳）；冲击筑基之根本亦不可或缺。"},
  "结丹丹":{herb:5, minYear:5,  rate:0.6,  expMul:4, desc:"结丹期日常服食可涨修为（约抵 4 年吐纳）；凝结金丹、逆天一线亦赖此丹。"},
  "破婴丹":{herb:8, minYear:8,  rate:0.55, expMul:5, desc:"元婴之劫的护身符；亦可作修为丹服食。"},
  "化神丹":{herb:12,minYear:12, rate:0.5,  expMul:6, desc:"化神瓶颈的破障之助；亦可作修为丹服食。"},
  // ↓ 后期四丹：此前缺失导致化神期后无法突破、飞升结局成为死代码
  "炼虚丹":{herb:10,minYear:20, rate:0.55, expMul:7, desc:"炼虚合道之引，碎虚空之始；亦可作修为丹服食。"},
  "合体丹":{herb:12,minYear:26, rate:0.5,  expMul:8, desc:"神形合一，需此丹护持元神；亦可作修为丹服食。"},
  "大乘丹":{herb:14,minYear:32, rate:0.45, expMul:9, desc:"人间极境之丹，炼制极难；亦可作修为丹服食。"},
  "渡仙丹":{herb:16,minYear:38, rate:0.4,  expMul:10,desc:"渡劫期至臻丹药，服之修为暴涨（约抵 10 年吐纳）。飞升一跃不假外物，此丹只为在天劫之前，把道行再推高一寸。"},
  "培元丹":{herb:2, minYear:3,  rate:0.8,  desc:"疗伤续命，恢复寿元（不增修为）。"},
  // ↓ 续命丹（2026-10-09）：纯续命丹，服后寿元 +30（不逾上限），为寿元将尽者续一线生机
  "续命丹":{herb:3, minYear:5,  rate:0.7,  desc:"以灵草精华续命，寿元+30。"},
  // ↓ 扩充丹方（2026-10-09）：疗伤 / 增益 / 突破 / 高阶修为类
  "化瘀丹":{herb:2, minYear:2,  rate:0.82, desc:"清除伤势，立即恢复。"},
  "凝神丹":{herb:3, minYear:2,  rate:0.75, desc:"凝神静气，下次突破成功率+5%。"},
  "凝露丹":{herb:3, minYear:4,  rate:0.78, expMul:3, desc:"筑基期日常服食，立增修为（约抵 3 年吐纳）。"},
  "金髓丹":{herb:4, minYear:5,  rate:0.65, desc:"洗筋伐髓，永久提升攻击 +5（淬体上限 +10，转世即散）。"},
  "蕴灵丹":{herb:5, minYear:7,  rate:0.72, expMul:4, desc:"结丹期日常服食，立增修为（约抵 4 年吐纳）。"},
  "洗髓丹":{herb:6, minYear:8,  rate:0.55, desc:"脱胎换骨，永久提升防御 +5（淬体上限 +10，转世即散）。"},
  "九转回魂丹":{herb:10,minYear:15, rate:0.4,  desc:"起死回生，寿元 +100（不逾上限）。"},
  "太乙碧莹丹":{herb:12,minYear:20, rate:0.35, expMul:6, desc:"元婴期顶级丹药，修为暴涨（约抵 6 年吐纳）。"},
};

/* 淬体丹（2026-10-28 下午）：金髓丹 +攻 / 洗髓丹 +防，每颗 +TEMPER_STEP，各自上限 +TEMPER_CAP（2 颗见效）；
 * 肉身淬炼，转世即散：新世 flags 重建，仅 _exploreOnce 跨世恢复，淬体不跨世（因果随魂、淬体随身）。 */
const TEMPER_STEP = 5, TEMPER_CAP = 10;

/* ============================ 三·补、丹方获取途径（DANFANG） ============================
 * 字段：tier=阶位（1=炼气 … 逐境递增，4=元婴、9=渡劫） / source=获取途径 / cost=消耗数量
 * source 取值：initial=初始拥有 / market=坊市购买（耗灵石） / sect=门派贡献兑换 /
 *             explore=历练掉落（不消耗） / fragment=残卷合成（耗残卷数）
 * cost 含义随 source 而定：market=灵石数 / sect=门派贡献 / fragment=残卷数；initial 与 explore 恒为 0。
 * 说明：下方「原表指定」为 DANFANG 既定条目；「补齐」为 RECIPES 中其余丹药，
 *      按同一体系（境界递进 + 途径分层）补全，确保 RECIPES 每一味丹药在此均有条目。 */
const DANFANG = {
  // —— 原表指定 ——
  "聚气丹": { tier:1, source:"initial", cost:0 },
  "化瘀丹": { tier:1, source:"market", cost:50 },
  "凝神丹": { tier:1, source:"market", cost:80 },
  "凝露丹": { tier:2, source:"market", cost:200 },
  "金髓丹": { tier:2, source:"sect", cost:15 },
  "蕴灵丹": { tier:3, source:"sect", cost:30 },
  "洗髓丹": { tier:3, source:"sect", cost:45 },
  "九转回魂丹": { tier:4, source:"explore", cost:0, pityCost:2500 },
  "太乙碧莹丹": { tier:4, source:"fragment", cost:5 },
  // —— 补齐（RECIPES 其余丹药：疗伤 + 突破链）——
  "培元丹": { tier:1, source:"market", cost:100 },
  "续命丹": { tier:2, source:"market", cost:300 },
  "筑基丹": { tier:2, source:"market", cost:160 },
  "结丹丹": { tier:3, source:"market", cost:480 },
  "破婴丹": { tier:4, source:"market", cost:1200 },
  "化神丹": { tier:5, source:"sect", cost:50 },
  "炼虚丹": { tier:6, source:"explore", cost:0, pityCost:5000 },
  "合体丹": { tier:7, source:"explore", cost:0, pityCost:8000 },
  "大乘丹": { tier:8, source:"fragment", cost:8 },
  "渡仙丹": { tier:9, source:"fragment", cost:12 },
};
/* ============================ 四、灵根专属文案（TRAIN_RECORD_TEXT） ============================ */
const TRAIN_RECORD_TEXT = {
  tian:    "天灵根鲸吞灵气，如百川归海，修为+",
  variant: "雷灵根狂暴入体，经脉震荡间修为激增，修为+",
  zhen:    "双灵根相辅相成，灵气平稳汇入丹田，修为+",
  wei:     "五行杂灵根吸纳迟缓，如泥沙俱下，修为+",
  fei:     "灵气如石沉大海，修行举步维艰，修为+",
};
/* ============================ 五、装备（法宝）数值（ARTIFACT_BASE / ARTIFACT_CONFIG） ============================ */
/* 装备（法宝）数值：mode "set"=整件替换 / "add"=在现有法宝上叠加；
   atk/def/sense 为 [min,max] 闭区间（min===max 表示固定值、不消耗随机数）；
   name 为 null 表示保留原法宝名（仅 add 模式有意义） */
const ARTIFACT_BASE = { atk: 0, def: 0, sense: 0, name: "凡铁飞剑" };

const ARTIFACT_CONFIG = {
  "jingtie": { mode: "add", name: "精铁法器",     atk: [5, 15],  def: [3, 10],  sense: [2, 2] },
  "guxiu":   { mode: "add", name: "古修遗宝",     atk: [10, 30], def: [5, 15],  sense: [3, 3] },
  "yaoshou": { mode: "add", name: "妖兽材料炼器", atk: [8, 25],  def: [4, 12],  sense: [2, 2] },
  "zhanli":  { mode: "add", name: "战利法器",     atk: [5, 20],  def: [3, 10],  sense: [1, 1] },
  "shanggu": { mode: "add", name: "上古法器",     atk: [15, 40], def: [10, 25], sense: [3, 3] },
  "jianao":  { mode: "add", name: null,          atk: [6, 6],   def: [0, 0],   sense: [1, 1] },
  "moyuan":  { mode: "add", name: "墨渊遗宝",     atk: [25, 25], def: [15, 15], sense: [4, 4] },
};

/* ============================ 战斗消耗品（Boss 战策略道具，坊市购得，战斗中消耗使用） ================
 * 库存记于 P.talismans（名→张数）；效果仅持续本场战斗（CB.dmgMult / CB.dmgTakenMult）。 */
const COMBAT_ITEMS = {
  "破甲符": { price:800, dmgMult:1.3,        desc:"贴于兵刃、破甲穿心：本场战斗我方造成的伤害 +30%。" },
  "防护阵": { price:800, dmgTakenMult:0.7,   desc:"布下灵光护阵：本场战斗敌方造成的伤害 -30%。" },
};

/* ============================ 五之一、敌方类型（FOE_TYPE，2026-11-01 Phase2 拉锯） ============================
 * 设计口径（用户定调"拉锯" + 旧决定"渡劫期普通怪偏脆是爽点不动"）：
 *   · normal（普通怪）：脆爽清图；
 *   · elite（精英）：一场硬仗；
 *   · boss（首领/心魔/飞升劫）：多回合拉锯，各战斗系统（灼烧/束缚/治疗/蓄力/灵犬）都有出场机会。
 * 实测口径（2026-11-03 上午 probe_phase2_boss.js，最优技能流蒙特卡罗 N=3000/格；
 *   探针不用消耗品/聚元一击、蓄势轮固定防御，数值为"会玩下限"，实机只会更高）：
 *   · normal 中位回合：炼气11 → 筑基7 → 结丹6 → 元婴5 → 化神4 → 炼虚3 → 合体3 → 大乘2 → 渡劫2
 *   · elite  中位回合：炼气16 → 筑基11 → 结丹14 → 元婴12 → 化神8 → 炼虚6 → 合体4 → 大乘4 → 渡劫3
 *   · boss   中位回合：炼气20 → 筑基15 → 结丹19 → 元婴17 → 化神15 → 炼虚11 → 合体7 → 大乘7 → 渡劫5；
 *     狂暴触发率 95%+（阶段感兑现）；渡劫 boss 最优胜率约 65%（探针下限；破甲符/防护阵/聚元可显著抬高）；
 *     控制流永缚已死：束缚递减+开场免控下 boss 战无 100% 胜率，纯缚流多以 30 合平局收场（结丹 68% 平局）。
 * 结论：旧注释"2~4/5~9/6~10"只在高境界成立，低境界三档全面拉长——这是 Phase2 之前就有的底子
 *   （2026-10-31 探针：炼气普通怪已 10 回合），Phase2 没动 normal 的低境界曲线，只给 boss 加了血量×2
 *   与狂暴/免控/递减。数值不动，先把注释写实；调数值等用户实机验完 BOSS 手感再定（Phase3 前置）。
 * 2026-11-15 上午复跑（同口径 N=3000/格，probe_phase2_boss.js）：boss 最优中位
 *   20/15/19/17/15/11/7/7/5，与 11-03 完全一致；normal 11/7/8/6/6/5/4/3/2、
 *   elite 16/12/15/13/11/8/6/5/4，中低境界比 11-03 注释长 1~3 回合（表值未动）；
 *   11-03 注释保留作历史口径，回归带宽以 step77_phase2_boss_test.js 为准（boss 中位 ±3 回合）。
 * 2026-11-12 晚间场补记：精英加 bindDiminish（只叠抗性，不加开场免控）——真实口径复核（N=3000/格）
 *   显示控制流对精英化神+胜率 100%（同期最优技能流仅 62%~68%），Phase2 立项「控制流 100% 胜率一并处理」
 *   未收口；BOSS 同款机制已验证无 100% 胜率。精英不开场免控，与 BOSS 区分。实测（同口径复跑）：
 *   控制流对精英化神 91% / 炼虚 84% / 合体 81% / 大乘 85% / 渡劫 83%（2026-11-22 上午复跑，
 *   同口径 N=3000/格；与 11-12 值差 ±1pt，在噪声内）；老手混合对精英 89%/87%/83%/80%/74%
 *   （2026-11-22 上午复跑）。结论修正（2026-11-22 下午）：两流互有胜负——老手胜炼虚/合体，
 *   控制流胜化神/大乘/渡劫，11-12「老手混合仍为最优」一句作废。调参探针口径同日校准，
 *   旧探针缺省（2.0/3.4/1.0/1.0 + 洼地再×0.9）已作废，见 probe_phase2_tune.js 头注释与任务单 2026-11-12-pm.md。
 * 字段（声明式，战斗代码只读表、不写死类型名）：
 *   hpMult/atkMult  敌方血量/攻击倍率（乘在 Engine.calcCombatStats 结果上）
 *   label           战斗界面标识文案
 *   enrageHp/enrageMult  狂暴阈值/倍率：血量首次低于 enrageHp×上限 → 敌方伤害×enrageMult（阶段感）
 *   bindWard        开场免控次数（束缚直接被挣脱，不叠递减）
 *   bindDiminish    束缚递减开关：每次成功束缚叠 +34% 抗性，被抵抗后清零（防控制流永缚）
 *   wardTip         开战预告文案（有则播报；如 boss 的免控预告，让玩家开打前就知道首发束缚会被挣脱）
 * startCombat(mult, title, onEnd, foeType) 的第 4 参数取用；缺省 normal。CB 只存运行时状态，不落盘。 */
const FOE_TYPE = {
  normal: { hpMult:1,   atkMult:1,   label:"" },
  elite:  { hpMult:1.6, atkMult:0.9, bindDiminish:true, label:"⚠ 精英劲敌" },
  boss:   { hpMult:2.0, atkMult:0.7, label:"☠ 首领", enrageHp:0.3, enrageMult:1.3, bindWard:1, bindDiminish:true,
            wardTip:"此敌心志坚定，缚敌之术易被挣脱，" },
};

/* ============================ 六、番外配置（底 Tab / 轮回称号 / 每日任务） ============================ */
const TABS = [
  {id:"home",   icon:"assets/icons/home.png",      label:"主页", cls:"tab-ico-home"},
  {id:"train",  icon:"assets/icons/train.png",     label:"修行", cls:"tab-ico-train"},
  {id:"alchemy",icon:"assets/icons/alchemy.png",   label:"丹房", cls:"tab-ico-alchemy"},
  {id:"market", icon:"assets/icons/market.png",    label:"坊市", cls:"tab-ico-market"},
  {id:"cave",   icon:"assets/icons/cave.png",      label:"洞府", cls:"tab-ico-cave"},
  {id:"char",   icon:"assets/icons/character.png", label:"角色", cls:"tab-ico-char"}
];
const REBIRTH_TITLES = [
  {need:0,   name:"初入修途"},
  {need:5,   name:"一世轮回"},
  {need:15,  name:"三世为人"},
  {need:35,  name:"百炼成仙"},
  {need:70,  name:"万古长存"},
];
const DAILY_QUESTS = [
  { id:'d_train',   name:'勤修不辍', key:'train',   target:5, stone:60,  exp:120,  desc:'吐纳修炼 5 次' },
  { id:'d_bottle',  name:'照料宝瓶', key:'bottle',  target:2, stone:40,  exp:80,   desc:'照料玄玉瓶 2 次' },
  { id:'d_explore', name:'外出历练', key:'explore', target:1, stone:80,  exp:150,  desc:'外出历练 1 次' },
  { id:'d_combat',  name:'斩妖除魔', key:'combat',  target:1, stone:70,  exp:130,  desc:'与人/妖交手 1 次' },
  { id:'d_alchemy', name:'丹道小试', key:'alchemy', target:1, stone:90,  exp:160,  desc:'炼丹成功 1 次' },
];


/* ============================ 七、战斗技能（SKILLS） ============================
 * 回合制文本战斗的技能表。main.js 的战斗只做「通用解释」——按本表的字段结算伤害与效果，
 * 不写死任何具体技能；以后扩充技能，只需在此追加/修改数据，无需改动 main.js 的战斗代码。
 *
 * 基本字段：
 *   id         技能唯一标识（英文；useSkill() 既可用键名（技能名）也可用 id 取用）
 *   name       技能名称（战斗界面按钮文案）
 *   cost       灵力消耗（点；对应 P.mp，灵力不足则无法施展）
 *   multiplier 伤害倍率（实伤 ≈ 玩家攻击力 × multiplier × 随机浮动）
 *   effect     特殊效果（预留位，暂为空字符串；后续可填效果标识，由 main.js 通用解释）
 *   desc       技能说明（战斗界面展示）
 *
 * 可选声明式字段（同样由通用逻辑读取，非写死技能）：
 *   kind       "attack" 攻击 | "defend" 防御姿态（"defend" 会作为战斗中的「防御」动作被取用）
 *              | "heal" 治疗（回复气血，见 healPct）
 *   mpRecover  回复灵力比例（按 P.mpMax 的百分比回复）
 *   burn       附加「灼烧」的概率（0~1；命中后敌人持续掉血 3 回合）
 *   healPct    kind:"heal" 专用：回复气血比例（按 CB.hpMax 的百分比回复）
 *   guardMult  kind:"defend" 专用：本回合承伤倍率（缺省 0.5，即受伤减半；0.25=减免 75%）
 *   effect     通用效果标识（冒号传参，main.js 的 useSkill 通用解析，不写死技能名）：
 *              "bind:N"    束缚敌方 N 回合（敌方哑火，蓄势一并打断）
 *              "pierce:x"  无视敌方 x 比例防御（0~1；伤害公式中的敌方减伤项按 (1-x) 计）
 *              "chargeUp"  本回合聚气，下一次攻击技能伤害翻倍（未出手前一直保留）
 * =========================================================================== */
const SKILLS = {
  "御剑术": { id:"yujian", name:"御剑术", kind:"attack", cost:6,  multiplier:1.2, effect:"", desc:"御剑凌空，一斩破敌。消耗低，出手轻灵。" },
  "烈火掌": { id:"liehuo", name:"烈火掌", kind:"attack", cost:12, multiplier:1.5, effect:"", burn:0.2, desc:"掌心腾起烈焰，重创敌人。20% 概率附加「灼烧」。" },
  "龟息功": { id:"guixi",  name:"龟息功", kind:"defend", cost:0,  multiplier:0,   effect:"", mpRecover:0.3, desc:"龟息敛神，结防御之姿，回复 30% 灵力。" },
  /* —— 2026-10-31 晚间 Phase1 技能池扩充：6 新技能，定位分化 ——
   * 数值保守初版（灵力经济对齐 Engine.mpMaxFor 曲线：炼气 40 / 筑基 60 / 结丹 80 /
   * 元婴 100 / 化神 120 … 渡劫 200；大招在解锁境界放得起 2~3 发，炼气期放不起）。 */
  "缚龙索": { id:"fulong", name:"缚龙索", kind:"attack", cost:20, multiplier:0.8, effect:"bind:1", desc:"索影如龙，缠敌肢体。伤害不高，但令敌下回合动弹不得。" },
  "紫霄雷诀": { id:"zixiao", name:"紫霄雷诀", kind:"attack", cost:32, multiplier:1.9, effect:"", desc:"引九天雷罡灌顶一击，倍率惊人，灵力耗费亦巨。" },
  "回春诀": { id:"huichun", name:"回春诀", kind:"heal", cost:22, multiplier:0, effect:"", healPct:0.3, desc:"春风化雨，肉白骨。回复 30% 气血。" },
  "聚元一击": { id:"juyuan", name:"聚元一击", kind:"attack", cost:10, multiplier:0, effect:"chargeUp", desc:"本回合聚气凝神，下一次攻击技能伤害翻倍。" },
  "破岳斩": { id:"poyue", name:"破岳斩", kind:"attack", cost:16, multiplier:1.4, effect:"pierce:0.7", desc:"斩岳之势，无视敌方七成防御，专克皮糙肉厚之敌。" },
  "金钟罩": { id:"jinzhong", name:"金钟罩", kind:"defend", cost:8, multiplier:0, effect:"", mpRecover:0.1, guardMult:0.25, desc:"金钟护体，本回合受伤减免 75%，并回复 10% 灵力。" },
};

/* ============================ 七附、技能解锁（SKILL_UNLOCK） ============================
 * 技能键名 → 解锁所需境界序号（0=炼气 1=筑基 2=结丹 3=元婴 4=化神 … 8=渡劫）。
 * 开局三技能（御剑术/烈火掌/龟息功）人人会，不在此列。
 * 突破成功时 main.js 的 grantRealmSkills() 按此表补发并飘字"领悟新术"；
 * 老档由 engine.js migrateSave() 按当前境界一次性补齐。
 * P.skills 结构不变（仍是技能键名数组），不升 SAVE_VERSION。
 * =========================================================================== */
const SKILL_UNLOCK = {
  "缚龙索": 1,    // 筑基
  "紫霄雷诀": 2,  // 结丹
  "回春诀": 2,    // 结丹
  "聚元一击": 3,  // 元婴
  "破岳斩": 3,    // 元婴
  "金钟罩": 4,    // 化神
};

/* ============================ 八、外出历练事件（EXPLORE_EVENTS） ============================
 * 用途：为四个历练地点各备一组随机事件，供「外出历练」按地点抽取。
 *       键名与 main.js 的 exploreMenu / doExplore 所用地点名逐字一致，四地必须齐全。
 *
 * 事件字段：
 *   id       事件唯一标识（英文，全表唯一）
 *   type     事件类型：combat=战斗 / fortune=奇遇 / choice=抉择 / nothing=无事发生
 *   text     事件正文（修仙文风的环境与情节描写；战斗类须写清环境与敌人特征，但不写敌人血量）
 *   effect   奖励或惩罚（见下「effect 词表」；无事发生可为 {}）
 *   choices  仅 type:"choice" 需要；每项 { label:选项文案, effect:该项的奖惩 }
 *
 * effect 词表（按需取用；数值一律为「增减量」，负数即损耗）：
 *   stone    灵石
 *   exp      修为
 *   herb     灵草株数（正数拾得 / 负数消耗；年份区间见可选字段 herbYear）
 *   item     法器令牌，取值须为 ARTIFACT_CONFIG 的键
 *            （jingtie 精铁 / guxiu 古修遗宝 / yaoshou 妖兽材料 / zhanli 战利 /
 *              shanggu 上古法器 / jianao 无名剑丸 / moyuan 墨渊遗宝）
 *   life     寿元（负数折损、正数增寿）
 *   recipe   丹方名，取值须为 RECIPES 的键（授予对应丹方）
 *
 * 可选扩展字段（缺省时由逻辑侧取默认值，不影响仅读基础字段的实现）：
 *   enemy    combat 专用：敌人名（战斗标题用）
 *   mult     combat 专用：强度倍率（乘 COMBAT 基础值，缺省 1.0）
 *   enemyType combat 专用：敌方类型 normal/elite/boss（见 FOE_TYPE，缺省 normal）
 *   herbYear herb 专用：拾得灵草的年份区间 [min,max]（缺省 [1,3]）
 *
 * 备注：exp 取早中期基准值，逻辑侧可按当前境界缩放；combat 的 effect 视作「胜后所得」。
 * =========================================================================== */
const EXPLORE_EVENTS = {

  /* ————————————————— 妖兽山脉（战斗为主：山林凶险，战利丰厚） ————————————————— */
  "妖兽山脉": [
    {
      id: "yaoshou_01", type: "combat",
      text: "山林深处妖风骤起，一头浑身覆盖青灰色鳞片的巨蜥从岩缝中爬出，鳞甲刮擦岩石，发出细碎刺耳的锐响。它吐着猩红长信，竖瞳死死锁住你，喉间滚出低沉的闷吼。",
  /* ★ 2026-11-02 下午·妖丹经济对账：杀妖兽有小概率剖得妖丹（fiction 与门派任务"剖妖腹得妖丹"对齐），
   * 给探索流第二来源；此前妖丹全游戏唯一来源是门派战斗任务。 */
      enemy: "青鳞巨蜥", mult: 1.0,
      effect: { stone: 40, exp: 80, item: "yaoshou", yaodanChance: 0.15 }
    },
    {
      id: "yaoshou_02", type: "combat",
      text: "暮色四合，林间忽有数十点赤红亮起——是一群赤目妖狼。为首的独眼头狼肩高及人，皮毛焦黑如炭，四爪深深刨入腐土，将你围在正中。狼群缓缓收拢，只待头狼一声长嗥。",
      enemy: "独眼头狼", mult: 1.0,
      effect: { stone: 30, exp: 90, herb: 1, herbYear: [5, 20] }
    },
    {
      id: "yaoshou_03", type: "combat",
      text: "断崖之下，一头铁背苍熊正以巨掌拍碎山石，森白熊爪上还沾着未干的血。它嗅到生人气息，缓缓立起两丈高的身躯，胸腔里传出擂鼓般的轰鸣，如一座小山朝你压来。",
      enemy: "铁背苍熊", mult: 1.1, enemyType: "elite",
      effect: { stone: 60, exp: 120, item: "yaoshou", yaodanChance: 0.15 }
    },
    {
      id: "yaoshou_04", type: "combat",
      text: "腐叶下腥风扑面，一条丈许长的双头血蟒盘踞在古木之上，两个蛇头一左一右，将你钳在夹缝之间。它蛇信吞吐，涎水滴落在地，滋滋腾起一缕青烟。",
      enemy: "双头血蟒", mult: 1.0,
      effect: { stone: 55, exp: 130 }
    },
    {
      id: "yaoshou_05", type: "combat",
      text: "头顶骤然一暗，一头翼展数丈的黑羽妖禽自云中俯冲而下，铁钩般的利爪撕裂空气。它盘旋往复，专挑你旧伤处扑击，显然已生灵智。",
      enemy: "黑羽妖禽", mult: 1.0,
      effect: { stone: 45, exp: 110, item: "yaoshou", yaodanChance: 0.15 }
    },
    {
      id: "yaoshou_06", type: "fortune",
      text: "你在兽群盘踞之地寻到一处白骨祭坛，坛心陈列着数枚犹带温热的妖丹；白骨之间，还散落着一只尚未腐烂的储物袋——想来是这窝畜生多年猎杀修士所积。",
      /* ★ 2026-11-02 下午·妖丹经济对账：文案写了"数枚犹带温热的妖丹"，此前却只给炼器材料、
       * 一颗妖丹不给——文案与掉落不一致的坑，今补上（35% 得一颗，材料照给）。 */
      effect: { stone: 90, exp: 60, item: "yaoshou", yaodanChance: 0.35 }
    },
    {
      id: "yaoshou_07", type: "fortune",
      text: "崖畔一株通体莹白的灵芝生得极盛，四周却缠满了细密蛛丝，丝上缀着点点幽绿——必是有剧毒妖蛛在守。你屏息避开蛛网，将灵芝连根采下。",
      effect: { herb: 2, herbYear: [8, 25], exp: 40 }
    },
    {
      id: "yaoshou_08", type: "choice",
      text: "一只浑身是血的幼年妖狐蜷在树根下，后腿被兽夹所伤，白骨森然。见你靠近，它龇出乳牙，喉咙里滚出低低的嘶叫，一双眼里却噙着水光。",
      effect: {},
      choices: [
        { label: "运功替它疗伤，放归山林", effect: { exp: 120, life: -2 } },
        { label: "活取狐皮，也算一笔进项", effect: { stone: 35, herb: 1, herbYear: [3, 10] } },
        { label: "视而不见，转身离去", effect: {} }
      ]
    },
    {
      id: "yaoshou_09", type: "nothing",
      text: "你循着兽迹在山中辗转月余，除却几摊早已干涸的血污与被啃噬殆尽的修士残骸，一无所获。山深无岁月，你只得循原路折返。",
      effect: {}
    }
  ],

  /* ————————————————— 上古秘境（奇遇 / 感悟为主：残阵遗蜕，机缘与杀机并存） ————————————————— */
  "上古秘境": [
    {
      id: "mijing_01", type: "fortune",
      text: "残破的石门上刻着上古符文，你伸手触碰，一股苍凉的神识涌入脑海，仿佛有一位古修在对你低声耳语，将毕生所悟化作一句偈语，直抵道心。",
      effect: { exp: 300 }
    },
    {
      id: "mijing_02", type: "fortune",
      text: "一座残阵深埋地底，阵眼灵石早已黯淡，却仍有丝丝灵气自阵纹缝隙中渗出。你循着灵气脉络静坐参悟，往日修行中那些滞涩之处竟豁然贯通。",
      effect: { exp: 240, stone: 30 }
    },
    {
      id: "mijing_03", type: "fortune",
      text: "洞窟深处盘坐着一具早已风干的古修遗蜕，衣袍尽化齑粉，指骨却仍作掐诀之状。其身前石台上，静静放着一只未曾锈蚀的储物袋。",
      effect: { item: "guxiu", stone: 60 }
    },
    {
      id: "mijing_04", type: "fortune",
      text: "一道裂开的石壁后透着幽蓝微光。你破壁而入，见一口青铜古钟悬于虚空，钟身符文流转不休——此物历经万载，灵气竟未散尽。",
      effect: { item: "shanggu", exp: 80 }
    },
    {
      id: "mijing_05", type: "fortune",
      text: "地窟之中钟乳垂悬，滴水声里自有韵律。你心有所感，盘膝而坐，随那滴水之声呼吸吐纳。恍惚间已过数日，醒来时丹田灵气竟浑厚了不少。",
      effect: { exp: 280 }
    },
    {
      id: "mijing_06", type: "choice",
      text: "断碑上以指力刻着两行字：上曰「舍身以求道」，下曰「守拙以全生」。碑前两道浅浅的脚印，深深陷入石中，似是有人在此踌躇了千年。",
      effect: {},
      choices: [
        { label: "参悟『舍身求道』，孤注一掷", effect: { exp: 400, life: -8 } },
        { label: "体味『守拙全生』，稳中求进", effect: { exp: 200, stone: 40 } },
        { label: "拂袖而去，不为其惑", effect: { exp: 60 } }
      ]
    },
    {
      id: "mijing_07", type: "choice",
      text: "前路横着一条万丈石桥，桥面残缺不全，桥下是翻涌的灰白雾气，隐约传来细碎的呜咽。桥对岸的崖壁上，分明嵌着一枚灵光未散的玉简。",
      effect: {},
      choices: [
        { label: "踏雾过桥，直取玉简", effect: { exp: 320, life: -6 } },
        { label: "沿崖绕行，另寻他路", effect: { stone: 50, herb: 1, herbYear: [10, 30] } }
      ]
    },
    {
      id: "mijing_08", type: "combat",
      text: "秘境深处的石窟中，一具守陵石傀缓缓睁开眼窝，青苔自它肩甲上簌簌剥落。它抬起磨得发亮的石臂，不带一丝喘息地拦在你面前。",
      enemy: "守陵石傀", mult: 1.2, enemyType: "elite",
      effect: { item: "guxiu", stone: 70, exp: 100 }
    },
    {
      id: "mijing_09", type: "nothing",
      text: "你接连探入数座石室，皆已被前人捷足先登：石棺洞开，玉匣空空，只余壁上几道早已失了灵光的抓痕，无声诉说着万年前的争斗。",
      effect: {}
    },
    {
      id: "mijing_hs_01", type: "choice", minRealm: 4,
      text: "神识夜游三千里，误入一凡人老者的梦境。梦中他于坟前枯坐三十年，只为等亡妻一句'我回来了'。梦魇循执念而生，正啃噬老者的魂魄。你若出手，便是干涉凡人命数；若不出手，这盏魂灯今夜便要熄了。",
      effect: {},
      choices: [
        { label: "入梦斩魇，了却执念",
          effect: { exp: 30000, herb: 1, herbYear: [30, 50], mark: { kind: "shan", note: "入梦驱魇，了老者三十年执念" },
                    marks: [{ kind: "dao", note: "梦中惊鸿一瞥上界执瓶之手" }] },
          result: "梦魇溃散的刹那，梦境深处忽现异象——九天之上，一只与你怀中一模一样的玄玉瓶被人握着。那只执瓶的手，似乎透过梦境看了你一眼。你惊醒，怀中玉瓶烫得吓人。" },
        { label: "悄然退去，不扰凡尘",
          effect: { exp: 2000 } }
      ]
    },
    {
      id: "mijing_hs_02", type: "choice", minRealm: 4,
      text: "夜游至一山村，见两尊野神为争夺香火大打出手，神力余波震得村中孩童夜夜啼哭、庄稼枯萎。村民跪于祠堂前，香火却不知该供向哪一尊。你神识如岳峙渊渟，立于云端，俯瞰这场因你一念而起落的神战。",
      effect: {},
      choices: [
        { label: "调停分香，平息干戈",
          effect: { exp: 25000, stone: 3000, mark: { kind: "shan", note: "调停野神香火之争" } },
          result: "野神争执间说漏了嘴：'上头收税一年比一年狠，三成香火要供上去！'你心头一震——瓶中灵液的气息，与香火愿力竟是同源。" },
        { label: "夺香火为己用",
          effect: { exp: 50000, stone: 2000, life: -8, mark: { kind: "qian", note: "夺野神香火，欠下因果" } } }
      ]
    },
    {
      id: "mijing_hs_03", type: "choice", minRealm: 4,
      text: "荒原之上，一位元婴溃散的同阶修士靠着断碑等死。他见你神识掠过，惨笑传音：'道友，储物戒中有半部《虚空凝神术》……替我送去云梦泽，交给一个叫阿萝的女子。她等我，一百二十年了。'他又咳出一口血：'这功法是我从一处瓶冢外围得来的——上古持瓶者死后，瓶子都会被收走，埋在同一个地方。'",
      effect: {},
      choices: [
        { label: "应下托付",
          effect: { exp: 30000, herb: 1, herbYear: [40, 60], mark: { kind: "shan", note: "受同阶临终之托" } } },
        { label: "取戒离去",
          effect: { stone: 5000, exp: 5000, mark: { kind: "qian", note: "负同阶临终之托，取戒而去" } } }
      ]
    },
    {
      id: "mijing_lx_01", type: "choice", minRealm: 5,
      text: "虚空乱流深处，一方残破小世界如琥珀悬浮——山河破碎，灵脉未断，隐约可见其中曾有宗门林立。若以大法力炼化纳入洞府，灵田可增，只是乱流中的空间风暴，足以撕碎寻常炼虚的肉身。",
      effect: {},
      choices: [
        { label: "冒险炼化",
          effect: { exp: 80000, life: -30, herb: 3, herbYear: [50, 80],
                    mark: { kind: "dao", note: "残破小世界中见破碎玄玉瓶与十二字谶" } },
          result: "小世界核心处，一具古修遗骸怀抱碎成七片的玉瓶——与你怀中同源。石壁刻着：'瓶择主，主养瓶，瓶成时，主陨日。'古修绝望的遗言刻在石壁上，但你握紧了瓶身，眼中毫无惧意——命数，从来不是别人说了算。" },
        { label: "退避三舍",
          effect: { exp: 3000 } }
      ]
    },
    {
      id: "mijing_lx_02", type: "choice", minRealm: 5,
      text: "你于虚空裂缝边缘静坐，忽见一道空间法则如银河倒悬，星屑般的法则碎片在裂缝中明灭。神识探入的刹那，万千碎片如潮水涌来——悟透则修为暴涨，一步登天；悟不透则神识重创，道基动摇。",
      effect: {},
      choices: [
        { label: "搏一把，参悟法则",
          effect: { exp: 100000, life: -15 },
          result: "法则乱流最深处，你触碰到一丝'瓶中世界'的气息——玄玉瓶内部自成一方小世界，而那方世界的'天道'，正在注视着瓶外的你，就像你在看瓶中灵草一样。" },
        { label: "稳妥起见，只观摩",
          effect: { exp: 8000 } }
      ]
    },
    {
      id: "mijing_lx_03", type: "choice", minRealm: 5,
      text: "乱流中传来微弱的求救神识——一队炼虚修士被困空间褶皱已逾甲子，法宝碎尽，灵力将竭，连神识传音都断断续续。他们见你御空而来，如见天人，许以重宝相酬，只求你出手撕开一条生路。",
      effect: {},
      choices: [
        { label: "出手相救",
          effect: { exp: 50000, stone: 8000, item: "shanggu", mark: { kind: "shan", note: "虚空乱流中救下一队炼虚修士" } },
          result: "一位老者死死盯着你怀中：'你也拿到了？扔了它！我们这一队就是为它死的！虚空里有东西——在收瓶子！'" },
        { label: "索要重宝才救",
          effect: { stone: 15000, exp: 10000, mark: { kind: "qian", note: "索重宝才救被困修士" } } }
      ]
    },
  ],

  /* ————————————————— 散修坊市（抉择 / 交易为主：鱼龙混杂，人心难测） ————————————————— */
  "散修坊市": [
    {
      id: "fangshi_wuye", type: "choice",
      text: "雾夜，你在坊市暗巷听见压抑的呻吟——一名重伤散修靠在墙根，胸前血透重衣，怀里却死死护着一枚玉简。他见你，惨然一笑：「道友……我活不成了。这玉简是我毕生积攒的家当，换你……放我一条生路，或者，给个痛快。」",
      effect: {},
      choices: [
        { label: "放他走，玉简也不要",
          effect: {},
          mark: { key: "spared_rogue", kind: "shan", note: "雾夜散修之约" } },
        { label: "杀人夺宝，取走玉简",
          effect: { stone: 300, exp: 100 },
          mark: { key: "killed_rogue", kind: "sha", note: "雾夜为夺玉简杀散修" },
          breakOath: true }   // ★ 违背道誓钩子：亲手选的功利分支
      ]
    },
    {
      id: "fangshi_01", type: "choice",
      text: "一位衣衫褴褛的老修士拉住你的衣袖，压低声音说：“小友，我这有一枚祖传丹方，换你三株灵草，如何？”他说话时眼神游移，袖口露出半截焦黑的符纸。",
      effect: {},
      choices: [
        { label: "如约以三株灵草换下丹方", effect: { herb: -3, recipe: "凝露丹" } },
        { label: "反手夺下丹方，扬长而去", effect: { recipe: "凝露丹", life: -6, exp: 50 }, breakOath: true },   // ★ 违背道誓钩子
        { label: "谢绝，转身没入人潮", effect: {} }
      ]
    },
    {
      id: "fangshi_02", type: "choice",
      text: "摊主一方青石案上摆着几件来历不明的法器残片，其中一枚黑黢黢的剑丸，隐有细芒在内游走。摊主只当废铁叫卖，开价却不低。",
      effect: {},
      choices: [
        { label: "咬牙买下，赌它是一桩机缘", effect: { stone: -150, item: "guxiu" } },
        { label: "讲价半日，买个便宜货", effect: { stone: -40, item: "jingtie" } },
        { label: "摇头走开", effect: {} }
      ]
    },
    {
      id: "fangshi_03", type: "choice",
      text: "坊市告示墙上贴着一张泛黄的悬赏令：城西寇盗夜劫商队，主家悬出重赏，只求有人将那伙人擒来。告示边角，已有三五散修揭了榜。",
      effect: {},
      choices: [
        { label: "揭榜应下，搏一份赏钱", effect: { stone: 160, exp: 80, life: -5 } },
        { label: "不趟浑水，静观其变", effect: { stone: 20 } }
      ]
    },
    {
      id: "fangshi_04", type: "fortune",
      text: "你在坊市摆开摊子，将沿途所得杂物与同行散修一一易换。半日下来，倒也攒下了一笔还算体面的进项。",
      effect: { stone: 60, exp: 20 }
    },
    {
      id: "fangshi_05", type: "fortune",
      text: "灵草阁后院堆着成捆的凡草，摊主嫌其品相驳杂，竟论堆贱卖。你翻拣半日，从中挑出几株成色尚可的灵苗。",
      effect: { herb: 2, herbYear: [2, 6] }
    },
    {
      id: "fangshi_06", type: "choice",
      text: "一名形销骨立的散修拦住你，自称被仇家所伤、灵田尽毁，向你讨要一株灵草救命，愿以一枚家传玉简为质，日后百倍奉还。",
      effect: {},
      choices: [
        { label: "赠他一株灵草，结个善缘", effect: { herb: -1, exp: 150 } },
        { label: "收下玉简，权当放贷", effect: { stone: 40, exp: 40 } },
        { label: "拂袖不理", effect: {} }
      ]
    },
    {
      id: "fangshi_07", type: "combat",
      text: "你方出坊市巷口，两名蒙面散修便一左一右堵住去路。为首者指尖凝着幽蓝灵光，冷冷道：“财不露白，道友怕是忘了。”",
      enemy: "蒙面散修", mult: 0.9,
      effect: { stone: 70, exp: 70 }
    },
    {
      id: "fangshi_08", type: "choice",
      text: "铁匠铺的老匠人抬眼打量你片刻，将一柄还算趁手的精铁法器推到你面前：“旧货，三十灵石，爱要不要。”",
      effect: {},
      choices: [
        { label: "付灵石，收下此物", effect: { stone: -30, item: "jingtie" } },
        { label: "囊中羞涩，作罢", effect: {} }
      ]
    },
    {
      id: "fangshi_09", type: "nothing",
      text: "坊市里人声鼎沸，叫卖声与争吵声搅作一团。你自东头逛到西头，看尽了世态炎凉，却始终没有一件值得出手的东西。",
      effect: {}
    },
    {
      id: "fangshi_10", type: "choice",
      text: "坊市中央支起高台，一场小型拍卖正在开锣。压轴之物是一枚锈迹斑斑的储物戒，主持者称其出自前朝古墓；底价不高，几个出声的却已暗暗较上了劲。",
      effect: {},
      choices: [
        { label: "倾囊竞拍，赌一把", effect: { stone: -200, item: "shanggu" } },
        { label: "只出低价试水", effect: { stone: -60, item: "guxiu" } },
        { label: "袖手旁观，看谁当冤大头", effect: { exp: 30 } }
      ]
    }
  ],

  /* ————————————————— 无名洞府（随机 / 危险为主：荒洞探勘，拾遗亦拾险） ————————————————— */
  "无名洞府": [
    {
      id: "wuming_ht_01", type: "choice", minRealm: 6,
      text: "荒洞深处，一座上古道统传承出世——正魔两道高手齐聚，剑拔弩张，洞外已血流成河。传承碑上刻着：'道无正邪，人有取舍。'碑座底部还有一行被磨平的小字：'瓶碎之日，道统重开。'你忽然明白，他们争的根本不是道统，而是开启'瓶冢'的钥匙。",
      effect: {},
      choices: [
        { label: "助正道，镇压群魔",
          effect: { exp: 100000, stone: 15000, herb: 2, herbYear: [60, 100], mark: { kind: "shan", note: "助正道夺上古道统" } } },
        { label: "夺传承，不管正魔",
          effect: { exp: 180000, stone: 8000, life: -20, mark: { kind: "qian", note: "为夺道统卷入正魔之争" },
                    marks: [{ kind: "dao", note: "识破道统之争实为瓶冢钥匙之争" }] } },
        { label: "悄然退走",
          effect: { exp: 5000 } }
      ]
    },
    {
      id: "wuming_ht_02", type: "combat", minRealm: 6,
      text: "你于洞中调息，心魔忽自识海深处爬出——{demonForm}你握紧了剑，指节发白。",
      enemy: "心魔·亏欠之影", mult: 1.2, enemyType: "boss",
      effect: { exp: 120000, stone: 10000 }
    },
    {
      id: "wuming_ht_03", type: "choice", minRealm: 6,
      text: "天地间灵气忽生异变，劫云于九天之外隐隐汇聚，雷光在云层深处明灭——你的天劫，似要提前降临。洞外传来门中急讯：'师叔，山门大阵需合体修士主持三日，方可避过此劫！宗门上下，皆系于师叔一念！'你按住怀中——玄玉瓶烫得像块烙铁。它'成熟'了，上界感应到了气息。天劫，只是'收瓶'的前奏。",
      effect: {},
      choices: [
        { label: "回山主持大阵",
          effect: { exp: 80000, stone: 10000, life: -10, item: "guxiu", mark: { kind: "shan", note: "天劫前兆回山护阵" },
                    marks: [{ kind: "qian", note: "玄玉瓶成熟，上界收割者将至" }] } },
        { label: "闭死关硬抗",
          effect: { exp: 120000, life: -30, mark: { kind: "qian", note: "玄玉瓶成熟，上界收割者将至" } } }
      ]
    },

    {
      id: "dongfu_01", type: "combat",
      text: "洞府深处传来锁链拖地的声响，一具被铁链束缚的古尸缓缓抬起头颅，眼眶中燃起幽绿色的火焰。锁链上的符箓明灭不定，仿佛随时都会崩断。",
      enemy: "锁链古尸", mult: 1.1, enemyType: "elite",
      effect: { item: "guxiu", stone: 50, exp: 90 }
    },
    {
      id: "dongfu_02", type: "combat",
      text: "潮气弥漫的甬道尽头，一头穴居石魈自岩壁中剥离而出，灰白的岩壳下透出脉动的暗红。它没有眼睛，却能循着你心跳的震响，一步步逼近。",
      enemy: "穴居石魈", mult: 1.0,
      effect: { stone: 60, exp: 100, herb: 1, herbYear: [10, 30] }
    },
    {
      id: "dongfu_03", type: "fortune",
      text: "一堵坍塌的岩壁下散落着数十枚灵气未散的灵石，许是早年洞府主人埋下的备用之资，主人却再没回来取用。",
      effect: { stone: 120, exp: 30 }
    },
    {
      id: "dongfu_04", type: "fortune",
      text: "洞府深处一方石池犹存浅浅积水，池畔灵草盘根错节，茎叶已生得瘢痕纵横——少说也长了几十年无人惊扰。",
      effect: { herb: 2, herbYear: [15, 40] }
    },
    {
      id: "dongfu_05", type: "fortune",
      text: "洞府最深处横着一座漆黑石棺，棺盖早被掀开，棺中之物尽已腐朽，唯独角落一件不知名器物幽幽生光。你伸手触之，冰凉彻骨，似有一汪深潭藏于其中。",
      effect: { item: "moyuan", exp: 120 }
    },
    {
      id: "dongfu_06", type: "choice",
      text: "甬道尽头是一扇锈蚀的铁门，门楣上刻着几近模糊的禁字。门缝里渗出的气息森冷而不祥，却又有极淡的灵气缠在其上。",
      effect: {},
      choices: [
        { label: "推门而入，一探究竟", effect: { item: "guxiu", life: -10, exp: 150 } },
        { label: "以灵力强行破门", effect: { stone: 80, life: -4 } },
        { label: "顺原路退出", effect: {} }
      ]
    },
    {
      id: "dongfu_07", type: "choice",
      text: "石台上盘坐着一具尚有皮肉的枯骸，双手结印于膝，眉心却插着一根自刺而入的桃木剑——似是闭死关时走火入魔，自绝于此。",
      effect: {},
      choices: [
        { label: "取其遗物，快步退出", effect: { item: "guxiu", stone: 40 } },
        { label: "替他拔剑覆土，结个阴德", effect: { exp: 180, life: 2 } },
        { label: "原样不动，合十拜别", effect: { exp: 60 } }
      ]
    },
    {
      id: "dongfu_08", type: "choice",
      text: "甬道地面浮着一层薄尘，尘面却有一线极细的凹痕，似是新近被什么重物碾过。你举目四望，四壁符纹斑驳，隐隐透出杀气。",
      effect: {},
      choices: [
        { label: "以灵力护体，踏上石道", effect: { exp: 60, life: -6 } },
        { label: "绕行，攀壁而过", effect: { exp: 30 } },
        { label: "就此退去", effect: {} }
      ]
    },
    {
      id: "dongfu_09", type: "nothing",
      text: "你在洞中摸索月余，绕过数处塌方与积水，除却几堆辨不出年代的兽骨，再无别物。出洞时山风灌入衣袖，倒比洞中还要暖些。",
      effect: {}
    }
  ]

};
/* ============================ 洞府系统（2026-10-10 一期） ============================
 * 升级消耗：灵石（防通胀）+ 特定年份灵草（跨系统）+ 门派贡献 + 妖丹（定价锚）。
 * upCost 为 null 表示该级为顶级或无需升级；herbsMinYear 指消耗灵草的最低年份要求。 */
const CAVE_LEVELS = [
  null, // 0 占位
  { name:"茅屋", fields:2,  harvestMult:2, upCost:null },
  { name:"精舍", fields:4,  harvestMult:2, upCost:{stone:500} },
  { name:"洞天", fields:6,  harvestMult:2, upCost:{stone:2000, contrib:30, herbYear:3,  herbN:3} },
  { name:"福地", fields:8,  harvestMult:3, upCost:{stone:12000, contrib:100, herbYear:10, herbN:3} },  // ★ Lv3→4 造价拉高，质变来之不易
  { name:"仙府", fields:10, harvestMult:3, upCost:{stone:20000, contrib:150, herbYear:20, herbN:2, yaodan:1} },
];
/* 开辟洞府前置：筑基期 + 20 门派贡献 */
const CAVE_UNLOCK = { realmIdx:1, contrib:20 };

/* ============================ 洞府二期：聚灵阵 & 灵兽（2026-10-10） ============================
 * SPIRIT_ARRAY：聚灵阵 3 档。build=布阵费（一次性），upkeep=年费，mult=挂机修为加成（小数）。
 *   阵等级上限随洞府等级解锁：洞府 Lv2→阵Lv1，Lv3→阵Lv2，Lv4→阵Lv3。
 * BEAST_TIERS：灵兽等阶。passive 全数据驱动——战斗/挂机代码只读 Engine.beastPassive(level)，
 *   数值永不写死在逻辑里。feed=进阶喂食成本（绑定现有资源：灵草/妖丹）。 */
const SPIRIT_ARRAY = [
  null, // 0 占位
  { name:"初级聚灵阵", build:300,  upkeep:30,  mult:0.15 },
  { name:"中级聚灵阵", build:800,  upkeep:80,  mult:0.30 },
  { name:"高级聚灵阵", build:2000, upkeep:200, mult:0.50 },
];
const ARRAY_CORE_YEARS = 50;      // 妖丹阵眼：免维持费年数
const ARRAY_CORE_MULT = 1.5;      // 阵眼增效倍率
const ARRAY_BREAK_YEARS = 5;      // 休眠持续欠费超此年数 → 阵法崩坏（需妖丹修复）
/* ★ 妖丹坊市价（2026-11-02 下午·妖丹经济对账）：散修坊市"珍宝阁"双向交易。
 * 买 2500 灵石——高额但可及（洞府 Lv4→5 造价 2 万石，顺手可买；灵兽进阶早期买则肉疼，
 * 保底就该肉疼，主路径仍是打架/探索）；卖 300 灵石——除妖卫道期望 +90 石/次，
 * 不颠覆"清缴散修 > 除妖卫道 > 护送"的任务收益排序；买卖价差杜绝套利。 */
const YAODAN_MARKET = { buy: 2500, sell: 300 };

/* ============================ 洞府访客（2026-10-24 晚间，接上午日志 guests[] 空数组） ============
 * 设计：访客是「每天想点开洞府看一眼」的理由，不是第二个收菜点——
 * 到访间隔 8–20 游戏年、礼物小且随缘（樵夫 40% 送 3–10 年草、散修 25% 送 8–20 年草）、
 * 常常只留一句话；青丘故人只在 fox_bond 未了时出现、只叙旧不送礼（故事，不是产出）。
 * gift=null 表示从不送礼；lines 为到访留言（招待时随机取一条展示，礼物在到访时已预掷）。
 * familiarLines：熟络度第 3/6 次 tier-up 时各播一条（纯打招呼）；bondStory：达"老友"
 * （第 6 次）时每世播一次小传故事——事件≠收菜：一次性、零资源产出、不新增可重复触发器。 */
const CAVE_GUESTS = [
  { id:"woodcutter", name:"山间樵夫", gift:{chance:0.40, yearMin:3, yearMax:10},
    lines:["山下樵夫路过，见洞府有炊烟，讨碗水喝，临走在门前放了捆柴。",
           "樵夫挑着柴路过，笑着说这山头灵气好，砍柴都轻快些。",
           "樵夫在门前石上歇脚，说山雾里的那间茅屋，看着就让人心安。",
           "樵夫今日多带了一捆柴，说是谢你上回那碗水。柴码得整整齐齐，透着股实在劲。",
           "樵夫说山下开了家新茶馆，问你要不要下山喝一盏——你笑着摇头，他也不恼，摆摆手走了。",
           "樵夫路过时正撞见你练剑，站在那儿看了半天，临走说：神仙打架，俺这凡人看看也值了。"],
    /* ★ 2026-11-02 上午：熟络度 tier-up 专属台词（纯文案，不碰间隔/礼物/数值）。
     * 第 3 次招待达"相熟"取 familiarLines[0]，第 6 次达"老友"取 [1]，仅各播一次。 */
    familiarLines:["樵夫一进门就嚷嚷：老熟人了，不用倒水，俺自己来——说着还真自己舀了瓢水。",
           "樵夫拍拍你的肩：这么些年了，你这洞府俺闭着眼都找得着，比回自己家还顺脚。"],
    /* ★ 2026-11-02 晚间 v2.1 老友小事件：达"老友"（第 6 次招待）时每世播一次小传，
     * 零资源产出、不新增可重复触发器（事件≠收菜）。 */
    bondStory:"樵夫这次在你洞府门口坐了很久，临走时把那把砍了三十年的旧斧头留在了门边：\"俺六十有三了，砍不动几年，这条山道往后俺儿子走——他认路，你放心。\"他顿了顿，又补一句：\"修仙是好，可山下的人老得快，趁俺还认得你，多下来看看。\"你握着那把磨得发亮的斧柄，第一次觉得，山外的日子走得比闭关快多了。" },
  { id:"wanderer", name:"云游散修", gift:{chance:0.25, yearMin:8, yearMax:20},
    lines:["一位云游散修夜宿山门外，清晨留下一句：道友这洞府选得好，飘然而去。",
           "散修在门前石上坐了一夜，走时说山风里有丹香，道友手艺不赖。",
           "散修讨了杯山泉，讲了半夜南边的见闻，天亮便御风走了。",
           "散修说起北边有座剑冢，埋的都是断剑，夜里有剑鸣——说得你心头一动。",
           "散修临走前掐指一算，说你这洞府风水养人，住久了连心魔都得绕道走。",
           "散修讲他年轻时也想找个山头养老，结果一晃三百年，山头换了七个，养老的事还没影。"],
    /* ★ 2026-11-02 上午：熟络度 tier-up 专属台词（纯文案，不碰间隔/礼物/数值）。 */
    familiarLines:["散修哈哈一笑：又叨扰了！你这儿的山泉，喝过一回就忘不掉。",
           "散修摆摆手：跟你还客气啥——往那儿一坐，跟回自家洞府似的。"],
    /* ★ 2026-11-02 晚间 v2.1 老友小事件：达"老友"时每世播一次小传，零资源产出（事件≠收菜）。 */
    bondStory:"散修这回来，肩上没背那只旧葫芦了。他说：\"三百年，换了七个山头，游够了。\"他指着你洞府山脚下那片空地：\"老夫想在这儿搭间茅屋，跟道友做个邻居——你闭关出来，山泉还给你留着。\"你忽然明白，他找了三百年的那个\"停下来的地方\"，原来就是你随手开辟的这座山头。" },
  { id:"foxfriend", name:"青丘故人", foxOnly:true, gift:null,
    lines:["山雾里一只白狐远远望着洞府，见了你，轻轻点了三下头，转身没入林间——像是来确认你好不好。",
           "青丘的风捎来一句话：那年山里的缘分，还记着呢。",
           "白狐在洞府外徘徊了一夜，什么也没拿，只留下一阵松香。",
           "月夜里白狐蹲在洞府外的青石上，远远望着你窗里的灯火，一动不动，像在替你守夜。",
           "青丘的风捎来半片花瓣，落在你门前——那花只开在青丘，你认得。",
           "白狐叼来一枚野果放在石阶上，见你捡起，才安心地钻回林子。"],
    farewellLines:["山雾里那只白狐又来了。这回它走得很近，在你脚边停了停——像是来道别的。",
           "青丘的风捎来最后一句话：前尘已了，山水有相逢。",
           "白狐在洞府外站了很久，月光下点了三下头——这一别，是真的别过了。",
           "白狐把头轻轻抵在你手背上，停了很久——像是把没说完的话，都放在这一抵里了。",
           "它最后一次绕着洞府走了一圈，记住每一块石头，然后头也不回地走进雾里。"],
    /* ★ 2026-11-02 上午：熟络度 tier-up 专属台词（青丘故人虽是故事客人，缘分未了时也会计熟络）。 */
    familiarLines:["白狐见你出来，耳朵动了动，熟门熟路地蹲在老位置——这地方，它比你还熟。",
           "它远远看见你就小跑过来，尾巴摇得像朵花——青丘的规矩在它这儿，早就不作数了。"],
    /* ★ 2026-11-02 晚间 v2.1 老友小事件：达"老友"时每世播一次小传，零资源产出（事件≠收菜）。
     * 注：小传是缘分加深，不是告别收束；告别（farewell）仍是独立的一次性事件。 */
    bondStory:"白狐这次走得很近，把一枚旧铃铛放在你手心——青丘的样式，边上磕掉了一块漆。你认得，这是当年你替它挡下猎人那天，它脖子上系着的那枚。它轻轻点了三下头：这枚响儿给你留着，往后它一响，就是青丘有人在惦记你。山风再大，别忘了回头看看。" },
];
const GUEST_GAP_MIN = 8;          // 两次访客间隔下限（游戏年）
const GUEST_GAP_MAX = 20;         // 两次访客间隔上限（游戏年）
const GUEST_HISTORY_MAX = 30;     // 访客来访记录上限（P.cave.guests[]）
const BEAST_TIERS = [
  null, // 0 占位
  { name:"幼崽", passive:{ arrayMult:1.10 }, feed:{ herbs:20 } },
  { name:"灵兽", passive:{ arrayMult:1.10, healPerRound:3 }, feed:{ yaodan:1 } },
  { name:"妖兽", passive:{ arrayMult:1.15, healPerRound:6, idleMult:1.05 }, feed:null },
];

/* ============================ 因果回响（2026-10-10，一期） ============================
 * ECHO_BASE_RATE：化神期历练回响基础权重（10% 起步，实机调参）；
 * ECHO_COOLDOWN：回响后冷却的历练次数（写死在 echoMark 里，防因果密集）。 */
const ECHO_BASE_RATE = 0.10;
const ECHO_COOLDOWN = 5;
