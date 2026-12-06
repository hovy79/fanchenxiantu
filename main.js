/* ============================ 数据与配置 ============================ */
/* 所有数值常量已抽离到同级目录的 data.js（以 <script src="data.js"> 在本脚本之前引入）：
   境界 REALMS/YEAR_EXP/LIFE_MAX/BREAK_PILL/COMBAT · 灵根 ROOTS/ROOT_TIER_CONFIG/ROLL_* ·
   丹药 RECIPES · 装备 ARTIFACT_CONFIG · 番外 TABS/REBIRTH_TITLES/DAILY_QUESTS。
   本文件只保留渲染、事件绑定与游戏逻辑。 */






/* ============================ 游戏状态 ============================ */
let P = null;

/* ============================ 音效（2026-11-01） ============================
 * 统一经 audio.js 的 AudioSys；无 AudioContext 环境静默降级，调用永不抛异常。
 * 偏好存 localStorage（"fc_sound"），不进 P、不升 SAVE_VERSION。 */
function sfx(n){ try{ if(typeof window !== "undefined" && window.AudioSys) window.AudioSys.play(n); }catch(e){} }
function bgmMode(m){ try{ if(typeof window !== "undefined" && window.AudioSys) window.AudioSys.bgm(m); }catch(e){} }
function toggleSound(){ try{ if(typeof window !== "undefined" && window.AudioSys){ window.AudioSys.toggle(); syncSndBtn(); } }catch(e){} }
function syncSndBtn(){
  try{
    var b = document.getElementById("sndBtn"); if(!b) return;
    var on = window.AudioSys ? window.AudioSys.isOn() : true;
    b.textContent = on ? "♪" : "🔇";
    b.classList.toggle("off", !on);
  }catch(e){}
}
/* ============================ 转生（轮回）系统 ============================
 * 飞升或坐化后，可将今世感悟凝为「轮回印记」，重开一世时继承部分遗产：
 *   - 轮回次数 rebirths：每世 +1（跨存档持久保存）
 *   - 修炼速度加成：每世 +12%，上限 +120%（10 世）
 *   - 玄玉瓶起始重数：min(1+rebirths, 5)，瓶子一开始就更精进
 *   - 初始灵石：60 + rebirths×120，开局更从容
 *   - 名望（成就点数）：按本世终结时境界累加（非历史最高），用于解锁纪念称号
 * 独立存档键 xiuxian_rebirth，重开一世不清除，形成长线循环目标。
 * ============================================================ */
const REBIRTH_KEY = "xiuxian_rebirth";
function rebirthNewData(){
  return { rebirths:0, fame:0, bestRealm:0, ascendedN:0, diedN:0, titles:[], totalYears:0,
    // ★ 道途履历·终身账本（2026-10-30 晚间）：转生时由 accumulateCareerStats() 并入今世计数，
    //   生涯回顾按"历代累计+今世"展示。totalYears 为历史遗留字段（endGame 曾写、从未被读），保留键防老档。
    lifeTrainYears:0, lifeCombat:0, lifeAlchemy:0, lifeHerbs:0, lifeBreakthrough:0,
    lifePlanted:0, lifeEchoed:0,
    carryCausality:[],   // 跨世因果携带（Phase 2）：doRebirth 快照 pending 标记（≤5），新世恢复后消费
    exploreOnce:[],      // 高阶事件一次性（跨世不重置）：doRebirth 接力，newGame 恢复
    chainedCausality:[] }; // 了断因果"带走"的标记：快照给下一世，新世恢复为 pending
}
function rebirthLoad(){
  try{ const s=localStorage.getItem(REBIRTH_KEY); if(!s) return rebirthNewData();
    const d=JSON.parse(s); return Object.assign(rebirthNewData(), d||{});
  }catch(e){ return rebirthNewData(); }
}
function rebirthSave(d){
  try{ localStorage.setItem(REBIRTH_KEY, JSON.stringify(d)); }catch(e){}
}
/* saveRebirth：save() 存今世，saveRebirth() 存轮回遗产。2026-10-24 补：此前 4 处调用均因
 * 未定义而被 try/catch 静默吞掉，快照只在内存里，关游戏再开会丢（靠 doRebirth 兜底才没出事）。 */
function saveRebirth(){ rebirthSave(REBIRTH); }
let REBIRTH = rebirthLoad();
/* —— 轮回遗产公式已迁移至 engine.js；此处保留同名薄封装 —— */
function rebirthSpeedBonus(){ return Engine.rebirthSpeedBonus(REBIRTH.rebirths); }
function rebirthStartStone(){ return Engine.rebirthStartStone(REBIRTH.rebirths); }
function rebirthStartBottle(){ return Engine.rebirthStartBottle(REBIRTH.rebirths); }
/* 称号按名望门槛解锁（升级曲线：坐化数次 + 飞升若干次） */

function rebirthTitleName(){ let t="初入修途"; REBIRTH_TITLES.forEach(x=>{ if(REBIRTH.fame>=x.need) t=x.name; }); return t; }

function newGame(rootKey, name){
  P = {
    name: name || "无名",
    root: rootKey,
    year: 1, age: 18, life: 70, lifeMax: 70,
    realmIdx: 0, stage: 1,          // 炼气:stage=层(1..9); 其余:stage=0..3 索引
    exp: 0,
    stone: rebirthStartStone(),      // 轮回遗产：初始灵石
    herbs: [],                       // {year}
    pills: {},                       // 名称->数量
    talismans: {},                   // 战斗消耗品（破甲符/防护阵）：名称->数量
    items: {},                       // 通用物品容器（妖丹等）：名称->数量（2026-10-10 洞府一期）
    cave: null,                      // 洞府系统（2026-10-10 一期）：null=未开辟；开辟后 {level, fields, guests, beast, array}
    knownRecipes: ["聚气丹","培元丹"], // 已掌握丹方（初始只通这两味基础丹方；其余需坊市购买/门派兑换/历练拾得）
    fragments: {},                   // 丹方残卷：以丹药名为键记录已拾张数（太乙碧莹丹/大乘丹/渡仙丹）
    skills: ["御剑术","烈火掌","龟息功"], // 已习得战斗技能（回合制战斗的动作来源，全部作为独立技能卡列出；技能数据见 data.js 的 SKILLS）
    mp: 40, mpMax: 40,               // 灵力值 / 上限（战斗资源；每场战斗回满，上限随境界提升）
    bottle: {level: rebirthStartBottle(), unsealed:true},  // 轮回遗产：起始瓶重
    lastBottle: -999,                // 上次催熟的年份（月夜冷却计时起点）
    bagSeen: 0,                      // 行囊上次被查看时的灵草数（红点用）
    art: {atk:ARTIFACT_BASE.atk, def:ARTIFACT_BASE.def, sense:ARTIFACT_BASE.sense, name:ARTIFACT_BASE.name},
    sect: "云澜宗", contrib: 0,
    flags: {},                       // 主线事件触发标记
    injured: 0,                      // 受伤回合（修炼减半）
    alive: true, ascended:false, ended:false,
    // —— 转生系统 ——
    rebirths: REBIRTH.rebirths,      // 本世为第几轮回（记录用）
    // —— 道心双轴（分支剧情累积，影响结局倾向）——
    // heart: 道心（仁/守护/求真）  gain: 功利（务实/争利/求生）
    // 每次分支选择在其中一轴 +1；差值决定结局长文与倾向标签。
    heart: 0, gain: 0,
    // —— 福利系统（全免费，无任何充值入口）——
    lastSign: "",                    // 上次签到日期 YYYY-MM-DD
    signDays: 0,                     // 累计签到天数
    blessing: 0,                     // 富哥体验剩余年数（修炼增益）
    // —— 道途履历（2026-10-10）：纯统计，不影响任何数值逻辑 ——
    stats: { totalTrainYears:0, totalCombat:0, totalAlchemy:0, totalHerbs:0, totalBreakthrough:0, totalCausality:0 },
  };
  P.pills["聚气丹"]=1;
  restoreCausality();   // ★ 跨世因果：新世开局读回前世未了之因（消费制）
  if(REBIRTH.exploreOnce&&REBIRTH.exploreOnce.length) P.flags._exploreOnce=REBIRTH.exploreOnce.slice();   // ★ 高阶一次性跨世恢复
  // ★ 天道有损：前世带走因果，新世初始寿元扣减（每段 5%，最多 20%）——须在 restore 消费前读取
  const _chainedN=(REBIRTH.chainedCausality||[]).length;
  if(_chainedN>0){
    const _cut=Math.min(0.20, _chainedN*0.05);
    P.lifeMax=Math.max(1, Math.floor(P.lifeMax*(1-_cut)));
    P.life=P.lifeMax;
  }
  restoreChainedCausality();   // ★ 了断因果"带走"的标记：新世恢复为 pending（前世未了）
  // ★ 强制新手引导：遮罩式四步（修行→吐纳→角色→行囊→丹房→服丹），完成后解锁初入云澜
  setTimeout(function(){ guideStart(); }, 500);
  if(_chainedN>0) log("【天道有损】前世带走了 "+_chainedN+" 段因果，天道记下了这笔账。今生寿元上限 -"+Math.round(Math.min(0.20,_chainedN*0.05)*100)+"%。","bad");
  // ★ 重伤飞升：上一世业雷重创，道体未愈，新世寿元 -10%
  if(REBIRTH._woundedAscend){ P.lifeMax=Math.max(1,Math.floor(P.lifeMax*0.9)); P.life=P.lifeMax; log("【道体重创】上一世你重伤飞升，道体至今未愈。今生寿元上限 -10%。","bad"); REBIRTH._woundedAscend=0; try{ saveRebirth(); }catch(e){} }
  // 轮回遗产提示
  if(REBIRTH.rebirths>0){
    setTimeout(function(){
      log("<span class='gold'>【轮回第 "+REBIRTH.rebirths+" 世】</span>前世感悟犹存：修炼速度 <b>+"+Math.round(rebirthSpeedBonus()*100)+"%</b>、"+
        "玄玉瓶起于第 <b>"+rebirthStartBottle()+"</b> 重、灵石 <b>"+rebirthStartStone()+"</b>。今生当更进一步。","event");
    }, 80);
  }
}

/** 灵草获得（含道途履历计数）：统一入口，不改任何产出逻辑 */
function _pushHerb(y){
  Array.prototype.push.call(P.herbs, {year:y});   // ★ 直接 push，避免递归
  if(P.stats) P.stats.totalHerbs=(P.stats.totalHerbs||0)+1;
}
/* ============================ 工具 ============================ */
/* ---------- 复用 UI 片段：统一维护，避免散落重复 ---------- */
const MODAL_X = "<span class='close' onclick='closeModal()'>×</span>";
const MODAL_BACK = "<div class='row'><button class='btn' onclick='closeModal()'>返回</button></div>";
const MODAL_EXIT = "<div class='row'><button class='btn' onclick='closeModal()'>退出</button></div>";

const $ = s=>document.querySelector(s);
/* rint / formatNumber 已迁移至 engine.js（Engine.rint / Engine.formatNumber） */
/* formatNumber 已迁移至 engine.js（Engine.formatNumber） */
/* —— 法宝生成已迁移至 engine.js；此处保留同名薄封装（供剧情 eff 等直接调用） —— */
function forgeArt(key){ return Engine.forgeArt(key, P.art); }
/* —— 境界/修为/突破判定已迁移至 engine.js；此处保留同名薄封装 —— */
function realmName(){ return Engine.realmName(P.realmIdx, P.stage); }
function expNeed(){ return Engine.expNeed(P.realmIdx, P.stage); }
function isPeak(){ return Engine.isPeak(P.realmIdx, P.stage, P.exp); }
/** 道基受损中？（突破失败留下的 Debuff：5 年内修炼减半、禁止再次叩关）*/
function breakDamaged(){ return Engine.isBreakDamaged(P.flags); }
/** 心境枯竭中？（闭死关后遗症：10 年内修炼减半；不可丹药化解）*/
function mindDrained(){ return Engine.isMindDrained(P.flags); }
/** 破境新生中？（闭死关成功奖励：5 年内修炼 +50%）*/
function reborn(){ return Engine.isReborn(P.flags); }
function canBreak(){ return Engine.canBreak(P); }

/* 手札关键词高亮：白名单词着色（玄玉瓶·机缘·轮回紫 / 道心·突破·飞升·圆满金 / 功利棕 /
   灵石黄 / 修为青 / 灵草·丹药绿 / 重伤红）。词表全为中文，不会误伤标签属性。 */
const LOG_HL_WORDS = [
  ["玄玉瓶","hl-purple"],["机缘","hl-purple"],["轮回","hl-purple"],
  ["道心","hl-gold"],["功利","hl-brown"],["突破","hl-gold"],["飞升","hl-gold"],["圆满","hl-gold"],
  ["灵石","hl-yellow"],["修为","hl-cyan"],
  ["灵草","hl-green"],["丹药","hl-green"],
  ["重伤","hl-red"]
];
function hlWords(s){
  s=String(s==null?"":s);
  LOG_HL_WORDS.forEach(function(w){
    s=s.replace(new RegExp(w[0],"g"), "<span class='"+w[1]+"'>"+w[0]+"</span>");
  });
  return s;
}

/* 手札（#logBody）DOM 上限：超过 200 条即裁掉最旧的 50 条，防止长时间游玩后节点堆积卡顿。
 * 取值说明：200 条约等于满屏可视区的好几倍，玩家几乎不会翻到更早；一次性删 50 条（而非逐条删）
 * 可把「裁剪」频率压到每 50 条才一次，避免每次写日志都做 DOM 操作。 */
const LOG_MAX_ENTRIES = 200;
const LOG_TRIM_BATCH = 50;

function log(text,type){
  let body=null;   // ★ 2026-10-20 修复：body 须声明在 try 外——旧版 const 关在 try 块内，裁剪块引用抛错被静默吞掉，200 条上限从未生效
  // ★ 防御：单条日志渲染失败绝不卡死 UI
  try{
  // 挂机日志合并状态：任何非「（自动挂机）」日志写入（吐纳/炼丹/事件等）都会打断合并，下次挂机日志重新开条。纯 UI 状态，不改日志内容。
  try{ if(idleLogEl && text.indexOf("（自动挂机）")!==0) idleLogEl=null; }catch(e){}
  body=$("#logBody");
  if(!body) return;   // ★ 防御：#logBody 不存在时直接返回
  const d=document.createElement("div");
  d.className="entry "+(type||"");
  const yr = P? ("第"+P.year+"年 · "+realmName()) : "";
  let safeText="";
  try{ safeText=hlWords(text); }catch(e2){ safeText=String(text==null?"":text).replace(/</g,"&lt;"); }
  d.innerHTML = (type==="title"? "":"<div class='t'>"+yr+"</div>") + "<div>"+safeText+"</div>";
  body.appendChild(d);
  }catch(e){ /* 单条日志失败，静默跳过，绝不影响主流程 */ return; }
  // 手札上限保护：条目超过 LOG_MAX_ENTRIES(200) 时，一次性裁掉最旧的 LOG_TRIM_BATCH(50) 条，
  // 保持 #logBody 的 DOM 节点数在安全范围内（长时间游玩/挂机不会无限堆积导致卡顿）。
  // 只删最旧的，最新一条（含「（自动挂机）」可合并条）永远保留；若被裁掉的正好是合并目标则解除引用，由 idleJournalLog 兜底重开新条。
  try{
    const sc=body.childElementCount||0;
    if(sc>LOG_MAX_ENTRIES){
      for(let i=0;i<LOG_TRIM_BATCH;i++){
        const old=body.firstElementChild;
        if(!old) break;
        if(old===idleLogEl) idleLogEl=null;
        body.removeChild(old);
      }
    }
  }catch(e){}
  try{ const box=$("#log"); if(box) box.scrollTop=box.scrollHeight; }catch(e){}
  // 未读红点（纯 UI 状态，不改日志内容）：抽屉未打开时写入新日志 → 点亮手札按钮红点；点开即消（见 toggleLog）
  try{
    const dr=$("#logDrawer");
    if(dr && !dr.classList.contains("show")){
      const fab=$("#logFab");
      if(fab) fab.classList.add("has-unread");
    }
  }catch(e){}
}

/* ============================ 时间推进 ============================ */
/** 岁月流逝：年份/年龄照常推进，**并逐年消耗寿元**（推进 n 年即 P.life -= n）。
 *  寿元规则（2026-10-09 改）：一切"耗时"的行为都折损寿元——吐纳、闭关、历练、门派任务、炼丹……
 *  寿元归零 → 当场坐化（endGame("life")），返回 false 供调用方提前中止后续流程。
 *  另：突破失败（额外 -10~25，且道基受损）、走火入魔类机缘、历练凶险等仍会在此之上额外折损寿元。
 *  注意：LIFE_MAX 只是各境界的寿元上限；**突破成功时的 P.life=P.lifeMax 是唯一的翻盘续命途径**。 */
/* —— 时间推进核心已迁移至 engine.js；此处保留同名封装（寿元耗尽时进结局） —— */
function passYears(n){
  // ★ 2026-10-31 上午：灵田成熟提醒 —— 推进前记下各田块成熟态，存活推进后对"新成熟"的逐块提醒一次。
  //   之前种下 10 年草、闭关 20 年，田熟了全靠玩家自己点开洞府发现，等于白种一半。
  const caveHasFields=!!(P && P.cave && Array.isArray(P.cave.fields));
  const matureBefore=caveHasFields ? P.cave.fields.map(function(f){ return f ? Engine.caveFieldMature(f, P.year) : true; }) : [];
  const alive=Engine.passYears(P, n);
  if(P.stats) P.stats.totalTrainYears=(P.stats.totalTrainYears||0)+(n|0);   // ★ 道途履历
  if(!alive){ endGame("life"); return false; }
  if(caveHasFields){
    P.cave.fields.forEach(function(f, fi){
      if(f && !matureBefore[fi] && Engine.caveFieldMature(f, P.year)){
        log("【灵田成熟】洞府灵田中的 <b>"+f.seedYear+" 年灵草</b>已成熟，记得回洞府收获。","good");
      }
    });
  }
  // ★ 洞府二期：聚灵阵年费逐年结算（唯一调用点；Engine.passYears 零改动）
  n=n|0;
  for(let i=0;i<n;i++){ if(!P || !P.alive) break; applyArrayUpkeep(); }
  return true;
}

/* ============================ 修炼 ============================ */
/* —— 升级判定核心已迁移至 engine.js；此处保留同名封装（写手札 + 挂机解锁 + 剧情节点） —— */
/** 升级检查：修为满则自动进阶；末尾检查挂机解锁条件 */
function checkLevelUp(){
  const r=Engine.applyLevelUps(P);
  r.events.forEach(function(e){ log(e.text, e.cls); });
  idleTryUnlock();
  // 升层/升境后，尝试弹出本境界的分支节点（炼气每层、筑基~化神每境界各一次）
  if(r.leveled) setTimeout(function(){ storyNodeMaybe(); }, 90);
  return r.leveled;
}
function gainExp(years){
  // 年修为公式见 Engine.calcExpGain（engine.js，唯一算法）
  const got=Engine.calcExpGain({
    realmIdx:P.realmIdx, rootKey:P.root,
    injured:P.injured>0, breakDamaged:breakDamaged(), mindDrained:mindDrained(), reborn:reborn(), blessing:P.blessing>0,
    rebirthBonus:rebirthSpeedBonus(), years:years,
  });
  P.exp+=got;
  P.flags._didTrain=1;   // ★ 道途四课·吐纳课触发标记
  let msg="你于洞府中吐纳 "+years+" 载，吸纳灵气，修为增长 <b class='mp'>+"+Engine.formatNumber(got)+"</b>。";
  if(P.blessing>0) msg="<span class='gold'>【富哥体验】</span>灵气如江河倒灌，吐纳 "+years+" 载，修为暴涨 <b class='mp'>+"+Engine.formatNumber(got)+"</b>！";
  // 升级检查（抽成公共函数，挂机收益同样走此判定）
  const leveled=checkLevelUp();
  if(!leveled && isPeak()) msg+=" 当前境界已臻圆满，可尝试<b>突破</b>下一大境界。";
  log(msg,"event");
  return got;   // 供飘字（quickTrain/doTrain 等）取本次增量
}

/* ============================ 玄玉瓶催熟 ============================
 * 月夜冷却：两次催熟至少间隔 BOTTLE_CD 年（吐纳/闭关/历练推进岁月），
 * 杜绝"疯狂乱点"；冷却中可花灵石强行引动月华（给灵石一个消耗口）。
 * 随机产出：70% 普通 / 25% 灵液异变（+1 株）/ 5% 异香暴击（高年份 + 道心+1）。
 * ============================================================ */
const BOTTLE_CD = Engine.TUNE.BOTTLE_CD;            // 月夜冷却（年）：以修行推进岁月来"等月圆"
const BOTTLE_RUSH_COST = Engine.TUNE.BOTTLE_RUSH_COST;    // 冷却中"以灵石引月华"的费用
function bottleCdLeft(){ return Math.max(0, BOTTLE_CD - (P.year - (P.lastBottle==null? -999 : P.lastBottle))); }
/** 行囊有未查看的新灵草（角色 Tab / 行囊按钮红点用） */
function newHerbs(){ return !!(P && P.herbs.length > (P.bagSeen||0)); }

/* 玉磬双音（WebAudio 合成，无需音频文件；失败静默） */
function bottleChime(){
  try{
    const AC = window.AudioContext || window.webkitAudioContext;
    if(!AC) return;
    if(!bottleChime._ac) bottleChime._ac = new AC();
    const ac=bottleChime._ac, t=ac.currentTime;
    [[880,0],[1318.5,0.13]].forEach(function(f){
      const o=ac.createOscillator(), g=ac.createGain();
      o.type="sine"; o.frequency.value=f[0];
      g.gain.setValueAtTime(0.0001, t+f[1]);
      g.gain.exponentialRampToValueAtTime(0.16, t+f[1]+0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t+f[1]+0.55);
      o.connect(g); g.connect(ac.destination);
      o.start(t+f[1]); o.stop(t+f[1]+0.6);
    });
  }catch(e){}
}

/* 玉瓶 SVG（仪式弹窗用：青玉瓶身 + 瓶中灵液 + 高光） */
const BOTTLE_SVG =
  "<svg class='bjade' viewBox='0 0 64 96' aria-hidden='true'>"+
    "<rect x='25' y='8' width='14' height='18' rx='4' fill='#16262e' stroke='#7fc7c6' stroke-width='2'/>"+
    "<rect x='22' y='4' width='20' height='7' rx='3' fill='#1e323c' stroke='#7fc7c6' stroke-width='1.5'/>"+
    "<ellipse cx='32' cy='58' rx='19' ry='32' fill='#16262e' stroke='#7fc7c6' stroke-width='2'/>"+
    "<ellipse cx='32' cy='66' rx='12' ry='19' fill='rgba(127,199,198,.30)'/>"+
    "<circle cx='25' cy='40' r='2' fill='rgba(207,238,240,.8)'/>"+
    "<circle cx='39' cy='48' r='1.4' fill='rgba(207,238,240,.6)'/>"+
  "</svg>";

/* 月夜催熟仪式弹窗：明月 + 玉瓶 + 诗句（文字游戏的沉浸感，替代"干瘪的 +1"） */
function bottleRitual(got, crit, surge){
  const yrs=got.map(y=>y+"年").join("、");
  const verse = crit ? "异香透瓶出，月下有灵知。"
              : surge ? "灵液沸如潮，一夜抽新芽。"
              : "盘膝引月华，瓶中星河转。";
  const head = crit ? "❖ 异香暴击 · 道心 +1" : surge ? "✦ 灵液异变 · 灵气大盛" : "月夜催熟";
  showModal(MODAL_X+
    "<div class='moon-scene'>"+
      "<div class='moon'></div>"+ BOTTLE_SVG +
      "<h2 style='margin:4px 0 0'>"+head+"</h2>"+
      "<p class='verse'>"+verse+"</p>"+
      "<p style='font-size:14.5px'>你盘膝而坐，引动月华入瓶。瓶中灵液流转，催生出 <b>"+got.length+"</b> 株灵草：<b class='mp'>"+yrs+"</b>。</p>"+
      (crit? "<p style='font-size:13.5px;color:var(--gold2)'>瓶灵亲昵地绕你一周——月下守瓶多年，情义通灵，<b>道心 +1</b>。</p>":"")+
      "<div class='row'><button class='btn hot' onclick='closeModal();bagMenu()'>收入行囊</button>"+
      "<button class='btn' onclick='closeModal()'>继续修行</button></div>"+
    "</div>");
}

function useBottle(force){
  // ★ 2026-11-09 上午：死后不催熟、不产草、不记手札、不计日常
  if(!P || P.ended || !P.alive) return;
  const _gAct=guideActive()?GUIDE_STEPS[_guideIdx].act:null;
  if(!P.bottle.unsealed){ log("玄玉瓶封印未解，今夜难有动静。","bad"); return; }
  // —— 月夜冷却：未到月夜则提示，可花灵石强行引动（force=true 走付费分支）——
  const cd=bottleCdLeft();
  if(cd>0 && !force){
    floatText("月华未盈 · 还需 "+cd+" 载","bad");
    const rushBtn = P.stone>=BOTTLE_RUSH_COST
      ? "<button class='btn' onclick='closeModal();useBottle(true)'>以 "+BOTTLE_RUSH_COST+" 灵石强行引动月华</button>"
      : "";
    showModal(MODAL_X+"<h2>月华未盈</h2>"+
      "<p class='tag'>月轮未满，瓶中灵机尚在蕴养。<b>再修行 "+cd+" 载</b>，月夜方至。</p>"+
      "<p style='font-size:13px;color:var(--dim)'>吐纳、闭关、历练皆可推进岁月。</p>"+
      "<div class='row'>"+rushBtn+"<button class='btn' onclick='closeModal()'>再等等</button></div>");
    return;
  }
  if(force && cd>0){
    if(P.stone<BOTTLE_RUSH_COST){ toast("灵石不足（需 "+BOTTLE_RUSH_COST+"）"); return; }
    P.stone-=BOTTLE_RUSH_COST;
    log("你以 <b class='mp'>"+BOTTLE_RUSH_COST+"</b> 灵石布下引月阵，强催月华入瓶。","event");
  }
  P.lastBottle=P.year;
  // —— 随机产出三档：70% 普通 / 25% 灵液异变 / 5% 异香暴击（见 Engine.rollBottleYield，engine.js） ——
  // 每次催熟的株数随瓶子精进而增加（后期丹药需求量大）；年份需覆盖当前境界丹药门槛，
  // 否则玩家会卡在"炼不出突破丹"的死局里。公式：level×3 ~ level×9
  const yld=Engine.rollBottleYield(P.bottle.level);
  const surge=yld.surge, crit=yld.crit;
  const got=yld.years;
  // ★ 废灵根专属：催熟时多生一株（取最高年份）
  if(P.root==="fei"&&got.length){
    const bonusYear=Math.max.apply(null, got);
    got.push(bonusYear);
    log("天生废灵根，宝瓶降奇缘——瓶中灵液格外眷顾你，多催生出一株 <b>"+bonusYear+" 年灵草</b>。","good");
  }
  got.forEach(y=>_pushHerb(y));
  P.flags._didHerb=1;   // ★ 道途四课·识草课触发标记
  const yrs=got.join("年、")+"年";
  const head = crit ? "玉瓶忽然散发出一缕异香——瓶中灵液沸腾如潮！"
             : surge ? "瓶中灵液异变，灵气大盛！"
             : "月华如练，玄玉瓶幽光流转。";
  log(head+"瓶中灵液浸润灵田，催生出 <b>"+got.length+"</b> 株灵草（年份："+yrs+"）。此乃你逆天改命之根本。"+
      "<a class='lnk' onclick=\"closeModal();bagMenu()\">→ 查看行囊</a>", crit?"title":"good");
  if(crit){ P.heart=(P.heart||0)+1; }
  bottleRitual(got, crit, surge);
  bottleChime();
  floatText("灵草 +"+got.length, "good");
  passYears(0); // 不耗年，但催熟多在月夜
  questCount('bottle');
  render();
  // ★ 2026-11-07 下午：引导识草步——瓶子照料完才推进（冷却中弹"月华未盈"早退时不推进，见上）
  if(_gAct==="bottle") guideAdvance();
}

/* ============================ 炼丹 ============================ */
/* ---------- 丹方掌握（P.knownRecipes）+ 获取途径 ----------
 * 丹方知识来自 data.js 的 DANFANG（tier/source/cost，与 RECIPES 一一对应）：
 *   source=initial 初始拥有 / market 坊市购买 / sect 门派贡献兑换 / explore 历练掉落 / fragment 残卷合成。
 * 未掌握的丹方在丹房灰显并标注途径，且拒绝炼制。 */
const RECIPE_BASICS = ["聚气丹","培元丹"];          // 开局即掌握的丹方（与 newGame / migrateSave 保持一致）
/* —— 丹方习得已迁移至 engine.js；此处保留同名薄封装（落盘由 UI 层负责） —— */
function knowsRecipe(k){ return Engine.knowsRecipe(P, k); }
/** 习得一味丹方：写内存 + 立即落盘；已掌握或丹方不存在则返回 false */
function learnRecipe(k){
  // ★ 2026-11-09 上午：死后不习得丹方、不落盘
  if(!P || P.ended || !P.alive) return false;
  const ok=Engine.learnRecipe(P, k);
  if(ok){ try{ save(); }catch(e){} }
  return ok;
}
/** 依 DANFANG.source 生成「如何获得该丹方」文案（锁定态展示与拒不炼制提示共用） */
function recipeSourceText(k){
  const d=DANFANG[k];
  if(!d) return "获取途径不明。";
  if(d.source==="initial")  return "初始丹方（开局即已掌握）。";
  if(d.source==="market")   return "需在坊市·丹方阁购买丹方（"+d.cost+" 灵石）。";
  if(d.source==="sect")     return "需门派贡献 "+d.cost+" 点兑换。";
  if(d.source==="explore")  return "需外出历练机缘拾得（上古秘境 / 无名洞府）。";
  if(d.source==="fragment") return "需集齐 "+d.cost+" 枚残卷方可合成。";
  return "获取途径不明。";
}
/** 按获取途径取丹方名（保持 DANFANG 声明顺序），供丹方阁 / 门派兑换 / 历练掉落共用 */
function recipesBySource(src){ return Object.keys(DANFANG).filter(function(k){ return DANFANG[k].source===src; }); }

/* ---------- 丹方残卷（收集残卷 → 合成丹方） ----------
 * P.fragments 以「丹药名」为键记录残卷张数（与 DANFANG 的键保持一致）。
 * 残卷来源的丹方由 DANFANG.source==="fragment" 定义（太乙碧莹丹/大乘丹/渡仙丹）；
 * 残卷来自「上古秘境」（全档）与「无名洞府」（仅 tier≤4 的低阶）历练掉落。
 * 集齐 DANFANG.cost 张后，可在丹房「残卷合成」弹窗中合成对应丹方。 */
/** 所有残卷来源丹方（按 tier 升序），是残卷掉落/合成的唯一池子 */
function fragmentRecipes(){
  return Object.keys(DANFANG).filter(function(k){ return DANFANG[k] && DANFANG[k].source==="fragment"; })
    .sort(function(a,b){ return (DANFANG[a].tier||0)-(DANFANG[b].tier||0); });
}
const FRAGMENT_DROP_RATE = 0.05;        // 历练掉落残卷的概率（5% / 次）
const FRAGMENT_PITY_DC_TRIPS = 30;      // 大乘丹残卷保底：上古秘境连续 30 趟未得，第 30 趟必出（2026-11-17 玩家反馈后加）
/** 合成某丹方所需残卷张数：取 DANFANG 的 cost（fragment 来源），缺失时兜底 5 */
function fragmentNeed(name){ const d=DANFANG[name]; return (d && d.cost>0) ? d.cost : 5; }
function fragmentLabel(name){ return name+"残卷"; }
function fragmentCount(name){ return (P && P.fragments && P.fragments[name]) || 0; }

function alchemyMenu(){
  /* ★ 一屏一功能：丹房 Tab 只保留概览与四个主入口；长配方表拆入全屏子页。 */
  const known=(P.knownRecipes||[]).filter(k=>RECIPES[k]).length, total=Object.keys(RECIPES).length;
  const fragLine=fragmentRecipes().map(function(k){
    return fragmentLabel(k)+Math.min(fragmentCount(k),fragmentNeed(k))+" / "+fragmentNeed(k);
  }).join("　");
  const pills=Object.keys(P.pills||{}).filter(k=>(P.pills[k]||0)>0)
    .map(k=>k+"×"+P.pills[k]).join("　") || "暂无丹药";
  let html="<div class='card'>"+
    "<h3>丹房现状</h3>"+
    line("灵草贮备", P.herbs.length+" 株")+
    line("已掌握丹方", known+" / "+total)+
    line("丹方残卷", fragLine||"暂无")+
    "</div>"+
    "<div class='ops'>"+
      "<button class='op hot' id='guidePillBtn' onclick='takePill()'>服食丹药<span class='k'>查看并服用现有丹药</span></button>"+
      "<button class='op' onclick='alchemyCraftMenu()'>开炉炼丹<span class='k'>选择丹方 · 炼制丹药</span></button>"+
      "<button class='op' onclick='recipeShopMenu()'>获取丹方<span class='k'>坊市购买 · 门派兑换</span></button>"+
      "<button class='op' onclick='fragmentMenu()'>残卷合成<span class='k'>查看残卷 · 合成丹方</span></button>"+
    "</div>"+
    "<div class='card' style='margin-top:12px'><h3>丹药存量</h3><p class='tag'>"+pills+"</p></div>";
  setHTML("alchemyContent", html);
}
/** 开炉炼丹：超长配方清单独立为全屏子页，避免丹房 Tab 被裁切 */
function alchemyCraftMenu(){
  let html=MODAL_X+"<h2>开炉炼丹</h2>"+
    "<p class='tag'>灵草年份："+(P.herbs.length? P.herbs.map(h=>h.year).sort((a,b)=>a-b).join("、") : "暂无灵草，可去坊市收购")+"</p>"+
    "<ul class='list'>";
  for(const k in RECIPES){
    const r=RECIPES[k], usable=P.herbs.filter(h=>h.year>=r.minYear).length, have=P.pills[k]||0;
    if(knowsRecipe(k)){
      const rate=Math.round((r.rate+(P.root==='tian'?0.1:0)+(P.root==='wei'?0.2:0)+(P.root==='fei'?0.1:0))*100);
      html+="<li><b>"+k+"</b> <span class='pill'>持有 "+have+"</span><br>"+
        "<span style='font-size:13px;color:var(--dim)'>"+r.desc+"</span><br>"+
        "<span style='font-size:13px'>灵草×"+r.herb+"（年份≥"+r.minYear+"）· 可用 "+usable+" 株 · 成丹率 "+rate+"%</span>"+
        "<div class='row'><button class='btn' onclick=\"doAlchemy('"+k+"')\" "+(usable<r.herb?"disabled":"")+">炼一炉</button></div></li>";
    } else {
      html+="<li style='opacity:.55'><b>🔒 "+k+"</b> <span class='pill'>未掌握</span><br>"+
        "<span style='font-size:13px;color:var(--dim)'>"+r.desc+"</span><br>"+
        "<span style='font-size:13px;color:var(--gold2)'>掌握途径："+recipeSourceText(k)+"</span></li>";
    }
  }
  html+="</ul><div class='row'><button class='btn primary' onclick='closeModal()'>返回丹房</button></div>";
  showModal("<div class='modal-fullscreen'>"+html+"</div>");
}
/** 「残卷合成」弹窗：列出全部残卷丹方的进度；集齐者可就地合成 */
function fragmentMenu(){
  let html=MODAL_X+"<h2>残卷合成</h2>";
  html+="<p class='tag'>残卷可于「上古秘境」历练中拾得（无名洞府亦有机缘得低阶残卷）。集齐所需张数即可合成对应丹方。</p>";
  fragmentRecipes().forEach(function(name){
    const need=fragmentNeed(name), have=fragmentCount(name), known=knowsRecipe(name);
    html+="<p><b>"+name+"</b> · "+fragmentLabel(name)+"：<b style='color:var(--gold2)'>"+Math.min(have,need)+" / "+need+"</b> ";
    if(known){
      html+="<span style='color:var(--gold2)'>已参悟</span>";
    } else if(have>=need){
      html+="<button class='btn primary' onclick=\"craftRecipeFromFragments('"+name+"')\">合成丹方</button>";
    } else {
      html+="<span style='color:var(--dim)'>尚缺 "+(need-have)+" 张</span>";
    }
    html+="</p>";
  });
  html+=MODAL_BACK;
  showModal(html);
}
/* 「获取丹方」弹窗是否正开着：决定购买/兑换后刷新弹窗自身，还是回退到坊市/门派界面 */
let RECIPE_SHOP_OPEN=false;
/** 「获取丹方」弹窗：一张表里列出可用灵石（market）购买与门派贡献（sect）兑换的丹方 */
function recipeShopMenu(){
  RECIPE_SHOP_OPEN=true;
  let html=MODAL_X+"<h2>获取丹方</h2>"+
    "<p class='tag'>灵石："+Engine.formatNumber(P.stone)+"　｜　门派贡献："+P.contrib+"</p>"+
    "<p style='font-size:13px;color:var(--dim)'>丹方一经获取，永久掌握，可随时于丹房开炉炼制。</p>";
  html+=recipeShopSection("坊市 · 丹方阁","以灵石购买丹方",recipesBySource("market"),"market","buyRecipe");
  html+=recipeShopSection("门派 · 贡献兑换","以门派贡献兑换丹方",recipesBySource("sect"),"sect","exchangeRecipe");
  // 机缘保底：explore 来源的高阶丹方可直接以高额灵石兑换，免去漫长等待
  const pityList=Object.keys(DANFANG).filter(function(k){ return DANFANG[k].source==="explore" && (DANFANG[k].pityCost||0)>0; });
  if(pityList.length) html+=recipeShopSection("机缘保底 · 高阶丹方","机缘不到、灵石开道：以高额灵石直接兑换",pityList,"market","buyRecipePity","pityCost");
  html+=MODAL_BACK;
  showModal(html);
}
/** 「获取丹方」弹窗内的一段可购清单（src=market 用灵石 / sect 用贡献；act 为对应的获取函数名） */
function recipeShopSection(title,tip,list,src,act,costKey){
  costKey=costKey||"cost";   // 保底兑换段用 "pityCost"
  const unit = (src==="market") ? "灵石" : "贡献";
  const cur  = (src==="market") ? P.stone : P.contrib;
  let h="<h3 style='margin:14px 0 6px;color:var(--gold2)'>"+title+"</h3><p class='tag'>"+tip+"（当前"+unit+"："+cur+"）</p><ul class='list'>";
  list.forEach(function(k){
    const d=DANFANG[k], price=d[costKey]||0, known=knowsRecipe(k), afford=(cur>=price);
    h+="<li"+(known?" style='opacity:.55'":"")+"><b>"+k+" 丹方</b> <span class='pill'>"+price+" "+unit+"</span><br>"+
      "<span style='font-size:13px;color:var(--dim)'>"+RECIPES[k].desc+"</span>"+
      "<div class='row'><button class='btn' onclick=\""+act+"('"+k+"')\" "+((known||!afford)?"disabled":"")+">"+(known?"已掌握":"获取丹方")+"</button></div></li>";
  });
  return h+"</ul>";
}
/** 消耗残卷合成丹方：扣 need 张 → name 入 P.knownRecipes（并记手札） */
function craftRecipeFromFragments(name){
  // ★ 2026-11-09 上午：死后不合成丹方、不扣残卷、不落盘
  if(!P || P.ended || !P.alive) return;
  // 兼容旧的无参调用：默认取第一味未掌握的残卷丹方
  if(!name) name=fragmentRecipes().filter(function(k){ return !knowsRecipe(k); })[0];
  if(!name || !DANFANG[name] || DANFANG[name].source!=="fragment"){ log("此丹方无需残卷合成。","bad"); return; }
  const need=fragmentNeed(name), have=fragmentCount(name);
  if(knowsRecipe(name)){ log("此丹方你已掌握。","bad"); return; }
  if(have<need){ log("残卷不足（"+have+" / "+need+"），尚缺 "+(need-have)+" 张。","bad"); return; }
  if(!P.fragments || typeof P.fragments!=="object") P.fragments={};
  P.fragments[name]=have-need;
  learnRecipe(name);
  log("你将 "+need+" 张 <b>"+fragmentLabel(name)+"</b> 依次拼合，残卷纹路贯通、玄机豁然开朗——<b>"+name+"</b> 丹方自此参悟！","good");
  floatText("合成丹方 · "+name,"gold");
  closeModal(); alchemyMenu(); render();
}
const ALCHEMY_YEARS = Engine.TUNE.ALCHEMY_YEARS;   // 开炉耗时：炼一炉丹药推进的岁月（年）——同样按 passYears 折算寿元
function doAlchemy(name){
  // ★ 2026-11-09 上午：死后不开炉；开炉先扣岁月判生死，死在炉前不发丹、不记任务、不写丹成手札
  if(!P || P.ended || !P.alive) return;
  const r=RECIPES[name];
  if(!r) return;
  if(!knowsRecipe(name)){   // 无丹方：拒绝炼制，并告知获取途径
    closeModal();
    log("你尚未掌握 <b>"+name+"</b> 的丹方，无从开炉。"+recipeSourceText(name),"bad");
    return;
  }
  // 扣灵草：优先消耗低年份达标草、保住高年份存货（见 Engine.pickAlchemyHerbs，engine.js）
  const used=Engine.pickAlchemyHerbs(P.herbs, r.minYear, r.herb);
  if(!used){ closeModal(); log("灵草不足，无从开炉。","bad"); return; }
  used.forEach(h=>{ const i=P.herbs.indexOf(h); if(i>=0)P.herbs.splice(i,1); });
  sfx("furnaceStart");   // ★ 2026-11-01 音效：开炉（风箱渐起）
  if(!passYears(ALCHEMY_YEARS) || !P.alive || P.ended) return;   // ★ 先熬过开炉岁月，坐化则直接中止
  // 炼丹掷骰（见 Engine.rollAlchemy，engine.js）
  const alch=Engine.rollAlchemy(name, P.root);
  if(alch.success){
    P.pills[name]=(P.pills[name]||0)+1;
    sfx("pillDone");   // ★ 2026-11-01 音效：丹成（暖钟）
    questCount('alchemy');
    if(P.stats) P.stats.totalAlchemy=(P.stats.totalAlchemy||0)+1;   // ★ 道途履历
    // ★ 灵根专属文案：伪/废灵根炼丹有加成
    const rootBonus=(P.root==="wei")?"伪灵根勤能补拙，丹道亲和——":"";
    const rootBonus2=(P.root==="fei")?"废灵根绝境逢生，宝瓶暗助——":"";
    log("丹炉火起，三昧真火淬炼良久——"+rootBonus+rootBonus2+"一炉 <b>"+name+"</b> 成！","good");
    floatText("获得 "+name+" ×1", "gold");
  } else {
    log("药力相冲，丹炉炸响，灵草尽毁，只余满室焦烟。","bad");
    sfx("furnaceFail");   // ★ 2026-11-01 音效：炸炉
  }
  closeModal(); alchemyMenu(); render();
}

/* ============================ 服用丹药 ============================ */
/* —— 服丹修为公式已迁移至 engine.js；此处保留同名薄封装 —— */
function pillExpGain(k){
  return Engine.pillExpGain({pillKey:k, realmIdx:P.realmIdx, rootKey:P.root});
}
/** 肉身淬炼加成（金髓丹 +攻 / 洗髓丹 +防）：读 flags，不存在即 0，老档天然兼容 */
function temperBonus(){
  const f=(P&&P.flags)||{};
  return { atk:Math.min(TEMPER_CAP, f._jinSuiAtk||0), def:Math.min(TEMPER_CAP, f._xiSuiDef||0) };
}
/** 服食界面的效果描述；该丹无任何可服食效果时返回空串 */
function pillEffectText(k){
  const parts=[];
  const g=pillExpGain(k);
  if(g>0) parts.push("立得修为（约 "+Engine.formatNumber(g)+"）");
  if(k==="培元丹") parts.push("寿元 +20，伤势尽复");
  if(k==="续命丹") parts.push("续命 +30（不逾寿元上限）");
  if(k==="凝神丹") parts.push("下次突破成功率 +5%");
  if(k==="金髓丹"){ const t=temperBonus(); parts.push(t.atk>=TEMPER_CAP ? "淬体已满（攻击 +"+TEMPER_CAP+"）" : "永久攻击 +"+TEMPER_STEP+"（上限 +"+TEMPER_CAP+"）"); }
  if(k==="洗髓丹"){ const t=temperBonus(); parts.push(t.def>=TEMPER_CAP ? "淬体已满（防御 +"+TEMPER_CAP+"）" : "永久防御 +"+TEMPER_STEP+"（上限 +"+TEMPER_CAP+"）"); }
  if(k==="九转回魂丹") parts.push("寿元 +100（不逾上限）");
  if(k==="化瘀丹"||k==="培元丹") parts.push("化开道基之伤（解除修炼减半与叩关禁令）");
  if(BREAK_PILL.indexOf(k)>0) parts.push("突破"+BREAK_PILL.indexOf(k)+"境之助（服后突破率大增）");
  return parts.join("；");
}
// [重要预留] 丹药系统核心逻辑，入口为丹房「服食丹药」，严禁作为冗余代码删除。
function takePill(){
  const _gAct=guideActive()?GUIDE_STEPS[_guideIdx].act:null;
  let html=MODAL_X+"<h2>服食丹药</h2><ul class='list'>";
  let any=false;
  // ★ 2026-11-07 下午：引导服药步只教培元丹（服药课认的 pill 就是它）——引导中把它排第一，
  //   .guide-eat-btn 高亮才落到培元丹上；平时顺序不动，无培元丹时退回原顺序。
  const _pillKeys=Object.keys(P.pills||{}).filter(function(k){ return (P.pills[k]||0)>0; });
  if(guideActive() && _pillKeys.indexOf("培元丹")>0){ _pillKeys.splice(_pillKeys.indexOf("培元丹"),1); _pillKeys.unshift("培元丹"); }
  for(const k of _pillKeys){
    any=true;
    const eff=pillEffectText(k)||"药力平缓，聊胜于无";
    html+="<li><b>"+k+"</b> ×"+P.pills[k]+" <span style='font-size:13px;color:var(--dim)'>— "+eff+"</span>"+
      "<div class='row'><button class='btn"+(guideActive()?" guide-eat-btn":"")+"' onclick=\"eatPill('"+k+"')\">服下</button></div></li>";
  }
  if(!any) html+="<li style='color:var(--dim)'>行囊空空，无丹可服。</li>";
  html+="</ul>"+MODAL_EXIT;
  showModal(html);
  if(_gAct==="pill") guideAdvance();
}
// [重要预留] 丹药系统核心逻辑，同上：服丹的实际结算（修为 / 疗伤 / 突破助力，可叠加生效）。
function eatPill(k){
  // ★ 2026-11-09 上午：死后不可服丹续命或涨修为
  if(!P || P.ended || !P.alive) return;
  const _gAct=guideActive()?GUIDE_STEPS[_guideIdx].act:null;
  if((P.pills[k]||0)<=0) return;
  // ★ 淬体丹（2026-10-28 下午）：已至上限时不扣丹、不空烧，丹留回行囊。
  if(k==="金髓丹" && temperBonus().atk>=TEMPER_CAP){ log("金髓丹药力已满——肉身淬炼已至 <b class='mp'>攻击 +"+TEMPER_CAP+"</b> 上限，此丹未服。","info"); closeModal(); render(); return; }
  if(k==="洗髓丹" && temperBonus().def>=TEMPER_CAP){ log("洗髓丹药力已满——肉身淬炼已至 <b class='mp'>防御 +"+TEMPER_CAP+"</b> 上限，此丹未服。","info"); closeModal(); render(); return; }
  P.pills[k]--;
  const msgs=[];
  const gain=pillExpGain(k);                 // 低阶丹与突破丹均可作修为丹服食
  if(gain>0){ P.exp+=gain; msgs.push("你吞下 <b>"+k+"</b>，药力化入经脉，修为 <b class='mp'>+"+Engine.formatNumber(gain)+"</b>。"); }
  // ★ 2026-11-22 下午：培元丹满寿元时旧文案仍写“寿元 +20”，实际 +0（与续命丹/九转回魂丹的“药力空转”分支不一致）——
  //   按实际增加量写文案；疗伤与服药课标记不受影响（仍清伤、仍置 _didEat）。
  if(k==="培元丹"){ const _lb=P.life; P.life=Math.min(P.lifeMax,P.life+20); P.injured=0; P.flags._didEat=1; const _la=P.life-_lb; msgs.push(_la>0 ? "培元丹入腹，伤痕弥合，寿元 <b class='hp'>+"+_la+"</b>，神清气爽。" : "培元丹入腹，伤痕弥合，然寿元已臻上限，药力空转，殊为可惜。"); }   // ★ 道途四课·服药课触发标记
  // ★ 凝神丹（2026-10-28 晚间）：此前服下零变化——丹方写着“下次突破成功率+5%”，
  //   eatPill 里却没有任何分支，丹白白烧掉。现置 _ningshen 标记，breakRateFor 计入 +5%，
  //   doBreak 掷骰时消耗（成败皆耗；未及掷骰的早退不耗）。不叠加：再服只刷新标记。
  if(k==="凝神丹"){ P.flags._ningshen=1; msgs.push("凝神丹入腹，心湖澄澈，下次叩关成算 <b class='mp'>+5%</b>。"); }
  // ★ 淬体丹（2026-10-28 下午）：此前服下零变化。金髓 +攻 / 洗髓 +防，每颗 +5、各上限 +10；
  //   肉身淬炼，转世即散（新世 flags 重建，不跨世；与因果跨世对照：因果随魂、淬体随身）。
  if(k==="金髓丹"){ P.flags._jinSuiAtk=Math.min(TEMPER_CAP,(P.flags._jinSuiAtk||0)+TEMPER_STEP); msgs.push("金髓丹入腹，筋骨齐鸣，肉身淬炼 <b class='mp'>攻击 +"+P.flags._jinSuiAtk+"</b>。"); }
  if(k==="洗髓丹"){ P.flags._xiSuiDef=Math.min(TEMPER_CAP,(P.flags._xiSuiDef||0)+TEMPER_STEP); msgs.push("洗髓丹入腹，浊气尽去，肉身淬炼 <b class='mp'>防御 +"+P.flags._xiSuiDef+"</b>。"); }
  // ★ 九转回魂丹（2026-10-28 下午）：此前服下零变化。寿元 +100，不逾上限（与续命丹同口径）。
  if(k==="九转回魂丹"){
    const before=P.life;
    P.life=Math.min(P.lifeMax,P.life+100);
    const add=P.life-before;
    msgs.push(add>0
      ? ("九转回魂丹入腹，一线生机化入寿元，寿元 <b class='hp'>+"+add+"</b>。")
      : "九转回魂丹入腹，然寿元已臻上限，药力空转，殊为可惜。");
  }
  // 续命丹：纯续命丹，寿元 +30，但绝不超过当前境界的寿元上限
  if(k==="续命丹"){
    const before=P.life;
    P.life=Math.min(P.lifeMax,P.life+30);
    const add=P.life-before;
    msgs.push(add>0
      ? ("续命丹入腹，药力化作一线生机，寿元 <b class='hp'>+"+add+"</b>。")
      : "续命丹入腹，然寿元已臻上限，药力空转，殊为可惜。");
  }
  // 化瘀丹 / 培元丹 额外药效（2026-10-09）：化开「道基受损」，即刻解除修炼减半与叩关禁令
  if((k==="化瘀丹"||k==="培元丹") && breakDamaged()){
    P.flags._breakDamage=0;
    msgs.push("<span class='gold'>药力化开，道基之伤竟已痊愈</span>");
  }
  if(BREAK_PILL.indexOf(k)>0){ P.flags["pill_"+k]=(P.flags["pill_"+k]||0)+1; msgs.push("<b>"+k+"</b>的药力暗藏体内，待突破之时可增几分把握。"); }
  log(msgs.join("　")||("你吞下 <b>"+k+"</b>，药力平缓，并无异动。"),"good");
  if(gain>0) checkLevelUp();                 // 服丹涨的修为同样要过升层/圆满判定
  closeModal(); render();
  if(gain>0) floatText("服下 "+k+" · 修为 +"+Engine.formatNumber(gain),"good",2000);
  else floatText("服下 "+k,"good",1800);
  if(_gAct==="eat") guideAdvance();
}

/* ============================ 门派任务 ============================ */
/* ★ 2026-11-04 晚间：任务榜按境界分三档口径 —— 炼气/筑基是"外门弟子接活"，
   结丹~化神是"长老出面"，炼虚往上是"老祖镇场"。只换 name/risk/txt 三个文案字段，
   四槽位 mechanics（灵石区间/灵草数/战斗规格/贡献/妖丹率）一律不动，纯文案改动，
   不触经济、不碰存档。tier 选档函数 sectTaskTier() 供测试直调。
   2026-11-16 晚间复核（灵石经济全表，step82 单锁）：三槽石区间护送 U(20,40)/
   战斗 U(40,80)/Boss U(90,160)，期望 215/年、区间 150~280/年；日常任务合计 340/
   日、签到期望 150/日、离线 8h 炼气 8640~渡劫 44928 石；洞府石造价合计 34500，
   丹方市场全清 2570——现实日收入约 9130 石，石头不是洞府升级的瓶颈（瓶颈是
   贡献/灵草年/妖丹），数值与文案一字未动。 */
const SECT_TASK_TIERS=[
  [ // 0 档：炼气/筑基（原版口径，外门弟子）
    {name:"护送灵材", risk:"低", txt:"护送一批灵材前往邻峰，路途平顺，可得灵石若干。"},
    {name:"除妖卫道", risk:"中", txt:"山门外有妖兽作祟，斩之可获灵石与妖丹。"},
    {name:"灵田采药", risk:"低", txt:"往灵田采收灵草，或可补中玄玉瓶所需。"},
    {name:"清缴散修", risk:"高", txt:"一散修觊觎本门秘地，需以死相搏，险中求富。"},
  ],
  [ // 1 档：结丹/元婴/化神（真传长老口径）
    {name:"巡防边境", risk:"低", txt:"替宗门巡视边境灵脉，顺手料理几头不开眼的妖兽，可得灵石若干。"},
    {name:"荡妖平患", risk:"中", txt:"边境有妖巢为患，寻常弟子不敢深入，由你亲自出手荡平。"},
    {name:"秘境采药", risk:"低", txt:"宗门秘境开了一道小界，采些灵草回来，或可补中玄玉瓶所需。"},
    {name:"围剿魔修", risk:"高", txt:"一魔修屠了附庸宗门满门，需以死相搏，险中求富。"},
  ],
  [ // 2 档：炼虚/合体/大乘/渡劫（老祖镇场口径）
    {name:"镇守灵脉", risk:"低", txt:"你亲自在主灵脉坐镇一日，震慑宵小，宗门奉上灵石若干，聊表心意。"},
    {name:"荡魔卫道", risk:"中", txt:"域外魔气渗入边境，寻常修士沾之即死，需你亲自出手荡平。"},
    {name:"培育仙种", risk:"低", txt:"你以大神通催熟几株灵草，归还宗门药园。"},
    {name:"镇压绝地", risk:"高", txt:"一处上古绝地封印松动，非你这等修为不敢踏入，险中求富。"},
  ],
];
function sectTaskTier(){ const r=(P&&P.realmIdx|0)||0; return r<=1?0 : r<=4?1 : 2; }
let CUR_TASKS=[];
function sectTasks(){
  if(!CUR_TASKS.length || P.flags._taskGen!==P.year){
    const TT=SECT_TASK_TIERS[sectTaskTier()];
    CUR_TASKS=[
      {name:TT[0].name, risk:TT[0].risk, stone:Engine.rint(20,40), txt:TT[0].txt},
      {name:TT[1].name, risk:TT[1].risk, combat:true, yao:true, stone:Engine.rint(40,80), txt:TT[1].txt},
      {name:TT[2].name, risk:TT[2].risk, herb:Engine.rint(2,4), txt:TT[2].txt},
      {name:TT[3].name, risk:TT[3].risk, combat:true, boss:true, stone:Engine.rint(90,160), txt:TT[3].txt},
    ];
    P.flags._taskGen=P.year;
  }
  let html=MODAL_X+"<h2>云澜宗 · 任务榜</h2><p class='tag'>门派贡献："+P.contrib+" ｜ 灵石："+Engine.formatNumber(P.stone)+"</p><ul class='list'>";
  CUR_TASKS.forEach((t,i)=>{
    html+="<li><b>"+t.name+"</b> <span class='pill'>风险 "+t.risk+"</span><br><span style='font-size:13px;color:var(--dim)'>"+t.txt+"</span>"+
      "<div class='row'><button class='btn' onclick='doTask("+i+")'>接取</button></div></li>";
  });
  // —— 兑换丹方：以门派贡献换取 source:"sect" 的丹方（仅未掌握者可兑换）——
  html+="</ul><h3 style='margin:14px 0 6px;color:var(--gold2)'>兑换丹方</h3><p class='tag'>以门派贡献换取丹方（当前贡献："+P.contrib+"）</p><ul class='list'>";
  recipesBySource("sect").forEach(function(k){
    const d=DANFANG[k], known=knowsRecipe(k), afford=P.contrib>=d.cost;
    html+="<li><b>"+k+" 丹方</b> <span class='pill'>贡献 "+d.cost+"</span><br><span style='font-size:13px;color:var(--dim)'>"+RECIPES[k].desc+"</span>"+
      "<div class='row'><button class='btn' onclick=\"exchangeRecipe('"+k+"')\" "+((known||!afford)?"disabled":"")+">"+(known?"已掌握":"兑换丹方")+"</button></div></li>";
  });
  html+="</ul><div class='row'><button class='btn' onclick='render();closeModal()'>退出</button></div>";
  showModal(html);
}
/** 以门派贡献兑换一味 sect 来源丹方 */
function exchangeRecipe(k){
  // ★ 2026-11-09 上午：死后不兑换丹方、不入账、不落盘
  if(!P || P.ended || !P.alive) return;
  const d=DANFANG[k];
  if(!d || knowsRecipe(k)){ log("此丹方你已掌握。","bad"); return; }
  if(P.contrib<d.cost){ log("门派贡献不足，长老摇头。需门派贡献 "+d.cost+" 点方可兑换。","bad"); return; }
  P.contrib-=d.cost;
  learnRecipe(k);
  log("你以 <b class='mp'>"+d.cost+"</b> 点门派贡献换得 <b>"+k+"</b> 丹方，自此可自行炼制。","good");
  floatText("习得丹方 · "+k,"gold");
  if(RECIPE_SHOP_OPEN) recipeShopMenu(); else sectTasks();   // 从「获取丹方」弹窗里换 → 就地刷新该弹窗
  render();
}
function doTask(i){
  // ★ 2026-11-09 上午：死后不接任务；任务耗时先判生死，死在途中不发灵石/灵草/贡献/妖丹
  if(!P || P.ended || !P.alive) return;
  const t=CUR_TASKS[i]; if(!t) return;
  closeModal();
  if(t.combat){
    log("你接下「"+t.name+"」，束装而出。","event");
    sfx("questAccept");   // ★ 2026-11-01 音效：接任务（玉简）
    // 战斗已改为回合制交互（异步）：奖励改由战斗结束回调结算，不再用同步返回值
    startCombat(t.boss?1.15:1.0, t.name, function(win){
      if(!P || P.ended || !P.alive){ CUR_TASKS=[]; render(); return; }
      if(!passYears(1) || !P.alive || P.ended){ CUR_TASKS=[]; render(); return; }
      if(win){
        const st=t.stone; P.stone+=st; P.contrib+= t.boss?8:4;
        P.flags.sectTaskDone=1;          // 自动挂机解锁条件之一：完成过门派任务
        /* ★ 2026-11-05 上午：结算文案此前写死“除妖已毕”——昨晚任务榜分档后，
         *   高境界的“围剿魔修/镇压绝地”胜了也报“除妖已毕”，文不对题。改按任务名
         *   报（“「镇压绝地」已毕”），纯文案，奖励数值/贡献一字不动。 */
        let got="「"+t.name+"」已毕，得灵石 <b class='mp'>+"+Engine.formatNumber(st)+"</b>，门派贡献 +"+(t.boss?8:4)+"。";
        // ★ 妖丹掉落（2026-10-10 洞府一期）：普通战斗任务 30%，门派 Boss 60%
        //   2026-11-04 晚间：任务按境界分档改名后，不再按名匹配，改按槽位标记 yao
        //   2026-11-15 晚间复核：掉率 0.3/0.6、五处去处（进阶/阵眼/洞府Lv5/修复/疗伤）、
        //   种子版蒙特卡罗带（首颗中位 2/4/9 年、终身中位 72/33/16 颗、平均盈余 67.0/28.1/10.8 颗）
        //   均已单锁入 step79；探针复跑与 11-02 逐字一致，未漂移，数值与文案一字未动。
        const yaoRate = t.boss?0.6 : (t.yao?0.3:0);
        if(yaoRate>0 && Math.random()<yaoRate){
          P.items=P.items||{}; P.items["妖丹"]=(P.items["妖丹"]||0)+1;
          got+=" 剖妖腹，得 <b class='gold'>妖丹×1</b>（可作聚灵阵阵眼）。";
        }
        log(got,"good");
      } else { log("任务失败，你狼狈而回，门中颜面受损。","bad"); }
      if(P.alive && !P.ended) rollChanceEvent();
      CUR_TASKS=[]; render();
    }, t.boss?"boss":"normal");   // ★ 2026-11-01 Phase2：门派 Boss 战按首领规格
    return;
  }
  if(!passYears(1) || !P.alive || P.ended){ CUR_TASKS=[]; render(); return; }
  if(t.herb){ for(let k=0;k<t.herb;k++)_pushHerb(Engine.rint(1,3)); log("你于灵田采得灵草 <b>"+t.herb+"</b> 株。","good"); }
  if(t.stone){ P.stone+=t.stone; log("护送功成，得灵石 <b class='mp'>+"+Engine.formatNumber(t.stone)+"</b>。","good"); }
  P.contrib+=3;
  P.flags.sectTaskDone=1; sfx("questDone");   // ★ 2026-11-01 音效：交任务（印信）；自动挂机解锁条件之一：完成过门派任务
  if(P.alive && !P.ended) rollChanceEvent();
  CUR_TASKS=[]; render();
}

/* ============================ 外出历练 ============================ */
/* ============================ 坊市：灵草交易（防僵局保底） ============================
   当玩家灵石或灵草断供、寿元将尽时，提供一条稳定的资源置换途径，
   避免"无草→炼不出丹→无法突破→坐化"的死循环。价格随年份指数增长。 */
/* herbPrice 已迁移至 engine.js（Engine.herbPrice） */
function marketMenu(){
  const tiers=[1,3,5,8,12,15,20,26,32,38];
  let html=MODAL_X+"<h2>散修坊市 · 灵草阁</h2>"+
    "<p class='tag'>灵石："+Engine.formatNumber(P.stone)+" ｜ 贮草 "+P.herbs.length+" 株<br><span style='font-size:13px;color:var(--dim)'>高价收草，亦可散尽家财续命。年份越高，价愈昂。</span></p><ul class='list'>";
  tiers.forEach(function(y){
    const price=Engine.herbPrice(y);
    const afford=P.stone>=price;
    html+="<li><b>"+y+" 年灵草</b> <span class='pill'>"+price+" 灵石</span>"+
      "<div class='row'><button class='btn' onclick='buyHerb("+y+")' "+(afford?"":"disabled")+">购一株</button></div></li>";
  });
  html+="</ul>"+
    "<div class='row'><button class='btn' onclick='buyPill()' "+(P.stone>=300?"":"disabled")+">购「培元丹」×1（300 灵石，寿元+20）</button></div>";
  // —— 斗法器具：战斗消耗品（破甲符/防护阵），坊市购得，Boss 战中消耗使用 ——
  html+="<h3 style='margin:14px 0 6px;color:var(--gold2)'>斗法器具</h3><p class='tag'>大战之前备些手段，方能以弱胜强（当前灵石："+Engine.formatNumber(P.stone)+"）</p><ul class='list'>";
  Object.keys(COMBAT_ITEMS).forEach(function(k){
    const it=COMBAT_ITEMS[k], have=(P.talismans&&P.talismans[k])||0, afford=P.stone>=it.price;
    html+="<li><b>"+k+"</b> ×"+have+" <span class='pill'>"+it.price+" 灵石</span><br><span style='font-size:13px;color:var(--dim)'>"+it.desc+"</span>"+
      "<div class='row'><button class='btn' onclick=\"buyCombatItem('"+k+"')\" "+(afford?"":"disabled")+">购一张</button></div></li>";
  });
  html+="</ul>";
  // —— 珍宝阁：妖丹双向交易（2026-11-02 下午·妖丹经济对账）——
  // 购：给非战斗玩家一条确定性出路（机缘保底哲学：灵石开道）；售：给战斗玩家盈余一个去处。
  // 定价见 data.js YAODAN_MARKET 注释：买 2500（高额但可及）、卖 300（不颠覆任务收益排序）。
  const yaoHave=((P.items||{})["妖丹"]||0);
  html+="<h3 style='margin:14px 0 6px;color:var(--gold2)'>珍宝阁 · 妖丹</h3><p class='tag'>妖丹乃妖兽内丹，硬通货，可布阵眼、可升洞府、可喂灵兽（当前持有："+yaoHave+" 枚，当前灵石："+Engine.formatNumber(P.stone)+"）</p><ul class='list'>";
  html+="<li><b>购妖丹 ×1</b> <span class='pill'>"+YAODAN_MARKET.buy+" 灵石</span><br><span style='font-size:13px;color:var(--dim)'>囊中无丹、又不想以命相搏？灵石开道，亦是一条路。</span>"+
    "<div class='row'><button class='btn' onclick='buyYaodan()' "+(P.stone>=YAODAN_MARKET.buy?"":"disabled")+">购一枚</button></div></li>";
  html+="<li><b>售妖丹 ×1</b> <span class='pill'>得 "+YAODAN_MARKET.sell+" 灵石</span><br><span style='font-size:13px;color:var(--dim)'>丹多为患？珍宝阁敞开收，有多少要多少。</span>"+
    "<div class='row'><button class='btn' onclick='sellYaodan()' "+(yaoHave>=1?"":"disabled")+">售一枚</button></div></li>";
  html+="</ul>";
  // —— 丹方阁：以灵石购买 source:"market" 的丹方（仅未掌握者可购买）——
  html+="<h3 style='margin:14px 0 6px;color:var(--gold2)'>丹方阁</h3><p class='tag'>出售现成丹方，购得即入丹房（当前灵石："+Engine.formatNumber(P.stone)+"）</p><ul class='list'>";
  recipesBySource("market").forEach(function(k){
    const d=DANFANG[k], known=knowsRecipe(k), afford=P.stone>=d.cost;
    html+="<li><b>"+k+" 丹方</b> <span class='pill'>"+d.cost+" 灵石</span><br><span style='font-size:13px;color:var(--dim)'>"+RECIPES[k].desc+"</span>"+
      "<div class='row'><button class='btn' onclick=\"buyRecipe('"+k+"')\" "+((known||!afford)?"disabled":"")+">"+(known?"已掌握":"购买丹方")+"</button></div></li>";
  });
  html+="</ul>"+
    "<div class='row'><button class='btn' onclick='closeModal()'>退出坊市</button></div>";
  showModal(html);
}
/** 以灵石购买一味 market 来源丹方 */
function buyRecipe(k){
  // ★ 2026-11-09 上午：死后不买丹方、不落盘
  if(!P || P.ended || !P.alive) return;
  const d=DANFANG[k];
  if(!d || knowsRecipe(k)){ log("此丹方已在你囊中。","bad"); return; }
  if(P.stone<d.cost){ log("灵石不足，丹方阁不收赊账。需 "+d.cost+" 灵石。","bad"); return; }
  P.stone-=d.cost;
  learnRecipe(k);
  log("你以 <b class='mp'>"+d.cost+"</b> 灵石购得 <b>"+k+"</b> 丹方，自此可自行炼制。","good");
  floatText("习得丹方 · "+k,"gold");
  if(RECIPE_SHOP_OPEN) recipeShopMenu(); else marketMenu();   // 从「获取丹方」弹窗里买 → 就地刷新该弹窗
  render();
}
/** 机缘保底：以高额灵石直接兑换 explore 来源的高阶丹方（免去漫长机缘等待） */
function buyRecipePity(k){
  // ★ 2026-11-09 上午：死后不买保底丹方、不落盘
  if(!P || P.ended || !P.alive) return;
  const d=DANFANG[k];
  if(!d || !(d.pityCost>0) || knowsRecipe(k)){ log("此丹方已在你囊中，或无保底兑换。","bad"); return; }
  if(P.stone<d.pityCost){ log("灵石不足。保底兑换需 "+d.pityCost+" 灵石。","bad"); return; }
  P.stone-=d.pityCost;
  learnRecipe(k);
  log("机缘不到、灵石开道——你以 <b class='mp'>"+d.pityCost+"</b> 灵石换得 <b>"+k+"</b> 丹方，自此可自行炼制。","good");
  floatText("习得丹方 · "+k,"gold");
  if(RECIPE_SHOP_OPEN) recipeShopMenu(); else marketMenu();   // 从「获取丹方」弹窗里买 → 就地刷新该弹窗
  render();
}
/** 购战斗消耗品（破甲符/防护阵）：库存记 P.talismans */
function buyCombatItem(k){
  // ★ 2026-11-18 下午：死后不买、不落盘（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  const it=COMBAT_ITEMS[k];
  if(!it){ log("无此器具。","bad"); return; }
  if(P.stone<it.price){ log("灵石不足。一张「"+k+"」需 "+it.price+" 灵石。","bad"); sfx("tradeFail"); return; }   // ★ 2026-11-01 音效：购买失败
  P.stone-=it.price;
  if(!P.talismans || typeof P.talismans!=="object") P.talismans={};
  P.talismans[k]=((P.talismans[k]||0)+1);
  log("你购得 <b>"+k+"</b> 一张（存 "+P.talismans[k]+" 张）。"+it.desc,"good");
  sfx("tradeCoin");   // ★ 2026-11-01 音效：交易成功
  floatText("购得"+k,"cy");
  marketMenu(); render();
}
function buyHerb(year){
  // ★ 2026-11-18 下午：死后不买、不落盘（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  const price=Engine.herbPrice(year);
  if(P.stone<price){ log("囊中羞涩，此草与你无缘。","bad"); sfx("tradeFail"); return; }   // ★ 2026-11-01 音效：购买失败
  P.stone-=price; _pushHerb(year);
  log("你以 <b class='mp'>"+price+"</b> 灵石购得 "+year+" 年灵草一株。","good");
  sfx("tradeCoin");   // ★ 2026-11-01 音效：交易成功
  floatText("购得"+year+"年灵草 · -"+price+" 灵石","cy");
  marketMenu(); render();
}
function buyPill(){
  // ★ 2026-11-18 下午：死后不买、不落盘（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  if(P.stone<300){ log("灵石不足。","bad"); sfx("tradeFail"); return; }   // ★ 2026-11-01 音效：购买失败
  P.stone-=300; P.pills["培元丹"]=(P.pills["培元丹"]||0)+1;
  log("购得培元丹一枚，服之可续寿元。","good");
  sfx("tradeCoin");   // ★ 2026-11-01 音效：交易成功
  floatText("购得培元丹 · -300 灵石","cy");
  marketMenu(); render();
}
/* ★ 珍宝阁·妖丹双向交易（2026-11-02 下午·妖丹经济对账）：纯经济口，
 * 不碰数值/战斗/因果逻辑；P.items["妖丹"] 结构不动，SAVE_VERSION 不升。 */
function buyYaodan(){
  // ★ 2026-11-18 下午：死后不买、不落盘（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  if(P.stone<YAODAN_MARKET.buy){ log("灵石不足，珍宝阁不收赊账。需 "+YAODAN_MARKET.buy+" 灵石。","bad"); sfx("tradeFail"); return; }
  P.stone-=YAODAN_MARKET.buy;
  P.items=P.items||{}; P.items["妖丹"]=(P.items["妖丹"]||0)+1;
  log("你以 <b class='mp'>"+YAODAN_MARKET.buy+"</b> 灵石购得 <b class='gold'>妖丹×1</b>。掌柜掂了掂，笑道：这可是妖兽性命凝的，好生收着。","good");
  sfx("tradeCoin");
  floatText("购得妖丹 · -"+YAODAN_MARKET.buy+" 灵石","cy");
  marketMenu(); render();
}
function sellYaodan(){
  // ★ 2026-11-18 下午：死后不卖、不落盘（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  const have=((P.items||{})["妖丹"]||0);
  if(have<1){ log("你一枚妖丹也无，掌柜摆摆手：无货不收。","bad"); sfx("tradeFail"); return; }
  P.items["妖丹"]=have-1;
  P.stone+=YAODAN_MARKET.sell;
  log("你将一枚 <b class='gold'>妖丹</b> 售与珍宝阁，得灵石 <b class='mp'>+"+YAODAN_MARKET.sell+"</b>。","good");
  sfx("tradeCoin");
  floatText("售出妖丹 · +"+YAODAN_MARKET.sell+" 灵石","cy");
  marketMenu(); render();
}
function exploreMenu(){
  let html=MODAL_X+"<h2>外出历练</h2><p class='tag'>江湖凶险，机缘亦藏其间。择地而入：</p><ul class='list'>";
  const spots=[
    {name:"妖兽山脉", txt:"妖兽横行，战斗频繁，战利丰厚。", risk:0.6},
    {name:"上古秘境", txt:"残阵古修遗蜕，机缘与杀机并存。", risk:0.55},
    {name:"散修坊市", txt:"易物交易，或可低价收得法器灵草。", risk:0.2},
    {name:"无名洞府", txt:"探勘荒野洞府，拾遗补缺。", risk:0.4},
  ];
  spots.forEach((s,i)=> html+="<li><b>"+s.name+"</b><br><span style='font-size:13px;color:var(--dim)'>"+s.txt+"</span><div class='row'><button class='btn' onclick='doExplore("+i+")'>前往</button></div></li>");
  html+="</ul><div class='row'><button class='btn' onclick='marketMenu()'>🛒 坊市 · 购灵草/续命丹</button></div>";

  html+=MODAL_BACK;
  showModal(html);
}
/* ============================ 外出历练（EXPLORE_EVENTS 驱动） ============================
 * 流程：关弹窗 → 先推进 1-4 载岁月 → 从地点事件池随机抽 1-3 条（同次不重复）
 *       → 先结算「奇遇 / 无事」，抉择与战斗各自记下 → 既有机缘钩子（丹方 20% / 残卷 5%）
 *       → 若非战斗事件已清完且触发过战斗，则统一开战 → render() 刷新。
 * 事件数据全部来自 data.js 的 EXPLORE_EVENTS，本文件只做「通用解释」，不写死任何具体事件。 */
const EXPLORE_SPOTS = ["妖兽山脉","上古秘境","散修坊市","无名洞府"];   // 下标即 doExplore(i) 的 i
const EXPLORE_TYPE_LABEL = { combat:"遭遇", fortune:"奇遇", choice:"抉择", nothing:"无事" };  // 手札前缀标签

/** 从某地候选池随机抽取 n 条事件（同一次历练内不重复）；池为空则返回空数组 */
/* pickExploreEvents 已迁移至 engine.js（Engine.pickExploreEvents） */

/** 结算一条事件的 effect，并把收益/损耗写入手札（文本由调用方先写）。
 *  词表见 data.js EXPLORE_EVENTS 注释：stone 灵石 / exp 修为 / herb 灵草 / item 法器 / life 寿元 / recipe 丹方。
 *  返回 true=已结算；false=前置条件不足（灵石或灵草不够扣），整条不结算——供 choice 选项判废 / 置灰。
 *  opt { place, herbYear, resultPrefix }：herbYear 为灵草年份区间，缺省 [1,3]；
 *      resultPrefix 有值时，收益行改用它作前缀（抉择事件传「结果是：」），缺省沿用「（…）」样式。 */
/* —— 事件 effect 结算已迁移至 engine.js；此处保留同名薄封装（写手札 + 结局 + 升级检查） —— */
function effectAffordable(eff){
  return Engine.effectAffordable({stone:P.stone, herbCount:(P.herbs||[]).length}, eff);
}
function applyExploreEffect(eff, opt){
  opt=opt||{};
  if(!eff || typeof eff!=="object" || !P || !P.alive) return true;
  const r=Engine.applyExploreEffect(P, eff, opt);
  if(r.died){
    log("你伤重难支，血气枯败，终是倒在了这趟历练途中……","bad");
    endGame("death");
    return false;
  }
  if(!r.ok) return false;                      // 前置条件不足 → 整条作废
  if(r.gains.length) log((opt.resultPrefix||"（")+r.gains.join(" · ")+(opt.resultPrefix?"":"）"),"good");
  checkLevelUp();     // 修为变动后统一复查突破
  return true;
}

/* —— 历练进行态（状态机）：EXP 非空即表示「一趟历练尚未走完」——
 *   doExplore 建立 → exploreStep 逐条消费；遇 choice 弹窗暂停（showChoiceEvent），
 *   玩家选择后由 pickChoice 续跑；事件走完 → exploreFinish 收尾（机缘钩子 → 统一开战 → render）。
 *   之所以用状态机而非同步循环：抉择需要「等玩家点击」才能继续，弹窗是异步的。 */
let EXP = null;   // { place, picked, idx, combatQueue, pending }

/** 外出历练：i = 地点下标（0 妖兽山脉 / 1 上古秘境 / 2 散修坊市 / 3 无名洞府） */
function doExplore(i){
  // ★ 2026-11-09 上午：死后不外出历练；passYears 存活后才计日常任务与牵引提示
  if(!P || P.ended || !P.alive) return;
  closeModal();
  sfx("departWind");   // ★ 2026-11-01 音效：外出历练 → 御风声
  const place=EXPLORE_SPOTS[i]||EXPLORE_SPOTS[0];
  /* ① 岁月先走：一趟历练 1-4 载（先推进再写日志，手札年份戳与后续事件保持一致） */
  const yrs=Engine.rint(1,4);
  if(!passYears(yrs) || !P.alive || P.ended){ render(); return; }        // 寿元已尽 → 直接结算，不计日常、不记历练日志
  questCount('explore');
  // ★ 前世牵引：新世前 10 年，有 carried 未了因果时，前 3 次历练必出提示（保底），之后 15%
  if(P&&P.year<=10 && hasCarriedPending()){
    const _hintN=P.flags._leadHintN||0;
    if(_hintN<3 || Math.random()<0.15){
      P.flags._leadHintN=_hintN+1;
      log("前世未了的因果，似有感应，正在牵引你的命数……","event");
    }
  }
  log("你离了山门，前往 <b>"+place+"</b> 历练。山中无日月，一晃便是 "+yrs+" 载。","event");
  /* ★ 因果回响（一期）：roll 中则回响接管本次历练（普通事件不再抽取） */
  if(tryCausalityEcho()){ countFragPityTrip(place); render(); save(); return; }
  /* ★ 故犬之缘（二期）：大乘期回响，接管本次历练 */
  if(tryDogEcho()){ countFragPityTrip(place); render(); save(); return; }
  /* ★ 青丘重逢（2026-11-05 晚间）：大乘期狐约兑现，接管本次历练 */
  if(tryFoxReunion()){ countFragPityTrip(place); render(); save(); return; }
  /* ★ 云梦泽·故人阿萝（2026-11-09 下午）：炼虚+兑现 mijing_hs_03_c0，接管本次历练 */
  if(tryAluoEcho()){ countFragPityTrip(place); render(); save(); return; }
  /* ★ 雾夜之诺·散修重逢（2026-11-09 下午）：元婴+跨年兑现 spared_rogue，接管本次历练 */
  if(tryRogueEcho()){ countFragPityTrip(place); render(); save(); return; }
  /* ★ 孤坟新绿·梦醒人间（2026-11-09 晚间）：炼虚+兑现 mijing_hs_01_c0_shan，接管本次历练 */
  if(tryDreamEcho()){ countFragPityTrip(place); render(); save(); return; }
  /* ★ 社庙分香·四时风调（2026-11-09 晚间）：炼虚+兑现 mijing_hs_02_c0，接管本次历练 */
  if(tryShrineEcho()){ countFragPityTrip(place); render(); save(); return; }
  /* ★ 虚空传讯·死生之谊（2026-11-09 晚间）：合体+兑现 mijing_lx_03_c0，接管本次历练 */
  if(tryVoidRescueEcho()){ countFragPityTrip(place); render(); save(); return; }
  /* ★ 正道碑铭·荒洞止戈（2026-11-09 晚间）：合体+跨年兑现 wuming_ht_01_c0，接管本次历练 */
  if(tryOrthodoxEcho()){ countFragPityTrip(place); render(); save(); return; }
  /* ★ 护山余荫·云澜安澜（2026-11-09 晚间）：合体+跨年兑现 wuming_ht_03_c0_shan，接管本次历练 */
  if(trySectArrayEcho()){ countFragPityTrip(place); render(); save(); return; }
  /* ② 抽取事件：同一次历练内 1-3 条，且不重复 */
  const picked=Engine.pickExploreEvents(place, Engine.rint(1,3), P.realmIdx, P.flags._exploreOnce);
  /* ③ 建立进行态，逐条处理（choice 会在其中暂停，等玩家选择后续跑） */
  EXP={ place:place, picked:picked, idx:0, combatQueue:[], pending:null };
  exploreStep();
}

/** 事件文本渲染（含 {pendingMark}/{demonForm} 占位）
 *  {demonForm} 优先级：墨渊（_expose/_counter）> 随机 pending > 无面之影回落；防御式访问防老档崩溃 */
function eventText(ev){
  let t=ev.text||"";
  const fl=(typeof P!=="undefined"&&P.flags)||{};
  function pendingForm(){
    const cm=fl.causality||{};
    const pend=Object.keys(cm).filter(function(k){ return cm[k]&&cm[k].state==="pending"; });
    return pend.length
      ? "它化作「"+cm[pend[Engine.rint(0,pend.length-1)]].note+"」的模样，用你最亏欠的那张脸对你笑：'道友，欠我的，该还了。你飞升在即，这笔账，总该结一结。'"
      : "它化作一团无面之影，冷笑道：'连你自己都不记得亏欠过谁了么？也好——无牵无挂，那就让我来做你的劫。'";
  }
  if(t.indexOf("{demonForm}")>=0){
    const form=(fl._expose||fl._counter)
      ? "它化作墨渊的模样——还是被拖走那天的表情，怨毒中带着笑：'你以为，掌门就干净么？他护着你，图的又是什么？这么多年，你问过么？'"
      : pendingForm();
    t=t.split("{demonForm}").join(form);
  }
  if(t.indexOf("{pendingMark}")>=0){
    t=t.split("{pendingMark}").join(pendingForm());
  }
  return t;
}
/** 高阶专属事件一次性标记（minRealm>=4）：结算后记入 _exploreOnce，不再重复触发 */
function markExploreOnce(ev){
  if(!ev || !ev.id || !(ev.minRealm>=4)) return;
  if(!Array.isArray(P.flags._exploreOnce)) P.flags._exploreOnce=[];
  if(P.flags._exploreOnce.indexOf(ev.id)<0) P.flags._exploreOnce.push(ev.id);
}
/** 事件种因（data.js effect.mark / effect.marks 数组）：choice 走 pickChoice，非 choice 走 exploreStep */
function plantEventMark(ev, idx, mk){
  if(!ev) return;
  const eff=(idx!=null&&ev.choices&&ev.choices[idx]&&(ev.choices[idx].effect||{}))||(ev.effect||{});
  const list=[];
  if(mk&&mk.kind) list.push(mk);
  if(Array.isArray(eff.marks)) eff.marks.forEach(function(m){ if(m&&m.kind&&list.indexOf(m)<0) list.push(m); });
  const multi=list.length>1;
  list.forEach(function(m){
    const base=m.key||(ev.id+(idx!=null?"_c"+idx:"_mark"));   // 显式 key 优先（兼容旧 c.mark）
    const key=multi?base+"_"+m.kind:base;   // 多重种因时 key 加 kind 后缀防冲突
    const kindName={shan:"善缘",sha:"恶因",qian:"亏欠",dao:"道缘"}[m.kind]||"因果";
    if(plantMark(key, m.kind, m.note||""))
      log("【种因】"+(m.note||"一段因果")+"——你种下了一道<b>"+kindName+"</b>，它将在未来的某一天回响。","event");
  });
}
/** 逐条消费事件：奇遇/无事立即入札并结算；战斗入队待战；抉择 → 弹窗暂停后续事件 */
function exploreStep(){
  if(!EXP) return;
  if(!P || !P.alive || P.ended){ EXP=null; render(); return; }
  const place=EXP.place;
  while(EXP.idx < EXP.picked.length){
    const ev=EXP.picked[EXP.idx];
    if(ev.type==="choice"){
      EXP.idx++;                        // 先推进游标：玩家选完直接续跑下一条，不会重复触发
      EXP.pending=ev;
      showChoiceEvent(ev);              // 弹窗接管 → 玩家点击走 pickChoice()
      return;                           // ★ 暂停：后续事件等玩家抉择后再跑
    }
    if(ev.type==="combat"){ EXP.combatQueue.push(ev); EXP.idx++; continue; }   // 战斗：压到最后统一开战
    log("<b>【"+place+"·"+(EXPLORE_TYPE_LABEL[ev.type]||"遭遇")+"】</b>"+eventText(ev), ev.type==="fortune"?"good":"event");
    if(ev.type==="fortune") sfx("fortuneChime");   // ★ 2026-11-01 音效：奇遇 → 机缘清音
    applyExploreEffect(ev.effect, {place:place, herbYear:ev.effect&&ev.effect.herbYear});
  // ★ 2026-11-09 上午：事件若扣寿元致死，立即中止，死后不种因、不记一次性标记
    if(!P.alive || P.ended){ EXP=null; render(); return; }
    plantEventMark(ev, null, ev.effect&&ev.effect.mark);
    markExploreOnce(ev);
    EXP.idx++;
  }
  exploreFinish();
}

/** 抉择事件：弹窗展示 event.text 与 event.choices，玩家必须择一（遮罩不可关、无关闭按钮）。
 *  资粮不足的选项置灰（如「三株灵草换丹方」而灵草不够），保证结算不会静默落空。 */
function showChoiceEvent(event){
  const choices=(event.choices||[]);
  const anyOk=choices.some(function(c){ return effectAffordable(c&&c.effect); });
  let html="<div class='choice-lock'><h2>抉择</h2>";   // choice-lock：标记抉择弹窗，点击遮罩不可关闭
  html+="<p class='event-text'>"+eventText(event)+"</p>";
  html+="<ul class='list'>";
  choices.forEach(function(c,k){
    const ok=effectAffordable(c&&c.effect);
    html+="<li><div class='row'><button class='btn' "+(ok?"":"disabled")+" onclick=\"pickChoice("+k+")\">"
      +c.label+"</button></div>"
      +(ok?"":"<span class='tag' style='color:var(--red)'>资粮不足，力有未逮</span>")
      +"</li>";
  });
  html+="</ul>";
  // 兜底退路：万一所有选项都付不起（当前数据不会出现），仍可抽身，避免卡死在弹窗里
  if(!anyOk) html+="<div class='row'><button class='btn' onclick='pickChoice(-1)'>只能作罢，抽身离去</button></div>";
  html+="</div>";
  showModal(html);
}

/** 抉择结果：关弹窗 → 记手札 → 结算该选项 effect → 续跑被暂停的后续历练事件 */
function pickChoice(k){
  // ★ 2026-11-09 上午：死后不结算抉择；抉择若扣寿元致死（如舍身求道/踏雾过桥），死后不种因、不写后续手札、不破道誓
  if(!P || P.ended || !P.alive){ EXP=null; closeModal(); return; }
  const st=EXP;
  if(!st || !st.pending){ closeModal(); return; }      // 无进行中的抉择（防御性，忽略空点击）
  const ev=st.pending, c=(ev.choices||[])[k];
  st.pending=null;
  closeModal();
  if(c){
    log("<b>【抉择】</b>你选择了："+c.label+"。","event");
    const eff=c.effect||{}, hasEff=Object.keys(eff).length>0;
    const done=applyExploreEffect(eff, {place:st.place, resultPrefix:"结果是："});
    if(!P.alive || P.ended){ EXP=null; render(); return; }   // ★ 抉择致死 → 立即中止
    // ★ 因果种因（data.js choice effect.mark，兼容旧 c.mark）：抉择即种因
    plantEventMark(ev, k, (c.effect&&c.effect.mark)||c.mark);
    if(c.result) log(c.result, "event");   // ★ 主线挂载：抉择结果追加文案（不影响结算）
    markExploreOnce(ev);
    // ★ 违背道誓（data.js 事件 choice.breakOath）：仅亲手选的功利分支触发
    if(c.breakOath) breakOathIfSworn();
    if(P.alive && (!hasEff || !done)) log("结果是："+(hasEff?"资粮不足，终究未能如愿。":"此事不了了之，未起波澜。"), hasEff?"bad":"event");
  } else {
    log("<b>【抉择】</b>你终究没有插手，转身离去。","event");
  }
  exploreStep();                                       // ★ 恢复：继续处理剩余事件（含末尾统一开战与 render）
}

/** 一趟历练收尾：机缘钩子 → 若有战斗则统一开战 → render 刷新 */
function exploreFinish(){
  const st=EXP; EXP=null;                              // 先摘掉状态，避免战斗回调里重入
  if(!st) return;
  const place=st.place;
  /* 既有机缘钩子：秘境/洞府 20% 丹方；上古秘境/无名洞府另有 5% 残卷掉落 */
  if(P.alive && (place==="上古秘境" || place==="无名洞府")) tryDropRecipeFromExplore();
  if(P.alive && (place==="上古秘境" || place==="无名洞府")) tryDropFragmentFromExplore(place);
  /* 非战斗事件清完，统一开战：队列里有几场就依次打几场（胜/平 → 下一场；败/陨落 → 中断） */
  if(P.alive && st.combatQueue.length){
    exploreCombatNext(st, place);
  }
  render();
}
/** 历练连战：依次打完队列中的每一场战斗；用事件自带的 mult 还原敌人强度 */
function exploreCombatNext(st, place){
  if(!P.alive || !st.combatQueue.length) return;
  const ev=st.combatQueue.shift();
  log("<b>【"+place+"·遭遇】</b>"+eventText(ev), "combat");
  if(st.combatQueue.length) log("（恶战在后，还有 "+st.combatQueue.length+" 场……）","event");
  startCombat(ev.mult||1.0, "历练遭遇战", function(win, result){
    markExploreOnce(ev);   // ★ 高阶战斗事件结算后记一次性
    // ★ 历练遭遇战结算（2026-10-28 上午）：胜了才结算事件自带的 effect——此前这条线
    //   只走了 combatEnd 的通用奖励（随境界成长的通用底：炼气 15~60 起、25% 战利法器；
    //   2026-10-31 下午起战利品随境界缩放，此处口径同步），data 里给每个遭遇
    //   事件配的石/修为/灵草/法器全被静默丢掉，心魔战那 12 万修为更是直接蒸发。
    //   门派任务就是这个先例：combatEnd 给通用底，回调里再结自己的账。败/平不结算；
    //   灵草年份走事件自带的 herbYear（与奇遇事件同口径）。
    if(win && P.alive && ev.effect) applyExploreEffect(ev.effect, {place:place, herbYear:ev.effect&&ev.effect.herbYear});
    // ★ 心魔墨渊：战后追加手札（主线挂载第二批）
    if(ev.id==="wuming_ht_02"&&(P.flags._expose||P.flags._counter))
      log("你斩断的到底是墨渊的心魔，还是你自己无法释怀的过去？","event");
    // combatEnd 已结算本场奖惩；胜/平继续下一场，败/陨落中断连战
    if(P.alive && result!=="lose" && st.combatQueue.length){
      exploreCombatNext(st, place);
    }
  }, ev.enemyType||"normal");   // ★ 2026-11-01 Phase2：事件自带敌方类型（normal/elite/boss，缺省 normal）
}
/* 历练机缘：在上古秘境 / 无名洞府触发时，5% 概率掉落一张未掌握的 source:"explore" 丹方 */
const RECIPE_EXPLORE_DROP_RATE = 0.20;   // 秘境/洞府历练掉落 explore 丹方的概率（20%/次）
function tryDropRecipeFromExplore(){
  // ★ 2026-11-09 上午：死后不掉落丹方、不落盘
  if(!P || P.ended || !P.alive) return;
  if(Math.random()>=RECIPE_EXPLORE_DROP_RATE) return;
  const pool=recipesBySource("explore").filter(function(k){ return !knowsRecipe(k); });
  if(!pool.length){ log("秘境深处似有丹方玉简，可惜其中精要你已尽得。","event"); return; }
  const k=pool[Engine.rint(0,pool.length-1)];
  learnRecipe(k);
  log("秘藏石匣中静卧一枚玉简——竟是 <b>"+k+"</b> 丹方！你如获至宝，自此可自行炼制。","good");
  floatText("拾得丹方 · "+k,"gold");
}
/* 历练机缘：5% 概率拾得一张未掌握丹方的残卷，集齐可在丹房合成丹方。
 * 掉落池 = 所有 source:"fragment" 且未掌握、残卷未集齐的丹方；
 * 无名洞府只出 tier≤4 的低阶残卷（大乘丹/渡仙丹仅上古秘境可得）。
 * 保底（2026-11-17）：大乘丹残卷仅上古秘境可出、单趟期望约 1.7%，玩家反馈刷半
 * 小时零收获；故在上古秘境累计未得大乘丹残卷的趟数（flags._fragPityDC，老档缺省
 * 0 天然兼容），连续 FRAGMENT_PITY_DC_TRIPS 趟未得则本趟必出并清零；自然掉中亦清零。 */
/** 发放一张指定残卷并写手札（随机掉落与保底共用） */
function grantFragment(name){
  if(!P.fragments || typeof P.fragments!=="object") P.fragments={};
  P.fragments[name]=fragmentCount(name)+1;
  log("古修遗蜕的储物袋中滑出一角残破玉简——竟是 <b>"+fragmentLabel(name)+"</b>（"+fragmentCount(name)+" / "+fragmentNeed(name)+"）！","good");
}
/** 大乘丹残卷保底是否处于「累计趟数」状态：上古秘境且未掌握、残卷未集齐
 *  （正常趟 tryDropFragmentFromExplore 与接管趟 countFragPityTrip 共用同一口径） */
function fragPityDcNeeded(place){
  return place==="上古秘境" && !knowsRecipe("大乘丹") && fragmentCount("大乘丹")<fragmentNeed("大乘丹");
}
/** 保底计数：被回响接管的秘境之行亦计入「未得大乘丹残卷的趟数」（2026-11-20 下午）——
 *  接管之行不走 exploreFinish、发不出残卷，但玩家实打实去了一趟秘境、一无所获；
 *  只计数、不发奖（奖在下一趟正常历练的 tryDropFragmentFromExplore 里兑现），
 *  故事弹窗里不掺残卷日志；洞府之行与死后不计数。 */
function countFragPityTrip(place){
  if(!P || P.ended || !P.alive) return;
  if(!fragPityDcNeeded(place)) return;
  if(!P.flags || typeof P.flags!=="object") P.flags={};
  P.flags._fragPityDC=(P.flags._fragPityDC||0)+1;
}
function tryDropFragmentFromExplore(place){
  // ★ 2026-11-09 上午：死后不掉落残卷
  if(!P || P.ended || !P.alive) return;
  const dcNeeded = fragPityDcNeeded(place);
  if(dcNeeded){
    if(!P.flags || typeof P.flags!=="object") P.flags={};
    P.flags._fragPityDC=(P.flags._fragPityDC||0)+1;
    if(P.flags._fragPityDC>=FRAGMENT_PITY_DC_TRIPS){
      P.flags._fragPityDC=0;
      grantFragment("大乘丹");
      return;
    }
  }
  if(Math.random()>=FRAGMENT_DROP_RATE) return;
  const cap=(place==="上古秘境") ? 99 : 4;
  const pool=fragmentRecipes().filter(function(k){
    return !knowsRecipe(k) && fragmentCount(k)<fragmentNeed(k) && (DANFANG[k].tier||0)<=cap;
  });
  if(!pool.length) return;   // 已全掌握 / 残卷已集齐 → 不再拾取，避免堆积无用残卷
  const name=pool[Engine.rint(0,pool.length-1)];
  grantFragment(name);
  if(dcNeeded && name==="大乘丹") P.flags._fragPityDC=0;   // 自然掉中大乘丹残卷，保底计数同样清零
}

/* ============================ 战斗系统（回合制文本交互） ============================
 * 设计要点：
 *   · 技能数据全部集中在 data.js 的 SKILLS 里，本文件只做「通用解释」——useSkill() 按数据
 *     结算伤害与效果，不写死任何具体技能。以后扩充技能只需改 data.js，战斗代码无需改动。
 *   · 一场战斗的状态集中在模块级 CB（combat state）；每回合重绘弹窗，玩家点击按钮回传选择。
 *   · 入口 startCombat(mult, title, onEnd, foeType)：战斗为异步交互，结果不再用返回值传出，而是在
 *     尘埃落定后回调 onEnd(win)（门派任务靠它结算奖励；历练不需要，可省略）。
 *     foeType 为敌方类型 normal/elite/boss（见 data.js FOE_TYPE，缺省 normal；只影响本场数值与机制，不落盘）。
 *   · 敌方 AI（combatEnemyTurn）：60% 普通攻击 / 40% 蓄力（蓄力回合不出手，下回合放出双倍重击）；
 *     若上回合已蓄势，本回合必定释放重击（不再掷骰）。
 *   · 平局保护：CB_MAX_ROUNDS 合仍未分胜负 → 强制平局退出，双方均无奖惩，杜绝死循环。
 * ============================================================================ */
const CB_MAX_ROUNDS = Engine.TUNE.CB_MAX_ROUNDS;   // 回合上限；到此仍未分胜负 → 强制判平局退出（防死循环）
const BASE_ATTACK_MULT = Engine.TUNE.BASE_ATTACK_MULT;      // 普通攻击倍率：通用保底动作，不消耗灵力，与技能共用同一套伤害模型
const CB_ENEMY_ATTACK_RATE = Engine.TUNE.CB_ENEMY_ATTACK_RATE;  // 敌方 AI：普通攻击概率（其余 40% 走「蓄力」）
const CB_CHARGE_MULT = Engine.TUNE.CB_CHARGE_MULT;        // 「蓄力」蓄满后的重击伤害倍率
let CB = null;              // 当前战斗状态；null 表示不在战斗中
let __combatEndCb = null;   // 战斗结束后要回调的函数（门派任务奖励结算）
let __combatEndWin = false;
let __combatEndResult = null; // 战斗结果透传（win/lose/draw），供 onEnd 回调区分平/败

/** 灵力上限：随境界提升（炼气 40，每升一大境 +20） */
/* mpMaxFor 已迁移至 engine.js（Engine.mpMaxFor） */

/** 按「技能名 / 技能 id」取技能；返回 {key, sk} 或 null —— 通用取用，不写死任何技能 */
function resolveSkill(skillId){
  if(!skillId) return null;
  if(SKILLS[skillId]) return {key:skillId, sk:SKILLS[skillId]};
  for(const k in SKILLS){ if(SKILLS[k].id===skillId) return {key:k, sk:SKILLS[k]}; }
  return null;
}
/** 按 kind 从 SKILLS 取技能（如 kind:"defend" 即「防御」动作所用的技能），同样不写死技能名 */
function skillKeyByKind(kind){
  for(const k in SKILLS){ if(SKILLS[k].kind===kind) return k; }
  return null;
}

/** 战斗独立日志：只写入 CB.clog（随 combatRender 渲染进弹窗），不污染主手札；
 *  非战斗上下文兜底回落 log()。 */
function clog(html){
  if(CB && Array.isArray(CB.clog)) CB.clog.push(html);
  else log(html, "combat");
}
function startCombat(mult, title, onEnd, foeType){
  // ★ 2026-11-19 晚间：死后不开战（与 11-09 doTask、11-18 洞府十三口同口径）——
  //   此前死后直调可建 CB、totalCombat+1、questCount 推成就发奖（a_combat10 石+250/修为+600），
  //   结算虽被 combatEnd 守卫拦下，战斗弹窗却无收势按钮、只能重载。入口即拒。
  if(!P || P.ended || !P.alive) return;
  questCount('combat');
  if(P.stats) P.stats.totalCombat=(P.stats.totalCombat||0)+1;   // ★ 道途履历
  // ★ 2026-11-01 音效：入战切战斗 BGM；精英/首领加战鼓号角（普通怪保持清图节奏，不加）
  bgmMode("combat");
  if(foeType==="elite" || foeType==="boss") sfx("battleDrum");
  // 初始攻防见 Engine.calcCombatStats（engine.js，唯一算法）；肉身淬炼加成叠在法宝之上
  const _tb=temperBonus();
  const st=Engine.calcCombatStats(P.realmIdx, P.art.atk+_tb.atk, P.art.def+_tb.def, mult);
  // ★ 2026-11-01 Phase2（拉锯）：敌方类型（normal/elite/boss）血量/攻击倍率，唯一入口 Engine.foeConfig
  const _fc=Engine.foeConfig(foeType);
  // 规范化类型键（未知类型回落 normal）；CB 只存运行时状态，不落盘
  const _foeKey=(typeof FOE_TYPE==="object" && FOE_TYPE && FOE_TYPE[foeType]) ? foeType : "normal";
  st.eHp=Math.round(st.eHp*(_fc.hpMult||1));
  st.eAtk=Math.round(st.eAtk*(_fc.atkMult||1));
  const myHp=st.myHp, myAtk=st.myAtk, eHp=st.eHp, eAtk=st.eAtk;
  // 灵力：每场战斗回满；上限随境界刷新
  P.mpMax=Engine.mpMaxFor(P.realmIdx, P.root);   // ★ 变异灵根：初始灵力 +50%
  P.mp=P.mpMax;
  CB={ title:title, round:0, over:false, guard:false, eBurn:null, notice:null,
       eCharge:false,                                  // 敌方是否已蓄势（下回合释放重击）
       eBind:0, pCharge:false, guardMult:0.5,          // ★ 2026-10-31 Phase1：束缚回合数 / 玩家聚气 / 防御承伤倍率
       foeType:_foeKey,                               // ★ 2026-11-01 Phase2：敌方类型（normal/elite/boss）
       bindWard:Math.max(0, Math.round(_fc.bindWard||0)),  // ★ Phase2：开场免控次数（BOSS=1）
       bindStack:0,                                   // ★ Phase2：束缚递减叠层（成功+1，被抵抗清零）
       enraged:false, eDmgMult:1,                      // ★ Phase2：狂暴（血量低于阈值后敌方伤害×enrageMult）
       dmgMult:1, dmgTakenMult:1,                      // 战斗消耗品增益：破甲符→我方伤害×1.3；防护阵→敌方伤害×0.7（本场有效）
       beastHeal:0, beastName:"",                      // ★ 洞府二期·灵犬被动：回血快照（开战时锁定，读 BEAST_TIERS 配置）
       hp:myHp, hpMax:myHp, myAtk:myAtk,
       ehp:eHp, ehpMax:eHp, eAtk:eAtk,
       onEnd:(typeof onEnd==="function")?onEnd:null,
       clog:[] };   // ★ 战斗独立日志：存于 CB，随 combatRender 重建渲染，不写入主手札
  // ★ 灵犬被动快照（数据驱动：数值来自 Engine.beastPassive，战斗代码不写死）
  if(beastInCombat()){
    const bp=Engine.beastPassive(P.cave.beast.level);
    CB.beastHeal=bp.healPerRound||0;
    CB.beastName=P.cave.beast.name||"灵犬";
  }
  __combatEndCb=null; __combatEndWin=false; __combatEndResult=null;
  clog("⚔ <b class='combat'>"+title+"</b> 战起！"+(_fc.label?(" <b class='bad'>"+_fc.label+"</b>，"): "")+(_fc.wardTip||"")+"敌势汹汹。");
  combatRender();
}

/** 绘制战斗弹窗（每回合刷新）。
 *  技能按钮完全由 P.skills × SKILLS 动态生成——防御类技能（如龟息功）同样作为独立技能卡列出，
 *  不写死任何技能；另保留一枚通用「普通攻击」按钮作为灵力耗尽时的保底。 */
function combatRender(){
  if(!CB || CB.over) return;
  const hpPct=Math.max(0,Math.min(100,Math.round(CB.hp/CB.hpMax*100)));
  const epPct=Math.max(0,Math.min(100,Math.round(CB.ehp/CB.ehpMax*100)));
  const mpPct=Math.max(0,Math.min(100,Math.round(P.mp/Math.max(1,P.mpMax)*100)));
  // 已习得技能：完全由 P.skills 决定（含防御类技能，不再单独剥离）
  const learned=(P.skills||[]).filter(function(k){ return SKILLS[k]; });
  // 是否已习得防御类技能：有的话由技能卡承载防御，无则回退到通用「防御」动作兜底
  // （全工程仅一种 defend 技能，等价于按 kind 检索，走 skillKeyByKind 唯一口径）
  const hasDefend=learned.indexOf(skillKeyByKind("defend"))>=0;

  let html="<div class='combat-lock'>";   // combat-lock：标记这是战斗弹窗，点击遮罩不可关闭
  html+="<h2>⚔ 交手</h2>";
  html+="<p class='tag'>"+CB.title+" ｜ 第 "+(CB.round+1)+" 回合</p>";
  if(CB.notice) html+="<p class='tag' style='color:var(--red)'>"+CB.notice+"</p>";   // 上一步被拒的提示（如灵力不足）
  // —— DEV 战斗控制（仅 DEV_MODE 可见；置顶，一进战斗即可点，每回合重建自动保留）——
  if(typeof DEV_MODE!=="undefined" && DEV_MODE){
    html+="<div class='row' style='margin-bottom:6px;border-bottom:1px dashed var(--line);padding-bottom:6px'>"
      +"<button class='btn' style='opacity:.85;font-size:12px' onclick='devCombatKill()' title='敌方血量清零并按胜利结算（灵石/灵草/法器奖励正常发放，主手札写总结）'>[DEV] 一击必杀</button>"
      +"<button class='btn' style='opacity:.85;font-size:12px' onclick='devCombatFlee()' title='按平局结算（无奖惩），中性跳过战斗'>[DEV] 瞬间脱战</button></div>";
  }
  // —— 敌方 ——（标题行直接给出「敌名 + HP x / y」，一眼可读）
  html+="<div class='card'><h3>敌 · "+CB.title+" <span class='pill'>HP "+Math.max(0,CB.ehp)+" / "+CB.ehpMax+"</span></h3>"+
    "<div class='stat-line'><span>气血</span><span>"+Math.max(0,CB.ehp)+" / "+CB.ehpMax+"</span></div>"+
    "<div class='bar'><i style='width:"+epPct+"%;background:linear-gradient(90deg,var(--red),var(--gold))'></i></div>"+
    (CB.eBurn?("<p class='tag'>🔥 灼烧中（剩 "+CB.eBurn.turns+" 回合，每回合 -"+CB.eBurn.dmg+"）</p>"):"")+
    (CB.eCharge?("<p class='tag' style='color:var(--red)'>⚡ 敌已蓄势，下一击格外沉重——宜守不宜攻</p>"):"")+
    (CB.eBind>0?("<p class='tag'>🪢 敌被束缚（剩 "+CB.eBind+" 回合，动弹不得）</p>"):"")+
    (CB.enraged?("<p class='tag' style='color:var(--red)'>🔥 敌方狂暴中，攻势大涨</p>"):"")+
    (CB.pCharge?("<p class='tag' style='color:var(--cyan)'>⚡ 聚元已成，下次攻击技能伤害翻倍</p>"):"")+
  "</div>";
  // —— 我方 ——（标题行给出「HP x / y ｜ 灵力 a / b」）
  html+="<div class='card' style='margin-top:8px'><h3>我 · "+P.name+" <span class='pill'>HP "+Math.max(0,CB.hp)+" / "+CB.hpMax+" ｜ 灵力 "+P.mp+" / "+P.mpMax+"</span></h3>"+
    line("气血", Math.max(0,CB.hp)+" / "+CB.hpMax)+
    "<div class='bar'><i style='width:"+hpPct+"%'></i></div>"+
    line("灵力", P.mp+" / "+P.mpMax)+
    "<div class='bar'><i style='width:"+mpPct+"%;background:linear-gradient(90deg,var(--cyan),var(--purple))'></i></div>"+
  "</div>";
  // —— 战斗日志（独立滚动区：回合流水只进此处，不污染主手札）——
  html+="<div class='card' style='margin-top:8px'><h3>⚔ 战况</h3><div id='combatLogBody' style='max-height:110px;overflow-y:auto;font-size:13px;line-height:1.7'>"+
    (CB.clog||[]).map(function(l){ return "<div>"+l+"</div>"; }).join("")+"</div></div>";
  // —— 基础动作：普通攻击（常驻保底，不耗灵力，伤害倍率 1.0）——
  html+="<div class='row'><button class='btn' onclick=\"combatAct('attack')\">普通攻击</button>";
  if(!hasDefend) html+="<button class='btn' onclick=\"combatAct('defend')\">防御（回复灵力）</button>";   // 无防御类技能时的兜底
  html+="</div>";
  // —— 斗法器具：背包中有存货且本场未用过 → 可祭出（破甲符/防护阵）——
  const itemBtns=Object.keys(COMBAT_ITEMS).filter(function(k){
    const have=(P.talismans&&P.talismans[k])||0;
    if(have<=0) return false;
    if(k==="破甲符" && CB.dmgMult>1) return false;
    if(k==="防护阵" && CB.dmgTakenMult<1) return false;
    return true;
  }).map(function(k){
    return "<button class='btn hot' onclick=\"useCombatItem('"+k+"')\">祭"+k+"（余"+P.talismans[k]+"）</button>";
  }).join("");
  if(itemBtns) html+="<div class='row'>"+itemBtns+"</div>";
  if(CB.dmgMult>1||CB.dmgTakenMult<1)
    html+="<p class='tag'>"+(CB.dmgMult>1?"🗡 破甲符加持中（我方伤害 +30%） ":"")+(CB.dmgTakenMult<1?"🛡 防护阵护持中（敌方伤害 -30%）":"")+"</p>";
  // —— 已习得技能（数据驱动：P.skills × SKILLS，按数组顺序逐张列出）——
  if(learned.length){
    html+="<ul class='list'>";
    learned.forEach(function(k){
      const sk=SKILLS[k], cost=sk.cost||0, can=P.mp>=cost;
      html+="<li><b>"+(sk.name||k)+"</b> <span class='pill'>灵力 "+cost+"</span><br>"+
        "<span style='font-size:13px;color:var(--dim)'>"+(sk.desc||"")+"</span>"+
        "<div class='row'><button class='btn' onclick=\"combatUseSkill('"+k+"')\" "+(can?"":"disabled")+">"+(can?"施展":"灵力不足")+"</button></div></li>";
    });
    html+="</ul>";
  }
  html+="</div>";
  showModal(html);
}
/** [DEV] 一击必杀：敌方血量清零，按胜利走正常结算 */
function devCombatKill(){
  if(!CB || CB.over) return;
  CB.ehp=0;
  combatEnd("win");
}
/** [DEV] 瞬间脱战：按平局走正常结算（中性跳过，无奖惩） */
function devCombatFlee(){
  if(!CB || CB.over) return;
  combatEnd("draw");
}

/** 基础动作：普通攻击（保底，不耗灵力）/ 防御（仅在无防御类技能时的兜底）*/
function combatAct(kind){
  if(!CB || CB.over) return;
  CB.round++; CB.notice=null;
  if(kind==="attack"){
    // 与技能共用同一套伤害模型：攻击力 × 倍率 × 随机浮动 − 敌方攻击 × 0.15（倍率 = 1.0），见 Engine.calcPlayerDamage
    // 破甲符：本场我方伤害 ×1.3（乘区在 Engine 纯伤害之外，由 UI 层施加）
    const dmg=Math.round(Engine.calcPlayerDamage(CB.myAtk, BASE_ATTACK_MULT, CB.eAtk)*(CB.dmgMult||1));
    CB.ehp-=dmg;
    sfx("swordHit");   // ★ 2026-11-01 音效：普攻命中
    clog("你挥出一记寻常攻势，敌受创 <b class='combat'>-"+dmg+"</b>。");
  } else if(kind==="defend"){
    const g=Math.round(P.mpMax*0.15);
    P.mp=Math.min(P.mpMax,P.mp+g);
    CB.guard=true;
    sfx("uiClick");   // ★ 2026-11-01 音效：防御动作（减伤生效时另有 guard 格挡音）
    clog("你收势结防，灵力 +"+g+"（本回合受伤减半）。");
  }
  if(CB.ehp<=0){ combatEnd("win"); return; }
  combatEnemyTurn();
}

/** 战斗内「施展技能」按钮入口：转发给通用引擎 useSkill（技能数据来自 data.js） */
function combatUseSkill(skillId){
  if(!CB || CB.over) return;
  const found=resolveSkill(skillId);
  if(!found){ CB.notice="未曾习得此术。"; combatRender(); return; }
  if(P.mp < (found.sk.cost||0)){                 // 灵力不足：不消耗回合，仅在面板内提示
    CB.notice="灵力不足，难以施展「"+(found.sk.name||found.key)+"」。";
    combatRender();
    return;
  }
  CB.round++; CB.notice=null;
  useSkill(skillId);
  if(CB.ehp<=0){ combatEnd("win"); return; }
  combatEnemyTurn();
}

/** 通用技能引擎：从 data.js 的 SKILLS 读技能并结算伤害 / 效果。
 *  —— 扩充技能只需在 SKILLS 加数据，本函数与战斗 UI 均无需改动。
 *  通用解释口径（声明式，不写死任何技能名）：
 *    kind:"heal"   → 按 healPct 回气血；kind:"defend" → 按 guardMult 设承伤倍率（缺省 0.5）
 *    effect:"bind:N"    → 敌方束缚 N 回合（哑火，蓄势打断）
 *    effect:"pierce:x"  → 本次伤害无视 x 比例敌方防御（calcPlayerDamage 的 eAtk 参数按 (1-x) 折算）
 *    effect:"chargeUp"  → 聚气：下一次攻击技能伤害翻倍（保留至出手）
 *  返回 {ok, dmg, mp, notes, msg}；灵力不足或战斗已结束时 ok=false 且不产生副作用。 */
function useSkill(skillId){
  if(!CB || CB.over) return {ok:false, msg:"战斗已结束"};
  const found=resolveSkill(skillId);
  if(!found) return {ok:false, msg:"未习得此术"};
  const sk=found.sk, key=found.key;
  if(P.mp < (sk.cost||0)) return {ok:false, msg:"灵力不足"};
  P.mp -= (sk.cost||0);
  const notes=[];
  let dmg=0;
  // —— 通用 effect 预解析（冒号传参；未知标识直接忽略，不影响结算） ——
  let _fxBind=0, _fxPierce=0, _fxChargeUp=false;
  if(sk.effect){
    const _ep=String(sk.effect).split(":"), _en=_ep[0], _ev=parseFloat(_ep[1]);
    if(_en==="bind" && !isNaN(_ev)) _fxBind=Math.max(1, Math.round(_ev));
    else if(_en==="pierce" && !isNaN(_ev)) _fxPierce=Math.min(1, Math.max(0, _ev));
    else if(_en==="chargeUp") _fxChargeUp=true;
  }
  if((sk.multiplier||0)>0){
    // ★ 变异灵根专属：技能伤害 +15%
    const variantMult=(P.root==="variant")?1.15:1;
    // pierce：无视部分防御 → 敌方减伤项的 eAtk 按 (1-pierce) 折算（Engine 公式本身不动）
    dmg=Math.round(Engine.calcPlayerDamage(CB.myAtk, sk.multiplier, CB.eAtk*(1-_fxPierce))*(CB.dmgMult||1)*variantMult);
    if(CB.pCharge){ dmg=Math.round(dmg*2); CB.pCharge=false; notes.push("聚元爆发·伤害翻倍"); }
    CB.ehp-=dmg;
    // ★ 2026-11-01 音效：倍率≥1.9 的技能走重击（沉），其余走剑击（脆）
    sfx((sk.multiplier||0)>=1.9 ? "heavyHit" : "swordHit");
  }
  if(_fxChargeUp && (sk.multiplier||0)===0){ CB.pCharge=true; notes.push("聚气凝神"); }  // 聚气类技能本回合不出手
  if(sk.kind==="defend"){ CB.guard=true; CB.guardMult=(typeof sk.guardMult==="number")?sk.guardMult:0.5; }
  if(sk.kind==="heal"){ const _h=Math.round(CB.hpMax*(sk.healPct||0.3)); CB.hp=Math.min(CB.hpMax, CB.hp+_h); notes.push("气血 +"+_h); sfx("heal"); }   // ★ 2026-11-01 音效：回春
  if(sk.mpRecover){ const g=Math.round(P.mpMax*sk.mpRecover); P.mp=Math.min(P.mpMax,P.mp+g); notes.push("灵力 +"+g); }
  if(_fxBind>0){
    // ★ 2026-11-01 Phase2：BOSS 免控与束缚递减（声明式：对一切 bind 效果生效，不写死技能名）
    //   bindWard>0 → 挣脱（不叠层）；bindDiminish → 成功叠 +34% 抗性，被抵抗后清零
    const _fc2=Engine.foeConfig(CB.foeType);
    if((CB.bindWard||0)>0){ CB.bindWard--; notes.push("敌方挣脱束缚"); }
    else{
      const _resistCh=_fc2.bindDiminish ? (CB.bindStack||0)*0.34 : 0;
      if(_resistCh>0 && Engine.rand()<_resistCh){ CB.bindStack=0; notes.push("敌方抵抗束缚"); }
      else{ CB.eBind=Math.max(CB.eBind||0, _fxBind); if(_fc2.bindDiminish) CB.bindStack=(CB.bindStack||0)+1; notes.push("束缚敌方"); sfx("bindHit"); }   // ★ 2026-11-01 音效：束缚命中（挣脱/抵抗不播）
    }
  }
  // 灼烧：命中当回合不起跳（fresh），自下一次敌方回合起连续/持续结算
  if(sk.burn && Engine.rand()<sk.burn){ CB.eBurn={turns:3, dmg:Engine.calcBurnDamage(CB.myAtk), fresh:true}; notes.push("附加「灼烧」"); }
  const name=sk.name||key;
  clog(dmg>0
    ? "你施展「"+name+"」，敌受创 <b class='combat'>-"+dmg+"</b>"+(notes.length?("，"+notes.join("、")):"")+"。"
    : "你施展「"+name+"」，"+(notes.join("、")||"气息内敛")+"。");
  return {ok:true, dmg:dmg, mp:P.mp, notes:notes};
}

/** 战斗中使用消耗品（破甲符/防护阵）：每场每种限用一张，效果持续本场战斗 */
function useCombatItem(name){
  if(!CB || CB.over) return;
  const it=COMBAT_ITEMS[name];
  if(!it){ clog("无此器具。"); return; }
  const have=(P.talismans&&P.talismans[name])||0;
  if(have<=0){ clog("你没有「"+name+"」。可于坊市「斗法器具」购置。"); return; }
  if(name==="破甲符" && CB.dmgMult>1){ clog("破甲符之力已加持，无需重复使用。"); return; }
  if(name==="防护阵" && CB.dmgTakenMult<1){ clog("防护阵已布下，无需重复使用。"); return; }
  P.talismans[name]=have-1;
  if(it.dmgMult) CB.dmgMult=it.dmgMult;
  if(it.dmgTakenMult) CB.dmgTakenMult=it.dmgTakenMult;
  clog("你祭出 <b>"+name+"</b>——"+it.desc);
  save(); combatRender();
}
/** 敌方回合：先结算敌人身上的「灼烧」，再按 AI 行动，最后守卫回合上限。
 *  敌方 AI：上回合已蓄势 → 本回合必定释放「蓄力重击」（不再掷骰）；
 *          否则 60% 普通攻击 / 40% 蓄力（蓄力回合不出手，灵气翻涌，下回合爆发）。
 *  防御姿态（CB.guard）在「真正挨打的那一次」受伤减半；蓄力回合不吃伤害，故防御顺延到重击当次生效。 */
function combatEnemyTurn(){
  if(!CB || CB.over) return;
  /* ⓪ 狂暴（2026-11-01 Phase2）：BOSS 血量首次低于阈值 → 敌方伤害×enrageMult（阶段感），整场一次 */
  const _fcE=Engine.foeConfig(CB.foeType);
  if(!CB.enraged && _fcE.enrageHp && _fcE.enrageMult && CB.ehp>0 && CB.ehp<=CB.ehpMax*_fcE.enrageHp){
    CB.enraged=true; CB.eDmgMult=_fcE.enrageMult;
    clog("敌方血战至狂，周身气息暴涨——<b class='bad'>狂暴</b>！攻势愈发凶猛。");
  }
  /* ⓪ 灵犬守护（洞府二期被动）：每回合回血，先于敌方行动；仿灼烧 DoT 模式，只加不改 */
  if(CB.beastHeal>0 && CB.hp>0 && CB.hp<CB.hpMax){
    CB.hp=Math.min(CB.hpMax, CB.hp+CB.beastHeal);
    clog("灵犬「"+CB.beastName+"」守在你身侧，伤口以肉眼可见的速度愈合 <b class='good'>+"+CB.beastHeal+"</b>。");
  }
  /* ① 灼烧持续伤害（命中当回合不起跳，自本次敌方回合起逐合结算） */
  if(CB.eBurn && CB.eBurn.turns>0){
    if(CB.eBurn.fresh){ CB.eBurn.fresh=false; }
    else{
      CB.ehp-=CB.eBurn.dmg; CB.eBurn.turns--;
      clog("「灼烧」灼噬敌躯，-"+CB.eBurn.dmg+"。");
      if(CB.eBurn.turns<=0) CB.eBurn=null;
      if(CB.ehp<=0){ combatEnd("win"); return; }
    }
  }
  /* ② 束缚：敌方被缚则本回合哑火（蓄势一并打断），束缚回合数递减 */
  if(CB.eBind>0){
    CB.eBind--; CB.eCharge=false;
    clog("敌被牢牢缚住，动弹不得！");
    if(CB.round>=CB_MAX_ROUNDS){ combatEnd("draw"); return; }   // 束缚回合同样受回合上限约束
    combatRender();
    return;
  }
  /* ② AI 决策（见 Engine.enemyDecide，engine.js） */
  const decision=Engine.enemyDecide(CB.eCharge);
  let mult=BASE_ATTACK_MULT, charged=false;
  if(decision==="heavy"){                // 蓄势已成 → 本回合释放重击
    CB.eCharge=false; charged=true; mult=CB_CHARGE_MULT;
  } else if(decision==="charge"){
    CB.eCharge=true;                    // 40%：蓄力（本回合不出手）
    clog("敌退开数丈，周身灵气翻涌——它在<b class='combat'>蓄势</b>！");
    if(CB.round>=CB_MAX_ROUNDS){ combatEnd("draw"); return; }   // 蓄力回合同样受回合上限约束
    combatRender();
    return;
  }
  /* ③ 结算这一击（见 Engine.calcEnemyDamage，engine.js） */
  // 防护阵：本场敌方伤害 ×0.7（乘区在 Engine 纯伤害之外，由 UI 层施加；与防御减半叠乘）
  // ★ 2026-11-01 Phase2：狂暴乘区 CB.eDmgMult（BOSS 血量低于阈值后 1.3）
  let ed=Math.round(Engine.calcEnemyDamage(CB.eAtk, mult, P.art.def+temperBonus().def)*(CB.dmgTakenMult||1)*(CB.eDmgMult||1));
  // ★ 2026-10-31 Phase1：防御承伤倍率数据驱动（CB.guardMult；龟息功/通用防御缺省 0.5，金钟罩 0.25）
  if(CB.guard){ const _gm=(typeof CB.guardMult==="number")?CB.guardMult:0.5; ed=Math.max(1,Math.round(ed*_gm)); CB.guard=false; CB.guardMult=0.5; sfx("guard"); }   // ★ 2026-11-01 音效：格挡减伤
  CB.hp-=ed;
  clog(charged
    ? "敌蓄势已久，一击轰出，你受创 <b class='bad'>-"+ed+"</b>！"
    : "敌反扑而来，你受创 <b class='bad'>-"+ed+"</b>。");
  if(CB.hp<=0){
    /* ★ 故犬之缘兑现（2026-10-22）：飞升劫中本命妖丹挡一次致命——接下妖丹时 _dogWard=1、
     * 代价（灵犬灵力尽失）已实付，此前无系统读取是期货，今接入：妖丹碎裂护主、回血三成、仅一次 */
    if(CB.isTribulation && P.flags && P.flags._dogWard && !CB._wardUsed){
      CB._wardUsed=true;
      P.flags._dogWard=0;
      CB.hp=Math.max(1, Math.round(CB.hpMax*0.3));
      clog("【本命妖丹】千钧一发——怀中那颗本命妖丹轰然碎裂，化作一圈金光护住你的心脉！那是它千年道行凝成的最后一分力，替你挡下了这道致命天雷。");
      try{ save(); }catch(e){}
      combatRender();
      return;
    }
    combatEnd("lose"); return;
  }
  if(CB.round>=CB_MAX_ROUNDS){ combatEnd("draw"); return; }   // 三十合未分胜负 → 强制平局退出
  combatRender();
}

/** 战斗结算：三态收尾 —— win 得利 / lose 受罚 / draw 平局（回合上限）均沿用原有奖惩口径。
 *  result 兼容旧布尔写法（true=胜 / false=败）。随后弹结果面板，由 combatFinish() 收尾并回调 onEnd(win)。 */
function combatEnd(result){
  if(!CB || CB.over) return;
  // ★ 2026-11-09 上午：死后不再走战斗结算发奖
  if(!P || P.ended || !P.alive){ CB.over=true; CB=null; return; }
  if(result===true) result="win";
  else if(result===false) result="lose";
  if(result!=="win" && result!=="lose" && result!=="draw") result="draw";
  CB.over=true;
  const win=(result==="win");
  if(result==="win"){
    // ★ 2026-10-31 下午：战利品随境界成长 —— 此前灵石 15~60、灵草 3~25 年全境固定，
    //   高境界时形同鸡肋（渡劫期 60 灵石不够高级聚灵阵一年年费 200；3~25 年草炼不了渡仙丹 minYear 38）。
    //   灵石 ×(境界序号+1)：炼气 15~60 不变，渡劫 135~540；
    //   灵草年份 +(境界序号×4)：与各境破境丹 minYear 对齐（炼虚 23~45 够炼虚丹 20、渡劫 35~57 够渡仙丹 38）。
    //   法器掉落不动（zhanli 全境通用添头）；失败惩罚不动，风险收益重新对上。
    const _ri=Math.max(0, P.realmIdx|0);
    const s=Engine.rint(15,60)*(_ri+1); P.stone+=s;
    const gains=["灵石+"+Engine.formatNumber(s)];
    if(Math.random()<0.4){ const _hy=Engine.rint(3+_ri*4,25+_ri*4); _pushHerb(_hy); gains.push(_hy+"年灵草×1"); }
    if(Math.random()<0.25){ P.art=forgeArt("zhanli"); gains.push("法器×1"); }
    sfx("victory"); sfx("coin");   // ★ 2026-11-01 音效：得胜短句 + 战利品铜钱
    log("你与「"+CB.title+"」激战 "+CB.round+" 回合，最终克敌制胜，获得"+gains.join("、")+"。","good");
  } else if(result==="lose"){
    const d=Engine.rint(8,25); P.life-=d; P.injured=3; P.stone=Math.max(0,P.stone-Engine.rint(0,20));
    sfx("defeat");   // ★ 2026-11-01 音效：落败低鸣
    log("不敌「"+CB.title+"」，你拼死突围，身受重伤（寿元 -"+d+"）。","bad");
  } else {
    log("与「"+CB.title+"」斗至 "+CB.round+" 回合仍未分胜负，各自收势。","event");
  }
  const cb=CB.onEnd;
  if(result==="lose" && P.life<=0){
    if(CB.noDeath){   // ★ 心魔劫：败不死，留一线生机
      P.life=1;
      clog("【一线生机】心魔散去前，你护住了心脉最后一丝清明——它要的是你的道，不是你的命。");
    } else {          // 陨落：不走结果面板，直接进结局
      CB=null; __combatEndCb=null;
      bgmMode("calm");   // ★ 2026-11-01 音效：出战切回平静 BGM（endGame 的 passing 另播）
      endGame("death");
      if(cb) cb(false);
      return;
    }
  }
  __combatEndCb=cb||null; __combatEndWin=win; __combatEndResult=result;   // 平局对回调按「未胜」处理（win=false），但 result 透传以便调用方区分平/败
  combatResultRender(result);
}
function combatResultRender(result){
  const win=(result==="win");
  const title = win ? "✦ 得胜" : (result==="draw" ? "⚖ 平局" : "✖ 落败");
  let html="<div class='combat-lock'>";
  html+="<h2>"+title+"</h2>";
  html+="<p class='tag'>"+CB.title+" ｜ 历 "+CB.round+" 合</p>";
  html+="<div class='card'>"+
    line("我方气血", Math.max(0,CB.hp)+" / "+CB.hpMax)+
    line("敌方气血", Math.max(0,CB.ehp)+" / "+CB.ehpMax)+
    line("余下灵力", P.mp+" / "+P.mpMax)+
  "</div>";
  html+="<p class='tag'>"+
    (win ? "战利品已入行囊，明细见手札。"
         : (result==="draw" ? "三十合已过，彼此皆未讨得便宜，就此罢手。" : "你拼死脱身，需静养数载方复。"))+
  "</p>";
  html+="<div class='row'><button class='btn primary' onclick='combatFinish()'>收势离去</button></div>";
  html+="</div>";
  showModal(html);
}
/** 关闭战斗面板并执行结束回调（门派任务在此结算奖励），最后刷新主界面 */
function combatFinish(){
  const cb=__combatEndCb, win=__combatEndWin, result=__combatEndResult;
  __combatEndCb=null; __combatEndResult=null;
  CB=null;
  closeModal();
  bgmMode("calm");   // ★ 2026-11-01 音效：战斗结束切回平静 BGM
  if(cb) cb(win, result);
  render();
}

/* ============================ 突破 ============================ */
/* 闭关深度（2026-10-09 新增；2026-10-10 重做）：叩关前由玩家自选投入的岁月与决心。
 *   · years      —— 本次突破消耗的寿元年数（交由 passYears 结算）
 *   · rateMod    —— 对预估成功率的修正
 *   · failLife   —— 失败时的寿元折损区间（愈浅愈轻）
 *   · failExp    —— 失败时的修为折损比例（真灵根享减半；旧注误写为废灵根，2026-10-29 晚间正名）
 *   · failInjured—— 失败后的重伤年数
 *   · failDamage —— 失败后的道基受损年数（0 = 无）
 *   · mindDrainFail —— 闭死关失败后的心境枯竭年数
 *   · mindDrainSucc —— 闭死关成功后的心境枯竭年数（较短）
 *   · reborn       —— 闭死关成功后的破境新生年数（修炼 +50%） */
const BREAK_DEPTHS = [
  { name:"浅尝辄止", years:2,  rateMod:-5,
    failLife:[5,10],   failExp:0.15, failInjured:2, failDamage:0,
    tip:"只耗两年、成算稍低，失败反噬亦轻——寿元见底时，不妨赌这一把。" },
  { name:"稳步推进", years:8,  rateMod:5,
    failLife:[8,15],   failExp:0.2,  failInjured:3, failDamage:3,
    tip:"按部就班，成算略有加成，进退有据。" },
  { name:"闭死关",   years:30, rateMod:12,
    failLife:[10,25],  failExp:0.3,  failInjured:4, failDamage:5,
    mindDrainFail:10, mindDrainSucc:5, reborn:5,
    tip:"隔绝外物、倾力一搏，成算最高；若得破境，便新生澄澈、五年之内修炼事半功倍，心境枯竭亦减半而愈。" }
];

/* ============================ 道途四课 · 炼气期新手任务链（2026-10-10） ============================
 * 目标：把保命机制（吐纳/识草/服药/看寿元叩关）塞进玩家认知，对抗"忘记吃药"与"赌徒闭关"。
 * 软强制：红点+奖励引导，不卡流程。仅炼气期（realmIdx===0）触发，按顺序完成。
 * 进度存 P.flags.tutorial（0~4）。 */
const TUTORIALS = [
  { key:"train", name:"吐纳",
    text:"你闭目吐纳，灵气入体，只觉丹田微暖。原来这便是修行。",
    rewardText:"聚气丹×1", hint:"去主页点「吐纳修炼」" },
  { key:"herb", name:"识草",
    text:"你俯身拨开草叶，认出了第一株灵草。山风过处，草叶轻摆，仿佛也在向你点头。",
    rewardText:"培元丹×2", hint:"照料玄玉瓶，收获灵草" },
  { key:"eat", name:"服药",
    text:"丹药入腹，暖流散入四肢百骸。原来这小小一丸，便是修士的第二条命——记住：在寿元见底之前服下它。",
    rewardText:"灵石×30", hint:"去丹房服下一颗培元丹" },
  { key:"break", name:"叩关",
    text:"你立于洞府门前，望向那扇通往筑基的门。深吸一口气——叩关之前，先看寿元余量，切莫做那寿元见底还敢闭死关的赌徒。",
    rewardText:"灵石×50、3年灵草×1、称号【初窥门径】", hint:"点「突破境界」看看" },
];
/** 当前道途四课进度（0~4） */
function tutorialStep(){ return (P && P.flags && P.flags.tutorial)||0; }
/** 发放第 i 课奖励（只认当前课：completeTutorial 在 tutorialStep()===i 时才调；
 *  ★ 2026-11-07 上午：直接调/重复调一律拒收——课业已过，tutorial 已+1，对不上号） */
function tutorialReward(i){
  if(tutorialStep()!==i) return;
  if(i===0){ P.pills["聚气丹"]=(P.pills["聚气丹"]||0)+1; }
  else if(i===1){ P.pills["培元丹"]=(P.pills["培元丹"]||0)+2; }   // ★ A 方案的 2 颗丹：在识草课发放，正逢用药教学点
  else if(i===2){ P.stone+=30; }
  else if(i===3){
    P.stone+=50; _pushHerb(3);
    P.flags._title_chukui=1;   // 称号【初窥门径】
  }
}
/** 完成第 i 课 */
function completeTutorial(i){
  // ★ 2026-11-25 上午：死后不领道途课业奖励（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  const t=TUTORIALS[i];
  tutorialReward(i);
  P.flags.tutorial=i+1;
  log("【道途·"+t.name+"】"+t.text+"<br>课业完成，得 <b class='gold'>"+t.rewardText+"</b>。"+(i===3?"<br><span class='gold'>✦ 道途四课功成，授称号【初窥门径】</span>":""),"good");
  floatText("道途·"+t.name+" · 功成","gold");
}
/** 进度检查：在 render() 末尾调用 */
function tutorialCheck(){
  if(!P || P.ended || P.realmIdx!==0) return;
  const s=tutorialStep();
  if(s>=4) return;
  if(s===0 && P.flags._didTrain) completeTutorial(0);
  else if(s===1 && P.flags._didHerb) completeTutorial(1);
  else if(s===2 && P.flags._didEat) completeTutorial(2);
  else if(s===3 && P.flags._didBreak) completeTutorial(3);
}
/** 当前课程的引导去向（红点用）：服药课去丹房，其余在主页 */
function tutorialHotTab(){
  const s=tutorialStep();
  if(!P || P.ended || P.realmIdx!==0 || s>=4) return null;
  return s===2 ? "alchemy" : "home";
}

/** 洞府开辟条件是否已达成（尚未开辟时）：筑基 + 贡献达标。UI 层唯一口径。 */
function caveUnlockable(){
  return !!(P && !P.cave && P.realmIdx>=CAVE_UNLOCK.realmIdx && (P.contrib||0)>=CAVE_UNLOCK.contrib);
}
/** 洞府是否"可达"：已开辟 / 已解锁过 / 条件刚达成。Tab 显示与解锁检测共用，防三处判定漂移。 */
function caveUnlockReached(){
  return !!(P && (P.cave || P.flags._caveUnlocked || caveUnlockable()));
}

/** 洞府 Tab 是否可见（纯 UI 层，不动 CAVE_UNLOCK 判定逻辑）：
 *  已开辟洞府，或满足开辟条件（筑基+20贡献）即显示；炼气期未达标时隐藏，避免无效点击。 */
function caveTabVisible(){
  return caveUnlockReached();
}
let __caveDotTimer=null;
function caveUnlockDotHot(){
  return !!(P && P.flags._caveUnlocked && !P.flags._caveVisited && Number(P.flags._caveDotUntil||0)>Date.now());
}
/** 洞府 Tab 红点（访客，2026-10-25 晚间）：有客人等候时亮起——
 * 客人不再只在洞府页内可见，洞府外也能一眼看到"有人来了"。纯 UI 判定，不碰数值。 */
function caveGuestDotHot(){
  return !!(P && P.cave && P.cave._guest);
}
function scheduleCaveDotExpiry(){
  if(__caveDotTimer){ clearTimeout(__caveDotTimer); __caveDotTimer=null; }
  const left=P ? Number(P.flags._caveDotUntil||0)-Date.now() : 0;
  if(left<=0) return;
  __caveDotTimer=setTimeout(function(){
    __caveDotTimer=null;
    if(P && P.flags){ P.flags._caveDotUntil=0; save(); buildTabs(); }
  }, left+30);
}
/** 洞府解锁瞬间检测（纯 UI 层，render 内调用）：
 *  条件首次满足 → 立永久标记 + 主界面弹一次引导；Tab 红点常亮直到首次访问洞府。 */
function checkCaveUnlock(){
  if(!P || P.ended) return;
  const reached=caveUnlockReached();
  if(!reached) return;
  if(!P.flags._caveUnlocked){
    P.flags._caveUnlocked=1;
    P.flags._caveDotUntil=Date.now()+8000;
    save();
    log("【洞府开启】筑基功成，门中赐下灵峰一座，自此有了自己的道场。","good");
  }
  scheduleCaveDotExpiry();
  if(P.flags._caveGuideShown) return;
  // 引导弹窗：避开战斗与已有弹窗；若此时不安全，保留未展示标记，后续 render 再补发
  const mask=$("#mask");
  const busy=((typeof CB!=="undefined") && CB && !CB.over) || (mask && mask.classList.contains("show"));
  if(!busy){
    P.flags._caveGuideShown=1; save();
    guideShow("cave","🏔 筑基功成，开辟洞府",
      "门中赐下灵峰一座，自此有了自己的道场。去灵田种下第一株灵草，开启你的洞府经营之路。",
      "前往洞府","switchTab('cave')");
  }
}
/* ============================ 新手引导·系统解锁弹窗（2026-10-10） ============================
 * guideShow(id, title, body, btnText, btnFn)：首次解锁时弹出，手札风格半透明。
 * z-index 100（高于 #mask 50/弹窗 80/抽屉 76），"我已知晓"关闭；设置里可永久关闭（_guideOff）。 */
function guideShow(id, title, body, btnText, btnFn){
  if(!P||P.ended) return false;
  if(P.flags._guideOff) return false;
  if(P.flags["_guide_"+id]) return false;
  P.flags["_guide_"+id]=1; save();
  const html="<div class='story' style='position:relative;z-index:100'>"
    +"<h2>"+title+"</h2><p>"+body+"</p>"
    +"<div class='row'>"
    +(btnText?"<button class='btn hot' onclick='closeModal();"+btnFn+"'>"+btnText+"</button>":"")
    +"<button class='btn' onclick='closeModal()'>我已知晓</button>"
    +"</div>"
    +"<p class='tag' style='margin-top:8px'><a class='lnk' onclick='guideOffForever()'>不再提示引导（可在设置中重新开启）</a></p>"
    +"</div>";
  showModal(html);
  return true;
}
function guideOffForever(){
  if(P){ P.flags._guideOff=1; save(); }
  closeModal();
  log("【设置】新手引导已永久关闭。","event");
}
/* ============================ 强制新手引导（Mask Tutorial，2026-10-10） ============================
 * 废弃手札引导方案。遮罩式强制引导：玩家只能点击高亮目标，亲手走完四步。
 * 流程：主页页签→一键吐纳→角色页签→行囊→丹房页签→服食丹药（赠聚气丹）→解锁初入云澜。
 * 吐纳只保留在主页；修行页不再重复同一入口。 */
const GUIDE_STEPS=[
  {tab:"home",    sel:'#tabbar [data-tab="home"]', tip:"仙途第一步——点击下方【主页】，从一键吐纳开始。"},
  {tab:"home",    sel:"#guideTunaBtn",     tip:"点击【吐纳修炼】，亲手完成修仙第一步。", act:"tuna"},
  {tab:"home",    sel:"#guideBottleBtn",   tip:"照料玄玉瓶——点一下，月华入瓶，灵草自生。这便是识草课。", act:"bottle"},
  {tab:"char",    sel:'#tabbar [data-tab="char"]', tip:"很好，灵气初通！接下来点击【角色】，看看你的家当。"},
  {tab:"char",    sel:"#guideBagBtn",      tip:"点击【行囊】，查看你的初始物品。", act:"bag"},
  {tab:"char",    sel:".guide-bag-next",   tip:"行囊里只收灵草、丹药与法宝。看完后点击【已查看 · 继续】。", act:"bagdone"},
  {tab:"alchemy", sel:'#tabbar [data-tab="alchemy"]', tip:"最后去【丹房】看看。已为你备好一颗聚气丹。"},
  {tab:"alchemy", sel:"#guidePillBtn",     tip:"点击【服食丹药】，看看你的丹药。", act:"pill"},
  {tab:"alchemy", sel:".guide-eat-btn",   tip:"点击【服下】，服下这颗培元丹——它是修士的第二条命，寿元见底前就靠它。", act:"eat"},
];
let _guideIdx=-1;   // -1=未在引导中，否则为当前步骤索引
/** 开始强制引导（newGame 调用） */
function guideStart(){
  if(!P||P.ended) return;
  if(P.flags._tutDone) return;   // 已完成过不再引导
  _guideIdx=0;
  guideShowStep(0);
}
/** 显示第 i 步 */
let _guidePaused=false;   // ★ P0修复：有剧情弹窗时暂停引导
function guideShowStep(i){
  guideClearHighlight();
  const st=GUIDE_STEPS[i]; if(!st) return;
  const mask=document.getElementById("guideMask");
  const spot=document.getElementById("guideSpot");
  const tip=document.getElementById("guideTip");
  // ★ P0修复1：互斥检测 — 有剧情弹窗时暂停引导，隐藏气泡
  try{
    const modalShowing=document.getElementById("mask")&&document.getElementById("mask").classList.contains("show");
    if(modalShowing){
      _guidePaused=true;
      if(mask) mask.style.display="none";
      if(spot) spot.style.display="none";
      if(tip) tip.style.display="none";
      return;
    }
  }catch(e){}
  _guidePaused=false;
  if(mask) mask.style.display="block";
  if(spot) spot.style.display="block";
  // 高亮目标
  const el=document.querySelector(st.sel);
  if(el){
    el.classList.add("guide-highlight");
    const layer=el.closest&&el.closest("#tabbar,#mask");
    if(layer) layer.classList.add("guide-layer");
    // tip 定位：目标在屏幕下半（页签）则 tip 放上方，否则放下方
    if(tip){
      // ★ P0修复3：跳过引导兜底按钮
      tip.innerHTML="<div>"+st.tip+"</div>"+
        "<div style='margin-top:8px;text-align:right'><a class='lnk' style='font-size:12px;opacity:.7' onclick='guideSkip()'>跳过引导 →</a></div>";
      tip.style.display="block";
      tip.style.pointerEvents="auto";   // 跳过按钮可点击
      try{
        const r=el.getBoundingClientRect(), pad=6;
        if(spot){
          const left=Math.max(0,r.left-pad), top=Math.max(0,r.top-pad);
          spot.style.left=left+"px"; spot.style.top=top+"px";
          spot.style.width=Math.min(window.innerWidth-left,r.width+pad*2)+"px";
          spot.style.height=Math.min(window.innerHeight-top,r.height+pad*2)+"px";
        }
        const tipH=90;
        let top = (r.top > window.innerHeight*0.6) ? (r.top-tipH-12) : (r.bottom+12);
        top=Math.max(8, Math.min(top, window.innerHeight-tipH-8));
        tip.style.top=top+"px";
        tip.style.left=Math.max(8, Math.min((r.left+r.width/2)-tip.offsetWidth/2, window.innerWidth-tip.offsetWidth-8))+"px";
      }catch(e){ tip.style.top="40%"; tip.style.left="11vw"; }
    }
  }
}
/** 清除高亮 */
function guideClearHighlight(){
  try{
    document.querySelectorAll(".guide-highlight").forEach(function(e){ e.classList.remove("guide-highlight"); });
    document.querySelectorAll(".guide-layer").forEach(function(e){ e.classList.remove("guide-layer"); });
  }catch(e){}
}
/** 推进到下一步（由 switchTab/quickTrain/bagMenu/takePill 中的钩子调用） */
function guideAdvance(){
  if(_guideIdx<0) return;
  _guideIdx++;
  if(_guideIdx>=GUIDE_STEPS.length){
    guideEnd();
    return;
  }
  const st=GUIDE_STEPS[_guideIdx];
  // 进入丹房步骤时赠送聚气丹
  if(st.act==="pill" && !(P.pills["聚气丹"]>0)){
    P.pills["聚气丹"]=(P.pills["聚气丹"]||0)+1;
    save();
  }
  // 等待 DOM 渲染后高亮（tab 切换是异步渲染）
  setTimeout(function(){ guideShowStep(_guideIdx); }, 150);
}
/** 结束引导：彻底销毁遮罩，解锁初入云澜 */
function guideEnd(){
  _guideIdx=-1;
  guideClearHighlight();
  try{
    const mask=document.getElementById("guideMask");
    const spot=document.getElementById("guideSpot");
    const tip=document.getElementById("guideTip");
    if(mask){ mask.style.display="none"; mask.remove(); }
    if(spot){ spot.style.display="none"; spot.remove(); }
    if(tip){ tip.style.display="none"; tip.remove(); }
  }catch(e){}
  if(P&&!P.flags._tutDone){
    P.flags._tutDone=1; save();
    // ★ 2026-11-07 下午：引导结束 ≠ 四课已毕——叩关课须等境界圆满才做得，引导里走不完；
    //   飘字按实际进度说：进度满 4 才称"四课已毕"，否则只说"引导已毕"，不谎报。
    floatText(tutorialStep()>=4 ? "道途四课已毕" : "引导已毕", "gold");
    setTimeout(function(){ storyNodeMaybe(); }, 600);   // 解锁初入云澜
  }
  render();
}
/** 是否在强制引导中 */
function guideActive(){ return _guideIdx>=0; }
/** ★ P0修复3：跳过引导 — 直接结束，状态保存，下次不再重头来 */
function guideSkip(){
  if(P){ P.flags._tutSkipped=1; }
  guideEnd();
}
/* 捕获阶段阻断非目标点击，目标按钮本身仍走原事件；防止遮罩穿透或误关弹窗 */
try{
  document.addEventListener("click",function(e){
    if(!guideActive()) return;
    // 跳过按钮是引导自身的兜底控制，必须先于“仅目标可点”拦截放行。
    const skip=e.target&&e.target.closest&&e.target.closest("#guideTip a");
    if(skip) return;
    const st=GUIDE_STEPS[_guideIdx], el=st&&document.querySelector(st.sel);
    if(el&&(e.target===el||el.contains(e.target))) return;
    e.preventDefault(); e.stopPropagation();
    if(e.stopImmediatePropagation) e.stopImmediatePropagation();
  },true);
  window.addEventListener("resize",function(){ if(guideActive()) guideShowStep(_guideIdx); });
}catch(e){}

/* ============================ 洞府系统（一期，2026-10-10） ============================
 * 设计对标：一念逍遥（多种田/离线生长）+ 觅长生（时间压迫感/跨系统材料）。
 * 架构：CAVE_LEVELS 配表（data.js）+ Engine.caveFieldMature 纯函数（engine.js）+ 此处薄封装。
 * 存档：P.cave 独立对象；灵草产出直接复用 P.herbs（{year} 结构），炼丹零摩擦。
 * 判定口径：caveUnlockable() / caveUnlockReached() 已上移至引导区统一定义（2026-10-24 去重）。 */
/** 开辟洞府：筑基 + 20 贡献。苦尽甘来、自立门户。 */
function openCave(){
  // ★ 2026-11-18 晚间：死后不操作、不落盘（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  if(P.cave) return;
  if(P.realmIdx<CAVE_UNLOCK.realmIdx){ toast("筑基之后，方可开辟洞府"); return; }
  if((P.contrib||0)<CAVE_UNLOCK.contrib){ toast("门派贡献不足（需 "+CAVE_UNLOCK.contrib+"）"); return; }
  P.contrib-=CAVE_UNLOCK.contrib;
  // 走法B（2026-10-10）：灵兽数据结构代码层预埋，UI 层隐藏；二期直接接入，无需二次迁移
  P.cave={ level:1, fields:[null,null], guests:[],
           beast:{ id:null, level:0, passive:null, active:null }, array:null };
  log("【开辟洞府】你于云澜后山择一灵秀之地，立下洞府「<b>茅屋</b>」。筑基功成，自立门户——从今往后，这方小天地便是你的根了。灵田×2 已开垦，可种植灵草。","good");
  floatText("洞府开辟 · 茅屋","gold");
  render(); save();
}
/** 升级洞府 */
function upgradeCave(){
  // ★ 2026-11-18 晚间：死后不操作、不落盘（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  if(!P.cave) return;
  const lv=P.cave.level;
  if(lv>=5){ toast("洞府已臻仙府，无需再升"); return; }
  const cost=CAVE_LEVELS[lv+1].upCost;
  // 校验资源
  if((P.stone||0)<(cost.stone||0)){ toast("灵石不足"); return; }
  if((P.contrib||0)<(cost.contrib||0)){ toast("门派贡献不足"); return; }
  if(cost.yaodan && ((P.items||{})["妖丹"]||0)<cost.yaodan){ toast("妖丹不足"); return; }
  let herbIdx=[];
  if(cost.herbYear){
    for(let i=0;i<P.herbs.length;i++) if(P.herbs[i].year>=cost.herbYear) herbIdx.push(i);
    if(herbIdx.length<cost.herbN){ toast("需 "+cost.herbN+" 株 "+cost.herbYear+" 年+灵草"); return; }
  }
  // 扣除
  P.stone-=cost.stone||0; P.contrib-=cost.contrib||0;
  if(cost.yaodan) P.items["妖丹"]-=cost.yaodan;
  herbIdx.sort((a,b)=>a-b);   // 从低年份开始扣
  herbIdx.sort((a,b)=>P.herbs[a].year-P.herbs[b].year);
  const take=herbIdx.slice(0,cost.herbN).sort((a,b)=>b-a);
  for(const ix of take) P.herbs.splice(ix,1);
  // 升级
  P.cave.level=lv+1;
  const nl=CAVE_LEVELS[lv+1];
  while(P.cave.fields.length<nl.fields) P.cave.fields.push(null);
  log("【洞府升级】洞府晋为「<b>"+nl.name+"</b>」！灵田×"+nl.fields+"，收获 "+(nl.harvestMult===3?"1→3（质变！）":"1→2")+"。","good");
  floatText("洞府 · "+nl.name,"gold");
  render(); save();
}
/** 种下灵草：消耗行囊中一株，移入田块 */
function doPlant(fi, herbIdx){
  // ★ 2026-11-18 晚间：死后不操作、不落盘（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  if(!P.cave || !P.cave.fields) return;
  if(P.cave.fields[fi]){ toast("此田已有作物"); return; }
  const h=P.herbs[herbIdx]; if(!h) return;
  P.herbs.splice(herbIdx,1);
  P.cave.fields[fi]={ seedYear:h.year, matureAt:P.year+h.year };
  log("你在灵田中种下 <b>"+h.year+" 年灵草</b>，"+h.year+" 年后可收获。田土翻新，静待天时。","event");
  closeModal(); render(); save();
}
/** 收获：直接写入 P.herbs（{year} 结构，炼丹零摩擦）；5% 变异奇遇 */
function harvestField(fi){
  // ★ 2026-11-18 晚间：死后不操作、不落盘（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  if(!P.cave || !P.cave.fields) return;
  const f=P.cave.fields[fi]; if(!f) return;
  if(!Engine.caveFieldMature(f, P.year)){ toast("尚未成熟"); return; }
  sfx("harvestLife");   // ★ 2026-11-01 音效：灵田收获 → 生机三音
  // ★ 伪灵根专属：灵田产量 +20%（2026-10-23 修：旧 Math.round(2*1.2)=2 在洞府 Lv1-3（基数 2）
  //   下加成被 round 静默吃掉；现走 Engine.caveHarvestN 纯函数，用进位累积器保证长期精确 +20%）
  const baseMult=CAVE_LEVELS[P.cave.level].harvestMult;
  const hn=Engine.caveHarvestN(baseMult, P.root, P.cave._weiCarry);
  P.cave._weiCarry=hn.carry;
  const mult=hn.mult;
  const weiTxt=(mult>baseMult)?("（伪灵根勤能补拙 +"+(mult-baseMult)+"）"):"";
  P.cave.fields[fi]=null;
  const roll=Math.random();
  if(roll<0.03){
    // 奇花：双倍收获（鬼谷八荒味）
    for(let i=0;i<mult*2;i++) _pushHerb(f.seedYear);
    log("【奇遇】田中忽生异香，一株灵草竟开出<b class='gold'>并蒂奇花</b>！收获翻倍，得 "+(mult*2)+" 株 "+f.seedYear+" 年灵草。","good");
    floatText("奇花 · 大丰收","gold");
  } else if(roll<0.05){
    // 毒草：颗粒无收，但抢救回种子（2026-11-01 晚间修：旧实现种子直接蒸发。
    //   仿真（probe_herb_mutation.js）：单局 30 次收获，45% 的局至少被毒一次，
    //   每局平均毒掉 0.6 株种子≈4 年草，单局最惨毒掉 74 年草；种一株 30 年草
    //   有 2% 概率"等 30 年+种子也没了"。保留 2% 惊吓与收获惩罚（鬼谷八荒味），
    //   只去掉双重惩罚：时间白等了，种子抢救回来，如实告诉玩家）
    //   2026-11-15 下午复核（step78）：阈值 0.03/0.05 单锁入回归；种子版蒙特卡罗
    //   奇花/毒草≈3%/2%、30 收局毒发≈45%、净得 1.04/2.05 株/轮（Lv1/Lv4 档）；数值与文案一字未动。
    _pushHerb(f.seedYear);
    log("【奇遇】田中灵草不知何故枯萎，根茎发黑——许是地气有毒，颗粒无收。好在根茎尚可抢救，<b>得回 1 株 "+f.seedYear+" 年种子</b>，来年换个种法罢。","bad");
  } else {
    for(let i=0;i<mult;i++) _pushHerb(f.seedYear);
    log("灵田收获：<b>"+mult+" 株 "+f.seedYear+" 年灵草</b>"+weiTxt+"，已入行囊，可直供炼丹。","good");
  }
  closeModal(); render(); save();
}
/** 种植选种弹窗：按年份分组 */
function plantSeedMenu(fi){
  if(!P.herbs.length){ toast("行囊中无灵草可种"); return; }
  const byYear={};
  P.herbs.forEach((h,ix)=>{ (byYear[h.year]=byYear[h.year]||[]).push(ix); });
  let html=MODAL_X+"<h2>选择种子</h2><p class='tag'>种下后需等同年份成熟（如 10 年草 → 10 年后收）。收获 1→"+CAVE_LEVELS[P.cave.level].harvestMult+"。</p><ul class='list'>";
  Object.keys(byYear).sort((a,b)=>a-b).forEach(function(y){
    const ixs=byYear[y];
    html+="<li><b>"+y+" 年灵草</b> ×"+ixs.length+"<div class='row'><button class='btn' onclick=\"doPlant("+fi+","+ixs[0]+")\">种下</button></div></li>";
  });
  html+="</ul>";
  showModal(html);
}
/* ============================ 洞府访客（2026-10-24 晚间） ============================
 * 设计（接上午日志「guests[] 还是空数组」）：访客是「每天想点开洞府看一眼」的理由，
 * 不是第二个收菜点——到访间隔 8–20 游戏年、礼物小且随缘、常常只留一句话；
 * 青丘故人只在 fox_bond 未了时出现、只叙旧不送礼。
 * 状态：P.cave._guest（当前等候的访客，null=无）、P.cave._guestNextAt（下次到访年）；
 * 老档无此字段视为「已到访期」，打开洞府即迎首位访客；来访记录进 P.cave.guests[]（上限 30）。
 * 到达判定挂在 render（每次渲染，2026-10-25 晚间前挂在 caveMenu：只在打开洞府页时掷，
 * 玩家不点洞府客人就永远不来）：只在「无等候访客且年份已到」时掷一次，
 * 掷后 _guest 非空，后续渲染不再重掷；招待后清 _guest 并约下次。存档结构未加必填字段，
 * 全部惰性初始化（与 _weiCarry / array 同款口径），SAVE_VERSION 不用升。
 * v1.1 联动（2026-10-25 上午，接晚间日志「跟家里已有的东西勾上」）：
 * ① 灵犬在家时，樵夫招待后多夸一句狗（纯文案，不碰数值/产出）；
 * ② 狐缘了断（echoed/chained）后，青丘故人会再来一次告别（farewell=true，仍不送礼），
 * 每世仅一次（P.cave._foxFarewellDone，惰性标记；转生清档后自然重置）。
 * v1.2 联动（2026-10-26 上午，接晚间日志「散修也讲讲洞府的变化」）：
 * ③ 散修招待时若聚灵阵正在运转（Engine.caveArrayEffective 口径：已布阵、开启、未休眠未崩坏），
 * 多夸一句阵法（纯文案，不碰数值/产出）；阵没转、没布阵时他不提这茬——跟樵夫夸狗同款写法。
 * v1.3 展示（2026-10-26 晚间）：guests[] 早就记了每位客人的年份和原话（上限 30），
 * 洞府页却只露一个计数——客人的话说完就散，翻不回来。这轮把最近 5 位的原话贴出来，
 * 纯展示，不碰记录、间隔、礼物和数值；等候中的客人仍只露名字不露原话，招待了才听得到。
 * v1.4 兜底（2026-10-27 上午）：等候分支只认 _guest 是否存在，不再要求 id 查得到——
 * 查不到的等候客人以前会滑进“无人等候”分支：无招待按钮、清不掉、堵住下次到访、
 * 洞府红点常亮。现在名字兜底“访客”照常出招待按钮，招待流程本就支持未知 id。 */
/* v2.0 熟络度（2026-11-02 上午，接 11-01 下午日志念想）：常来的客人攒熟络度——
 * 招待一次 _guestBond[id]+1（惰性初始化，老档无此字段照常起算，SAVE_VERSION 不升）。
 * 档位：1–2 初识、3–5 相熟、6+ 老友；纯文案向：等候 UI 露熟络度标签、
 * 往昔来客露相熟以上档位、第 3/6 次招待播一条该客人的熟人专属台词（familiarLines）。
 * 礼物概率/间隔/数值一个字不动——访客仍是"想点开看一眼的理由"，不是第二个收菜点。
 * v2.1（2026-11-02 晚间，接下午日志"老友之后的小事件"）：达"老友"（第 6 次招待）时，
 * 每位客人每世播一次小传故事（bondStory）——事件≠收菜：一次性、零资源产出、
 * 不新增可重复触发器（_guestBondDone 惰性标记，转生清档自然重置）。 */
function caveGuestById(id){
  for(var i=0;i<CAVE_GUESTS.length;i++) if(CAVE_GUESTS[i].id===id) return CAVE_GUESTS[i];
  return null;
}
/** 访客熟络度·读（2026-11-02 上午 v2.0）：某位客人的累计招待次数，纯读不写 */
function guestBondGet(id){
  var m=(P&&P.cave&&P.cave._guestBond)||{};
  return m[id]||0;
}
/** 访客熟络度·记（招待时调用）：惰性初始化 _guestBond，返回加后次数；老档无字段照常起算 */
function guestBondAdd(id){
  if(!P||!P.cave) return 0;
  if(!P.cave._guestBond||typeof P.cave._guestBond!=="object") P.cave._guestBond={};
  P.cave._guestBond[id]=(P.cave._guestBond[id]||0)+1;
  return P.cave._guestBond[id];
}
/** 访客熟络度·档位文案：0 初次登门、1–2 初识、3–5 相熟、6+ 老友 */
function guestBondLabel(id){
  var n=guestBondGet(id);
  if(n<=0) return "初次登门";
  return (n>=6?"老友":(n>=3?"相熟":"初识"))+"（第 "+n+" 次来访）";
}
function caveHasFoxBond(){
  var cm=(P&&P.flags&&P.flags.causality)||{};
  return !!(cm["fox_bond"] && cm["fox_bond"].state==="pending");
}
/** 灵犬是否在家（已迎回）：樵夫夸狗的唯一口径 */
function caveBeastHome(){
  return !!(P && P.cave && P.cave.beast && P.cave.beast.id);
}
/** 聚灵阵是否正在运转：散修夸阵的唯一口径（复用 Engine.caveArrayEffective，阵为 null 时为 false） */
function caveArrayRunning(){
  return !!(P && P.cave && Engine.caveArrayEffective(P.cave.array));
}
/** 青丘告别是否到期：狐缘已了断（echoed/chained）且本世尚未告别过 */
function caveFoxFarewellDue(){
  if(!P || !P.cave || P.cave._foxFarewellDone) return false;
  var cm=(P&&P.flags&&P.flags.causality)||{};
  var m=cm["fox_bond"];
  return !!(m && (m.state==="echoed" || m.state==="chained"));
}
/** 到访判定（render 入口调用，caveMenu 内保留同款调用作幂等兜底）：年份已到且无人等候时掷一位访客，礼物到访时预掷 */
function maybeGuestArrives(){
  // ★ 2026-11-18 晚间：死后不操作、不落盘（与 2026-11-09 丹方口径一致；render 4074 行已有 !P.ended 门控，caveMenu 路径无门控，此处兜底）
  if(!P || P.ended || !P.alive) return;
  if(!P || !P.cave) return;
  if(P.cave._guest) return;
  var nextAt=(typeof P.cave._guestNextAt==="number") ? P.cave._guestNextAt : P.year;
  if(P.year<nextAt) return;
  var id, g, line, giftYear=null, farewell=false;
  if(caveFoxFarewellDue()){
    /* 告别是故事收束，不是随缘抽取：到期后下次到访必是青丘故人，且仅此一次 */
    g=caveGuestById("foxfriend"); id="foxfriend"; farewell=true;
    if(!g) return;
    var fl=(g.farewellLines&&g.farewellLines.length)?g.farewellLines:g.lines;
    line=fl[Math.floor(Math.random()*fl.length)];
  } else {
    id=Engine.guestPick(caveHasFoxBond(), Math.random);
    g=id ? caveGuestById(id) : null;
    if(!g) return;
    line=g.lines[Math.floor(Math.random()*g.lines.length)];
    if(g.gift && Math.random()<g.gift.chance) giftYear=Engine.rint(g.gift.yearMin, g.gift.yearMax);
  }
  if(!g) return;
  P.cave._guest={ id:id, line:line, giftYear:giftYear, arrivedAt:P.year, farewell:farewell };
  log("【访客】"+g.name+"来到了你的洞府外，似有话想说。","event");
  sfx("visitorKnock");   // ★ 2026-11-01 音效：访客到 → 叩门两声
  try{ save(); }catch(e){}
}
/** 招待：留记录、送预掷的礼（或只叙旧）、约下次到访 */
function greetGuest(){
  // ★ 2026-11-18 晚间：死后不操作、不落盘（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  if(!P || !P.cave || !P.cave._guest) return;
  var gv=P.cave._guest, g=caveGuestById(gv.id);
  if(!Array.isArray(P.cave.guests)) P.cave.guests=[];
  P.cave.guests.push({ id:gv.id, year:P.year, line:gv.line });
  if(P.cave.guests.length>GUEST_HISTORY_MAX) P.cave.guests.splice(0, P.cave.guests.length-GUEST_HISTORY_MAX);
  log("【访客】"+(g?g.name:"访客")+"：「"+gv.line+"」","event");
  if(gv.giftYear){
    _pushHerb(gv.giftYear);
    log("临别时，"+(g?g.name:"访客")+"留下一株 <b>"+gv.giftYear+" 年灵草</b>，已入行囊。","good");
  } else if(gv.farewell){
    P.cave._foxFarewellDone=true;
    log("它最后望了你一眼，转身走入山雾——这段缘，至此两清，来日山水有相逢。","event");
  } else if(g && g.foxOnly){
    log("白狐的身影没入山雾，只留下一阵松香——缘分这东西，不用送什么，记得就好。","event");
  }
  if(gv.id==="woodcutter" && caveBeastHome()){
    log("樵夫临走多看了「<b>"+(P.cave.beast.name||"灵犬")+"</b>」一眼：这狗养得真好，毛色亮堂，守着山门比人还尽心。","event");
  }
  if(gv.id==="wanderer" && caveArrayRunning()){
    log("云游散修临走多望了聚灵阵一眼：道友这阵法布得讲究，灵气聚而不散，在此修行事半功倍。","event");
  }
  /* ★ 2026-11-02 上午 v2.0 熟络度：招待计数；第 3 次达"相熟"/第 6 次达"老友"时，
   * 播一条该客人的熟人专属台词（familiarLines），纯文案，礼物/间隔/数值不动。 */
  var bondN=guestBondAdd(gv.id);
  if(bondN===3||bondN===6){
    var gfl=g&&g.familiarLines;
    var gline=gfl?(bondN===3?gfl[0]:gfl[1]):null;
    if(gline) log("【故人】"+(g?g.name:"访客")+"：「"+gline+"」","event");
  }
  /* ★ 2026-11-02 晚间 v2.1 老友小事件：达"老友"（第 6 次招待）时，每位客人每世播一次
   * 小传故事（bondStory）。"事件≠收菜"边界：①只触发一次（_guestBondDone 惰性标记，
   * 转生清档自然重置）；②零资源产出——不给草/石/妖丹，不改间隔/礼物/数值；
   * ③不新增可重复触发器：familiarLines[1] 照常先播，小传另起一段随后播；
   * ④老档无字段照常起算（_guestBond 惰性初始化），SAVE_VERSION 不升。 */
  if(bondN===6 && g && g.bondStory){
    if(!P.cave._guestBondDone||typeof P.cave._guestBondDone!=="object") P.cave._guestBondDone={};
    if(!P.cave._guestBondDone[gv.id]){
      P.cave._guestBondDone[gv.id]=true;
      log("【故人小传】"+g.name+"："+g.bondStory,"event");
    }
  }
  P.cave._guest=null;
  P.cave._guestNextAt=P.year+Engine.guestGap(Math.random);
  render(); save();
}
/** 访客区 HTML：有人等候 → 招待按钮；无人 → 一句清幽提示 + 到访计数
 * （2026-10-27 上午兜底：等候分支只认 _guest 是否存在；id 查不到时名字兜底“访客”，
 *  招待按钮照常出——greetGuest 本就支持未知 id，UI 不再把客人卡在门外。） */
function caveGuestHtml(){
  if(!P || !P.cave) return "";
  var gv=P.cave._guest, g=gv ? caveGuestById(gv.id) : null;
  var html="<h3>访客</h3>";
  if(gv){
    html+="<ul class='list'><li><b>"+(g?g.name:"访客")+"</b> 在洞府外等候 <span class='tag'>"+gv.arrivedAt+" 年到访 · 熟络度："+guestBondLabel(gv.id)+"</span><div class='row'><button class='btn hot' onclick='greetGuest()'>招待</button></div></li></ul>";
  } else {
    var n=Array.isArray(P.cave.guests) ? P.cave.guests.length : 0;
    html+="<p class='tag'>洞府清幽，偶有山客来访（每隔些年头）。"+(n?"至今已有 "+n+" 位访客到访。":"")+"</p>";
    if(n){
      /* 往昔来客（2026-10-26 晚间）：最近 5 位客人的年份与原话，新者在前；
       * 纯展示：不改 guests[] 记录、不动间隔/礼物/数值；未知 id 兜底显示「访客」。 */
      var hist=P.cave.guests, start=Math.max(0, hist.length-5);
      html+="<p class='tag'>往昔来客：</p><ul class='list'>";
      for(var hi=hist.length-1; hi>=start; hi--){
        var rec=hist[hi], rg=caveGuestById(rec.id);
        var rline=String(rec.line==null?"":rec.line).replace(/</g,"&lt;");
        /* ★ 2026-11-02 上午 v2.0 熟络度：相熟以上的老面孔，在往昔来客里露个档位 */
        var rbn=guestBondGet(rec.id);
        var rbtier=rbn>=6?"老友":(rbn>=3?"相熟":"");
        html+="<li><span class='tag'>"+rec.year+" 年</span> <b>"+(rg?rg.name:"访客")+"</b>"+(rbtier?" <span class='tag'>"+rbtier+"</span>":"")+"：「"+rline+"」</li>";
      }
      html+="</ul>";
    }
  }
  return html;
}
/** 洞府主界面 */
function caveMenu(){
  let html="<h2>🏔 洞府</h2>";
  if(!P.cave){
    if(P.realmIdx<CAVE_UNLOCK.realmIdx){
      html+="<p class='tag'>炼气期是天堑与练兵场，心无旁骛，方能筑基。待你筑基功成，自有开辟洞府之日。</p>";
    } else if((P.contrib||0)<CAVE_UNLOCK.contrib){
      html+="<p class='tag'>开辟洞府需门派贡献 ×"+CAVE_UNLOCK.contrib+"（当前 "+(P.contrib||0)+"）。多做门派任务，攒些功绩再来。</p>";
    } else {
      html+="<p>筑基功成，自立门户。你于云澜后山看中一处灵秀之地——</p><div class='row'><button class='btn primary' onclick='openCave()'>开辟洞府（贡献×"+CAVE_UNLOCK.contrib+"）</button></div>";
    }
    setHTML("caveContent", html); return;
  }
  const lv=P.cave.level, cfg=CAVE_LEVELS[lv];
  maybeGuestArrives();
  const yao=(P.items||{})["妖丹"]||0;
  html+="<p class='tag'>「"+cfg.name+"」· 灵田×"+cfg.fields+" · 收获 1→"+cfg.harvestMult+(yao?" · 妖丹×"+yao:"")+"</p>";
  // 升级
  if(lv<5){
    const nc=CAVE_LEVELS[lv+1], c=nc.upCost;
    let costTxt="灵石×"+c.stone;
    if(c.contrib) costTxt+="、贡献×"+c.contrib;
    if(c.herbYear) costTxt+="、"+c.herbYear+"年+灵草×"+c.herbN;
    if(c.yaodan) costTxt+="、妖丹×"+c.yaodan;
    html+="<div class='row'><button class='btn' onclick='upgradeCave()'>升级 → "+nc.name+"（"+costTxt+"）</button></div>";
  } else html+="<p class='tag gold'>✦ 已臻仙府，天下灵秀尽归于此。</p>";
  // 灵田
  html+="<h3>灵田</h3><ul class='list'>";
  P.cave.fields.forEach(function(f,fi){
    if(!f){
      html+="<li>空田 <span class='tag'>虚位以待</span><div class='row'><button class='btn' onclick='plantSeedMenu("+fi+")'>种植</button></div></li>";
    } else if(Engine.caveFieldMature(f, P.year)){
      html+="<li><b>"+f.seedYear+" 年灵草</b> <span class='gold'>已成熟</span><div class='row'><button class='btn hot' onclick='harvestField("+fi+")'>收获</button></div></li>";
    } else {
      html+="<li>"+f.seedYear+" 年灵草 <span class='tag'>"+Engine.caveFieldLeft(f,P.year)+" 年后成熟</span></li>";
    }
  });
  html+="</ul>";
  // —— 洞府访客（2026-10-24 晚间） ——
  html+=caveGuestHtml();
  // —— 洞府二期：聚灵阵 ——
  html+=caveArrayHtml();
  // —— 洞府二期：灵兽 ——
  html+=caveBeastHtml();

  setHTML("caveContent", html);
}

/* ============================ 洞府二期：聚灵阵（2026-10-10） ============================
 * 状态机：运转中 ⇄ 休眠 → 崩坏。防挫败：欠费只休眠（加成暂停），补缴恢复；
 * 休眠超 5 年才崩坏，等级保留，妖丹修复。 */
/** 阵等级上限（随洞府等级）：洞府 Lv2→阵Lv1，Lv3→阵Lv2，Lv4→阵Lv3 */
function arrayMaxLevel(){
  if(!P || !P.cave) return 0;
  const cl=P.cave.level;
  return cl>=4?3 : cl>=3?2 : cl>=2?1 : 0;
}
/** 聚灵阵数据访问器（防御式：老档/异常档自动补标准结构） */
function caveArray(){
  if(!P.cave.array || typeof P.cave.array!=="object")
    P.cave.array={ level:0, built:false, on:false, core:0, dormant:false, dormantYears:0, broken:false };
  return P.cave.array;
}
/** 布阵 / 升级阵法 */
function buildArray(){
  // ★ 2026-11-18 晚间：死后不操作、不落盘（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  const a=caveArray(), cap=arrayMaxLevel(), nx=a.level+1;
  if(nx>cap){ toast("洞府等级不足，阵法已至上限"); return; }
  // ★ 2026-11-08 上午修：崩坏的阵不许直接升级绕开妖丹修复（与 toggleArray/placeDemonCore 同口径）；
  //   休眠欠费时升级也不再一笔勾销——先按 toggleArray/applyArrayUpkeep 同口径结算
  //   （当年年费 + 尽力补缴欠费，手头不够时余欠按老口径豁免），否则阵纹崩裂的账就赖掉了。
  if(a.broken){ toast("阵法已崩坏，需妖丹修复"); return; }
  const cfg=SPIRIT_ARRAY[nx], cost=cfg.build;
  let upkeepDue=0, arrearsPaid=0;
  if(a.dormant){
    upkeepDue=SPIRIT_ARRAY[a.level].upkeep;
    if((P.stone||0)<cost+upkeepDue){ toast("灵石不足（升级需 "+cost+"，另欠年费 "+upkeepDue+"，阵法仍在休眠）"); return; }
  } else if((P.stone||0)<cost){ toast("灵石不足（需 "+cost+"）"); return; }
  P.stone-=cost;
  if(a.dormant){
    const arrears=a.dormantYears*upkeepDue;
    P.stone-=upkeepDue;
    if(arrears>0){ arrearsPaid=Math.min(P.stone, arrears); P.stone-=arrearsPaid; }
    a.dormant=false; a.dormantYears=0;
  }
  a.level=nx; a.built=true; a.on=true; a.broken=false; a.dormant=false; a.dormantYears=0;
  log("【布设聚灵阵】你于洞府灵脉节点布下「<b>"+cfg.name+"</b>」，灵气渐聚，挂机修为 +"+Math.round(cfg.mult*100)+"%。年费 "+cfg.upkeep+" 灵石，量力而行。"+(arrearsPaid>0?"（补缴欠费 "+arrearsPaid+" 灵石）":""),"good");
  floatText(cfg.name+" · 布阵功成","gold");
  render(); save();
}
/** 阵法开关 */
function toggleArray(){
  // ★ 2026-11-18 晚间：死后不操作、不落盘（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  const a=caveArray();
  if(!a.built||a.broken){ toast(a.broken?"阵法已崩坏，需妖丹修复":"尚未布阵"); return; }
  a.on=!a.on;
  // ★ 2026-10-31 上午修：休眠中手动重开，有钱当场结算恢复（扣当年年费+补欠费，与年结同口径，不扣成负数）；
  //   没钱则如实告知仍在休眠。旧文案无条件报"重新运转"，与 dormant 状态打架——玩家以为阵转了，其实加成仍是 0。
  if(a.on && a.dormant){
    const cost=SPIRIT_ARRAY[a.level].upkeep;
    if((P.stone||0)>=cost){
      const arrears=a.dormantYears*cost;
      P.stone-=cost;
      let paid=0;
      if(arrears>0){ paid=Math.min(P.stone, arrears); P.stone-=paid; }
      a.dormant=false; a.dormantYears=0;
      log("灵石到位，聚灵阵重焕灵光，再度运转"+(paid>0?"（补缴欠费 "+paid+" 灵石）":"")+"。","good");
      sfx("arrayHum");   // ★ 2026-11-01 音效：聚灵阵运转 → 低频嗡鸣
    } else {
      log("你重新开启了聚灵阵，但灵石仍不够缴年费（需 "+cost+"），阵法依旧休眠——待灵石充盈时会自动恢复。","bad");
    }
  } else {
    log(a.on?"聚灵阵重新运转，灵气复聚。":"你亲手停了聚灵阵，洞府重归清静。","event");
    if(a.on) sfx("arrayHum");   // ★ 2026-11-01 音效：聚灵阵运转
  }
  render(); save();
}
/** 放置妖丹阵眼（50 年免维护 + 增效；休眠中放置立即恢复） */
function placeDemonCore(){
  // ★ 2026-11-18 晚间：死后不操作、不落盘（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  const a=caveArray();
  if(!a.built||a.broken){ toast("阵法未建成或已崩坏"); return; }
  if(a.core>0){ toast("阵眼灵力尚足"); return; }
  if(((P.items||{})["妖丹"]||0)<1){ toast("没有妖丹"); return; }
  P.items["妖丹"]--;
  a.core=ARRAY_CORE_YEARS;
  if(a.dormant){ a.dormant=false; a.dormantYears=0; log("妖丹入阵眼，枯竭的灵脉骤然复苏——聚灵阵重焕灵光！","good");
      sfx("arrayHum"); }   // ★ 2026-11-01 音效：聚灵阵运转 → 低频嗡鸣
  else log("【阵眼】你将一枚妖丹置入阵眼，"+ARRAY_CORE_YEARS+" 年内免纳维持费，阵法增效五成。","good");
  render(); save();
}
/** 修复崩坏阵法（妖丹×1，等级保留） */
function repairArray(){
  // ★ 2026-11-18 晚间：死后不操作、不落盘（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  const a=caveArray();
  if(!a.broken){ toast("阵法完好，无需修复"); return; }
  if(((P.items||{})["妖丹"]||0)<1){ toast("需妖丹×1"); return; }
  P.items["妖丹"]--;
  a.broken=false; a.dormant=false; a.dormantYears=0; a.on=true;
  log("【重铸阵法】妖丹化入阵纹，崩裂的灵脉一一弥合，聚灵阵恢复如初（等级保留）。","good");
  render(); save();
}
/** 聚灵阵年费结算（独立函数；passYears 逐年调用；单年逻辑） */
function applyArrayUpkeep(){
  if(!P || !P.cave) return;
  const a=P.cave.array;
  if(!a || !a.built || a.level<1 || !a.on || a.broken) return;
  if(a.core>0){ a.core--; return; }                       // 阵眼期：免维护费
  const cost=SPIRIT_ARRAY[a.level].upkeep;
  if((P.stone||0)>=cost){
    const arrears=a.dormantYears*cost;
    P.stone-=cost;
    if(arrears>0){                                          // 补扣欠费，不扣成负数
      const pay=Math.min(P.stone, arrears);
      P.stone-=pay;
      log("灵石充盈，聚灵阵重焕灵光，再度运转（补缴欠费 "+pay+" 灵石）。","good");
      sfx("arrayHum");   // ★ 2026-11-01 音效：聚灵阵运转 → 低频嗡鸣
    } else if(a.dormant){
      log("灵石充盈，聚灵阵重焕灵光，再度运转。","good");
      sfx("arrayHum");   // ★ 2026-11-01 音效：聚灵阵运转 → 低频嗡鸣
    }
    a.dormant=false; a.dormantYears=0;
  } else {
    if(!a.dormant){ a.dormant=true; log("⚠ 灵石不足，聚灵阵灵力枯竭，暂停运转。","bad"); }
    a.dormantYears++;
    if(a.dormantYears>ARRAY_BREAK_YEARS && !a.broken){
      a.broken=true; a.dormant=false;
      log("【阵法崩坏】聚灵阵久乏灵石供养，阵纹黯淡崩裂，需以 <b>妖丹×1</b> 重铸修复（等级保留）。","bad");
    }
  }
}
/** 聚灵阵区块 HTML */
function caveArrayHtml(){
  const a=(P.cave&&P.cave.array)||{level:0,built:false,on:false,core:0,dormant:false,dormantYears:0,broken:false};
  const cap=arrayMaxLevel();
  let html="<h3>聚灵阵</h3>";
  if(a.level<1){
    if(cap<1) html+="<p class='tag'>洞府升至精舍（Lv2）后可布阵。</p>";
    else html+="<p class='tag'>可布设「"+SPIRIT_ARRAY[1].name+"」（挂机修为 +15%，年费 30 灵石）。</p><div class='row'><button class='btn' onclick='buildArray()'>布阵（300 灵石）</button></div>";
    return html;
  }
  const cfg=SPIRIT_ARRAY[a.level];
  let st;
  if(a.broken) st="<span class='bad'>已崩坏</span>";
  else if(a.dormant) st="<span class='bad'>灵力枯竭（休眠 "+a.dormantYears+" 年）</span>";
  else if(!a.on) st="<span class='tag'>已关闭</span>";
  else st="<span class='good'>运转中</span>"+(a.core>0?" <span class='tag'>阵眼余 "+a.core+" 年</span>":"");
  html+="<p>"+cfg.name+" · "+st+" <span class='tag'>挂机修为 +"+Math.round(cfg.mult*100)+"% · 年费 "+cfg.upkeep+" 灵石</span></p><div class='row'>";
  if(a.broken) html+="<button class='btn hot' onclick='repairArray()'>妖丹修复（×1，余 "+(((P.items||{})["妖丹"]||0))+"）</button>";
  else {
    html+="<button class='btn' onclick='toggleArray()'>"+(a.on?"关闭":"开启")+"</button>";
    if(a.level<cap) html+="<button class='btn' onclick='buildArray()'>升级·"+SPIRIT_ARRAY[a.level+1].name+"（"+SPIRIT_ARRAY[a.level+1].build+" 灵石）</button>";
    if(a.core<=0) html+="<button class='btn' onclick='placeDemonCore()'>置入妖丹阵眼（余 "+(((P.items||{})["妖丹"]||0))+"）</button>";
  }
  html+="</div>";
  return html;
}

/* ============================ 洞府二期：灵犬被动（2026-10-10） ============================
 * 数据驱动：被动数值全走 BEAST_TIERS + Engine.beastPassive(level)，战斗代码零硬编码。
 * 二期只做被动（陪伴/回血/挂机），协战延后；beast.active 预留。 */
/** 迎回灵犬（_spiritDog 伏笔回收） */
function claimBeast(){
  // ★ 2026-11-18 晚间：死后不操作、不落盘（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  // ★ 2026-11-27 下午（step116，用户拍板 A）：与 UI 同口径——迎回按钮仅在 _spiritDog 伏笔成立时渲染，未救过犬直调不授灵兽
  if(!P.flags._spiritDog) return;
  const b=P.cave.beast;
  if(b.id){ toast("灵兽已在洞府中"); return; }
  b.id="spiritDog"; b.level=1; b.name="";
  /* ★ 2026-10-29 下午修：迎回即了断。救犬时种下的 saved_spirit_dog 是 pending；
   *   狗都住下了，标记还挂着“未了”，了断尘缘结算会把它当未了之因列出来，
   *   文案上前后打架。与迁移回填同口径（claimed→echoed、note 追加“后于洞府重逢”）；
   *   直接改状态，不走 echoMark（回填路径也不写回响冷却，口径一致）。
   *   小狐回响前置 hasCausalityKind 不看 state，故仍可触发，与重载路径行为一致。 */
  (function(){ const cm=(P.flags&&P.flags.causality)||{}, m=cm["saved_spirit_dog"];
    if(m && m.state==="pending"){
      if((m.note||"").indexOf("洞府重逢")<0) m.note=(m.note||"")+"，后于洞府重逢";
      m.state="echoed";
    } })();
  showModal(MODAL_X+"<h2>🐕 故犬归来</h2><p>你于洞府前立定，忽听林间窸窣——一只黄犬自雾中奔出，围着你转了三圈，呜咽着拿头蹭你的手。<br><br>是它。当年崖边雨夜，你以培元灵草救下的那只灵犬幼崽。如今它循着气息，找来了。<br><br>你蹲下身，轻声道：</p><p><input id='beastNm' value='' placeholder='给它取个名字…' style='width:100%;padding:8px;background:#0a0d12;border:1px solid var(--line);color:var(--gold2);border-radius:8px;font-family:inherit;font-size:16px'></p><div class='row'><button class='btn primary' onclick='confirmBeastName()'>就叫这个名字</button></div>");
  log("【故犬归来】当年崖边救下的灵犬幼崽，循着气息找来了。从今往后，洞府又多了一位家人。","good");
}
function confirmBeastName(){
  // ★ 2026-11-18 晚间：死后不操作、不落盘（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  const v=(($("#beastNm")||{}).value||"").trim().slice(0,6);
  P.cave.beast.name=v||"阿黄";
  closeModal();
  log("灵犬「<b>"+P.cave.beast.name+"</b>」在洞府住下了。它会在你挂机时守着聚灵阵，也会在你斗法时护着你。","good");
  // ★ 新手引导：灵兽解锁
  guideShow("beast","🐕 灵犬随你入洞府",
    "灵犬已认你为主。去洞府界面查看它的状态——记得按时喂食，它会在你挂机和斗法时守护你。",
    "查看灵兽","switchTab('cave')");
  render(); save();
}
/** 喂食进阶（食物绑定现有资源：灵草/妖丹；UI 明示需求）
 * ★ 2026-11-02 上午改：灵力尽失疗伤不再自动优先扣妖丹——妖丹要留着升洞府/修阵，
 * 留不留玩家说了算。疗伤改为二选一：feedBeast('herb') 灵草×5 → +1；
 * feedBeast('yaodan') 妖丹×1 → +3；不带参数调用只提示选择，不再静默扣妖丹。
 * 数值（+1/+3、满 10 复原）一字不动。非疗伤的进阶分支照旧，无参数调用。 */
function feedBeast(mode){
  // ★ 2026-11-18 晚间：死后不操作、不落盘（与 2026-11-09 丹方口径一致）
  if(!P || P.ended || !P.alive) return;
  const b=P.cave.beast;
  if(!b.id){ toast("洞府中尚无灵兽"); return; }
  // ★ 灵力尽失（故犬之缘）：喂养疗伤，不进阶；满 10 复原
  if(b.drained){
    const NEED=10;
    const heal=Math.min(NEED,(b.drainHeal||0));
    let gain=0, costTxt="";
    if(mode==="yaodan"){
      if(((P.items||{})["妖丹"]||0)<1){ toast("妖丹不足，无法以妖丹疗伤"); return; }
      P.items["妖丹"]--; gain=3; costTxt="妖丹×1";
    } else if(mode==="herb"){
      if(P.herbs.length<5){ toast("灵草不足（需 5 株）"); return; }
      P.herbs.sort((x,y)=>x.year-y.year); P.herbs.splice(0,5); gain=1; costTxt="灵草×5";
    } else { toast("请选择以灵草或妖丹为灵犬疗伤"); return; }
    b.drainHeal=Math.min(NEED,heal+gain);
    if(b.drainHeal>=NEED){
      b.drained=false; b.drainHeal=0;
      log("【灵犬复原】多年喂养，「<b>"+(b.name||"灵犬")+"</b>」灵力尽复，眼中重现金芒。它蹭了蹭你的手——那些年的情义，都没有白费。","good");
      sfx("dogBark");   // ★ 2026-11-01 音效：灵犬互动
      floatText("灵犬 · 灵力尽复","gold");
    } else {
      log("你以"+costTxt+"为「<b>"+(b.name||"灵犬")+"</b>」疗伤，灵力恢复 <b>"+b.drainHeal+" / "+NEED+"</b>。","event");
    }
    render(); save(); return;
  }
  if(b.level>=3){ toast("灵犬已至妖兽之境，暂无可进之阶"); return; }
  const need=BEAST_TIERS[b.level].feed;
  if(need.herbs && P.herbs.length<need.herbs){ toast("灵草不足（需 "+need.herbs+" 株，现有 "+P.herbs.length+" 株）"); return; }
  if(need.yaodan && ((P.items||{})["妖丹"]||0)<need.yaodan){ toast("妖丹不足（需 "+need.yaodan+" 枚）"); return; }
  if(need.herbs){ P.herbs.sort((x,y)=>x.year-y.year); P.herbs.splice(0,need.herbs); }  // 先喂低年份
  if(need.yaodan){ P.items["妖丹"]-=need.yaodan; }
  b.level++;
  const t=BEAST_TIERS[b.level];
  log("【灵犬进阶】「<b>"+(b.name||"灵犬")+"</b>」晋为「<b>"+t.name+"</b>」！"+beastPassiveText()+".","good");
      sfx("dogBark");   // ★ 2026-11-01 音效：灵犬进阶
  floatText("灵犬 · "+t.name,"gold");
  render(); save();
}
/** 灵犬被动文本（读配置，不写死）
 * ★ 2026-11-01 下午修：此前 tier 只要有 arrayMult 就写"聚灵阵效果 +X%"——
 * 阵没布/关了/休眠/崩坏时 idleRate 根本不加这一笔（Engine.caveArrayMult→0 门控），
 * 文案在撒谎（与 10-31 toggleArray 文案修同类问题）。现只在阵真正运转时露脸。 */
function beastPassiveText(){
  const b=P.cave&&P.cave.beast;
  // ★ 2026-11-01 晚间修：灵力尽失（故犬之缘）时被动全无——数值侧 beastInCombat/idleRate
  //   均有 !drained 门控、剧情文案亦明说"被动全无"，此前这里只看 level 照吹被动，
  //   与 11-01 下午修的"阵没转却写 +10%"同类撒谎。现如实显示。
  if(b&&b.drained) return "灵力尽失 · 被动暂止（疗伤中）";
  const p=Engine.beastPassive(b.level), parts=[];
  if(p.arrayMult && caveArrayRunning()) parts.push("聚灵阵效果 +"+Math.round((p.arrayMult-1)*100)+"%");
  if(p.healPerRound) parts.push("战斗每回合回血 "+p.healPerRound);
  if(p.idleMult) parts.push("挂机修为 +"+Math.round((p.idleMult-1)*100)+"%");
  return parts.length?("被动："+parts.join("、")):"暂无被动";
}
/** 灵兽区块 HTML */
function caveBeastHtml(){
  const b=(P.cave&&P.cave.beast)||{id:null,level:0,name:"",passive:null,active:null};
  let html="<h3>灵兽</h3>";
  if(!b.id){
    if(P.flags._spiritDog) html+="<p class='tag'>林间似有故犬气息徘徊……</p><div class='row'><button class='btn hot' onclick='claimBeast()'>迎回灵犬</button></div>";
    else html+="<p class='tag'>洞府空空，或有机缘得一灵兽作伴。（坊市/历练机缘，二期未实装）</p>";
    return html;
  }
  const t=BEAST_TIERS[b.level];
  html+="<p>🐕 「<b>"+(b.name||"灵犬")+"</b>」· "+t.name+" <span class='tag'>"+beastPassiveText()+"</span></p>";
  // ★ 灵力尽失（故犬之缘）：显示疗伤进度；2026-11-02 上午改二选一按钮，不再自动扣妖丹
  if(b.drained){
    const haveH=P.herbs.length, haveY=((P.items||{})["妖丹"]||0);
    html+="<p class='tag' style='color:var(--red)'>灵力尽失 · 疗伤 "+(b.drainHeal||0)+" / 10</p>"
      +"<div class='row'><button class='btn' "+(haveH>=5?"":"disabled")+" onclick='feedBeast(\"herb\")'>喂灵草×5（+1，现 "+haveH+" 株）</button>"
      +"<button class='btn' "+(haveY>=1?"":"disabled")+" onclick='feedBeast(\"yaodan\")'>喂妖丹×1（+3，现 "+haveY+" 枚）</button></div>"
      +"<p class='tag'>妖丹攒着能升洞府、修阵法——喂不喂，你说了算。</p>";
    return html;
  }
  if(b.level<3){
    const need=t.feed, haveH=P.herbs.length, haveY=((P.items||{})["妖丹"]||0);
    let needTxt=need.herbs?("灵草×"+need.herbs+"（现有 "+haveH+" 株）"):("妖丹×"+need.yaodan+"（现有 "+haveY+" 枚）");
    const okF=(!need.herbs||haveH>=need.herbs)&&(!need.yaodan||haveY>=need.yaodan);
    html+="<p class='tag'>进阶·"+BEAST_TIERS[b.level+1].name+"：需 "+needTxt+"</p><div class='row'><button class='btn' "+(okF?"":"disabled")+" onclick='feedBeast()'>喂食进阶</button></div>";
  } else html+="<p class='tag'>✦ 已至妖兽之境，暂无可进之阶（协战以后再说）。</p>";
  return html;
}
/** 灵兽参战总闸（单一守卫）：有灵犬 && 灵兽阶+ && 战斗中 */
function beastInCombat(){
  const b=P&&P.cave&&P.cave.beast;
  return !!(b && b.id && b.level>=2 && !b.drained && typeof CB!=="undefined" && CB && !CB.over);
}
const BREAK_DAMAGE_YEARS = Engine.TUNE.BREAK_DAMAGE_YEARS;   // 突破失败「道基受损」持续年数：修炼减半 + 禁止再次叩关
/* 突破失败·灵根专属文案（2026-10-09 扩充）：各灵根冲关失败的缘由不同。
 *   · pre   —— 失败缘由短句，随后统一拼接「修为折损 -X，寿元折损 -Y…」
 *   · halve —— 是否享有真灵根专属补偿（叩关失败修为折损减半；旧注误写为废灵根，2026-10-29 上午正名）
 * 未登记的灵根一律回落 wei（伪灵根）通用文案。 */
const BREAK_FAIL_TEXT = {
  tian:    { pre:"天灵根骄矜，心魔趁虚而入——冲关时一念之差，灵台失守，灵力溃散，叩关失败！", halve:false },
  variant: { pre:"变异灵根天赋异禀，然异种灵力桀骜难驯，冲关之际反噬自身，经脉如遭雷噬——叩关失败！", halve:false },
  zhen:    { pre:"双灵根道基坚实，虽遭挫败，修为未伤根本——叩关失败，折损减半！", halve:true },
  wei:     { pre:"灵力溃散，叩关失败！", halve:false },
  fei:     { pre:"灵力溃散，叩关失败！", halve:false }
};
/** 取某灵根的突破失败文案（未知灵根回落伪灵根通用款） */
function breakFailText(){ return BREAK_FAIL_TEXT[P.root] || BREAK_FAIL_TEXT.wei; }
/** 基础成功率（未含深度修正）：灵根资质 + 突破丹 + 玄玉瓶加成 */
/* —— 突破成功率已迁移至 engine.js；此处保留同名薄封装 —— */
function breakBaseRate(hasPill){
  return Engine.breakBaseRate({rootKey:P.root, hasPill:hasPill, bottleLevel:P.bottle.level});
}
/** 叠加某档深度的修正后再夹到 [15,95]；凝神丹标记在内（+5%，与深度修正同口径进夹取） */
function breakRateFor(hasPill,rateMod){
  const ning=(P.flags&&P.flags._ningshen)?5:0;
  return Engine.breakRateFor({rootKey:P.root, hasPill:hasPill, bottleLevel:P.bottle.level, rateMod:(rateMod||0)+ning});
}

function breakMenu(){
  // 道基未愈：先行拦截，给出专属缘由（优先级高于"境界未圆满"）
  if(breakDamaged()){ log("你道基受损未愈（余 "+P.flags._breakDamage+" 年），此时叩关必遭灵力反噬，须待伤愈再图。","bad"); return; }
  if(!canBreak()){ log("机缘未至，当前境界尚未圆满，不可妄动。","bad"); return; }
  P.flags._didBreak=1;   // ★ 道途四课·叩关课触发标记（得见突破界面）
  const next=REALMS[P.realmIdx+1];
  const pillName=BREAK_PILL[P.realmIdx+1];
  const needPill = P.realmIdx+1>=1 && P.realmIdx+1<=7; // 筑基~大乘需丹
  const hasPill = !needPill || (P.pills[pillName]||0)>0 || (P.flags["pill_"+pillName]||0)>0;
  const cost=Math.round(50*Math.pow(2,P.realmIdx));
  let html=MODAL_X+"<h2>突破 · "+next.name+"</h2>";
  html+="<p>你已至 <b>"+realmName()+"</b> 圆满，前方是 <b>"+next.name+"</b> 之关。</p>";
  html+="<p class='tag'>消耗：灵石 "+cost+(needPill?(" ｜ "+pillName+"×1"+( (P.pills[pillName]||0)>0?"（行囊有）":"（未持有！）" )):"（此境可不假外丹）")+"</p>";
  html+="<p>请择<b>闭关深度</b>——愈深则耗时愈久、成算愈高。寿元 <b class='hp'>"+P.life+" / "+P.lifeMax+"</b> 年：<b>选择哪种突破，取决于你当前的寿元余量</b>——余量充裕可闭死关求稳，见底时不妨浅尝辄止赌一把。</p>";
  html+="<div class='break-depths'>";
  BREAK_DEPTHS.forEach(function(dd,i){
    const r=breakRateFor(hasPill,dd.rateMod);
    html+="<button class='btn depth' onclick='doBreak("+r+","+cost+",\""+pillName+"\","+needPill+","+i+")' "+((needPill&&!hasPill)?"disabled":"")+">"+
            "<b>"+dd.name+"</b><span class='dsub'>耗 "+dd.years+" 年 · 成算 "+r+"%</span></button>";
  });
  html+="</div>";
  html+="<p class='tag'>〔浅尝辄止〕"+BREAK_DEPTHS[0].tip+"　〔稳步推进〕"+BREAK_DEPTHS[1].tip+"　〔闭死关〕"+BREAK_DEPTHS[2].tip+"<br>"+
        "※ 叩关失败的反噬因深度而异：浅尝辄止最轻（无道基受损），闭死关最重；另闭死关若成，则破境新生、五年修炼事半功倍，心境枯竭减半为五年；若败，则枯竭足额十年、修炼事倍功半，丹药难解。</p>";
  html+="<div class='row'><button class='btn' onclick='closeModal()'>再谋</button></div>";
  if(needPill&&!hasPill) html+="<p style='color:var(--red);font-size:13px'>缺少 "+pillName+"，须先炼制或换取，方可稳妥叩关。</p>";
  showModal(html);
}
/** 境界技能解锁（2026-10-31 Phase1）：突破成功时按 data.js 的 SKILL_UNLOCK 补发新技能。
 *  只做加法：P.skills 结构不变（技能键名数组），未解锁的不动，已有的不重复。返回新得技能键名数组。 */
function grantRealmSkills(){
  if(!Array.isArray(P.skills)) P.skills=["御剑术","烈火掌","龟息功"];
  const got=[];
  if(typeof SKILL_UNLOCK!=="undefined"){
    for(const k in SKILL_UNLOCK){
      if((P.realmIdx|0)>=(SKILL_UNLOCK[k]|0) && SKILLS[k] && P.skills.indexOf(k)<0){
        P.skills.push(k); got.push(k);
      }
    }
  }
  if(got.length){
    const names=got.map(function(k){ return "「"+(SKILLS[k].name||k)+"」"; }).join("、");
    log("境界初成，道心通明——你于冥想之中领悟新术 "+names+"！","good");
    floatText("✦ 领悟新术 · "+names,"good");
  }
  return got;
}

function doBreak(rate,cost,pillName,needPill,depthIdx){
  closeModal();
  // ★ 2026-11-27 下午（step116，用户拍板 A 统一补守卫）：与 UI 同口径——P 缺失/已终局/已死亡时直调不执行
  if(!P || P.ended || !P.alive) return;
  // ★ 道誓应验：合体期叩关大乘，违背道誓者心魔劫先行（斩魔后自动继续叩关）
  if(P.realmIdx===6 && hasOathBroken()){
    startInnerDemon(function(){ doBreak(rate,cost,pillName,needPill,depthIdx); });
    return;
  }
  if(breakDamaged()){ log("道基受损未愈，无法再次叩关。","bad"); return; }
  // ★ 2026-11-27 下午（step116）：直调补 UI 同口径校验——未至圆满（canBreak）不可叩关，防绕过 breakMenu 直调破境
  if(!canBreak()){ log("机缘未至，当前境界尚未圆满，不可妄动。","bad"); return; }
  const depth=BREAK_DEPTHS[depthIdx|0] || BREAK_DEPTHS[1];   // 缺省 = 稳步推进
  if(P.stone<cost){ log("灵石不足，无以铺就叩关之路。","bad"); return; }
  P.stone-=cost;
  sfx("uiClick");   // ★ 2026-11-01 音效：叩关确认
  if(needPill){
    if((P.pills[pillName]||0)>0){ P.pills[pillName]--; }
    else if((P.flags["pill_"+pillName]||0)>0){ P.flags["pill_"+pillName]--; }
  }
  log("你择「"+depth.name+"」闭门叩关，摒绝杂念，引动全身灵力，叩向 <b>"+REALMS[P.realmIdx+1].name+"</b> 之门……（历经 "+depth.years+" 载）","break");
  passYears(depth.years);                 // ★ 突破耗时：按所选深度扣寿元
  if(!P.alive) return;
  // ★ 凝神丹（2026-10-28 晚间）：此次掷骰即消耗标记（成败皆耗；此前早退的分支均在掷骰前，
  //   标记原样保留，下次叩关仍可享用）。展示的 rate 已在 breakMenu 里计入 +5%，此处只清标记。
  if(P.flags._ningshen) P.flags._ningshen=0;
  if(Engine.rollBreak(rate)){
    P.realmIdx++; P.stage=0; P.exp=0;
    if(P.stats) P.stats.totalBreakthrough=(P.stats.totalBreakthrough||0)+1;   // ★ 道途履历
    // 重铸寿元：取标准上限与现有上限的较大者——炼气期逐层奖励累计的上限不会因突破而缩水
    P.lifeMax=Math.max(LIFE_MAX[P.realmIdx],P.lifeMax); P.life=P.lifeMax;
    // 上限提到 9：后期丹药需要 20~38 年灵草，瓶子不继续精进则永远凑不出
    P.bottle.level=Math.min(9,1+P.realmIdx);
    P.flags._breakDamage=0;               // ★ 突破成功 → 道基重铸，清除受损标记
    // ★ 闭死关成功：心境枯竭减半（5 年）+ 破境新生 5 年（修炼 +50%）
    if(depth.mindDrainSucc) P.flags._mindDrain=depth.mindDrainSucc;
    if(depth.reborn){
      P.flags._reborn=depth.reborn;
      log("你以三十年枯守换一线生机，出关之日心境澄澈，破境新生。此后 <b class='good'>五年</b>，修炼事半功倍。","good");
    }
    questCount('breakWin');
    const r=REALMS[P.realmIdx];
    log("轰——天地灵气倒灌，桎梏碎裂！你成功踏入 <b>"+r.name+"</b>，寿元重铸，气象一新！玄玉瓶随之精进至第 "+P.bottle.level+" 重。","break");
    floatText("✦ 突破成功 · "+r.name,"good");
    sfx("breakthrough");   // ★ 2026-11-01 音效：编钟琶音上行
    try{ setTimeout(function(){ sfx("realmUp"); }, 700); }catch(e){}   // 境界提升的恢弘乐句，半拍后跟上
    bigCenterText("境界突破 · "+r.name);
    // ★ 了断因果：突破至大乘期，强制触发因果清算（走马灯）
    if(P.realmIdx===7 && !P.flags._settled){
      P.flags._settled=1;
      log("【大乘】你已至人间极境。飞升之前，须先了断尘缘——","event");
      settleCausality();
    }
    grantRealmSkills();   // ★ 2026-10-31 Phase1：按境界补发解锁技能（SKILL_UNLOCK）
    mainStory();
  } else {
    if(P.flags._adShield){
      P.flags._adShield=false;
      log("广告金光护体，灵力虽未贯通，修为与寿元却分毫未损！","good");
    } else {
      // 失败反噬按深度分档（2026-10-10）：愈浅愈轻；真灵根修为折损减半（旧注误写为废灵根，2026-10-29 上午正名）
      const ft=breakFailText();
      const zhenBonus=ft.halve;   // ★ 2026-10-29 晚间改名：旧名 feiBonus 名不副实（实为真灵根专属），防后人误读
      const expFrac=zhenBonus ? depth.failExp/2 : depth.failExp;
      const lose=Math.round(P.exp*expFrac);
      P.exp-=lose;
      const d=Engine.rint(depth.failLife[0], depth.failLife[1]);
      P.life-=d; P.injured=depth.failInjured;
      // ★ 闭死关失败：心境枯竭足额 10 年（成功则减半，见成功分支）——文案先行，置位在静养之后（见下）
      if(depth.mindDrainFail){
        log("长关虽出，你只觉心湖枯槁、灵台蒙尘——此后 <b class='bad'>十年</b>，修炼事倍功半（心境枯竭）。","bad");
      }
      log(ft.pre+"修为折损"+(zhenBonus?"减半":"")+
        " <b class='bad'>-"+Engine.formatNumber(lose)+"</b>，寿元折损 <b class='bad'>-"+d+"</b>，需静养"+depth.failInjured+"载。"+
        (depth.failDamage>0 ? ("道基亦受创，此后 <b class='bad'>"+depth.failDamage+"</b> 年内修炼减半、无法再行突破。") : "幸而只是浅尝，道基无恙。"),"bad");
      floatText("叩关失败 · 修为 -"+Engine.formatNumber(lose),"bad");
      bigCenterText("叩关失败");
      if(P.life<=0){ endGame("death"); return; }
      passYears(depth.failInjured);
      if(!P.alive) return;
      if(depth.failDamage>0) P.flags._breakDamage=depth.failDamage;   // ★ 道基受损：静养之后起算
      // ★ 2026-11-20 上午：心境枯竭足额十年亦静养之后起算，与道基受损同口径——
      //   此前先置位、静养 4 年先扣，实效仅 6 年，与文案“足额十年”不符；现与 _breakDamage 并列置位。
      if(depth.mindDrainFail) P.flags._mindDrain=depth.mindDrainFail;
    }
  }
  render();
}

/* ============================ 随机机缘事件 ============================
 * 在吐纳修炼、闭关、门派任务后小概率触发，给中段修行注入变化与惊喜，
 * 避免"吐纳—升级—突破"的单调循环。事件按境界区间分层，各含多种结果。
 * ============================================================ */
const CHANCE_EVENTS = [
  // —— 低阶（炼气~筑基）——
  { min:0, max:2, w:10, name:"灵泉偶遇", run:function(){
      const g=Engine.rint(20,60); P.exp+=g; checkLevelUp();
      return {txt:"你于后山寻得一处隐蔽灵泉，汲水吐纳，修为 +"+Engine.formatNumber(g)+"。", type:"good"};
  }},
  { min:0, max:2, w:10, name:"残破玉简", run:function(){
      P.exp+=Engine.rint(15,40); checkLevelUp();
      return {txt:"石壁夹缝中嵌着半枚残破玉简，其上功法残缺，却仍令你受益，修为略增。", type:"event"};
  }},
  { min:0, max:3, w:8, name:"山野药农", run:function(){
      _pushHerb(Engine.rint(2,6));
      return {txt:"一位山野药农感念你昔日相助，赠你灵草一株。", type:"good"};
  }},
  { min:0, max:3, w:9, name:"旧物易钱", run:function(){
      const s=Engine.rint(15,50); P.stone+=s;
      return {txt:"你整理行囊，将旧年所积的杂物于坊市易手，得灵石 +"+Engine.formatNumber(s)+"。", type:"good"};
  }},
  { min:0, max:3, w:6, name:"散修劫道", run:function(){
      if(P.art.atk>20){ const s=Engine.rint(30,80); P.stone+=s;
        return {txt:"一散修见你独行，意欲劫道，反被你三招打退，夺其灵石 +"+Engine.formatNumber(s)+"。", type:"good"}; }
      const d=Engine.rint(3,8); P.life-=d;
      if(P.life<=0){ endGame("death"); return {txt:"", type:null}; }
      return {txt:"你遭散修伏击，拼死脱身，寿元 -"+d+"。修仙界，弱即是罪。", type:"bad"};
  }},
  // —— 中阶（结丹~化神）——
  { min:2, max:5, w:10, name:"古洞遗宝", run:function(){
      P.art=forgeArt("shanggu");
      return {txt:"你误入一处古修洞府，于案上寻得一柄蒙尘法器，拂去尘埃，锋锐逼人。", type:"good"};
  }},
  { min:2, max:5, w:9, name:"丹道感悟", run:function(){
      P.exp+=Engine.rint(60,180); checkLevelUp();
      return {txt:"目睹一位丹师开炉炼丹，你于火候之中窥见大道，修为 +不菲。", type:"good"};
  }},
  { min:2, max:6, w:8, name:"灵脉喷涌", run:function(){
      const g=Engine.rint(80,220); P.exp+=g; checkLevelUp();
      return {txt:"地脉灵气忽而喷涌如泉，你盘膝而坐，尽纳其精华，修为大涨 +"+Engine.formatNumber(g)+"！", type:"good"};
  }},
  { min:2, max:6, w:7, name:"心魔侵扰", run:function(){
      const g=Math.min(P.exp, Engine.rint(30,120)); P.exp-=g; P.injured=2;
      return {txt:"闭关时心魔骤起，往事如潮。你强行斩念，虽保住道心，修为却折损 "+Engine.formatNumber(g)+"。", type:"bad"};
  }},
  // —— 高阶（炼虚~渡劫）——
  { min:5, max:8, w:10, name:"虚空灵潮", run:function(){
      const g=Engine.rint(600,2000); P.exp+=g; checkLevelUp();
      return {txt:"界壁薄处，一股虚空灵潮灌体而入，你如饮甘霖，修为 +"+Engine.formatNumber(g)+"！", type:"good"};
  }},
  { min:5, max:8, w:8, name:"道友论道", run:function(){
      P.exp+=Engine.rint(400,1500); checkLevelUp();
      const s=Engine.rint(200,600); P.stone+=s;
      return {txt:"偶遇一位闭关多年的道友，论道三日，各有所得——修为增长，亦获赠灵石 +"+Engine.formatNumber(s)+"。", type:"good"};
  }},
  { min:5, max:8, w:6, name:"天雷余威", run:function(){
      const d=Engine.rint(10,30); P.life-=d;
      if(P.life<=0){ endGame("life"); return {txt:"", type:null}; }
      P.exp+=Engine.rint(300,900); checkLevelUp();
      return {txt:"你以身引雷淬炼元神，虽受创寿元 -"+d+"，然雷力醇厚，修为亦进。", type:"event"};
  }},
];
function rollChanceEvent(){
  if(!P || !P.alive || P.ended) return;
  // 触发概率：约 6%；挂机中不触发（挂机走独立结算）
  if(Math.random() > 0.06) return;
  const ri=P.realmIdx;
  const pool=CHANCE_EVENTS.filter(function(e){ return ri>=e.min && ri<=e.max; });
  if(!pool.length) return;
  // 加权随机
  let total=0; pool.forEach(e=>total+=e.w);
  let r=Math.random()*total, chosen=pool[0];
  for(const e of pool){ r-=e.w; if(r<=0){ chosen=e; break; } }
  const res=chosen.run();
  if(res && res.txt) log("【机缘 · "+chosen.name+"】"+res.txt, res.type||"event");
}

/* ============================ 主线剧情 ============================ */
function mainStory(){
  // ★ 2026-11-27 下午（step116，用户拍板 A）：死后/终局直调不播报、不触发清算（UI 只在存活路径调用）
  if(!P || P.ended || !P.alive) return;
  const r=P.realmIdx;
  /* ★ 2026-11-05 晚间：狐约是否悬着（fox_bond pending）——r4/r5 播报的狐约侧写共用此口径；
   *   老档无 causality 对象也不崩。 */
  const _foxPending=function(){ const m=(P.flags.causality||{})["fox_bond"]; return !!(m&&m.state==="pending"); };
  if(r===0 && !P.flags.s1){ P.flags.s1=true;
    log("【入门】云澜宗掌门见你根骨虽薄，却心性坚韧，收入外门。夜半，你于怀中摸出那只来历不明的<b>玄玉瓶</b>——月华之下，瓶口竟渗出一滴清露，落入灵田，草木疯长。你心中一震：此物，恐是你这废灵根唯一的依仗。","title");
  }
  if(r===1 && !P.flags.s2){ P.flags.s2=true;
    log("【墨渊之祸】门中墨渊对你呵护有加，却暗中以秘法欲夺你躯壳。你借玄玉瓶灵液淬体，于生死之际反戈一击，断了这桩夺舍之谋，并得其毕生功法遗册。自此你深知：修仙界，唯己可信。","title");
  }
  if(r===2 && !P.flags.s3){ P.flags.s3=true;
    /* ★ 2026-11-04 上午：①“破婴预备之丹”是文本 bug——结丹天劫服的是助结丹的丹，
     *   “破婴”是两境之后的事（破丹成婴），此前写错；② 补宗门关系线：炼气期玩家是云澜宗
     *   外门弟子（c1-c13）、筑基 r1 墨渊之祸后生隙（“唯己可信”），但结丹→合体六个境界
     *   宗门在剧情里彻底消失，大乘 r7 空降“换过几十代弟子”——从“宗门中人”到“宗门传说”
     *   缺了整整一段过渡。此处起在 r2-r6 境界播报各补一句“宗门侧写”，给 r7 的收束铺过程。
     *   五句均与 r1 揭发/反夺双分支兼容（只提“墨渊”，不提分支专属细节），纯文案，零数值/逻辑改动。
     * ★ 2026-11-05 上午：阿禾线同款断档——c2 同门之困、c11 茶肆重逢之后，结丹→炼虚
     *   五个境界里阿禾一个字不提，合体 r6 却突然以“鬓发染霜的老修士”现身绝域之外。
     *   此处起在 r2-r5 各补一句“阿禾侧写”，走“音讯渐稀”弧线（有问候→不常来→多年
     *   无音讯→想打听又咽回去），给 r6 的重逢铺过程。r2 按 c11 分支动态化（合伙做
     *   买卖 _aheTrade / 劝回山 _aheBack / 老档中性），r3-r5 只写“音讯”本身，不提
     *   他的行踪与处境，任一分支读着都不打架；r6 本身就是阿禾节点，不另补。
     *   纯文案，数值/战斗/因果逻辑零改动，存档结构不动，SAVE_VERSION 仍 10。
     * ★ 2026-11-05 下午：母亲线同款断档——c6 凡尘家书之后，结丹→合体五个境界里
     *   母亲一个字不提，大乘 r7 节点才突然回响一句 motherBit（村口目送 / 念着名字
     *   没能等到你）。此处起在 r2-r5 各补一句“母亲侧写”，走“牵挂渐远”弧线：
     *   r2 按 c6 分支动态化（回去尽孝 _filial=1 / 托人送灵石，沿用 r7 的口径——
     *   老档无 flag 走功利分支表述）、r3 想起“平安就好”、r4 多年没回村子不敢
     *   回去、r5 云端望一眼村子还是没下去；r3-r5 只写“想起/牵挂”本身，不涉
     *   母亲生死细节，任一分支读着都不打架；r6 不补（那是阿禾重逢的境界，别
     *   抢戏）、r7 节点自带 motherBit 收束，不另补。纯文案，数值/战斗/因果
     *   逻辑零改动，存档结构不动，SAVE_VERSION 仍 10。
     * ★ 2026-11-05 晚间：狗线与狐线同款处理——狗：c4 救下之后，主线播报再也没提过
     *   它（洞府/战斗/樵夫三处还在提，不算全断档），r2 补一句“灵犬侧写”：已迎回
     *   洞府的写它趴在聚灵阵边打盹，救了还没迎回的写“它说过会循着气息来找你”
     *   （顺带提醒玩家去洞府迎回），没救的什么都不写、不凭空造一只狗；r3-r5 不补，
     *   洞府 UI 与战斗日志天天提它，再写就啰嗦了。狐：r4/r5 各补一句“狐约侧写”，
     *   只在 fox_bond pending 时出现（没约过的人读不到），给大乘 r7 的青丘重逢铺
     *   过程；r6 不补（阿禾重逢的境界，别抢戏）。纯文案，零数值/逻辑改动。 */
    const _ahe2=P.flags._aheTrade?"阿禾也托人捎来消息，说茶肆的生意越做越大，末了还问你，要不要再入一股——你只回了句「保重」，没再多说。"
      :(P.flags._aheBack?"阿禾也托人捎来消息，说灵田管得妥帖，日子安稳，叫你不必挂念。"
      :"阿禾也托人捎来一句问候，只说一切都好，叫你不必挂念。");
    const _mom2=P.flags._filial?"你想起村口那个久久目送你的身影——她说「平安就好」。金丹已成，可那四个字，轻得像一片叶子，压了你一辈子。"
      :"你想起那个念着你名字走的夜晚。金丹已成，可有些债，修为再高也还不上了。";
    const _dog2=(P.cave&&P.cave.beast&&P.cave.beast.id)?"洞府里那只「"+(P.cave.beast.name||"灵犬")+"」，近来总爱趴在聚灵阵边上打盹，见你回来，尾巴摇得像拨浪鼓。"
      :(P.flags._spiritDog?"崖边那只灵犬幼崽，也不知伤养好了没有——它说过，会循着气息来找你。":"");
    log("【结丹天劫】金丹将成，九霄降下火劫。你服定脉护心的丹药、祭出法器，硬抗三波天火，丹成紫府。凡俗寿数，自此与你无关。<br><br>结丹那日，云澜宗送来贺礼，掌门亲笔邀你回山。你收了礼，人没回去——自墨渊之后，你与宗门之间，总隔着一层说不清的东西。<br><br>"+_ahe2+"<br><br>"+_mom2+(_dog2?"<br><br>"+_dog2:""),"title");
  }
  if(r===3 && !P.flags.s4){ P.flags.s4=true;
    log("【元婴大成】三花聚顶，婴孩虚影自泥丸宫跃出，与天地共鸣——你，已成<b>元婴真君</b>。一念可断山岳，寿享千载。然你望向瓶中那抹幽绿，知大道仍远：化神、炼虚、飞升，方是尽头。<br><br>元婴大典的请柬送到云澜宗时，掌门已经换了人。新掌门在回信里尊称你一声「师叔」，你盯着那两个字看了半天，没想起他的名字。<br><br>你偶尔想起阿禾——他的音讯，已不像从前那样常来了。<br><br>你想起母亲那句「平安就好」——修为越高，越觉得那四个字重。","title");
  }
  if(r===4 && !P.flags.s5){ P.flags.s5=true;
    const _fox4=_foxPending()?"你想起青丘那位青衣女修临别的话——「大乘可再见」。大乘，还远得很。":"";
    log("【化神之疑】神识大涨，你窥见上古飞升者留下的线索：玄玉之瓶，非此界之物。上界之门，已在远方开启。<br><br>化神之后，云澜宗的晚辈提起你，只敢称「那位师祖」。你在宗门谱牒上的名字还是当年那个，画像倒是越画越不像了。<br><br>你算了算，已有许多年没听见阿禾的消息了。修为越往上走，旧人的声音便越远。<br><br>已有许多年没回过山下那座村子了——不是忘了，是不敢回去。修为越往上走，凡尘便越远，有些牵挂，只能压在心底。"+(_fox4?"<br><br>"+_fox4:""),"title");
  }
  if(r===5 && !P.flags.s5b){ P.flags.s5b=true;
    const _fox5=_foxPending()?"青丘的约定还悬着——大乘可再见。你算了算日子，离大乘，还有两境要过。":"";
    log("【炼虚问道】你于虚空裂隙中参悟三千大道，肉身渐与天地同频。忽有一缕来自上界的呼唤穿透界壁——那是一道残破的<b>登仙令</b>，昭示着人间并非唯一的牢笼。<br><br>炼虚归来，你顺道回了趟云澜。后山还是那座后山，只是守山的弟子，已经换成了你叫不上名字的面孔。<br><br>你本想打听一句阿禾的近况，话到嘴边，又咽了回去——有些人，越是近了，越不知该从何问起。<br><br>你站在云端，望了眼山下的方向——那座村子早已换了几代人。站了很久，你还是没下去。"+(_fox5?"<br><br>"+_fox5:""),"title");
  }
  if(r===6 && !P.flags.s5c){ P.flags.s5c=true;
    log("【合体之劫】神魂与肉身相冲，稍有不慎便形神俱灭。你闭关于绝域整整十载，以玄玉瓶灵液为引，终将神形炼成一体。出关之日，周身道韵流转，方圆百里灵气皆向你汇聚。<br><br>合体之境，宗门把你的名字刻进了祖师堂侧殿的玉璧。活着进祖师堂，古今罕有。你听了，只是一笑：人都还在，名倒先成了古董。","title");
  }
  if(r===7 && !P.flags.s6){ P.flags.s6=true;
    const _ahe7=P.flags._saveAhe?"<br><br>阿禾当年留下的那个徒儿，如今已能独当一面，偶尔会来你洞府门前扫一扫落叶。"
      :(P.flags._abandonAhe?"<br><br>绝域外那几摊干涸的血迹早已被风沙掩平，再无人提起阿禾的名字。":"");
    const _fox7=_foxPending()?"<br><br>青丘那句「大乘可再见」的约定，已到了兑现的时候——外出历练时，或许便能遇上那位故人。":"";
    log("【大乘将渡】你已立于人间顶峰。最后一跃，便是那传说中的飞升之劫。<br><br>大乘之日，云澜宗钟鸣九响，举宗朝你闭关的方向遥拜。祖师堂正殿最上方，已为你留好了一方空白牌位——只待你飞升，便添上「飞升祖师」四字。"+_ahe7+_fox7,"title");
  }
  if(r===8 && !P.flags.s7){
    P.flags.s7=true;
    // ★ 2026-11-03 下午：飞升前一刻仍有未了因果 → 先走马灯清算，defer 飞升。
    //   覆盖：①老档（突破至大乘时还没这功能，_settled 缺失）；②大乘期间新种的因；
    //   ③崩溃中断导致清算没走完的。pending=0 的正常档直接飞升，行为不变。
    if(hasPendingCausality()){
      P.flags._settled=1; __ascendDeferred=true;
      log("【渡劫】天门将开，未了尘缘如影随形——飞升之前，须先了断。","event");
      settleCausality(); return;
    }
    endGame("ascend"); return;
  }
  // 主线播报后，尝试弹出本境界的分支节点（炼气逐层 / 筑基~化神每境界）
  setTimeout(function(){ storyNodeMaybe(); }, 120);
}

/* ============================ 分支剧情系统 ============================
 * 为炼气期每一层（1~13）与筑基/结丹/元婴/化神/炼虚/合体/大乘各设一个选择节点，
 * 共 20 个节点。每个节点提供两条走向：
 *   - 道心（heart）：仁厚、守护、求真、克己
 *   - 功利（gain） ：务实、争利、果断、求生
 * 选择即时结算资源，并累积倾向。倾向差值影响结局长文与终局评价，
 * 但不改变结局种类（飞升/坐化/陨落仍由修炼与寿元决定），避免逼玩家"选边站"。
 * key 规则：
 *   炼气期 -> "c1".."c13"（层数）
 *   筑基~大乘 -> "r1".."r7"（渡劫期为飞升终局，不设节点）
 * ============================================================ */
const STORY_NODES = {
  /* —————— 炼气期 · 第 1 层：入门第一次抉择 —————— */
  c1: {
    title:"初入云澜", tag:"外门·柴房",
    // ★ 灵根适配开局：按灵根 id 差异化（函数形式，storyNodeMaybe 调用时传 P.root）
    text:function(root){
      const open={
        tian:"入云澜宗三月，你便以单灵根之资惊动外门。连执事见你都多三分客气，静室、灵田、丹药皆优先拨付。同批弟子看你的眼神里，有羡慕，也有等着看你笑话的。",
        variant:"你身负雷/冰/风异象，外门执事对你又忌又重，既想拉拢，又怕你桀骜难驯。同批弟子不敢与你深交，却也不敢得罪你。",
        zhen:"双灵根资质，足以让你在外门站稳脚跟。虽无静室独院，也分得一处清静角落。同批弟子中，你算中上之资，不多不少，刚刚好。",
        wei:"三/四/五灵根驳杂，你在外门只算寻常，好在灵田管事看你肯下力，多分了你一份差事。同批弟子里，你是最不起眼的那个。",
        fei:"入云澜宗三月，你仍睡在柴房角落。与你同批入门的弟子，有的已被某位长老收入门下，有的靠家中供奉换来了灵田旁的静室，唯独你——废灵根，无背景，连一床像样的被褥都得自己想法子。"
      };
      return (open[root]||open.fei)+"<br><br>这日灵田管事缺人手，众外门弟子皆推诿：去灵田当差，风吹日晒不说，还要少了一月静修。管事目光扫过众人，落在你身上时带着几分掂量，像是在看一件不好出手的旧物。<br><br>你怀里那只玄玉瓶微微发烫，仿佛也在等你开口。昨夜它才渗过一滴清露，催熟了你从山脚挖来的三株瘦削药苗——这是你眼下唯一拿得出手的秘密，也是你不敢让任何人知道的依仗。";
    },
    opts:[
      { label:"主动应下这份差事", k:"heart",
        eff:function(){ P.stone+=Engine.rint(30,50); P.contrib+=2; P.exp+=20;
          /* ★ 2026-10-30 上午：记下“去灵田当过差”，供 c13/r6/r7 回忆文案动态化（纯文案标记，不碰数值）。 */
          P.flags._field=1; },
        res:"你上前一步：「弟子愿往。」管事一怔，随即抚须而笑：「倒是个老实的。」<br><br>你每日鸡鸣即起，翻土、引水、辨药性。灵田里的老农见你手上肯下力，渐渐教了你不少辨草识药的门道；一同当差的几位师兄也厚道，知道你没背景，分了干粮总不忘给你留一份。<br><br>月末你领到第一份例钱，虽不多，却是靠自己双手挣来的。你摸着那几枚灵石，忽然觉得，这修仙路上，或许不必事事都靠那只瓶子。" },
      { label:"推说闭关要紧，婉拒", k:"gain",
        eff:function(){ P.exp+=Engine.rint(60,90); },
        res:"你垂首告罪，只说正在紧要关头，实在分不开身。管事脸色淡淡，看了你许久，终于挥手让你退下。<br><br>你回到柴房闭门吐纳，这一月的进境确实比旁人快了三分。夜里你听见隔壁弟子小声议论：「那个废灵根，架子倒是不小。」你没吭声，只是把呼吸放得更沉。<br><br>修仙界以实力为尊，人情往来不过拖累——你告诉自己。只是此后门中大小琐事，果然再没有人想到过你。你的名字，在云澜宗像一粒落进深潭的石子，连个回响都听不见。" },
    ],
  },
  /* —————— 炼气期 · 第 2 层 —————— */
  c2: {
    title:"同门之困", tag:"外门·后山",
    text:"一同入门的少年阿禾，修炼出了岔子，气息紊乱。他偷偷寻到你时，脸色蜡黄，连站都站不稳——说是偷练了一门来历不明的引气法，贪快图进，如今丹田如焚，稍一动气便痛得冷汗直流。<br><br>他不敢声张，怕被逐出师门；家中又有老母盼他修仙有成，指着他衣锦还乡。他求你替他遮掩，还想问你借灵石去买一枚清心符，暂压这股乱气。<br><br>你摸了摸怀里那点积蓄——那是你攒了小半年、准备用来买突破资粮的三十余枚灵石。而清心符，一张便要四十。",
    opts:[
      { label:"替他遮掩，分灵石相助", k:"heart", need:40,
        eff:function(){ P.stone-=40; P.contrib+=3; P.exp+=30;
          /* ★ 2026-10-30 上午：记下“借石助阿禾（未被罚入矿脉）”，供 c11/r6 回忆文案动态化（纯文案标记）。 */
          P.flags._aheHelp=1; },
        res:"你咬咬牙，取出攒了半年的灵石：「先去买符，撑过这一关再说。」<br><br>阿禾红了眼眶，郑重一揖，说了句「这份情我记下了」，便跌跌撞撞地下山去了。之后几日你替他应付执事查房，谎称他感染风寒。你自己心里并不好受——藏私舞弊，若被查出，你二人一同受罚。<br><br>三日后他缓过气来，此后每逢你缺药少草，总悄悄送到柴房门口；夜里你闭关，他便替你守着门，说是怕有人扰你。你渐渐明白，这修仙路上若只剩自己一人，走再快也是孤的。" },
      { label:"劝他自首，交予执事处置", k:"gain",
        eff:function(){ P.stone+=Engine.rint(40,70); P.contrib+=5;
          /* ★ 2026-10-30 上午：记下“告发致阿禾罚入矿脉”，供 c11/r6 回忆文案动态化（纯文案标记）。 */
          P.flags._aheInform=1; },
        res:"你沉吟片刻，缓缓道：「这事瞒不得。若拖下去，轻则废功，重则丧命。早说早好。」<br><br>阿禾愕然，嘴唇动了动，终是低头去了执法堂。执事查明缘由，念他年幼无知，罚他入后山矿脉劳作三年，未废其功。执事转头看你，赞你「明辨是非、不徇私情」，当场赏下灵石若干，又升了你为三等杂役。<br><br>你数着那几枚灵石，心里却像堵着一团湿棉。当夜路过矿脉时，你看见阿禾挑着矿担从雾里走出，两人隔着老远对视一眼，谁也没说话。<br><br>你从此少了一个朋友，多了一句「心冷」的评语。可你告诉自己：他至少活着。" },
    ],
  },
  /* —————— 炼气期 · 第 3 层 —————— */
  c3: {
    title:"坊市奇遇", tag:"坊市·昏暗摊铺",
    text:"下山采买，你在坊市一角瞥见一枚蒙尘玉简。摊主是个眼生的中年修士，开价不高，说「家道中落，典当换米」，语气却有些闪躲。<br><br>旁边一位拄杖老者凑过来，压低声音：「小友莫买。此物气机古怪，压不住，怕是不祥。」你运起神识细细扫过，玉简内里沉浮着一缕极淡的剑意，像深水里未出鞘的一线寒光——那分明是半部残缺剑诀。<br><br>你眼下剑术平平，全凭一柄凡铁飞剑撑场面。这东西，或许能解你燃眉之急；也或许如老者所言，是个祸根。",
    opts:[
      { label:"买下玉简，独自参详", k:"gain", need:60,
        eff:function(){ P.stone-=60; P.exp+=Engine.rint(80,140); P.art=forgeArt("jianao"); },
        res:"你付了灵石，回山后闭门参悟三夜。那半部剑诀虽残，却教你一套极简的运剑之法——不重招式，只重一个「快」字。你以飞剑试于石壁，剑痕竟深可及寸，法器锋锐大增。<br><br>只是参悟到第五夜，你忽然气血翻涌，识海中炸开一片杂音，像是有人在极远处笑。你强行收功，才发现残缺功法终有隐患：它给你的每一分力量，都在暗处标好了价。<br><br>你把玉简收进最深的行囊，告诉自己：用得上就用，绝不全信。" },
      { label:"买下玉简，转赠门派藏经阁", k:"heart", need:60,
        eff:function(){ P.stone-=60; P.contrib+=12; P.exp+=40; },
        res:"你径直将玉简呈上藏经阁。值守长老验看良久，神色微动：「此物来历不明，若无宗门法阵镇着，落入歹人之手，是要出人命的。」他抬眼看你，「你既得了它，却肯送来，倒是难得。」<br><br>长老为你挂了名号，替你记了一笔功劳。自此执事弟子见你都客气三分，采买药材、借阅典籍都比旁人顺畅。你那份薄薄的门派贡献册上，第一次出现了像样的数字。<br><br>有人私下笑你傻：白得的宝贝送出去，图个虚名。你笑笑不辩。你心里清楚，这份人情不是虚的——只是它什么时候兑现，得等。" },
    ],
  },
  /* —————— 炼气期 · 第 4 层 —————— */
  c4: {
    title:"雨中残犬", tag:"山道·暴雨",
    text:"雨夜归山，你在崖边捡到一只奄奄一息的灵犬幼崽。它前爪被兽夹所伤，皮开肉绽，趴在泥水里一动不动，见你走近，才勉强睁开眼——那眼神竟有几分通人性，像在认命，又像在等一个结果。<br><br>你蹲下身，摸到怀里那株培元灵草。那是你上月冒雨蹲了整夜才采到的，本打算熬过这阵虚弱，用它续上几分元气。你如今伤病未愈，寿元本就不宽裕。<br><br>雨越下越大。幼崽的呼吸，越来越轻。",
    opts:[
      { label:"用灵草救它", k:"heart",
        eff:function(){ P.life=Math.min(P.lifeMax,P.life+8); P.flags._spiritDog=1;
          /* ★ 2026-10-29 下午修：救犬即种因。此前只写 _spiritDog，causality 标记
           *   saved_spirit_dog 全靠读档迁移回填；同会话内（未重载）青丘小狐回响的
           *   hasCausalityKind("shan") 前置永远过不了——救了犬，小狐却永远不来。
           *   与迁移回填同口径（同 key/同 kind/同 note）、plantMark 幂等，老档不受影响。 */
          plantMark("saved_spirit_dog","shan","崖边救下灵犬幼崽"); },
        res:"你咬破灵草，一叶一叶喂进它口中。它舔了舔你的手，用尽力气蹭了蹭你的膝盖，然后蜷进你袖中睡去——呼吸一点点匀了。<br><br>此后它便赖在了你身边。它替你巡夜、闻药、从雪地里衔回你落下的物件；有几次陌生弟子靠近柴房，它炸着毛挡在门口，像一堵小小的墙。你病中最难熬的那几夜，是它趴在你枕边，用自己的体温替你焐着。<br><br>你不知道它是什么来历，只知道这荒山野岭、举目无亲，你终于不是一个人了。" },
      { label:"忍痛离去，自保要紧", k:"gain",
        eff:function(){ P.exp+=Engine.rint(50,80); P.stone+=Engine.rint(20,40); },
        res:"你终是站起身，把灵草揣回怀里，转身走入雨里。<br><br>那一夜你服下灵草，伤势好转，第二日还在崖下捡到一小撮被雨水冲出来的灵石矿屑，算是意外之喜。你告诉自己：这一趟没白来，命和资源都保住了。<br><br>可那几声呜咽整夜缠在你耳中。半月后你再路过那段山崖，泥地里只剩一圈干涸的暗色痕迹，和一只被啃断的兽夹。你站了很久，什么也没说，把那只兽夹踢进了崖下。<br><br>修仙之人当断则断。你一遍遍对自己说这句话，像是要说服谁。" },
    ],
  },
  /* —————— 炼气期 · 第 5 层 —————— */
  c5: {
    title:"师门考核", tag:"演武场",
    text:"三年一度外门考核，执事当众宣布规则：四人一组，同场操演，只取其一。规则里明明白白写着「可自行结盟」——这句话，比规则本身更冷。<br><br>你这一组，有两位老实巴交的弟子，修为皆不如你；还有一位气息阴沉的师兄，是内门某位长老的远亲，眼高于顶。抽签一毕，那师兄便私下找你，声音压得极低：「你我联手，先把两个软柿子清了，再各凭本事。如何？」<br><br>演武场上，两位老实弟子正蹲在角落互相打气，浑然不知自己已被算进了「软柿子」之列。",
    opts:[
      { label:"拒绝，与老实人并肩", k:"heart",
        eff:function(){ P.stone+=Engine.rint(60,100); P.contrib+=6; },
        res:"你退后半步，走到那两人身边，声音不大却让全场都听见了：「同门相残，弟子做不来。」<br><br>那位师兄脸色一沉，却也不好当众发作。三人背靠背迎了上去，你居中策应，竟真把那位师兄的凌厉攻势一一挡下。终场判定你只拿了个中游，赏赐不及他那份厚。<br><br>可下场之后，那两位老实弟子一左一右跟在你身后，郑重说了句「往后但有差遣，万死不辞」。你回头看他们一眼，忽然觉得这句笨拙的许诺，比灵石压手得多。<br><br>自此门中那些出身寒微、被人排挤的弟子见了你，眼神里都多了几分亲近——你在云澜宗，有了一小块真正属于自己的地方。" },
      { label:"应下结盟，先清弱者", k:"gain",
        eff:function(){ P.stone+=Engine.rint(150,220); P.contrib+=10; },
        res:"你与师兄默契出手，身法交错间已逼得那两人连连后退。不过三五合，两人便跌出界外，满脸不可置信——尤其看向你的那一眼，像是在看一个忽然陌生的熟人。<br><br>你与师兄并列第一，得了厚赏。灵石、丹药、贡献册上的加分，一样不少。师兄拍着你的肩笑：「识时务。」<br><br>夜里你数着灵石，柴房里静得只剩火苗声。你忽然想起那两人蹲在角落互相打气的模样——若是多年前，也有个人肯拉自己一把，你的路会不会不一样？<br><br>这个念头一闪便没了。你把灵石收好，吹熄了灯。" },
    ],
  },
  /* —————— 炼气期 · 第 6 层 —————— */
  c6: {
    title:"凡尘家书", tag:"山门·暮色",
    text:"一纸家书辗转送到你手中，边角已磨得发毛。信是族中堂兄代笔，字迹潦草：山下祖屋年久失修，雨夜塌了半间；年迈老母卧病在床，郎中说是气弱之症，须好药将养。族人捎话，盼你能回去一趟。<br><br>你捏着那页纸，指尖发凉。回一趟家，往返少说三载，正是修炼紧要关头，一日之功都耽误不起；况且凡俗牵扯越深，心境越难澄澈，多少修士就是栽在这上面。<br><br>可信末那一行歪歪扭扭的小字，是你母亲亲笔添的——她识字不多，只写了四个：「平安就好。」",
    opts:[
      { label:"即刻下山，尽人子之孝", k:"heart",
        eff:function(){ P.life=Math.min(P.lifeMax,P.life+15); P.exp+=Engine.rint(30,60); P.flags._filial=1; },
        res:"你星夜赶回，一脚踏进故居的泥水里。老母病榻前油灯昏黄，她见你回来，浑浊的眼睛一下亮了，挣扎着要坐起来。<br><br>那三月你亲自熬药、修补屋梁、把后山坡地一垄一垄翻过。你的手磨出茧，修为却停滞不前。临别你留下一笔灵石，母亲只是握着你的手絮絮叨叨，说的都是家常：邻家添了丁，井水变甜了，今年的雨下得正是时候。<br><br>回山那日，她送到村口，你几次回头，她都还站在那儿。<br><br>此后你心口那处始终空落落的地方，竟被填满了大半。你再入定时，往日那些焦躁杂念竟难以近身——道心愈发圆融。你终于明白，有些牵挂不是包袱，是锚。" },
      { label:"托人送灵石回去，闭门不出", k:"gain",
        eff:function(){ P.exp+=Engine.rint(120,180); },
        res:"你只托同乡捎去一笔灵石与几句口信，便一头扎进洞府闭关，告诉自己：修仙有成，方能光耀门楣，眼下的儿女情长不过是短视。<br><br>半年后消息传来：母亲已经去了，走的那夜还在念你的名字，念到你堂兄不忍再听。<br><br>你在洞府中枯坐整整三日，一言不发。第四日你出了关，脸上什么表情都没有，只是从此修炼更狠了——像是要把什么赶出心里去。夜里入定，你的进境快得惊人，识海清明得近乎冷酷。<br><br>你偶尔会想：若当初回去了，如今会怎样。想完便掐灭这个念头，继续修行。" },
    ],
  },
  /* —————— 炼气期 · 第 7 层 —————— */
  c7: {
    title:"药庐抉择", tag:"云澜宗·药材库",
    text:"宗门药材吃紧，执事命你与师兄一同清点库藏。忙到入夜，你在最里层货架的暗格中，摸到一株百年老参——纸封陈旧，账册上却遍寻不着记录。<br><br>师兄凑过来，一看之下眼睛就直了。他压低声音，几乎是贴着你的耳朵说：「分了它，你我各半，天知地知。这种陈年积压，十年八年也没人翻，翻到了也是笔糊涂账。你我修行正当紧要处，这一株够顶多少年苦功。」<br><br>你盯着那株老参，须根饱满，药香醇厚得几乎化不开。你忽然想起自己为了一株三年灵草，曾在雨里蹲了整整一夜。",
    opts:[
      { label:"如实上报，交付库房", k:"heart",
        eff:function(){ P.contrib+=15; P.stone+=Engine.rint(40,80); _pushHerb(Engine.rint(8,15)); },
        res:"你抱着老参径直去找执事。执事查账后大为诧然，那竟是某位故去长老留存的私藏，搁置了几十年无人过问。他连声道你诚实可嘉，当场赏你灵草一株，又破例允你日后可从库房借调低年份药材应急。<br><br>师兄站在一旁，脸色青一阵白一阵。从那日起，他见你便绕道走——你从此多了一个敌人，也多了一条稳定的、不必提心吊胆的路。<br><br>许多年后你才知道，那株老参若真被你二人私分，迟早会因药性相冲而反噬其主。有些便宜，本就是给人挖的坑。" },
      { label:"对半分，此事烂在肚里", k:"gain",
        eff:function(){ _pushHerb(Engine.rint(40,70)); P.stone+=Engine.rint(80,140); },
        res:"四下无人，你与师兄各分一半。那参年岁极老，药力醇厚，是你修行至今得到过最贵重的东西。师兄还顺手塞给你一袋灵石，算是「封口费」。<br><br>他拍着你的肩，笑得意味深长：「这才是同道。」你也笑了，只是笑得有些勉强。<br><br>夜里你把那半株老参藏在床板下，翻来覆去睡不着。你想起小时候偷了邻家一个馒头，母亲罚你在灶前跪了整宿。有些门，一旦推开，就再也合不上了——你懂这个道理，只是这一次，你还是推了。" },
    ],
  },
  /* —————— 炼气期 · 第 8 层 —————— */
  c8: {
    title:"妖兽围村", tag:"山外·青溪村",
    text:"下山采药途中，你途经青溪村。村口焦黑一片，十几户人家被一头一阶大妖惊扰，柴垛烧成灰烬，鸡犬尽绝。村民挤在祠堂里，老弱妇孺哭作一团，几个壮汉握着锄头守在门口，腿肚子直打颤。<br><br>村长是个佝偻的老者，见你身负法器，扑通跪在泥地里：「仙师救命！」<br><br>你运起神识一扫，心就沉了下去——那妖兽的气息远胜于你，怕是已在炼气后期徘徊多年。你如今不过炼气中段，贸然出手，非死即伤。况且这村与你毫无干系，你甚至不知道它叫什么名字。",
    opts:[
      { label:"拔剑护村", k:"heart",
        eff:function(){ P.life-=Engine.rint(5,12); P.exp+=Engine.rint(120,180); P.contrib+=8; P.flags._hero=1; 
          if(P.life<=0){P.life=1;} },
        res:"你提剑挡在祠堂之前。那妖兽一爪扫来，你横剑硬架，整个人被震得倒飞出去，肩背火辣辣地裂开，血染长衫。<br><br>你没有退。你在它第二次扑击的间隙欺身而上，一剑钉进它颈侧的软鳞。它哀嚎着翻滚，撞塌了半堵墙，终于夹着尾巴窜进山林。<br><br>村民乌泱泱跪倒一片，有人哽咽着叫你「活神仙」，有人捧着仅剩的米粮要给你。你喘息着摆手，让村长把伤者先抬去敷药。<br><br>回山路上，你才发现自己伤得不轻，走了三日才到。可你心里前所未有的平静——方才那一瞬，你什么也没想，就那么挡上去了。这件事，你很久以后都记得。也正因这一战，你的剑意里多了一股旁人学不来的「护」字诀。" },
      { label:"绕道而行，明哲保身", k:"gain",
        eff:function(){ P.stone+=Engine.rint(50,90); },
        res:"你压下翻涌的心绪，绕开村口，从后山悄然而过。<br><br>在半山腰你意外发现一处裸露的灵石矿脉，虽不丰富，却也让你小有进项。你采了一整日，直到暮色四合。远处村子的方向，隐约传来断续的哭喊，一声，又一声，渐渐低下去。<br><br>你没有回头。你告诉自己：以你如今的修为，冲上去只是多一具尸首，理智的选择才是活下来的选择。<br><br>村中后来如何，你不得而知，也不愿去想。只是此后很长一段时间，每逢夜里听见狗吠或婴儿啼哭，你都会猛地惊醒。<br><br>修仙路上，活下来才是本事——你捏紧灵石，脚步比来时更快了些。" },
    ],
  },
  /* —————— 炼气期 · 第 9 层 —————— */
  c9: {
    title:"秘辛之诱", tag:"藏经阁·深夜",
    text:"深夜整理藏经阁，你在一排积灰的旧架后，摸到一处夹层。里面藏着一册无名残卷，纸页脆黄，字迹却苍劲如刀刻。<br><br>就着月光你读到后半夜，越读越是心惊：卷中记载着一段宗门秘辛——云澜宗开宗祖师，疑似凭「玄玉瓶一脉」之物飞升。卷末另有一行极小的字，像是后人补录，笔画颤抖：「得瓶者，承其业，亦承其劫。慎之，慎之。」<br><br>你怀里的玄玉瓶，此刻正贴着心口，微微发烫，像是在应和什么。",
    opts:[
      { label:"呈交掌门，共商对策", k:"heart",
        eff:function(){ P.contrib+=20; P.stone+=Engine.rint(100,160); P.flags._truth=1; },
        res:"你将残卷原封呈上，一字不隐瞒。掌门捧着那册卷子看了很久，殿里静得能听见烛芯爆响。<br><br>他忽然叹了口气：「此物既择了你，便是你的缘，也是你的劫。老夫帮不了你太多，只能告诉你一句——莫要只信瓶子。」<br><br>临行，他赠你一批丹药灵石，又破例允你随时查阅阁中典籍。你走出大殿时，天边正泛起鱼肚白。你忽然意识到，自己似乎被卷进了比想象中更大的局里——而你亲手把这个局，摊到了明面上。<br><br>从今往后，你不必独自背负这个秘密，这是一份安心，也是一份责任。" },
      { label:"暗中誊抄，私藏于身", k:"gain",
        eff:function(){ P.exp+=Engine.rint(150,220); P.flags._secret=1; },
        res:"你趁夜深人静，就着月光逐字誊抄一份，藏入贴身的革囊，再将原件归位如初，抹去一切痕迹。<br><br>此后每遇瓶颈，你便取出残卷揣摩，屡屡有得，进境比同门快出一截。你甚至照着卷中散落的只言片语，推敲出几处吐纳的窍门。<br><br>只是午夜梦回时，你总觉那行「承其业，亦承其劫」的字，在黑暗中一动不动地盯着你。<br><br>你安慰自己：知道得比别人多，总是好的。可你心里也清楚，有些秘密，压得越久，将来炸开的动静就越大。" },
    ],
  },
  /* —————— 炼气期 · 第 10 层 —————— */
  /* —————— 炼气期 · 第 10 层（★ 2026-11-13 下午：当前不可达——stage 恒≤9，
   *   c10~c13 及下游（_mercy/_aheTrade/_aheBack/_oath/_soloBreak/_gatherBreak、
   *   seedEchoes 四组回响、r5/r6/r7 回忆动态句、道誓因果链）在新档永不触发；
   *   文本与效果一字未动，去留待用户拍板；step72 锁此口径） —————— */
  c10: {
    title:"生死斗场", tag:"坊市·地下斗场",
    text:"为凑齐突破资粮，你被人引至坊市地下的一处斗场。铁门一开，血腥气混着汗味扑面而来，看台上赌客的吼声震得人耳膜生疼。<br><br>你已连胜九场。按规矩，还能再战最后一场——对手是个瘦削少年，衣衫洗得发白，站在场中攥着拳头，眼神却像极了你当年刚入山门时的模样：又怕，又不肯退。<br><br>场主在你耳边笑：「打赢他，彩头翻三倍。这种雏儿，一炷香都用不了。」",
    opts:[
      { label:"点到为止，认输让金", k:"heart",
        eff:function(){ P.stone+=Engine.rint(40,70); P.contrib+=4; P.flags._mercy=1; },
        res:"交手数合，你已看穿他所有破绽。你本可一招制敌，却在最后一式收了力，让他的拳锋擦过你的侧脸，然后踉跄着退了两步，朗声道：「我输了。」<br><br>满场哗然，赌客骂声四起。场主脸色铁青，却拿你没办法。你输了一场斗，只领到一份微薄的出场钱。<br><br>路过那少年身边时，你极快地低声说了句：「活下去。别再来这种地方。」<br><br>他愣在当场，眼眶一下子红了。你没有回头。走出斗场时你摸了摸胸口——那里空了一块灵石的位置，却像被什么温热的东西填上了。<br><br>有些仗，赢在输上。这个道理，你花了九场血战才懂。" },
      { label:"全力出手，赢下彩头", k:"gain",
        eff:function(){ P.stone+=Engine.rint(250,380); },
        res:"你出手如电，起手便是杀招。那少年甚至没看清你的身法，便被一记重击掀翻在地，半天爬不起来，嘴角沁出血丝。<br><br>满场喝彩，赌金滚滚入囊。你连胜十场，名号在地下斗场里响了起来，此后有的是人愿意花钱请你出手。<br><br>少年被两个壮汉拖下去时，一句话也没说，只是回头看了你一眼——那眼神里没有恨，只有一种认命的空洞。<br><br>你数着灵石，告诉自己：大道无情，斗场之上不是他死就是我伤，你只是做了所有人都会做的事。灵石沉甸甸地压着掌心，你却莫名觉得，有什么东西比来时轻了。" },
    ],
  },
  /* —————— 炼气期 · 第 11 层 —————— */
  c11: {
    title:"旧友重逢", tag:"坊市·茶肆",
    /* ★ 2026-10-30 上午：text 改为函数，按 c2 分支动态化“矿脉”定语。
     *   此前静态写死“当年那个被罚入矿脉的少年”，c2 若选了借石相助（_aheHelp），
     *   阿禾根本没被罚入矿脉，前后打架。老档无新 flag 时走中性表述，不撒谎。 */
    text:function(){
      const f=P.flags;
      let who;
      if(f._aheInform) who="当年那个被罚入矿脉的少年。他已过了服刑的日子，如今修为不及你，却侥幸活着，甚至不知从哪儿攒下一笔灵石，出手阔绰，气色比你还红润。";
      else if(f._aheHelp) who="当年那个修炼出岔子的少年。养好伤后他一直在门中当差，如今修为不及你，日子倒也过得去，甚至不知从哪儿攒下一笔灵石，出手阔绰，气色比你还红润。";
      else who="当年那个与你同批入门的少年阿禾。如今他修为不及你，倒也活得滋润，甚至不知从哪儿攒下一笔灵石，出手阔绰，气色比你还红润。";
      return "茶肆二楼，你听见有人唤你的道号，回头一看，竟是阿禾——"+who+"<br><br>他邀你坐下，三巡茶过，便凑近了压低声音：「兄弟，你别只顾闷头苦修。我如今做的是灵材的买卖——门派里紧俏的货，外头有路子。一趟下来，赚头顶你苦修三年。你我当年一场交情，我给你留个位置。」<br><br>他说得眉飞色舞，末了从袖中取出一枚成色极好的灵石，在你眼前一晃：「看见没？这就是诚意。」";
    },
    opts:[
      { label:"与他合伙，共担风险", k:"gain",
        eff:function(){ P.stone+=Engine.rint(200,320); P.contrib-=3;
          /* ★ 2026-10-30 上午：记下“与阿禾合伙做买卖（未劝回）”，供 c13/r6 回忆文案动态化（纯文案标记）。 */
          P.flags._aheTrade=1; },
        /* ★ 2026-10-30 上午：res 改为函数。“当年在矿脉里的日子”只在 c2 告发分支（_aheInform）成立；
         *   c2 若选借石相助，阿禾没下过矿脉，按分支动态化，老档走中性表述。 */
        res:function(){
          const f=P.flags;
          const days=f._aheInform?"当年在矿脉里的日子":(f._aheHelp?"当年养伤的那些日子":"当年那些难熬的日子");
          return "你与阿禾重操旧业，几趟生意做下来，灵石滚滚。他路子野、脑子活，你修为高、镇得住场子，两人一搭一档，竟做得风生水起。<br><br>他笑得爽朗，仿佛当年那点龃龉从未发生。夜里你俩在酒肆对饮，他会说起"+days+"，说到哽咽处又自己摆摆手说「都过去了」。<br><br>你看着他的笑脸，心想：或许有些人，本来就该走同一条路——你们都是从最底层爬上来的人，都懂那种饿。<br><br>只是你也隐隐不安：这门生意越做越大，牵扯的人也越来越多，早晚有一天，风浪会大到撑不住。";
        } },
      { label:"婉拒，劝他回山修行", k:"heart",
        eff:function(){ P.contrib+=8; P.exp+=Engine.rint(80,120);
          /* ★ 2026-10-30 上午：记下“劝阿禾回山修行”，供 c13/r6 回忆文案动态化（纯文案标记）。 */
          P.flags._aheBack=1; },
        res:"你摇头，把那枚灵石推回他面前：「钱是好东西，但命更值钱。你现在这身修为，一旦出事，连跑都跑不掉。回山吧，我帮你跟执事说情。」<br><br>阿禾愣了半晌，脸上的笑一点点淡下去。他本想说什么，看着你的眼睛，终于还是叹了口气应了：「行，听你的。」<br><br>后来他在门中谋了个安稳差事，管着一片灵田，虽不富贵，倒平安至今。你们偶尔对饮，无话不谈。有一次他醉后说：「当年要不是你把我劝回来，我这条命早填在哪个山沟里了。」<br><br>你没接话，只是给他满上酒。有些选择的分量，要过很多年才称得出来。" },
    ],
  },
  /* —————— 炼气期 · 第 12 层 —————— */
  c12: {
    title:"玄玉低语", tag:"柴房·三更",
    text:"连续三夜，玄玉瓶在月下自行鸣响，声如细磬。起初你以为是错觉，直到第四夜，你循声入定，神识竟被一股温和却不容抗拒的力量牵着，坠入一片无光、无风、无声的所在。<br><br>一片浩瀚的寂静里，一个苍老而辽远的声音在你识海震荡，一字一句都像敲在骨头上：「瓶已认主。你欲以何道承之？」<br><br>没有商量的余地——必须作答。你隐约感到，答错，轻则道心受损，重则识海崩裂。",
    opts:[
      { label:"「我欲守此世之人」", k:"heart",
        eff:function(){ P.heart+=1; P.life=Math.min(P.lifeMax,P.life+10); P.flags._oath="guard";
          /* ★ 2026-10-29 上午修：立誓即种因。此前只写 _oath，因果标记全靠读档迁移回填，
           *   立誓当世内、未重载就选了 breakOath 功利分支时，breakOathIfSworn() 因查不到
           *   oath_guard 而悄悄空转（不记 oath_broken、不报“誓言蒙尘”、合体叩关大乘无心魔劫）。
           *   此处与迁移回填同口径（同 key/同 kind/同 note）、plantMark 幂等，老档回填不受影响。 */ plantMark("oath_guard","dao","曾立誓护一方水土"); },
        res:"你定了定神，答得斩钉截铁：「我以瓶中之意，守此世之人。」<br><br>那声音久久未语。无光之所里，寂静深得像海。你几乎以为自己答错了，后背沁出冷汗。<br><br>忽然，一声轻笑在识海深处荡开，带着说不尽的沧桑：「重情者，最易折，也最难摧。也罢，也罢。」<br><br>月华大盛，天地清明。你只觉灵台一片澄澈，寿元也仿佛被无形之力续上了一线。醒来时天已微亮，瓶身静卧枕畔，幽光温润。<br><br>你记下了那句话——重情者，最易折，也最难摧。" },
      { label:"「我欲只求大道」", k:"gain",
        eff:function(){ P.exp+=Engine.rint(200,300); P.flags._oath="dao"; },
        res:"你几乎没有犹豫，答得干脆：「我以瓶中之意，只求大道。」<br><br>那声音似叹似赞，尾音拖得很长：「无情者近道，亦远道。」<br><br>话音一落，一股精纯至极的灵力自无边黑暗中灌入你的四肢百骸，如江河决堤。你蓦然惊醒，浑身气机鼓荡，修为凭空暴涨了一截，气息圆融得连你自己都吃惊。<br><br>可你坐在晨光里，心里却空落落的，像被谁极轻极快地抽走了一线——你说不清那是什么。你伸手按了按胸口，那里温热依旧，只是你忽然觉得，瓶子离你更近了，也离别人更远了。" },
    ],
  },
  /* —————— 炼气期 · 第 13 层（圆满，叩关筑基前）—————— */
  c13: {
    title:"叩关前夕", tag:"云澜宗·绝顶",
    /* ★ 2026-10-30 上午：text 改为函数，三处回忆按历史分支动态化。
     *   ①“被你劝回来的阿禾”只在 c11 劝回分支（_aheBack）成立，合伙分支（_aheTrade）下阿禾没被劝回；
     *   ②“崖边那只再没出现过的灵犬”只在 c4 没救（!_spiritDog）成立，救了（_spiritDog）它就赖在你身边；
     *   ③“灵田里相识的师兄”只在 c1 应下灵田差事（_field）成立，婉拒分支下你没去过灵田。
     *   此前静态写死三处，任选一条对立分支即前后打架。老档无新 flag 时走中性表述。 */
    text:function(){
      const f=P.flags;
      const fieldBit=f._field?"，想起灵田里分你干粮的师兄":"";
      const ahe=f._aheBack?"那个被你劝回来的阿禾":(f._aheTrade?"那个与你合伙做买卖的阿禾":"那个与你同批入门的阿禾");
      const dog=f._spiritDog?"崖边那只被你救下的灵犬":"崖边那只再没出现过的灵犬";
      return "十三层圆满，你立于云澜绝顶。明日，你便要叩筑基之门。<br><br>山风灌袖，万籁俱寂。山下万家灯火次第亮起，一盏一盏，像散落在人间的星子。你忽然想起初入山门那夜的柴房"+fieldBit+"，想起"+ahe+"，也想起"+dog+"。<br><br>此时你有两条路：一是独坐绝顶，借天地灵气将自身状态调至巅峰，最是稳妥；二是广邀同门为你护法——虽然耗时耗力，还要应承下许多人情，但或许，那份温热也是助益。";
    },
    opts:[
      { label:"独坐绝顶，静待天明", k:"gain",
        eff:function(){ P.exp+=Engine.rint(150,220); P.flags._soloBreak=1; },
        res:"你独自盘坐一夜，任山风灌衣，任寒气浸骨。天地灵气随着你的呼吸缓缓涌入，一分不漏。没有寒暄，没有牵挂，你的神识前所未有的清明，连体内每一缕气机的走向都看得清清楚楚。<br><br>天明时分你睁眼，长身而起，衣袂猎猎。你想：旁人如何，与我无关。我的道，本就只由我一个人走。<br><br>身后是万丈云海，身前是筑基之门。你一步踏出，毫不迟疑。" },
      { label:"广邀同门，共守此宵", k:"heart",
        eff:function(){ P.contrib+=10; P.stone+=Engine.rint(80,140); P.flags._gatherBreak=1; },
        res:"你不过随口一声招呼，竟真来了二十余人。有人翻出压箱底的丹药塞给你，说「突破用得上」；有人连夜布下聚灵小阵；还有几个没什么修为的杂役弟子，只是默默蹲在外圈，说是给你「壮壮声势」。<br><br>他们围坐一圈，替你添茶、说话、轮流值守。有人讲起初入门时的趣事，有人唱起山野小调。你本以为自己会紧张，谁知在这样的热闹里，心反而一点点静了下来。<br><br>天明时分你踏入筑基之门，气息贯通，身后爆出一片欢呼。你回头望去，二十余张笑脸在晨光里格外清晰。<br><br>你忽然觉得，这条路上，自己从来不是孤单一人——这份暖意，此后许多年，都在你最冷的时刻替你兜着一口气。" },
    ],
  },
  /* —————— 筑基期 —————— */
  r1: {
    title:"墨渊之祸", tag:"筑基·宗门暗流",
    text:"门中墨渊长老对你关怀备至，亲授功法、屡赠丹药，口中常说「你这孩子心性纯良，颇有老夫当年的影子」。可你渐渐觉出不对劲——每当他靠近，玄玉瓶便在你怀里不住震颤，像是在拼命示警。<br><br>你暗暗探查数月，终于拼出真相：他修习的正是早已被列为禁术的夺舍之法。他看中的，是你这具因常年以玄玉瓶灵液淬体、愈发精纯的躯壳。他甚至已经算好了日子，只等你修为再稳一些，便动手。<br><br>这个发现像一块冰贴着你的后背。你的修为远不及他，硬拼无异以卵击石。摆在面前的，是两条都凶险万分的路。",
    opts:[
      { label:"当面揭发，求助掌门", k:"heart",
        eff:function(){ P.contrib+=18; P.stone+=Engine.rint(120,200); P.flags._expose=1; },
        res:"你不再犹豫，连夜将收集到的证据呈于掌门案前。掌门看完，脸色铁青，当夜便下令擒拿。<br><br>墨渊被押上执法堂时，昔日的温和荡然无存，他盯着你，目光怨毒。掌门震怒之下将其废去修为，囚于后山绝地。你于门中声名大噪，一时人人侧目。<br><br>可就在他被拖下去的那一刻，他忽然极轻地笑了，用只有你能听见的声音说：「你以为，掌门就干净么？他护着你，图的又是什么？」<br><br>那句话像一根刺，扎进你心里，很多年都没拔出来。你赢了这一局，却也第一次意识到：这座宗门的水，比你想象的深得多。" },
      { label:"将计就计，反夺其术", k:"gain",
        eff:function(){ P.exp+=Engine.rint(300,450); P.art=forgeArt("moyuan"); P.flags._counter=1; },
        res:"你不动声色，反而更加恭顺，甚至主动请他来指点功法，做出一副全然信任的模样。墨渊果然大悦，只当猎物已入彀中。<br><br>那个雷雨之夜，他引动秘法，神魂离体，欲行夺舍。你等的就是这一刻——玄玉瓶灵液早已渗入你识海，你非但没有被他压制，反而骤起发难，以自己微弱的元神借着瓶中之力，狠狠缠住了他那毫无防备的神魂。<br><br>一番神念绞杀，他元气大伤，仓皇退去，毕生功法遗册却落在了你手里。你在他的洞府里待了整夜，离开时衣襟上多了些洗不掉的痕迹。<br><br>你修为大进，还得了他的遗宝。只是从那以后，你再没睡过一个安稳的整觉。" },
    ],
  },
  /* —————— 结丹期 —————— */
  r2: {
    title:"结丹天劫", tag:"结丹·九霄火劫",
    text:"金丹将成，九霄忽降三重火劫。第一波天火已过，你衣衫焦黑，嘴角带血，勉强撑住。可第二波劫云正以肉眼可见的速度压顶而下，火光映红了半边天。<br><br>你心里清楚：若全力硬抗，护住丹田，多半能平安渡过，但那金丹难免沾了劫气，算不上上品；若引劫火直灌丹田淬炼金丹，成则丹成九转、远胜同侪，败则形神俱灭，尸骨无存。<br><br>这道天劫凶险万分，却也是你此生最大的机缘之一。",
    opts:[
      { label:"稳守本心，全力抗劫", k:"heart",
        eff:function(){ P.life=Math.min(P.lifeMax,P.life+5); P.flags._steadfast=1; },
        res:"你敛神守一，将全部灵力化作护罩，任天火灼身而岿然不动。肌肤一寸寸焦裂，痛得几乎晕厥，可你的心念却稳如磐石——不求快，只求稳。<br><br>第三波天火过后，劫云散尽，丹炉般的胸口骤然一轻。你内视之下，金丹圆润无瑕，稳稳落于紫府，虽无华彩，却沉厚如大地。<br><br>你吐出一口浊气，缓缓睁眼。你想起绝顶那一夜的星子，想起护法的同门——有些路，走得慢些，反而走得远。这，便是你的道。" },
      { label:"以身引劫，逆天淬丹", k:"gain",
        eff:function(){ P.exp+=Engine.rint(500,700); P.flags._temper=1; 
          if(P.life>30) P.life-=Engine.rint(10,20); },
        res:"你长笑一声，豁出去了——收去护罩，引天火直灌丹田！<br><br>那一瞬的剧痛，几乎把你的神魂撕成两半。你咬碎了满口牙，硬是把翻涌的天火一缕缕导入金丹之中。第二波、第三波……你在火里翻滚了整整三日。<br><br>第四日清晨，天火尽散。你瘫在焦土里，内视之下，那枚金丹竟真被炼出了九转纹路，光华夺目，远超同境界数倍。<br><br>你重伤三月方醒，浑身上下没有一处完好的皮肉。可当你握紧拳头，感受到那股澎湃的丹力时，你知道——你赌赢了。这枚九转金丹，日后会替你省下无数年的苦功。" },
    ],
  },
  /* —————— 元婴期 —————— */
  r3: {
    title:"元婴出窍", tag:"元婴·故人执念",
    /* ★ 2026-10-31 晚间：text 改为函数，“没能赶回去送最后一程”只在 c6 托人送灵石
     *  （!_filial）成立；选“即刻下山”（_filial=1）的玩家当年星夜赶回、陪母亲走过
     *   那段最难的岁月，写“没能赶回去”就是撒谎。老档无 flag 时走中性（=功利分支）表述。 */
    text:function(){
      const f=P.flags;
      const homeBit=f._filial
        ? "当年你曾星夜赶回，陪她熬过那场大病，又在村口与她作别；只是后来岁月太长，你终究没能赶上送她最后一程。"
        : "当年你为了一月静修，终究没能赶回去送最后一程。";
      return "元婴初成，神识可离体远游，一念千里。这一夜你神游故里，掠过千山万水，竟在老宅的废墟之上，感应到一缕极淡的残魂徘徊不去。<br><br>你凝神细看，心头猛地一颤——那是你的至亲。"+homeBit+"如今那缕残魂已不识你，只反复念着一个名字，念得极轻，像怕惊扰了谁。<br><br>元婴真元可温养残魂，却要耗去你整整五分修为；你也可以一剑斩灭这缕执念，神识立时澄澈清明——只是从此，这世上再没有人念着你的名字了。";
    },
    opts:[
      { label:"温养残魂，了却夙愿", k:"heart",
        eff:function(){ P.exp-=Math.round(P.exp*0.05); P.heart+=2; P.flags._soul=1;
          /* ★ 2026-10-29 下午修：温养残魂即种因（同口径，见 c4 注；老档仍走迁移回填）。 */
          plantMark("soul_debt","qian","欠下一段魂债"); },
        res:"你不惜耗去五分修为，将元婴真元化作暖流，一寸一寸地裹住那缕残魂。<br><br>起初它还在躲闪、在挣扎。你不急，只是慢慢地、耐心地守着，像小时候它守着你发烧的夜。天快亮时，那缕残魂终于停了下来，缓缓转过身——它看清了你。<br><br>它笑了，极轻极淡，化作点点萤光，散在晨风里。你跪在废墟前，长揖到地。<br><br>此后你闭关三年，进境反而比从前更快。你心里那处空了半辈子的地方，总算补上了。你终于可以不再假装不在意。" },
      { label:"挥剑斩执，道心澄澈", k:"gain",
        eff:function(){ P.exp+=Engine.rint(600,900); P.flags._sever=1; },
        res:"你咬牙闭眼，一剑斩落。<br><br>那缕残魂甚至来不及回望，便无声地散了。天地骤然清明，缠绕你多年的那点滞涩一扫而空，神识暴涨，元婴都凝实了几分。你站在废墟之上，第一次觉得天地如此开阔——空无一物，也空无一念。<br><br>你再无挂碍，进境一日千里。同门都说你道心通明，几近无情。<br><br>你立于云端俯瞰人间，山河流转，众生奔忙，都像一处与你无关的风景。只是偶尔，在某个特别安静的夜里，你仍会没来由地醒过来，却想不起自己为什么醒。" },
    ],
  },
  /* —————— 化神期 —————— */
  r4: {
    title:"化神之疑", tag:"化神·上界之门",
    text:"化神之际，神识大涨，你窥见了上古飞升者留下的线索：玄玉之瓶，非此界之物；上界之门，已在远方徐徐开启。<br><br>你循着那条线索找到门影，却在门前听见一道模糊而古老的意念，字字清晰：「欲开此门，须献一物——或献手中之瓶，那是你的立命之基；或献心中之人，那是你的存世之根。」<br><br>门后可能是万古大道，也可能是万劫牢笼。你必须做出选择——这一选，几乎决定了你会成为一个什么样的人。",
    opts:[
      { label:"护瓶守心，另有他途", k:"heart",
        eff:function(){ P.heart+=2; P.flags._refuse=1; P.exp+=Engine.rint(400,600);
          /* ★ 2026-10-29 下午修：拒天命即种因（同口径，见 c4 注；老档仍走迁移回填）。 */
          plantMark("refused_fate","dao","曾拒天命"); },
        res:"你昂首而立，声音掷地有声：「瓶是我立命之基，人是存世之根，皆不献。」<br><br>那道意念静静注视着你，天地间一时落针可闻。良久，它竟似动容，语调里带了从未有过的迟疑：「万古以来……无人如此答过。」<br><br>门影缓缓隐去，只留一句回荡在虚空里的话：「那么，你便自己凿一条路罢。」<br><br>你立于原地许久，忽然笑了。这世上从来没有哪扇门是非进不可的。<br><br>此后你另辟蹊径，以玄玉瓶为引、以人间香火为薪，硬是摸索出一条与上古截然不同的路。这条路上无人指引，凶险异常，但你走得踏实——因为你护住了所有你想护住的东西。" },
      { label:"舍瓶求道，只身赴上界", k:"gain",
        eff:function(){ P.gain+=2; P.exp+=Engine.rint(1500,2200); P.flags._sacrifice=1; },
        /* ★ 2026-10-30 上午补结尾：此前收束是“原来没有瓶子的手，是这么空”，瓶子就此消失；
         *   但 r5“玄玉瓶成熟”、r7“那只玄玉瓶早已不能言语”还在写瓶子，前后打架。
         *   此处用 c12 已有设定“瓶已认主”圆回：献出去的瓶子自己回来了。
         *   不动世界观，只补文案自洽；分支代价由“失去瓶子”转为“欠瓶子一笔”，数值零改动。 */
        res:"你沉默了很久，久到门影都开始明灭不定。<br><br>你终于还是把玄玉瓶轻轻放在了门前。那一刻，瓶身骤亮如日，门影轰然洞开，一股磅礴至极的灵力自门后喷涌而出，加身落地，你的修为暴涨，几乎冲破化神的天花板。<br><br>你抬脚欲入，门与你之间只余一道缝隙。<br><br>就在这时，你听见身后极轻、极轻的一声呜咽——来自那只看似死物的瓶子。你脚步一顿。<br><br>可你终究还是迈了过去。门在你身后合拢，再无声息。<br><br>你得到了想要的力量。可当你裹紧衣袍，忽然觉得怀中一沉——那只玄玉瓶，不知何时又回到了你怀里，瓶身温润，像是什么都没发生过。瓶已认主，你纵亲手把它献了出去，它也不肯离开你。<br><br>上界的风很冷。你握着这只失而复得的瓶子，心里说不清是什么滋味。你得到了力量，却也欠下了一笔——欠一只瓶子的。这笔账，它不催你，可你这辈子都还不清了。" },
    ],
  },
  /* —————— 炼虚期 —————— */
  r5: {
    title:"炼虚问道", tag:"炼虚·虚空裂隙",
    /* ★ 2026-10-30 上午：text 改为函数，两处回忆按历史分支动态化。
     *   ①“青溪村那一次，你终究是绕道走了”：只在 c8 选“绕道而行”（!_hero）成立，
     *      选“拔剑护村”（_hero=1，老 flag）的玩家根本没绕道；
     *   ②“我欲守此世之人”：只在 c12 选“守此世之人”（_oath==="guard"）成立，
     *      选“只求大道”（_oath==="dao"，老 flag）答的是“我欲只求大道”。
     *   此前静态写死两处，任选一条对立分支即前后打架。 */
    text:function(){
      const f=P.flags;
      const qingxi=f._hero?"你忽然想起很多年前青溪村那一次，你拔剑护在了村口":"你忽然想起很多年前青溪村那一次，你终究是绕道走了";
      const oathSay=f._oath==="dao"?"我欲只求大道":"我欲守此世之人";
      return "炼虚之身，可于虚空裂隙之中，自开一方芥子天地。你循着那道残破登仙令的指引，一路深入界壁断隙，忽见前方悬着一片黯淡至极的微光——那是一处<b>正在坍缩的残界</b>，小得如同掌心一粒将熄的炭火。<br><br>你以神识探入，心口猛地一紧：界中尚有生灵。城池倾颓，山河倒卷，一城一城的凡人仰头望着碎裂的天穹，尚不知大难将至；界壁之上，还钉着一缕枯朽已久的古修士残念，守了不知多少万年，只为把这一界多撑上片刻。<br><br>那缕残念察觉到你的到来，缓缓转过脸来，无声地问了一句你听得懂的话——救，还是不救？<br><br>你心里清楚：这方残界只剩最后一口气。若你强撑界壁、接引残民，须以炼虚修为硬耗，少说要折损数十年的苦功，且虚空无凭，一个不慎连你自己都要被拖进坍缩之中；可若你顺势抽走这方残界最后一点天地本源，反哺己身，你的炼虚之境立时便能稳如磐石，省下的年月，抵得过旁人半生的苦修。<br><br>你自从化神以来，见过星辰生灭，也见过一界如尘般落尽。你曾以为，走得越远，心便越硬；可真到了这一步才发现，恰恰相反——看得越广，那些细小的、温热的东西，反而越清楚地压在心口上。<br><br>虚空里没有风，也没有回响。"+qingxi+"；又想起当年在那片无光的所在，你曾斩钉截铁地答过一句——<b>"+oathSay+"</b>。";
    },
    opts:[
      { label:"强撑界壁，接引残界生灵", k:"heart",
        eff:function(){ P.heart+=2; P.flags._saveRealm=1; P.exp+=Engine.rint(600,900); P.life=Math.min(P.lifeMax,P.life+120);
          /* ★ 2026-10-29 下午修：救界即种因（同口径，见 c4 注；老档仍走迁移回填）。 */
          plantMark("saved_realm","shan","曾救一界生灵"); },
        /* ★ 2026-11-21 晚间：res 改为函数。“绕道而行时心里空掉的那一块”只在 c8 选“绕道而行”（!_hero）成立；选“拔剑护村”（_hero=1，老 flag）的玩家当年挡在了祠堂之前，没有绕道。
         *   其余段落逐字不变。 */
        res:function(){
          const f=P.flags;
          if(f._hero) return "你终究没能转身。<br><br>你散去护身的虚境，将炼虚修为尽数铺开，一寸一寸去顶那面即将崩碎的界壁——像很多年前，你拔剑挡在青溪村祠堂之前时心里燃起的那团火，此刻正被你自己亲手护住。<br><br>虚空之中不辨日月，你不知自己撑了多久。界壁一次次震颤，你的道基一次次被震出裂痕，神魂都开始发虚。那缕古修士残念看了你许久，忽然化入界壁，替你卸去了大半重压——它等这一句「救」，已经等得太久了。<br><br>最后一批残民被引渡入你的芥子天地。他们不知道你是谁，只跪在虚空中朝你遥遥叩首。你站在坍塌的星屑里，浑身是伤，却长长地舒了一口气。<br><br>那方残界终究散了，残念也散了。临散之时，它只留下一句很轻的话：「<b>守得住你的人，你便守住了道。</b>」<br><br>此后你的芥子天地里，多了一城凡人，多了一点人间烟火。旁人笑你为这点烟火耗去数十年苦功，不值。可只有你自己知道——正是这点烟火，让你往后的岁月里，始终没有走丢。";
          return "你终究没能转身。<br><br>你散去护身的虚境，将炼虚修为尽数铺开，一寸一寸去顶那面即将崩碎的界壁——像很多年前，你对着满村的哭喊绕道而行时心里空掉的那一块，此刻正被你自己亲手补回来。<br><br>虚空之中不辨日月，你不知自己撑了多久。界壁一次次震颤，你的道基一次次被震出裂痕，神魂都开始发虚。那缕古修士残念看了你许久，忽然化入界壁，替你卸去了大半重压——它等这一句「救」，已经等得太久了。<br><br>最后一批残民被引渡入你的芥子天地。他们不知道你是谁，只跪在虚空中朝你遥遥叩首。你站在坍塌的星屑里，浑身是伤，却长长地舒了一口气。<br><br>那方残界终究散了，残念也散了。临散之时，它只留下一句很轻的话：「<b>守得住你的人，你便守住了道。</b>」<br><br>此后你的芥子天地里，多了一城凡人，多了一点人间烟火。旁人笑你为这点烟火耗去数十年苦功，不值。可只有你自己知道——正是这点烟火，让你往后的岁月里，始终没有走丢。";
        } },
      { label:"顺势抽取本源，反哺己身", k:"gain",
        eff:function(){ P.gain+=2; P.flags._devourRealm=1; P.exp+=Engine.rint(2500,3500); P.art=forgeArt("shanggu"); },
        res:"你在界壁前站了很久，久到那缕古修士残念都开始恍惚。然后你缓缓抬起手——朝向这方残界最后跳动的那一点本源。<br><br>抽取的一瞬，你听见了碎裂声。城池、山河、哭声，连同那缕守了万古的残念，一齐沉进无边无际的暗里。残念没有怨你，它只是最后看了你一眼，那眼神平静得让你心慌，仿佛在说：我早有预料。<br><br>磅礴的天地本源滚滚入体，你炼虚的瓶颈应声而破，虚境稳固，识海辽阔如同一整片星河。这一趟虚空之行，你所得的，比预想中多出十倍不止。<br><br>可你站在空无一物的裂隙里，很久没有动。<br><br>回程途中你路过一处又一处人间烟火，看了一眼，又看一眼。你想：一群注定要死的凡人，救与不救，本就无关大道。这话你说得出口，也说服得了旁人，却始终没能说服自己。<br><br>那之后你修行更快了，快到近乎冷漠。只是每逢入定，识海深处总会隐隐浮起一城仰头望天的凡人，和你抬手之时，那一瞬的死寂。" },
    ],
  },
  /* —————— 合体期 —————— */
  r6: {
    title:"合体之劫", tag:"合体·绝域关外",
    /* ★ 2026-10-30 上午：text 改为函数，四处回忆按历史分支动态化。
     *   ①“被你从矿脉边走回来的少年”：c2 告发（_aheInform）+c11 劝回（_aheBack）才成立，其余三组合各有说法；
     *   ②“绝顶之夜围坐的同门”：只在 c13 广邀同门（_gatherBreak）成立，独坐（_soloBreak）下是“旁人如何，与我无关”；
     *   ③“灵田里分你干粮的师兄”：只在 c1 应下灵田差事（_field）成立；
     *   ④“这份情，我记下了”：只在 c2 借石相助（_aheHelp）成立，告发分支下是“从此少了一个朋友”。
     *   此前静态写死四处，任选一条对立分支即前后打架。老档无新 flag 时走中性表述。 */
    text:function(){
      const f=P.flags;
      let aheDesc;
      if(f._aheInform&&f._aheBack) aheDesc="当年那个与你同批入门、被你从矿脉里劝回来的少年";
      else if(f._aheInform&&f._aheTrade) aheDesc="当年那个与你同批入门、在矿脉服满刑的少年";
      else if(f._aheHelp&&f._aheBack) aheDesc="当年那个与你同批入门、被你劝回山修行的少年";
      else if(f._aheHelp&&f._aheTrade) aheDesc="当年那个与你同批入门、与你合伙做过买卖的少年";
      else aheDesc="当年那个与你同批入门的少年阿禾";
      const tongmen=f._gatherBreak?"你想起绝顶之夜围坐的同门":(f._soloBreak?"你想起绝顶之夜独坐的星空":"你想起绝顶之夜");
      const fieldBit=f._field?"，想起灵田里分你干粮的师兄":"";
      const oathBit=f._aheHelp?"，想起当年他郑重其事说下的那句——这份情，我记下了":(f._aheInform?"，想起当年矿脉前那次无言的对视":"");
      return "合体之劫，在于神形相冲。你于绝域深处闭关，要将神魂与肉身炼成一体——稍有不慎，便是形神俱灭的下场。十载光阴弹指而过，只差最后一关。<br><br>绝域之内，岁月如冻。你已在此枯坐整整十载，外头的山川早已换了颜色，旧识凋零了大半，唯有你一动不动，像一尊被时间遗忘的石头。修行至此，你早已习惯了一个人——习惯到有时会忘了，自己当年也是被人拉过一把的人。<br><br>偏偏就在这最后一关的紧要处，绝域之外忽然传来一阵急促的叩击声。你神识一探，心头猛地一沉：<b>是阿禾</b>。<br><br>"+aheDesc+"，如今已是鬓发染霜的老修士。他浑身是血，护着身后一个年幼的弟子，被三名仇家逼在绝域边缘——那是他收下的徒儿，也是他此生最后一点牵挂。他拼着一口气，隔着绝域的禁制朝你这边喊：「兄弟，我晓得你在闭关……可我实在没处去了。」<br><br>你若此刻撤去功体、破关而出，神形合一便要中断，轻则重伤跌境，重则当场身殒；可你若守着这最后一关不动，只消再撑上数个时辰便能功成，阿禾与那孩子，便只能自求多福。<br><br>"+tongmen+fieldBit+oathBit+"。<br><br>你炼到合体之境，早已不缺灵石，不缺丹药，也不缺手段。你缺的只剩一样东西：你还记不记得，自己原也是个人。";
    },
    opts:[
      { label:"破关而出，护他周全", k:"heart",
        eff:function(){ P.heart+=2; P.flags._saveAhe=1; P.exp+=Engine.rint(300,500); if(P.life>200) P.life-=Engine.rint(80,160); },
        /* ★ 2026-11-21 晚间：res 改为函数。“当年你说过，这份情记下了”只在 c2 借石相助（_aheHelp）成立；告发分支（_aheInform）下阿禾没说过这句，改作矿脉前那一眼；
         *   老档无新 flag 时走中性表述（“那场岔子之后”两分支皆真）。其余段落逐字不变。 */
        res:function(){
          const f=P.flags;
          if(f._aheHelp) return "你几乎没怎么犹豫。一口真元逆行，硬生生把即将合拢的神魂与肉身拆开——剧痛如雷贯顶，你闷哼一声，喷出一口血，境界险些跌落。可你的人，已经冲出了绝域。<br><br>三名仇家不曾料到绝域深处会杀出一个合体修士，一个照面便溃不成军。你护着阿禾与他那徒儿退开时，背上的伤口还在往外淌血，手却稳得没有一丝颤抖。<br><br>阿禾瘫坐在你面前，看着你这副模样，忽然红了眼眶，嘴唇抖了半天，只挤出一句：「兄弟，你这是何苦……」<br><br>你笑了笑，替他把那个吓坏了的孩子扶起来：「当年你说过，这份情记下了。我今日来讨。」<br><br>此后你跌境重修，足足花了百年，才补回那一关的损失。可说来也怪，重修的这百年，你的进境竟比头一回快了数倍——像是有什么东西，在暗处替你兜着底。<br><br>很多年以后，你已经是大乘期的人物，那个当年的孩子也成了能独当一面的修士。他偶尔会来看你，替你扫一扫门前的落叶。你说不必，他只摇头：「家师临终前说，若没有您，便没有他，也没有我。」";
          if(f._aheInform) return "你几乎没怎么犹豫。一口真元逆行，硬生生把即将合拢的神魂与肉身拆开——剧痛如雷贯顶，你闷哼一声，喷出一口血，境界险些跌落。可你的人，已经冲出了绝域。<br><br>三名仇家不曾料到绝域深处会杀出一个合体修士，一个照面便溃不成军。你护着阿禾与他那徒儿退开时，背上的伤口还在往外淌血，手却稳得没有一丝颤抖。<br><br>阿禾瘫坐在你面前，看着你这副模样，忽然红了眼眶，嘴唇抖了半天，只挤出一句：「兄弟，你这是何苦……」<br><br>你笑了笑，替他把那个吓坏了的孩子扶起来：「当年矿脉前那一眼，我一直记着。今日，我来了。」<br><br>此后你跌境重修，足足花了百年，才补回那一关的损失。可说来也怪，重修的这百年，你的进境竟比头一回快了数倍——像是有什么东西，在暗处替你兜着底。<br><br>很多年以后，你已经是大乘期的人物，那个当年的孩子也成了能独当一面的修士。他偶尔会来看你，替你扫一扫门前的落叶。你说不必，他只摇头：「家师临终前说，若没有您，便没有他，也没有我。」";
          return "你几乎没怎么犹豫。一口真元逆行，硬生生把即将合拢的神魂与肉身拆开——剧痛如雷贯顶，你闷哼一声，喷出一口血，境界险些跌落。可你的人，已经冲出了绝域。<br><br>三名仇家不曾料到绝域深处会杀出一个合体修士，一个照面便溃不成军。你护着阿禾与他那徒儿退开时，背上的伤口还在往外淌血，手却稳得没有一丝颤抖。<br><br>阿禾瘫坐在你面前，看着你这副模样，忽然红了眼眶，嘴唇抖了半天，只挤出一句：「兄弟，你这是何苦……」<br><br>你笑了笑，替他把那个吓坏了的孩子扶起来：「当年那场岔子之后，我一直记着你。今日，我来了。」<br><br>此后你跌境重修，足足花了百年，才补回那一关的损失。可说来也怪，重修的这百年，你的进境竟比头一回快了数倍——像是有什么东西，在暗处替你兜着底。<br><br>很多年以后，你已经是大乘期的人物，那个当年的孩子也成了能独当一面的修士。他偶尔会来看你，替你扫一扫门前的落叶。你说不必，他只摇头：「家师临终前说，若没有您，便没有他，也没有我。」";
        } },
      { label:"守关不动，待功成再出", k:"gain",
        eff:function(){ P.gain+=2; P.flags._abandonAhe=1; P.exp+=Engine.rint(2500,3500); },
        /* ★ 2026-10-30 上午：res 改为函数，三处按 c2 分支动态化。
         *   ①“分灵石给阿禾时顺手塞的旧玉佩”：只在 c2 借石相助（_aheHelp）成立，告发分支下你没分过灵石；
         *   ②“本就该死在矿脉里”：两分支下阿禾都是差点死在“走火入魔的岔子”里（告发分支你的原话“轻则废功，重则丧命”），
         *      并非死在矿脉，按分支改写“多给一条命”的来由；
         *   ③“在深夜替你的柴房守门”：只在借石分支成立（该分支 res 原话），告发分支下改作茶肆之约。
         *   老档无新 flag 时走中性表述。 */
        res:function(){
          const f=P.flags;
          const yuPei=f._aheHelp?"，和半枚被踩碎的旧玉佩——那是当年你分灵石给阿禾时，顺手塞给他的那一枚":"";
          const pickUp=f._aheHelp?"，最后把那半枚碎玉拾起来，收进袖中":"";
          const debt=f._aheHelp?"他当年本就该死在那场岔子里，是你分灵石救了他，多给了他一条命。":(f._aheInform?"他当年本就该死在那场岔子里，是你把他交到执法堂，才多给了他一条命。":"他当年那条命，本就是你多给的。");
          const tail=f._aheHelp?"只是再也没有一个人，会在深夜替你的柴房守门了。":"只是从此以后，再也没人会在茶肆二楼等你，唤你一声「兄弟」了。";
          return "你把心一横，收拢神识，重新压回那最后一关。<br><br>绝域之外的声音一声比一声急，后来变成打斗声、闷响，最后是极短暂的静。你闭着眼，把每一缕杂念都碾碎，内视着自己那道正一寸寸合拢的神魂。功体在你体内轰鸣，天地在你身外翻覆——而你只做一件事：过关。<br><br>不知过了多久，你终于睁眼。神形合一，周身道韵流转，方圆百里的灵气皆向你涌来。你长身而起，一身修为圆满如初，甚至更精进了几分，终于踏进合体之境。<br><br>你走出绝域。外面只剩几摊已经干涸发黑的血迹"+yuPei+"。<br><br>你在原地站了很久"+pickUp+"。你告诉自己："+debt+"这笔账，不算你欠。<br><br>此后你修为一骑绝尘，再无人能挡。"+tail;
        } },
    ],
  },
  /* —————— 大乘期 —————— */
  r7: {
    title:"大乘将渡", tag:"大乘·人间绝顶",
    /* ★ 2026-10-30 上午：text 改为函数，三处回忆按历史分支动态化。
     *   ①“有人替你分过干粮”：只在 c1 应下灵田差事（_field）成立，婉拒分支下你没去过灵田；
     *   ②“崖边那只再没出现过的灵犬”：只在 c4 没救（!_spiritDog）成立；救了且已迎回洞府则改称洞府里的故犬；
     *   ③“重情者，最易折，也最难摧”：只在 c12 选“守此世之人”（_oath==="guard"）成立，
     *      选“只求大道”（_oath==="dao"）那句是“无情者近道，亦远道”。
     *   此前静态写死三处，任选一条对立分支即前后打架。_oath/_spiritDog 是老 flag，老档同样准确。 */
    text:function(){
      const f=P.flags;
      const fenLiang=f._field?"这一路上，有人替你分过干粮，有人替你守过夜，也有人在你身后一声不响地凋零。":"这一路上，有人替你守过夜，也有人在你身后一声不响地凋零。";
      const dogged=(P.cave&&P.cave.beast&&P.cave.beast.id==="spiritDog")?"洞府里那只当年崖边救下的灵犬":(f._spiritDog?"崖边那只被你救下的灵犬":"崖边那只再没出现过的灵犬");
      /* ★ 2026-10-31 晚间：“念着你名字、却终究没能等到你的母亲”只在 c6 托人送灵石
       *   （!_filial）成立；选“即刻下山”（_filial=1）的玩家母亲是在村口目送他离去的，
       *   写“没能等到你”就是撒谎。老档无 flag 时走中性（=功利分支）表述。 */
      const motherBit=f._filial?"想起当年在村口久久目送你的母亲":"想起那个念着你名字、却终究没能等到你的母亲";
      const oathSay=f._oath==="dao"?"无情者近道，亦远道":"重情者，最易折，也最难摧";
      return "你立于人间绝顶。回望来路，已无人可以并肩——同辈早已化作冢中枯骨，就连当年那座云澜宗，也换过了几十代弟子，再无人认得你的名号。<br><br>你自入道以来，走过人间最逼仄的一间柴房，也站到了最高的一座绝顶。"+fenLiang+"你记得他们每一个，却一个都没能留住。<br><br>大乘圆满，飞升之劫已在天边凝成一线，只待你一步踏出。可就在此时，你亲手开辟的那方芥子天地骤然震颤——当年从坍缩残界里接引出来的那一城凡人，繁衍至今已成一国；而天外邪魔不知循着什么气息寻到了这里，正沿着界壁撕裂而入。<br><br>你若此刻抽身渡劫，飞升之门只开一瞬，错过便再无第二次；那方天地与你气机相连，你走得干净，它便独自沉沦。可你若封住飞升之机、回身去补那道界壁，虽能救下满城生灵，却也等于亲手把登仙的门，永远关在了自己身后。<br><br>你伸手按了按胸口。那只玄玉瓶早已不能言语，可贴近它时，你仍能听见一声极轻的、像是叹息的东西。<br><br>你想起初入山门那夜的柴房，想起"+dogged+"，"+motherBit+"；也想起在那片无光的所在，你曾答过的那一句——<b>"+oathSay+"</b>。<br><br>人间千万年的兴亡在你眼前一闪而过。你忽然明白，所谓大乘之巅，不过是站在了一个必须独自做决定的、再无人能替你担待的地方。";
    },
    opts:[
      { label:"封印飞升，回身补界", k:"heart",
        eff:function(){ P.heart+=2; P.flags._sealAscend=1; P.exp+=Engine.rint(800,1200); P.life=Math.min(P.lifeMax,P.life+200); },
        /* ★ 2026-11-21 晚间：res 改为函数。“那道门影对你说过的话——「那么，你便自己凿一条路罢」”与“当年你不肯献瓶献人”只在 r4 拒天命（_refuse）成立；舍瓶求道（_sacrifice=1）的玩家当年献过瓶，
         *   改作欠瓶子一笔；其余（含老档）走原文。其余段落逐字不变。 */
        res:function(){
          const f=P.flags;
          if(f._sacrifice) return "你回过身，一步一步走向那道正在撕裂的界壁。<br><br>飞升之机在你背后轰然合拢，那一线天光彻底熄灭——你听见了，却一步也没有回头。<br><br>你以大乘圆满之身横在界壁之前，抬手封住那道裂口。天外邪魔撞上来，撞得你五脏移位；你咬紧牙关，将它们一只只按回虚空深处。这一战你打了整整三年，打得境界倒退、寿元大损，终于把那个口子堵死。<br><br>等你再抬头时，天已重回澄澈。那一国凡人在城中立起了你的像，逢年过节，烟火不绝。他们不知道你是谁，只知道很多很多年前，曾有一位仙人替他们挡住了天。<br><br>你独自坐在云端，望着人间灯火。你忽然想起许多年前，那道门影在你面前洞开的样子——那一年你把瓶子放在了门前，它却自己回来了；你欠下了一笔，至今未还。<br><br>你笑了。当年你献过瓶，也欠过瓶；今日你不肯弃世飞升，那就为这一界，凿一条路出来。<br><br>此后的岁月里，你以这方天地的万家烟火为薪、以众生念力为引，硬是在旧门之外，重新寻出一道只属于你的飞升之径。这条路比别人慢，比别人险，可你走得安稳——因为你身后，始终有灯火。";
          return "你回过身，一步一步走向那道正在撕裂的界壁。<br><br>飞升之机在你背后轰然合拢，那一线天光彻底熄灭——你听见了，却一步也没有回头。<br><br>你以大乘圆满之身横在界壁之前，抬手封住那道裂口。天外邪魔撞上来，撞得你五脏移位；你咬紧牙关，将它们一只只按回虚空深处。这一战你打了整整三年，打得境界倒退、寿元大损，终于把那个口子堵死。<br><br>等你再抬头时，天已重回澄澈。那一国凡人在城中立起了你的像，逢年过节，烟火不绝。他们不知道你是谁，只知道很多很多年前，曾有一位仙人替他们挡住了天。<br><br>你独自坐在云端，望着人间灯火。你忽然想起许多年前，那道门影对你说过的话——「<b>那么，你便自己凿一条路罢</b>」。<br><br>你笑了。当年你不肯献瓶献人，自己凿了一条路；今日你不肯弃世飞升，那就再凿一条。<br><br>此后的岁月里，你以这方天地的万家烟火为薪、以众生念力为引，硬是在旧门之外，重新寻出一道只属于你的飞升之径。这条路比别人慢，比别人险，可你走得安稳——因为你身后，始终有灯火。";
        } },
      { label:"弃世渡劫，一步登仙", k:"gain",
        eff:function(){ P.gain+=2; P.flags._abandonRealm=1; P.exp+=Engine.rint(3000,4500); },
        res:"你在界壁前只停了须臾。<br><br>须臾之后，你转身，一步踏入那线天光。<br><br>飞升之劫降下的一刻，你听见身后传来一声极轻微的碎裂——不是界壁，是那方天地。你没有回头。你知道，回头就再也走不了了。<br><br>雷劫一层一层劈落，你以毕生修为硬抗，九死一生，终于踏碎最后一道天堑。天门在你面前敞开，无边无际的清光自上界倾泻而下，照得你通体透亮。你成了万古以来，从这一界走出去的第一个人。<br><br>上界的风很大，也很冷。你站在那里回头看，来路早已看不见了——那方天地、那一城灯火、那个念着你名字的人，都小得连一点痕迹都不剩。<br><br>你伸手按了按胸口。玄玉瓶安安静静，温润如初，却再没有一丝声息。<br><br>后来你在上界活了很久很久，久到能在识海里重新掂出「值不值」这三个字的分量。有人问你悔不悔，你说不悔。可你从此再没有主动提起过人间——不是不想，是怕一开口，就再也没法装作不在乎。" },
    ],
  },
};

/* 当前待处理的分支节点（弹窗用） */
let _storyNode = null;
/* 查询当前境界是否应触发分支节点 */
function storyNodeKey(){
  if(!P) return null;
  // ★ 2026-11-13 下午：炼气按层数只到 c9——REALMS[0].max=9，stage 恒≤9，
  //   c10~c13 当前不可达（去留待用户拍板：恢复 13 层或改触发条件）；step72 锁此口径。
  if(P.realmIdx===0) return "c"+P.stage;          // 炼气期按层数
  if(P.realmIdx>=1 && P.realmIdx<=7) return "r"+P.realmIdx;  // 筑基~大乘（r1..r7）
  return null;                                     // 渡劫期（r8）为飞升终局，不再设分支节点
}
/* 弹出分支节点（若未处理）。返回 true 表示弹出了 */
function storyNodeMaybe(){
  if(!P || !P.alive || P.ended) return false;
  // ★ P0修复4：强制引导未完成时，禁止弹出任何剧情节点（含初入云澜/同门之困），等引导完成后再补弹
  if(guideActive()) return false;
  // 弹窗互斥：已有弹窗开着（如挂机解锁引导）时本次不弹，留待下次升级补弹，
  // 避免剧情节点在升级瞬间覆盖更重要的解锁引导。
  if($("#mask").classList.contains("show")) return false;
  const k=storyNodeKey();
  if(!k) return false;
  if(P.flags["_sn_"+k]) return false;
  const node=STORY_NODES[k];
  if(!node) return false;
  // ★ 强制引导：c1（初入云澜）需走完四步引导（_tutDone）才弹出
  if(k==="c1" && !P.flags._tutDone) return false;
  _storyNode=k;
  const nodeText=(typeof node.text==="function")?node.text(P.root):node.text;
  let html="<h2 class='story-title'>"+node.title+"</h2>"+
    "<p class='tag center'>"+node.tag+"　·　你的抉择将影响道心</p>"+
    "<div class='story-text'>"+nodeText+"</div>"+
    "<p class='tag center'>请择其一（选择积累道心/功利倾向，影响终局评述）：</p><div class='story-opts'>";
  node.opts.forEach(function(o,i){
    // 付费选项：灵石不足则置灰禁用（与历练抉择 effectAffordable 同口径），杜绝无钱白嫖
    const afford = !(o.need>0) || (P.stone||0)>=o.need;
    html+="<button class='story-opt' onclick='storyChoose("+i+")'"+(afford?"":" disabled style='opacity:.45;cursor:not-allowed'")+">"+
      "<span class='so-label'>"+o.label+"</span>"+
      "<span class='so-hint'>"+(o.k==='heart'?"偏向【道心】":"偏向【功利】")+(o.need>0?" · 需灵石×"+o.need+(afford?"":"（不足）"):"")+"</span></button>";
  });
  /* ★ 2026-11-21 晚间：全选项皆因资粮不足被置灰时（首世 c3 双 60 灵石可达：c1 功利 + c2 道心后仅剩 20 石，
   *   c1 道心下限 + c2 道心亦可卡在 50 石），弹窗无关闭按钮会成死局（只能刷新，且 c3 此后按 key 口径永久错过）。
   *   此时补一个出口，只关弹窗、不标记 _sn_；其余情形仍强制二选一（noClose 不变）。
   *   c3 错过后的补弹方案（改 key 口径 + step72 口径更新）未做，留待用户拍板。 */
  const allBlocked = node.opts.length>0 && node.opts.every(function(o){ return o.need>0 && (P.stone||0)<o.need; });
  if(allBlocked) html+="<div class='row'><button class='btn' onclick='closeModal()'>囊中羞涩，先行离开</button></div>";
  html+="</div>";
  showModal(html,true);
  return true;
}
/* 执行选择 */
function storyChoose(i){
  // ★ 2026-11-27 下午（step116，用户拍板 A）：死后/终局直调不执行抉择（UI 弹窗只在存活时可达）
  if(!P || P.ended || !P.alive) return;
  const k=_storyNode, node=k?STORY_NODES[k]:null;
  if(!node) { closeModal(); return; }
  const o=node.opts[i];
  if(!o){ return; }
  // 纵深防御：资粮不足的选项即使被触发也拒绝执行
  if(o.need>0 && (P.stone||0)<o.need){ toast("灵石不足（需 ×"+o.need+"）", 2400); return; }
  P.flags["_sn_"+k]=1;
  // 记录倾向：node.opts 已含显式 k，但部分分支内部会再次累加（如 c12 与 r4~r7 的重大抉择），
  // 这里只记基础一票，避免双重计分。
  const MANUAL_SCORE=["c12","r4","r5","r6","r7"];
  if(MANUAL_SCORE.indexOf(k)<0){
    if(o.k==="heart") P.heart+=1; else P.gain+=1;
  }
  try{ o.eff(); }catch(e){}
  /* ★ 2026-10-30 上午：res 支持函数形式（与 node.text 同口径），用于按历史分支动态化回忆文案；字符串保持原样。 */
  const oRes=(typeof o.res==="function")?o.res():o.res;
  log("【"+node.title+"】"+oRes, o.k==="heart"?"good":"event");
  log("（道心 "+P.heart+" · 功利 "+P.gain+"）你做出了自己的选择。","title");
  checkLevelUp();
  _storyNode=null;
  closeModal();
  render(); save();
  // 选择后若仍有下一个节点未处理（如连续升级），延迟再弹
  setTimeout(function(){ if(!storyNodeMaybe() && !P.ended) render(); }, 60);
}
/* 倾向标签与结局长文 */
/* —— 道心倾向判定已迁移至 engine.js；此处保留同名薄封装 —— */
function heartLabel(){
  return Engine.heartLabelOf(P.heart, P.gain);
}
/* 状态栏用的倾向条：阴阳鱼（道心为阳·功利为阴，随倾向旋转）+ 数值对比 + 双色条 */
function heartLine(){
  const h=P.heart||0, g=P.gain||0, tot=h+g;
  const HL=heartLabel();
  const hp = tot>0? Math.round(h/tot*100):50;
  const tilt = Math.max(-90, Math.min(90, (h-g)*8));   // 偏善逆时针，偏功利顺时针
  const taiji =
    "<svg class='taiji' viewBox='0 0 60 60' style='transform:rotate("+tilt+"deg)' aria-hidden='true'>"+
      "<circle cx='30' cy='30' r='28.5' fill='#0e1410' stroke='var(--gold)' stroke-width='1.6'/>"+
      "<path d='M30 1.5 A28.5 28.5 0 0 1 30 58.5 A14.25 14.25 0 0 1 30 30 A14.25 14.25 0 0 0 30 1.5 Z' fill='#2f6b3a'/>"+
      "<path d='M30 1.5 A28.5 28.5 0 0 0 30 58.5 A14.25 14.25 0 0 0 30 30 A14.25 14.25 0 0 1 30 1.5 Z' fill='#8a5a2b'/>"+
      "<circle cx='30' cy='15.75' r='4.4' fill='#8a5a2b'/>"+
      "<circle cx='30' cy='44.25' r='4.4' fill='#2f6b3a'/>"+
    "</svg>";
  return "<div class='taiji-row'>"+taiji+
    "<div class='taiji-meta'>"+
      "<div class='tm-line'><span class='vs-h'>善 "+h+"</span><b>"+HL.t+"</b><span class='vs-g'>功利 "+g+"</span></div>"+
      "<div class='tm-sub'>"+HL.desc+"</div>"+
    "</div></div>"+
    "<div class='heart-bar'><div class='h' style='width:"+hp+"%'></div><div class='g' style='width:"+(100-hp)+"%'></div></div>";
}

/* ============================ 结局 ============================ */
/* ============================ 飞升劫（三档评价，2026-10-10） ============================
 * chained 1~3：业雷劫影（1.2x），胜→飞升，败→重伤飞升（_woundedAscend，下一世寿元-10%）
 * chained >3：心魔业障（2.0x），胜→带罪成仙，败→兵解转世（保 REBIRTH 进下一世）
 * 独立函数，endGame 仅在开头拦截一次（_ascendBattleDone 防递归）。 */
function ascendTribulation(chainedN){
  // ★ 2026-11-27 下午（step116，用户拍板 A）：与 UI 同口径——endGame 仅在未终局且存活时才拦截进劫，死后/终局直调不开战
  if(!P || P.ended || !P.alive) return;
  const isHeavy=chainedN>3;
  const title=isHeavy?"万劫雷狱 · 心魔业障":"业雷劫";
  const mult=isHeavy?2.0:1.2;
  log("【飞升劫】你带着 "+chainedN+" 段未了因果叩天门——"+(isHeavy?"天道震怒，劫云厚了十倍，心魔与业力纠缠成一体挡在天门之前！":"天道有感，降下一道比寻常强两成的业雷！"),"event");
  sfx("thunder");   // ★ 2026-11-01 音效：飞升劫 → 雷劫轰鸣（与普通突破区分）
  startCombat(mult, title, function(win){
    P.flags._ascendBattleDone=1;
    if(win){
      log("【渡劫功成】你扛过了飞升劫，天门为你洞开。","good");
      endGame("ascend");
    } else if(!isHeavy){
      // 轻档败：重伤飞升（不死）
      P.flags._woundedAscend=1;
      log("【重伤飞升】业雷重创了你的道体，但你保住了性命。天道留一线，你带着重伤之躯踏入了天门。","event");
      endGame("ascend");
    } else {
      // 重档败：兵解转世（不删档，保 REBIRTH 进下一世）
      soldierRelease();
    }
  }, "boss");   // ★ 2026-11-01 Phase2：飞升劫按首领规格（多回合拉锯）
  if(CB) CB.isTribulation=true;   // ★ 飞升劫标记：故犬本命妖丹（_dogWard）只在此战生效
}
/** 兵解转世：万劫加身战败保底——道体崩碎，神魂遁入轮回，REBIRTH 全保留 */
function soldierRelease(){
  log("你重伤难支，天劫崩碎了你的道体。但道基尚存，神魂借着最后的余韵遁入轮回。","event");
  // ★ 不执行 endGame("death")，直接走转生（保 REBIRTH：轮回次数/名望/chainedCausality 全保留）
  doRebirth();
}
/* 终局回响（2026-11-01 上午）：10 个"只写不读"的种子往坐化长文/终局判词接回响。
 * 这些标记（c9 呈交残卷 _truth / 私藏残卷 _secret、c10 斗场让金 _mercy、r2 稳守 _steadfast /
 * 引劫淬丹 _temper、r3 斩执 _sever、r4 舍瓶 _sacrifice、r5 抽界 _devourRealm、r6 救阿禾 _saveAhe、
 * r7 封印飞升 _sealAscend）此前只写不读；现在终局时按玩家真干过的事一件一件接回来，
 * 没干过的不写、不撒谎。纯文案，不碰数值/战斗/因果逻辑，存档结构不动，SAVE_VERSION 仍 10。
 * ★ 2026-11-03 晚间：第二批 4 个种子——r3 温养残魂 _soul、r4 拒天命 _refuse、r5 救残界 _saveRealm、
 *   大乘故犬之缘 dog_sacrifice（读因果标记存在性，state 不限）。此前它们只在走马灯清算里
 *   露个通用脸，终局正文一个字不提；现在按同一口径接回响。 */
function seedEchoes(kind){
  const f=(P&&P.flags)||{}, e=[];
  const cm=(f.causality)||{};
  const asc=(kind==="ascend");
  if(f._truth) e.push("当年你把那册残卷原封呈给了掌门，换来他一句「莫要只信瓶子」——这句话，你记了一辈子。");
  if(f._secret) e.push(asc
    ? "那册午夜誊抄的残卷，你终究带进了上界——「压得越久，炸开的动静越大」，好在它在你手里，一辈子都没炸。"
    : "那册午夜誊抄的残卷，随你一同入了土——「压得越久，炸开的动静越大」，这颗雷，终究没机会响了。");
  if(f._mercy) e.push("斗场上那个少年，你让他活了下去。后来你再没见过他，只是偶尔会想：他有没有听你的话，离开那个地方。");
  if(f._steadfast) e.push("九霄火劫里你选了稳守，不求快、只求稳——这一世，你走得慢，却走得远。");
  if(f._temper) e.push(asc
    ? "那枚以身引劫淬出的九转金丹，陪你走完了这一整世，此刻正与你一同踏入天门。"
    : "那枚以身引劫淬出的九转金丹，陪你走完了这一整世。");
  if(f._sever) e.push("那一剑斩落的残魂，偶尔仍会在特别安静的夜里，轻轻叩一下你的心门。");
  if(f._sacrifice) e.push(asc
    ? "当年你亲手把玄玉瓶献到门前，欠了它一笔——如今你把它带进了上界，这笔账，总算两清了。"
    : "你欠那只瓶子一笔。它不催你，可你这辈子都没能还清——带着这笔账，走吧。");
  if(f._devourRealm) e.push("每逢入定，你仍会看见那一城仰头望天的凡人，和你抬手时那一瞬的死寂——那是你道上最深的一道裂痕。");
  if(f._saveAhe) e.push("合体那年你破关救了阿禾，跌境百年——这笔买卖，你从没后悔过。");
  /* ★ 2026-11-04 下午：r6 功利分支（守关不动、阿禾身死 _abandonAhe）此前只写不读——
   *   与它对称的心分支 _saveAhe 11-01 即有回响，功利分支却在终局判词里一个字
   *   不提。玩家亲手捡起半枚碎玉、说了“这笔账不算你欠”，这么重的选择，
   *   终局时不能装没发生过。按 10-30 口径按 c2 分支动态化（玉佩只在借石相助
   *   _aheHelp 分支存在，告发分支走茶肆/矿脉口径），老档无 flag 走中性表述。
   *   纯文案，数值/战斗/因果逻辑零改动，存档结构不动，SAVE_VERSION 仍 10。 */
  if(f._abandonAhe){
    const aheTail=f._aheHelp?"那半枚被踩碎的旧玉佩你一直收在袖中，可从此再也没人会在深夜替你的柴房守门了。"
      :(f._aheInform?"茶肆二楼那声「兄弟」，你这辈子再没听见过。":"你说这笔账不算你欠，可这笔账，你记了一辈子。");
    e.push(asc
      ? "合体那年你守住了那一关，绝域之外只剩几摊干涸的血迹——"+aheTail
      : "合体那年你守住了那一关，绝域之外只剩几摊干涸的血迹——"+aheTail+"这一世，你走得比谁都远，也比谁都孤。");
  }
  if(f._sealAscend) e.push(asc
    ? "当年你亲手关了那扇天门，又自己凿出一条路——这一飞升迟了些，却完完全全是你自己的。"
    : "你亲手关了那扇飞升的门，却替一国凡人续了灯火。值不值，你从没问过自己第二遍。");
  /* ★ 2026-11-04 下午：r7 功利分支（弃世渡劫、一界沉沦 _abandonRealm）此前只写不读——
   *   与它对称的心分支 _sealAscend 11-01 即有回响。r7 gain 的 res 里“身后传来
   *   一声极轻微的碎裂——你没有回头”已是伏笔，终局回响把它收回来，与 res 的
   *   “你说不悔……再没主动提起过人间”同口径，不打架。纯文案，SAVE_VERSION 仍 10。 */
  if(f._abandonRealm) e.push(asc
    ? "大乘那年你转身踏进那线天光，身后传来一声极轻微的碎裂——你没回头。你说不悔，可从此再没主动提起过人间。"
    : "大乘那年你弃了那方天地，踏进天门——身后那声极轻微的碎裂，你到最后也没敢回头去看。");
  /* ★ 2026-11-03 晚间：第二批 4 句回响（r3 温养残魂 / r4 拒天命 / r5 救残界 / 大乘故犬之缘）。
   * 前三句读私有标记（新老档当时都写了）；dog_sacrifice 只有因果标记，读存在性即可
   * （走马灯清算只改 state 不删 key，echoed/chained 都算干过；斩尘缘的也算——
   *  斩的是"未了"，不是"没发生过"，回响写的是发生过的事，不撒谎）。 */
  if(f._soul) e.push(asc
    ? "元婴那年，你耗去五分修为，温养了至亲那缕残魂三年——它临散前对你笑了一下。如今你踏入天门，也算没辜负它最后看你的那一眼。"
    : "元婴那年，你耗去五分修为，温养了至亲那缕残魂三年。它临散前对你笑了一下——那一笑你记了一辈子，这笔魂债，也算还清了。");
  if(f._refuse) e.push(asc
    ? "化神那年你在门前说「皆不献」，万古以来无人如此答过——如今你果真自己凿出了一条路，一直凿到了天门前。"
    : "化神那年你在门前说「皆不献」，万古以来无人如此答过。这条路没人指引，可你走得踏实。");
  if(f._saveRealm) e.push(asc
    ? "炼虚那年，你以修为硬顶界壁，接引了一界残民。那一城凡人的叩首你还记得——如今你飞升了，那点人间烟火，还在你的芥子天地里。"
    : "炼虚那年，你以修为硬顶界壁，接引了一界残民。那缕残念最后那句「守得住你的人，你便守住了道」——你走得再远，也没走丢。");
  if(cm["dog_sacrifice"]) e.push(asc
    ? "大乘天劫前夜，它把本命妖丹叼到你面前，自己陷入灵力尽失——它把千年道行给了你。这一飞升，有它一半的功劳。"
    : "大乘天劫前夜，它把本命妖丹叼到你面前，自己陷入灵力尽失——它把千年道行给了你。这份情，你到最后也没能还上。");
  /* ★ 2026-11-09 下午：第三批终局回响（6 组种子回收 + 阿萝/散修历练回响） */
  if(f._expose) e.push("筑基那年你当面揭发墨渊，他被拖下执法堂时那句「你以为掌门就干净么」，像一根刺，在你心里扎了许多年。");
  if(f._counter) e.push(asc
    ? "筑基那个雷雨夜你反夺墨渊之术，衣襟上洗不掉的血迹，终究随你一并踏入了天门。"
    : "筑基那个雷雨夜你反夺墨渊之术，得了他的遗宝，却也从此再没睡过一个安稳的整觉。");
  if(f._filial) e.push("你还记得故居油灯下母亲握着你的手说的那些家常，和村口那句轻得像叶子的「平安就好」——那是你这一世道心的锚。");
  if(f._hero) e.push("青溪村祠堂前你横剑硬架的那一爪，让你剑意里多了一股旁人学不来的「护」字诀。");
  if(f._oath==="guard"){
    if(cm["oath_broken"] && cm["oath_broken"].state==="pending") e.push("你曾于识海深处立誓「守此世之人」，后来却亲手违背了它——那道誓言的裂痕，到最后也没能抹平。");
    else if(cm["oath_broken"] && cm["oath_broken"].state==="echoed") e.push("你曾违背「守此世之人」的道誓，又在心魔劫下直面背叛、洗尽誓言之尘——重拾的道心，比初立时更沉。");
    else e.push("当年你在无光之所答下「我欲守此世之人」——重情者最易折，也最难摧，这句话你用一整世印证了。");
  } else if(f._oath==="dao") e.push("当年你在无光之所答下「我欲只求大道」——无情者近道，亦远道，这条独行路，你走到了头。");
  if(f._gatherBreak) e.push("叩关筑基那夜，云澜绝顶二十余张晨光里的笑脸，在此后最冷的岁月里一直替你兜着一口气。");
  if(f._soloBreak) e.push("叩关筑基那夜你独坐绝顶、不假外人——「我的道本就只由我一个人走」，你说到做到。");
  if(cm["fox_bond"] && cm["fox_bond"].state==="echoed") e.push("青丘那句「大乘可再见」的约定，你没有食言——月下叙旧半宿，前尘两清，山水有相逢。");
  if(cm["mijing_hs_03_c0"] && cm["mijing_hs_03_c0"].state==="echoed") e.push("荒原断碑下那人的临终之托，你替他送到了云梦泽阿萝手中——百廿年的等待，终究有了一个交代。");
  if(cm["spared_rogue"] && cm["spared_rogue"].state==="echoed") e.push("坊市暗巷那个雾夜你放过一命的散修，后来在山道茶棚向你深深一揖——那一念之仁，到底没有落空。");
  /* ★ 2026-11-09 晚间：第四批终局回响（5 处高阶历练善因了因回响） */
  if(cm["mijing_hs_01_c0_shan"] && cm["mijing_hs_01_c0_shan"].state==="echoed") e.push("当年你入梦替那位凡人老者斩去梦魇，后来他儿孙在孤坟新碑前焚香，说他走得极安详。");
  if(cm["mijing_hs_02_c0"] && cm["mijing_hs_02_c0"].state==="echoed") e.push("当年你一言调停香火的那座山村，两座小祠并立、四时风调雨顺，两尊野神曾隔空向你稽首。");
  if(cm["mijing_lx_03_c0"] && cm["mijing_lx_03_c0"].state==="echoed") e.push("虚空乱流里你出手救下的那队炼虚修士，归山后曾飞剑传书，感念你昔年撕开生路之恩。");
  if(cm["wuming_ht_01_c0"] && cm["wuming_ht_01_c0"].state==="echoed") e.push("荒洞道统之争里你助正道镇压群魔，护下许多晚辈性命——后来正道各宗立碑记下了这一战。");
  if(cm["wuming_ht_03_c0_shan"] && cm["wuming_ht_03_c0_shan"].state==="echoed") e.push("天劫前兆那日你赶回云澜主持护山大阵，替满门弟子挡下天威——守山小弟子提起你时，眼里满是敬畏。");
  /* ★ 2026-11-12 下午场：第五批终局回响（10 处高阶历练恶因/亏欠/道缘只种不收）——
   *   前四批只收了善因；高阶抉择里另一半分支（夺香火、负人托、索重宝、杀人夺宝、
   *   夺道统、瓶冢之钥、收割者将至）种下的 qian/sha/dao 标记在 main.js 里没有任何
   *   读取处（grep 全仓 0 引用），玩家亲手做的选择在终局判词里一个字不提。
   *   这 10 处标记没有局内回响（try*Echo）可翻 state，故按 dog_sacrifice 先例只判
   *   存在性（种过即干过；走马灯清算只改 state 不删 key，echoed/chained 都算）。
   *   纯文案追加，不改任何数值/战斗/因果逻辑，不动存档结构，SAVE_VERSION 仍 10。
   *   局内讨债回响（try*Echo 形态）涉新机制，本场不做，留待后续定。 */
  if(cm["mijing_hs_01_c0_dao"]) e.push("当年你在那凡人老者的梦里惊鸿一瞥——九天之上一只执瓶的手，透过梦境看了你一眼。那一眼，你到最后也没能忘掉。");
  if(cm["mijing_hs_02_c1"]) e.push("当年你夺了那座山村的野神香火——两尊野神至今还在祠堂前等一个说法，那笔香火债，你一直记着。");
  if(cm["mijing_hs_03_c1"]) e.push("荒原断碑下那人托你把半部功法送去云梦泽阿萝手中，你取了戒便走了——那句等了一百二十年的托付，你终究没有送到。");
  if(cm["mijing_lx_01_c0"]) e.push("虚空那方残破小世界里，碎成七片的玉瓶与十二字谶——「瓶择主，主养瓶，瓶成时，主陨日」——你背了一辈子，也抗了一辈子。");
  if(cm["mijing_lx_03_c1"]) e.push("虚空乱流里那队被困甲子的修士，你索了重宝才肯撕开生路——他们临走前那句「虚空里有东西在收瓶子」，你到最后也没敢细想。");
  if(cm["killed_rogue"]) e.push("坊市暗巷那个雾夜，你为一枚玉简给了那重伤散修一个痛快——玉简你拿走了，可他临死前那声惨笑，你一直没忘。");
  if(cm["wuming_ht_01_c1_qian"]) e.push("荒洞那场道统之争，你只管夺传承、不管正魔——那一日洞外血流成河，有几条性命，是因你那一念而没的。");
  if(cm["wuming_ht_01_c1_dao"]) e.push("荒洞传承碑座那行被磨平的小字——「瓶碎之日，道统重开」——你早看穿了：他们争的从来不是道统，是开瓶冢的钥匙。");
  if(cm["wuming_ht_03_c0_qian"]) e.push("天劫前兆那日你回山主持大阵，可怀中那只瓶子烫得像块烙铁——它「成熟」了，上界的收割者，已经感应到了你的气息。");
  if(cm["wuming_ht_03_c1"]) e.push("天劫前兆那日你闭死关硬抗，没回山——扛是扛过去了，可怀中那只「成熟」的瓶子，终究还是被上界盯上了。");
  /* ★ 2026-11-16 上午场：第六批终局回响（7 处此前终局无回响的种子）——
   *   前五批已收：剧情主线旗标（第一批）、高阶历练善因（第四批）、高阶历练
   *   恶因/亏欠/道缘（第五批）。本批收三类仍空转的种子：
   *   ① 活节点 c1/c2 的选择（_field/_aheHelp/_aheInform）——此前只在 r6 回忆句
   *   或 r2-r5 阿禾侧写里提过一句，终局判词里一个字不提；
   *   ② 灵犬救助 saved_spirit_dog（c4）——claimBeast 只在洞府里了断迎回，
   *   终局不提它后来怎样；未迎回则终局也不提它下落。口径按第五批“存在性”：
   *   走马灯清算会把 pending 转 chained，故未迎回按 state!=="echoed" 判
   *   （pending/chained 都算未迎回）；已迎回按 echoed 判，并以 beast.id===
   *   "spiritDog" 兜底（与读档迁移回填同口径），且 dog_sacrifice 在位时不重复
   *   ——牺牲那句已是更重的收束；
   *   ③ 家业（洞府仙府/聚灵阵阵眼）——结局正文只在坐化句里提一次“洞府”
   *   还是“静室”，一世经营到仙府、阵眼嵌妖丹这两件事终局全无回响。
   *   全部只读原事件文本/原系统状态写回响，不改任何数值/战斗/因果逻辑，
   *   不动存档结构，SAVE_VERSION 仍 10。 */
  if(f._field) e.push("你还记得刚入云澜那年在灵田里当差的日子——鸡鸣即起、翻土引水，老农教你的辨草识药，师兄分你的那份干粮，还有月末领到的第一份例钱。那时你就觉得，这修仙路上，或许不必事事都靠那只瓶子。");
  if(f._aheHelp) e.push("当年阿禾在后山偷练引气法出了岔子，你咬牙取出攒了半年的灵石，让他先去买符撑过这一关——他那句「这份情我记下了」，你到最后也没忘。");
  if(f._aheInform) e.push("当年你劝阿禾自首，他被罚入后山矿脉三年——你们隔着雾对视的那一眼，和那句「从此少了一个朋友」，你到最后也没忘。只是你一直告诉自己：他至少活着。");
  if(cm["saved_spirit_dog"] && cm["saved_spirit_dog"].state!=="echoed") e.push("崖边那只被你救下的灵犬幼崽，后来再没循着气息找来——雨夜里它蹭你膝盖的体温，你到最后也没忘。");
  if(cm["saved_spirit_dog"] && cm["saved_spirit_dog"].state==="echoed" && !cm["dog_sacrifice"]
    && P.cave && P.cave.beast && P.cave.beast.id==="spiritDog"){
    const _dogTier=(P.cave.beast.level>=3)?"如今已是妖兽，":"";
    e.push(asc
      ? "洞府里那只当年崖边救下的灵犬，循着气息找来、围着你转了三圈的那一日，你一直记得——你飞升了，它"+_dogTier+"还留在洞府里，替你守着聚灵阵。"
      : "洞府里那只当年崖边救下的灵犬，循着气息找来、围着你转了三圈的那一日，你一直记得——它"+_dogTier+"守了你一辈子，到最后也没离开过洞府。");
  }
  if(P.cave && P.cave.level>=5) e.push(asc
    ? "你在云深处的那座仙府，是从一间茅屋起家、一路经营起来的——你飞升了，它还留在人间。"
    : "你在云深处的那座仙府，是从一间茅屋起家、一路经营起来的——它陪你走到了最后。");
  if(P.cave && P.cave.array && P.cave.array.built && !P.cave.array.broken && P.cave.array.core>0) e.push(asc
    ? "聚灵阵的阵眼里还嵌着那枚妖丹，灵光未熄——你把它留在了人间，阵法还在替洞府聚着灵气。"
    : "聚灵阵的阵眼里还嵌着那枚妖丹，灵光未熄——它替你聚了一辈子灵气，到最后也没熄过。");
  return e;
}
function endGame(kind){
  if(P.ended) return;
  // ★ 飞升劫拦截：在 P.ended 置位之前（战斗回调里会再次进 endGame，靠 _ascendBattleDone 放行）
  if(kind==="ascend" && (P.flags._ascendChained||0)>0 && !P.flags._ascendBattleDone){
    ascendTribulation(P.flags._ascendChained);
    return;
  }
  P.ended=true; P.alive = kind!=="death" && kind!=="life";
  // ★ 2026-11-08 晚间：结局一到就藏起离线提示条——#offtip 是 fixed 定位、z-index 81，
  //   盖在结局弹窗（mask z-index 50）之上，死后点它能进结算、给死人发收益。
  { const _tip=$("#offtip"); if(_tip) _tip.classList.remove("show"); }
  // ★ 2026-11-01 音效：飞升→霞举空灵；坐化/陨落→肃穆收尾；出战切回平静 BGM
  bgmMode("calm");
  if(kind==="ascend") sfx("ascend");
  else sfx("passing");
  // —— 轮回结算：名望按本世终结时境界计（非历史最高），飞升远高于坐化 ——
  // 基础名望 = 终结时 realmIdx（炼气 0 … 渡劫 8）；飞升额外 +10；坐化/陨落不额外加成。
  // 2026-11-17 上午场复核（step83）：坐化 0~8 名望（炼气坐化得 0）；飞升只在渡劫期触发，固定 +18。
  // 旧注记"坐化 ≈ 2~6、飞升 ≈ 20~30"与公式不符，已按实测订正；数值本身不动。
  const fameGain = P.realmIdx + (kind==="ascend" ? 10 : 0);
  REBIRTH.fame += fameGain;
  // ★ 2026-10-30 晚间：删掉 REBIRTH.totalYears 的死累加（该字段从未被任何展示读取；
  //   终身岁月改由 doRebirth() 里的 accumulateCareerStats() 按 totalTrainYears 精确并入 lifeTrainYears）。
  if(P.realmIdx > REBIRTH.bestRealm) REBIRTH.bestRealm = P.realmIdx;
  if(kind==="ascend") REBIRTH.ascendedN++;
  if(kind==="life" || kind==="death") REBIRTH.diedN++;
  const newTitles=[];
  REBIRTH_TITLES.forEach(function(t){
    if(REBIRTH.fame>=t.need && REBIRTH.titles.indexOf(t.name)<0){ REBIRTH.titles.push(t.name); newTitles.push(t.name); }
  });
  rebirthSave(REBIRTH);
  let title="", body="";
  // —— 道心倾向：为结局长文追加一层个性化评述（不改结局种类）——
  const HL=heartLabel();
  let heartTail="<br><br><span class='"+HL.c+"'>【"+HL.t+"】</span>"+HL.desc;
  if(kind==="ascend"){
    // ★ 飞升评价三档：按带走的 chained 因果数量分化（_ascendChained；战斗已在函数入口拦截）
    P.ascended=true;
    const chainedN=P.flags._ascendChained||0;
    if(chainedN===0){
      // 【霞举飞升】最高评价：天地相送，道心圆满
      title="霞举飞升";
      // ★ 2026-10-30 下午：纯功利道心（gain-heart>=4）时正文"众生相送/无愧于人"与尾巴"你走得干脆，连头也未回"前后打架——按倾向分岔。
      const _selfish=(P.gain-P.heart)>=4;
      body="天门洞开，霞光万道。"
           +(_selfish
             ?"你回望人间——这一路，你舍掉的比得到的更多，但欠人的，一笔都已还清。你踏着霞光而上，身后空无一人，身前是大道坦途。这一世，你无愧于自己的道。"
             :"你回望人间——种下的每一道善缘，都在此刻开花。你踏着霞光而上，身后是众生相送，身前是大道坦途。这一世，你无愧于心，无愧于人。")
           +"<br><br>历经 "+P.year+" 载，你从一介凡人，成就了真正的<b>仙人</b>。";
    } else if(chainedN<=3){
      // 【携缘飞升】评价微降：已过业雷劫（见 ascendTribulation）
      title="携缘飞升";
      body="你带着 "+chainedN+" 段未了因果叩天门，天道有感，降下一道业雷。"
           +(P.flags._woundedAscend?"你拼尽全力扛过，虽身受重伤，道心却更加澄澈。":"你硬扛过这道业雷，带着一身雷痕登上仙界。")
           +"羁绊未断，但你保全了自我。<br><br>历经 "+P.year+" 载，你从一介凡人，成就了真正的<b>仙人</b>。";
    } else {
      // 【万劫加身】评价降一大档：已过心魔业障劫（见 ascendTribulation）
      title="万劫加身 · 带罪成仙";
      body="万劫雷狱之中，你斩碎了心魔与业力的混合体，带着满身雷痕与未了的因果，强行登上了仙界。"
           +"仙界众人看你的眼神里，多了三分敬畏——敢带罪飞升的，万年无一。"
           +"<br><br>历经 "+P.year+" 载，你从一介凡人，成就了真正的<b>仙人</b>。";
    }
    // ★ 2026-11-01 上午：终局回响——10 个只写不读的种子按玩家真干过的事接回响（见 seedEchoes）。
    const _seA=seedEchoes("ascend");
    if(_seA.length) body+="<br><br>临行回望，你想起这一世的几桩旧事："+_seA.join("");
    // —— 道心倾向个性化尾巴（保留原有逻辑）——
    // ★ 2026-10-30 下午：终局判词只写玩家真干过的事——“护过青溪村”只在 c8 拔剑护村（_hero）成立，绕道分支下你没护过村，按 flag 分岔，不撒谎。
    if((P.heart-P.gain)>=4){
      if(P.flags&&P.flags._hero) body+="<br><br>离去之际，你特意绕行山门上空，往青溪村、往云澜宗柴房各望了一眼。那些曾被你护过的人，此刻正仰头望着那道虹光，不知那便是你。";
      else body+="<br><br>离去之际，你特意绕行山门上空，往云澜宗柴房望了一眼。山下万家灯火次第亮起，像散落在人间的星子——这一眼，便是告别。";
    }
    else if((P.heart-P.gain)<=-4) body+="<br><br>你走得干脆，连头也未回。身后万家灯火、师门旧人，不过是修途上一段早已翻过的山。";
  }
  else if(kind==="life"){
    title="坐化";
    if(P.realmIdx===0){
      // ★ 炼气期坐化专属长文「身死道未消」（2026-10-10）：把死亡包装成下一世的伏笔
      const rbBonus=Math.round(Math.min(1.2,(REBIRTH.rebirths+1)*0.12)*100);
      const rbBottle=Math.min(5,2+REBIRTH.rebirths);
      const rbStone=60+(REBIRTH.rebirths+1)*120;
      // ★ 2026-10-30 下午：坐化判词的"这一世学会了"只列玩家真干过的事——灵田（c1 _field）/炼丹（totalAlchemy）/服培元丹（_didEat）/叩关（totalBreakthrough）四项按 flag 拼；无 flag（或老档）时省略，不撒谎。
      const _st0=P.stats||{};
      const _didField0=!!(P.flags&&P.flags._field), _didAlch0=(_st0.totalAlchemy||0)>0,
            _didPill0=!!(P.flags&&P.flags._didEat), _didBreak0=(_st0.totalBreakthrough||0)>0;
      const _lessons="这一世，你学会了吐纳"+(_didField0?"，学会了在灵田里辨认药苗":"")+(_didAlch0?"，学会了守着丹炉一夜不合眼":"")+"。你知道了寿元便是修士的命"+(_didPill0?"，知道了培元丹要赶在油尽之前服下":"")+(_didBreak0?"，知道了叩关之前先看寿元余量":"")+"——这些道理，是拿一整世换来的。";
      /* ★ 2026-11-01 上午：终局回响——炼气期坐化时 c9/c10 的种子（呈交/私藏残卷、斗场让金）接回响。 */
      const _seL0=seedEchoes("life");
      body="油灯枯了。<br><br>你盘坐在柴房一角，数着最后一丝寿元从指缝间溜走。炼气"+P.stage+"层——终究没能叩开那扇通往筑基的门。怀里的玄玉瓶轻轻颤动，瓶壁上凝出一滴清露，与你初得它那夜，一模一样。<br><br>你忽然笑了。<br><br>"+_lessons+"<br><br>瓶中清露倏然亮起，化作一点金芒，没入你的眉心。<br><br><b class='gold'>【轮回印记】已凝聚。今世感悟，尽数封存。</b><br><br>“原来如此。”你在心底轻道，“这一世走过的弯路，下一世都不必再走了。”<br><br>玄玉瓶的瓶身，似乎比初见时沉了几分。那是前世的重量，也是来世的底气。"
        +(_seL0.length?"<br><br>油灯将熄之际，你还记得："+_seL0.join(""):"")
        +"<br><br><b>下一世，你将带着这一世的全部感悟重来：修炼 +"+rbBonus+"%，玄玉瓶 "+rbBottle+" 重，行囊 "+rbStone+" 灵石。</b><br><br>握瓶的少年，轮回路远——下一世，换你来赢。";
    } else {
      // ★ 2026-10-30 下午：洞府未开辟（P.cave=null）时写"洞府之中"是撒谎——按是否开辟分岔。
      /* ★ 2026-11-01 上午：终局回响——10 个种子按玩家真干过的事接回响（见 seedEchoes）。 */
      const _seL1=seedEchoes("life");
      body="寿元耗尽，你盘坐于"+(P.cave?"洞府":"静室")+"之中，含笑而逝。一生兢兢业业，终未逃过天地之限。"
        +(_seL1.length?"<br><br>这一世，你还记得："+_seL1.join(""):"")
        +"来世，愿你仍是那握瓶的少年。";
    }
  }
  else {
    title="陨落";
    if(P.realmIdx===0){
      // ★ 炼气期陨落专属长文「薪火不灭」（2026-10-10）
      const rbBonus=Math.round(Math.min(1.2,(REBIRTH.rebirths+1)*0.12)*100);
      const rbBottle=Math.min(5,2+REBIRTH.rebirths);
      const rbStone=60+(REBIRTH.rebirths+1)*120;
      // ★ 2026-10-30 下午：三处判词按事实分岔——①陨落地点不定（历练途中/斗法/叩关反噬/劫道），"柴房的土墙"写死是撒谎，改中性；②"离筑基只差那么一点"只在炼气十一层以上成立；③"这一世的丹火"只在炼过丹（totalAlchemy>0）时成立。
      const _st1=P.stats||{}, _didAlch1=(_st1.totalAlchemy||0)>0;
      /* ★ 2026-11-01 上午：终局回响——炼气期陨落时 c9/c10 的种子（呈交/私藏残卷、斗场让金）接回响。 */
      const _seD0=seedEchoes("death");
      body="血，滴落在地，洇开一小片暗红。<br><br>你倒下了，怀里的玄玉瓶滚落一旁，瓶口朝上，像一只不肯闭上的眼睛。炼气"+P.stage+"层——"+(P.stage>=11?"离筑基，只差那么一点。":"筑基的门，还远得很。")+"<br><br>不甘吗？当然不甘。<br><br>但就在意识散去的前一瞬，你看见瓶中最后一点清露亮了起来，化作金芒，没入眉心。这一世的吐纳"+(_didAlch1?"、这一世的丹火":"")+"、这一世在寿元线上挣扎的每一日——都没有白费，全被这只瓶子记下了。<br><br><b class='gold'>【轮回印记】已凝聚。</b><br><br>修仙界从不缺枯骨，但你的枯骨不一样——你的骨头里，藏着下一世的路。"
        +(_seD0.length?"<br><br>血色漫上来之前，你想起："+_seD0.join(""):"")
        +"<br><br><b>下一世：修炼 +"+rbBonus+"%，瓶重 "+rbBottle+"，灵石 "+rbStone+"。这一世没走完的路，下一世接着走。</b>";
    } else {
      // ★ 2026-10-30 下午："纵是废灵根"只在 fei 灵根成立——按 P.root 分岔判词，未知灵根回落原版。
      const _rootSay={tian:"然世人皆传：天纵之资，亦有折戟之日——只因你没能撑到那一天。",
        variant:"然世人皆传：天地异数，亦难逃天命——只因你没能撑到那一天。",
        zhen:"然世人皆传：双灵根之资，亦有中道崩殂之时——只因你没能撑到那一天。",
        wei:"然世人皆传：资质平庸之辈，亦有逆天之时——只因你没能撑到那一天。",
        fei:"然世人皆传：纵是废灵根，亦有逆天之时——只因你没能撑到那一天。"}[P.root]
        ||"然世人皆传：纵是废灵根，亦有逆天之时——只因你没能撑到那一天。";
      /* ★ 2026-11-01 上午：终局回响——10 个种子按玩家真干过的事接回响（见 seedEchoes）。 */
      const _seD1=seedEchoes("death");
      body="血洒修途，你倒在了通往大道的半途。修仙界从不缺枯骨，而你，成了其中又一具。<br><br>"+_rootSay
        +(_seD1.length?"<br><br>血色漫上来之前，你想起："+_seD1.join(""):"");
    }
  }
  body += heartTail;
  // —— 轮回面板 ——
  let rebirthHtml=
    "<div class='rebirth-box'>"+
      "<h3 class='center'>轮回印记</h3>"+
      "<p class='center tag'>今世凝聚名望 <b class='gold'>+"+fameGain+"</b>（累计 "+REBIRTH.fame+"）</p>"+
      "<div class='rebirth-grid'>"+
        "<div><span>轮回次数</span><b>"+REBIRTH.rebirths+"</b></div>"+
        "<div><span>轮回称号</span><b>"+rebirthTitleName()+"</b></div>"+
        "<div><span>下世修炼加成</span><b class='gold'>+"+Math.round(Math.min(1.2,(REBIRTH.rebirths+1)*0.12)*100)+"%</b></div>"+
        "<div><span>下世起始瓶重</span><b>"+Math.min(5,2+REBIRTH.rebirths)+"</b></div>"+
        "<div><span>下世初始灵石</span><b>"+ (60+(REBIRTH.rebirths+1)*120) +"</b></div>"+
        "<div><span>累计飞升</span><b>"+REBIRTH.ascendedN+" 次</b></div>"+
      "</div>"+
      (newTitles.length? "<p class='center gold'>✦ 解锁新称号："+newTitles.join("、")+"</p>" : "")+
      "<p class='center' style='font-size:13px;color:var(--dim)'>转生将保留以上遗产，重开一世。灵根可重新选择。</p>"+
      "<div class='row center' style='justify-content:center'>"+
        "<button class='btn primary' onclick='doRebirth()'>转生（保留遗产）</button>"+
        "<button class='btn' onclick='restart()'>彻底重来</button>"+
      "</div>"+
    "</div>";
  let html="<h2 class='end-title'>"+title+"</h2><p class='center'>"+body+"</p>"+
    "<p class='center tag'>终年 "+P.age+" 岁 ｜ 止步于 "+realmName()+"</p>"+
    rebirthHtml;
  $("#mask").classList.add("somber");   // ★ 结局长文：背景变暗，给玩家一个停下来感受情绪的窗口
  showModal(html,true);
  render();
}
/** 道途履历·终身账本（2026-10-30 晚间）：转生时把今世计数并入 REBIRTH.life*，生涯回顾按终身累计展示。
 *  纯统计，不碰任何数值/战斗/因果逻辑；doRebirth 唯一入口（含兵解转世直达）。
 *  口径说明：plantMark 幂等（totalCausality 只计本世新种的因），carried 恢复不走 plantMark，
 *  故 lifePlanted=Σ各世新种之因，无重复计数；lifeEchoed=Σ各世了掉之因。 */
function accumulateCareerStats(){
  if(!P) return;
  try{
    const st=P.stats||{};
    const add=function(k,v){ REBIRTH[k]=(typeof REBIRTH[k]==="number"?REBIRTH[k]:0)+(typeof v==="number"&&v>0?Math.floor(v):0); };
    add("lifeTrainYears", st.totalTrainYears);
    add("lifeCombat", st.totalCombat);
    add("lifeAlchemy", st.totalAlchemy);
    add("lifeHerbs", st.totalHerbs);
    add("lifeBreakthrough", st.totalBreakthrough);
    add("lifePlanted", st.totalCausality);
    const cm=(P.flags&&P.flags.causality)||{};
    let echoed=0;
    Object.keys(cm).forEach(function(k){ if(cm[k]&&cm[k].state==="echoed") echoed++; });
    add("lifeEchoed", echoed);
    rebirthSave(REBIRTH);
  }catch(e){}
}
/* 执行转生：轮回次数 +1，清空今世存档，保留遗产 */
function doRebirth(){
  accumulateCareerStats(); // ★ 道途履历·终身账本：转生前把今世计数并入 REBIRTH.life*（兵解转世直达此口，同样并入）
  snapshotCausality();   // ★ 跨世因果：删档前快照 pending 标记（≤5，dao>shan>qian>sha）
  // ★ 兜底：本世所有 chained 标记同步进 REBIRTH.chainedCausality（防绕过清算直接转生）
  syncChainedToRebirth();
  REBIRTH.exploreOnce=(P.flags&&P.flags._exploreOnce)?P.flags._exploreOnce.slice():[];   // ★ 高阶一次性跨世接力
  if(P.flags&&P.flags._woundedAscend){ REBIRTH._woundedAscend=1; }   // ★ 重伤飞升标记跨世传递
  REBIRTH.rebirths += 1;
  rebirthSave(REBIRTH);
  try{ localStorage.removeItem("xiuxian_save"); }catch(e){}
  P=null; IDLE=idleNewState();
  startScreen("转生第 "+REBIRTH.rebirths+" 世 —— 请择根骨再入修途");
}

/* ============================ 渲染 ============================ */
/* 页面分区（Tab）定义：底部任务栏由此生成，一屏一页，避免长页面上下滑动。
 * 结构（v2，按玩家反馈精简为 4 Tab）：
 *   主页   → 角色信息（合并版）+ 当前状态 + 阴阳鱼道心 + 高频「吐纳」
 *   修行   → 闭关/突破/挂机/玄玉瓶/门派任务/外出历练（打坐归此页）
 *   坊市   → 坊市交易 + 丹房炼丹（高频买卖独立成页）
 *   角色   → 行囊/状态/轮回 + 福利/广告 + 条款/看板/重开
 * 手札不占 Tab：右下角悬浮按钮 ✎ 呼出侧滑抽屉（toggleLog）。
 * 新增功能只需把按钮塞进对应分组，无需改动 Tab 结构。 */

let ACTIVE_TAB = "home";
const TAB_KEY = "xiuxian_tab";

/* 飘字反馈：短暂上浮渐隐，不打断操作（text 游戏的"数值有了体感"） */
function floatText(txt, cls, dur){
  try{
    const d=document.createElement("div");
    d.className="float-txt"+(cls?" "+cls:"");
    d.textContent=txt;
    d.style.left=(44+Math.random()*12)+"%";   // 轻微随机横向偏移，连续飘字不重叠
    if(dur) d.style.animationDuration=(dur/1000)+"s";   // 可自定义停留时长（默认 1.5s 动画）
    document.body.appendChild(d);
    setTimeout(function(){ d.remove(); }, dur||1600);
  }catch(e){}
}
/** 屏幕中央大字（突破/重要事件，2.2s 上浮渐隐） */
function bigCenterText(txt){
  try{
    const d=document.createElement("div");
    d.className="big-center-txt";
    d.textContent=txt;
    document.body.appendChild(d);
    setTimeout(function(){ d.remove(); }, 2300);
  }catch(e){}
}

/* 手札抽屉开关 */
let isReadingJournal=false;   // 手札阅读状态：true=正在阅读（自动挂机暂停结算），关闭后自动恢复
function toggleLog(open){
  const shouldOpen=!!open;
  if(!shouldOpen) isReadingJournal=false;   // ★ 先恢复状态：即使后续 DOM 操作异常也绝不卡死
  try{
    const d=$("#logDrawer");
    if(!d){ isReadingJournal=false; return; }
    d.classList.toggle("show", shouldOpen);
    d.setAttribute("aria-hidden", shouldOpen?"false":"true");
    if(shouldOpen) d.removeAttribute("inert"); else d.setAttribute("inert","");
    isReadingJournal=shouldOpen;    // 打开→暂停挂机结算；所有关闭路径（×按钮等）均经此函数→恢复结算
    if(shouldOpen){
      const fab=$("#logFab");
      if(fab) fab.classList.remove("has-unread");   // 点开手札即清除未读红点
      const lg=$("#log"); if(lg){ try{ lg.scrollTop=lg.scrollHeight; }catch(e){} }
    }
  }catch(e){
    isReadingJournal=false;
    // ★ 二次兜底：尽力移除遮罩；任何单点异常都不能把玩家困在手札里
    try{ const d=$("#logDrawer"); if(d){ d.classList.remove("show"); d.setAttribute("aria-hidden","true"); d.setAttribute("inert",""); } }catch(e2){}
  }
}
/** 手札背景遮罩点击关闭（点面板外部） */
function logDrawerBackdrop(e){
  if(e && e.target && e.target.id==="logDrawer") toggleLog(false);
}
/** Esc 关闭手札（桌面端） */
try{
  document.addEventListener("keydown", function(e){
    if(e.key==="Escape" && isReadingJournal) toggleLog(false);
  });
}catch(e){}

/* 切换底部 Tab：切页 + 回顶 + 记忆上次所在页 */
function switchTab(id, noSave){
  // ★ 强制引导钩子：点对目标页签则推进
  const _inGuide=guideActive();
  const _expectTab=_inGuide?GUIDE_STEPS[_guideIdx].tab:null;
  if(!TABS.some(t=>t.id===id)) id="home";
  // ★ 防御：洞府 Tab 隐藏时不可切入（ACTIVE_TAB 状态不混乱）
  if(id==="cave" && !caveTabVisible()) id="home";
  // ★ 洞府红点：首次访问可提前熄灭（否则会在解锁 8 秒后自动消失）
  if(id==="cave" && P && !P.flags._caveVisited){
    P.flags._caveVisited=1; P.flags._caveDotUntil=0;
    if(__caveDotTimer){ clearTimeout(__caveDotTimer); __caveDotTimer=null; }
    save();
  }
  ACTIVE_TAB = id;
  sfx("uiClick");   // ★ 2026-11-01 音效：页签切换
  qsa(".page").forEach(function(p){
    p.style.display = (p.dataset.tab===id) ? "block" : "none";
  });
  qsa("#tabbar button").forEach(function(b){
    const on = b.dataset.tab===id;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", on?"true":"false");
  });
  // 切页后回到顶部，符合"分页"直觉
  try{ window.scrollTo(0,0); }catch(e){}
  if(!noSave){ try{ localStorage.setItem(TAB_KEY, id); }catch(e){} }
  // 有些页面内容与当前状态强相关，切进来时刷新一次（alchemy 为 2026-10-09 新增的丹房独立页；cave 为 2026-10-10 新增的洞府页）
  if(id==="home"||id==="train"||id==="alchemy"||id==="market"||id==="char"||id==="cave"){ if(P && !P.ended) render(); }
  // ★ 强制引导：点对目标页签 → 推进（步骤的 sel 是页签本身时）
  if(_inGuide && _expectTab===id && GUIDE_STEPS[_guideIdx].sel.indexOf("data-tab")>=0){
    guideAdvance();
  }
}

/* 渲染底部 Tab 栏；红点表示「有可领/可做的事」 */
function buildTabs(){
  const hot = {
    char: !!(P && (P.lastSign!==todayStr() || newHerbs())),  // 可签到 或 行囊有新灵草
    home: !!(P && (canBreak() || tutorialHotTab()==="home")), // 境界圆满可叩关 或 道途四课引导
    alchemy: !!(P && tutorialHotTab()==="alchemy"),           // ★ 道途四课·服药课：去丹房
    cave: caveUnlockDotHot() || caveGuestDotHot() // ★ 洞府解锁红点 + 访客等候红点（2026-10-25 晚间：客人在洞府外等候时 Tab 也亮）
  };
  const bar=$("#tabbar"); if(!bar) return;
  // ★ 洞府 Tab 动态显隐：炼气期未达标时隐藏（caveTabVisible 纯 UI 层判定）
  bar.innerHTML = TABS.filter(function(t){ return t.id!=="cave" || caveTabVisible(); }).map(function(t){
    return "<button type='button' data-tab='"+t.id+"' role='tab' onclick=\"switchTab('"+t.id+"')\">"+
      (hot[t.id]?"<span class='tdot'></span>":"")+
      "<span class='ti "+(t.cls||"")+"'><img src='"+t.icon+"' alt='"+t.label+"' draggable='false'></span><span class='tlabel'>"+t.label+"</span></button>";
  }).join("");
}

/* 防御式 DOM 取值：便于在无 DOM 的测试/小游戏环境复用渲染逻辑 */
function setHTML(sel, html){ const el=$("#"+sel); if(el) el.innerHTML=html; }
function qsa(sel){
  try{
    if(typeof document!=="undefined" && document && typeof document.querySelectorAll==="function"){
      return Array.prototype.slice.call(document.querySelectorAll(sel));
    }
  }catch(e){}
  return [];
}
function setText(sel, txt){ const el=$("#"+sel); if(el) el.textContent=txt; }

function render(){
  if(!P) return;   // 防御：无存档时（开局界面）不应渲染主界面
  devFabRefresh();   // ★ DEV 悬浮按钮可见性
  const r=ROOTS[P.root];

  /* ---------- 顶部状态条（常驻，替代原 KPI 大卡） ---------- */
  { // 道号旁的灵根档次彩色标签（图标+同色描边+微弱同色底衬，深色背景下清晰可辨，随灵根实时刷新）
    const tier=ROOT_TIER_MAP[rootTierKey()];
    setHTML("tbName", P.name+(tier? " <span class='pill' style='color:"+tier.color+";border-color:"+tier.color+";background:"+(tier.color+"14")+";padding:0 8px;vertical-align:middle'>"+(tier.icon||"")+" "+tier.name+"</span>":""));
  }
  setText("tbIdx", realmName());
  { // 寿元告急（< 上限 30%）时数值转红，与主页「寿元仅剩 XX 年」横幅警告呼应
    const lowLife = P.life < P.lifeMax*0.3;
    setHTML("tbRes", "<span>灵石 <em>"+Engine.formatNumber(P.stone)+"</em></span>" +
                     "<span>寿元 <em"+(lowLife?" style='color:var(--red)'":"")+">"+P.life+"</em>/"+P.lifeMax+"</span>");
  }
  setHTML("tbBar", "<div class='bar'><i style='width:"+
    Math.max(0,Math.min(100,(isPeak()?1:P.exp/expNeed())*100)).toFixed(1)+"%'></i></div>");

  /* ---------- 主页：道途纪要（合并原"道途纪要+修为概要"，信息去重） ---------- */
  setHTML("homeBrief",
    "<h3>道途纪要</h3>"+
    "<div class='kv'>"+
      line("道号", P.name)+
      line("当前境界", realmName()+(isPeak()?"（圆满）":""))+
      line("灵根资质", "<b style='color:"+((ROOT_TIER_MAP[rootTierKey()]||{}).color||"inherit")+"'>"+r.name.split("（")[0]+"</b>")+
      line("修为", Engine.formatNumber(P.exp)+" / "+Engine.formatNumber(expNeed()))+
      line("灵石", Engine.formatNumber(P.stone))+
      line("寿元", P.life+" / "+P.lifeMax+"（"+P.age+" 岁）")+
      line("门派", P.sect+" · 贡献 "+P.contrib)+
      (REBIRTH.rebirths>0? line("轮回", "第"+REBIRTH.rebirths+"世 · "+rebirthTitleName()) : "")+
      (P.blessing>0? line("富哥体验", "×2 修为 · 余"+P.blessing+"年") : "")+
    "</div>"+ heartLine());

  /* ---------- 主页：当前状态横幅（优先级：重伤 > 可叩关 > 渐满 > 寿元 > 挂机 > 签到） ---------- */
  {
    const rows=[];
    const pushRow=(txt,cls)=>rows.push("<div class='state-row "+cls+"'><span>"+txt+"</span></div>");
    if(breakDamaged()) pushRow("⚠ 道基受损 · 修炼减半，剩余 "+P.flags._breakDamage+" 年","warn");
    if(mindDrained()) pushRow("💭 心境枯竭 · 修炼事倍功半，余 "+P.flags._mindDrain+" 载","warn");
    if(reborn()) pushRow("✨ 破境新生 · 修炼事半功倍，余 "+P.flags._reborn+" 载","good");
    if(P.injured>0) pushRow("⚠ 身负重伤 · 修炼效力减半（余 "+P.injured+" 载）","warn");
    if(canBreak()) pushRow("⚡ 境界圆满 · 备好灵石与突破丹，即可叩关！","hot");
    else if(isPeak() && !breakDamaged()) pushRow("◇ 境界圆满 · 静待资粮齐备","info");
    else if(P.exp>=expNeed()*0.85) pushRow("◇ 修为渐满 · 距圆满一步之遥","info");
    if(P.life<P.lifeMax*0.3) pushRow("⌛ 寿元仅剩 "+P.life+" 年，需尽快突破或寻续命之法！","warn");
    if(IDLE.unlocked && IDLE.enabled) pushRow("🌀 挂机中 · 玄玉瓶代你吐纳（离线亦累积）","info");
    else if(P.lastSign!==todayStr()) pushRow("✦ 今日尚未签到 · 「福利中心」可领仙缘","info");
    if(!rows.length) pushRow("❖ 诸事顺遂 · 静心修行，大道可期","good");
    setHTML("homeState", rows.join(""));
  }

  /* ★ 角色页精简（2026-10-10）：行囊一览已删除，行囊改为独立弹窗（bagMenu） */

  /* ---------- 仙谕（挪到「修行」页） ---------- */
  let hint="";
  if(!P.flags.s1) hint="你尚是云澜宗外门弟子，先<b>吐纳修炼</b>积攒修为，月夜别忘了<b>照料玄玉瓶</b>催熟灵草。";
  else if(P.realmIdx===0 && !isPeak()) hint="勤修不辍。灵草攒够便去<b>丹房</b>炼聚气丹，服之可速进境。";
  else if(canBreak()) hint="境界已圆满！备好灵石与对应的<b>突破丹</b>，于「突破」中叩关。";
  else if(P.realmIdx<3) hint="可接<b>门派任务</b>赚灵石，或<b>外出历练</b>寻机缘；灵草年份够高方能炼高阶丹。";
  else hint="你已非吴下阿蒙。历练、夺宝、渡劫，皆在你手。大道可期。";
  if(P.injured>0) hint="⚠ 你身负重伤，修炼效力减半（余 "+P.injured+" 载）。";
  if(breakDamaged()) hint="⚠ 你道基受损未愈，修炼效力减半（剩余 "+P.flags._breakDamage+" 年），此间无法叩关；服<b>化瘀丹</b>或<b>培元丹</b>可即刻痊愈。";
  if(reborn()&&mindDrained()) hint="✨💭 新生之澈难掩枯竭之困，修炼效力约为常态七成五（新生余 "+P.flags._reborn+" 载，枯竭余 "+P.flags._mindDrain+" 载）——熬过这段便好。";
  else if(reborn()) hint="✨ 你正值破境新生，五年之内修炼事半功倍——乘胜追击罢！";
  else if(mindDrained()) hint="💭 你心境枯竭，修炼事倍功半（余 "+P.flags._mindDrain+" 载）。此乃闭死关的代价，丹药难解，唯岁月可平——静心调养罢。";
  setHTML("hintBody", hint);
  // 自动挂机提示：未解锁显示双条件门槛与进度；挂机中显示当前速率
  if(!idleIsUnlocked()){
    const ip=idleProgress();
    const hb=$("#hintBody");
    if(hb) hb.innerHTML +=
      "<div style='margin-top:10px;padding:8px 10px;border:1px dashed var(--gold);border-radius:8px'>"+
      "🌀 <b>自动挂机</b>尚未解锁：达 <b class='realm-val'>炼气期 "+IDLE_STAGE_GATE+" 层</b> 或完成一次门派任务"+
      "<div style='margin:6px 0;font-family:monospace;color:var(--gold)'>"+idleBar(ip.percent)+" "+ip.percent+"%</div>"+
      "<span style='font-size:13px;color:var(--dim)'>当前 "+ip.current+" · "+ip.remain+"</span></div>";
  } else if(IDLE.enabled){
    const hb=$("#hintBody");
    if(hb) hb.innerHTML +=
      "<div style='margin-top:10px;padding:8px 10px;border:1px dashed var(--gold);border-radius:8px'>"+
      "🌀 <b>自动挂机</b>进行中：玄玉瓶代你吐纳，每秒 +"+idleRate().exp.toFixed(1)+" 修为"+
      "<span style='font-size:13px;color:var(--dim)'>（离线亦会累积，归来可在挂机面板收取）</span></div>";
  }

  /* ★ 轮回印记压缩成一行（2026-10-10） */
  setHTML("charMemoir",
    "<div class='stat-line'><span>☯ 轮回印记</span><span>"+
    (REBIRTH.rebirths>0 ? "第 "+REBIRTH.rebirths+" 世 · 「"+rebirthTitleName()+"」 · 名望 "+REBIRTH.fame : "尚未转生")+
    "</span></div>");

  /* ---------- 分组按钮（4 Tab：主页吐纳 / 修行成长 / 坊市交易 / 角色随身） ---------- */
  const idleOp = idleIsUnlocked()
    ? {t:"自动挂机",k:"玄玉瓶代你吐纳 · 离线可收",f:"idleMenu()"}
    : {t:"自动挂机（未解锁）",k:"炼气 9 层或完成门派任务",f:"idleMenu()"};

  // 主页：一键吐纳（飘字反馈的主入口）+ 前往修行页引导
  const opsTrain = [
    {t:"吐纳修炼",k:"静修一年，增修为",f:"quickTrain()", id:"guideTunaBtn", hot:tutorialStep()===0, breathe:tutorialStep()===0},
    {t:"更多法门",k:"深修·历练·任务 · 见「修行」页",f:"switchTab('train')"}
  ];
  // 修行：闭关 / 突破 / 挂机 / 玉瓶 / 任务 / 历练
  const bottleCd=bottleCdLeft();
  const opsGrow = [
    {t:"闭关苦修",k:"选年数深修",f:"trainMenu()"},
    {t:"突破境界",k: canBreak()?"可叩关！":"尚未圆满",f:"breakMenu()", hot:canBreak()||tutorialStep()===3, breathe:tutorialStep()===3},
    idleOp,
    {t:"照料玄玉瓶",
     k: bottleCd>0? "月华蕴养中 · 还需"+bottleCd+"载" : "月夜将至 · 可催熟",
     f:"useBottle()", id:"guideBottleBtn", hot:bottleCd<=0||tutorialStep()===1, breathe:bottleCd<=0||tutorialStep()===1},
    {t:"门派任务",k:"赚灵石与贡献",f:"sectTasks()"},
    {t:"外出历练",k:"探秘·战斗·奇遇",f:"exploreMenu()"}
  ];
  // 坊市：高频交互，独立成页（「丹房炼丹」已迁至底部「丹房」Tab，此处删去）
  const opsMarket = [
    {t:"坊市交易",k:"购灵草·续命丹",f:"marketMenu()"}
  ];
  // 角色：状态 / 行囊 / 轮回 / 设置 / 重开（商业数据入口仅在 DEV 控制台）
  const opsChar = [
    {t:"人物状态",k:"详览属性",f:"statusMenu()"},
    {t:"行囊",k:"灵草·法器",f:"bagMenu()", id:"guideBagBtn", hot:newHerbs()},
    {t:"道途履历",k:"修仙生涯·数据",f:"careerMenu()"},
    {t:"轮回殿堂",k:"称号·转生进度",f:"rebirthMenu()"},
    {t:"更多",k:"协议·设置",f:"moreMenu()"},
    {t:"重开一世",k:"清除全部数据 · 回到测灵根",f:"restart()", danger:true}
  ];
  // 角色·机缘福缘：签到 / 广告（★ HIDE_AD_UI 时隐藏广告按钮）
  const opsMore = [
    {t:"福利中心",k:"签到·免费礼包",f:"welfareMenu()", hot:(P.lastSign!==todayStr())},
  ].concat(HIDE_AD_UI?[]:[{t:"观广告·换机缘",k:"看广告得助益",f:"adMenu()"}]);
  // ★ 角色页精简：用户协议/隐私政策已收进 moreMenu() 更多弹窗；数据看板已移至 DEV 控制台
  const mk = list => list.map(o=>"<button class='op"+(o.hot?" hot":"")+(o.danger?" danger":"")+(o.breathe?" breathe":"")+"' "+(o.id?"id='"+o.id+"' ":"")+"onclick='"+o.f+"' "+(o.disabled?"disabled":"")+">"+o.t+"<span class='k'>"+o.k+"</span></button>").join("");
  setHTML("opsTrain",  mk(opsTrain));
  setHTML("opsGrow",   mk(opsGrow));
  setHTML("opsMarket", mk(opsMarket));
  setHTML("opsChar",   mk(opsChar));   // ★ DEV 控制台已移至左下角悬浮按钮（2026-10-10）
  setHTML("opsMore",   mk(opsMore));
  /* opsMisc 已废弃 */

  /* ---------- 丹房：独立页内容（Tab id "alchemy"）----------
     弹窗改页面后，丹房内容由这里在每次 render 时刷新；炼丹数值逻辑未动。 */
  if(ACTIVE_TAB==="alchemy") alchemyMenu();
  if(ACTIVE_TAB==="cave") caveMenu();

  /* ---------- 道途四课进度（须在红点计算前） ---------- */
  tutorialCheck();
  /* ---------- 洞府解锁检测（须在 buildTabs 前；纯 UI 层） ---------- */
  checkCaveUnlock();
  /* ★ 洞府访客到访判定（2026-10-25 晚间）：从 caveMenu 移到每次 render——
   * 旧口径只在打开洞府页时掷访客，玩家不点洞府、客人就永远不来，Tab 红点也无从亮起；
   * 改后按游戏年份准时到访（手札记一条"来到了洞府外"，Tab 红点随之亮起），
   * 间隔仍从招待那一刻起算 8–20 年，礼物口径不动。已故（ended）不掷。 */
  if(P && P.cave && !P.ended) maybeGuestArrives();
  // ★ 防御：若当前停在洞府 Tab 但 Tab 已隐藏（如贡献被花掉导致未达标），回主页，避免状态混乱
  if(ACTIVE_TAB==="cave" && !caveTabVisible()) ACTIVE_TAB="home";
  /* ---------- Tab 栏红点 + 可见性 ---------- */
  buildTabs();
  TABS.forEach(function(t){
    const pg=$(".page[data-tab='"+t.id+"']");
    if(pg) pg.style.display = (t.id===ACTIVE_TAB) ? "block" : "none";
  });
  qsa("#tabbar button").forEach(function(b){
    b.classList.toggle("on", b.dataset.tab===ACTIVE_TAB);
  });
}
function item(label,val,realm,bar){
  let b="";
  if(bar!==undefined){ const pct=Math.max(0,Math.min(100,bar*100)); b="<div class='bar'><i style='width:"+pct+"%'></i></div>"; }
  return "<div class='item'><div class='label'>"+label+"</div><div class='val"+(realm?" realm-val":"")+"'>"+val+"</div>"+b+"</div>";
}
function line(k,v){ return "<div class='stat-line'><span>"+k+"</span><span>"+v+"</span></div>"; }

/* ============================ 操作菜单 ============================ */
/* ---------- 灵根助手：修炼倍率的唯一入口（数值全部取自 data.js 的 ROOT_TIER_CONFIG） ---------- */
/** 当前灵根所属档次 key：ROOTS 的键现与 ROOT_TIER_CONFIG 的 id 完全同名，直接命中；
 *  下方兼容分支仅作老档兜底（shuang/san/si 三个旧键已分别并入 zhen/wei 两档） */
/* —— 灵根档次/倍率已迁移至 engine.js；此处保留同名薄封装 —— */
function rootTierKey(){ return Engine.rootTierKeyOf(P.root); }
/** 当前灵根修炼倍率（唯一来源：ROOT_TIER_CONFIG.rate；旧 ROOTS.coef 已删除，界面与计算共用此值） */
function rootRate(){ return Engine.rootRateOf(P.root); }
/** 吐纳修炼手札文案：X=游戏内当前年份，XXX=本次真实增量（由调用方传入实际值，绝不虚构） */

/** 在手札末尾追加一条本次吐纳记录（log 为纯 append，不影响既有条目顺序与内容） */
function logTrainRecord(got){
  if(!P || !(got>0)) return;
  const tier=ROOT_TIER_MAP[rootTierKey()];
  if(!tier || !TRAIN_RECORD_TEXT[tier.id]) return;
  log("<span style='color:"+tier.color+";font-weight:bold'>【"+tier.name+"】</span>第"+P.year+"年，"+TRAIN_RECORD_TEXT[tier.id]+"<b class='mp'>"+got+"</b>。","event");
}

/** 吐纳修炼屏幕飘字：天灵根金色专属文案，其余灵根白色通用文案；2 秒后消失（只加反馈，不动手札） */
function trainFloatText(got){
  if(!(got>0)) return;
  // ★ 屏幕中央大字反馈（2026-10-10）：吐纳必须有即时视觉反馈
  const tier=ROOT_TIER_MAP[rootTierKey()];
  const txt=(tier && tier.id==="tian" ? "天灵根·鲸吞灵气！修为 +" : "修为 +")+Engine.formatNumber(got);
  bigCenterText(txt);
}

function quickTrain(){ if(!guard())return;
  sfx("uiClick");   // ★ 2026-11-01 音效：高频吐纳用短轻点击音（meditate 留给闭关式）
  const _gAct=guideActive()?GUIDE_STEPS[_guideIdx].act:null;
  const got=gainExp(1); logTrainRecord(got); if(!passYears(1)) return;   // ★ 2026-11-08 下午：坐化时直接返回（doAlchemy/doBreak 同口径）——死后不再记任务/发成就/掷机缘/推进引导
  questCount('train'); rollChanceEvent(); if(P.alive){ trainFloatText(got); render(); }
  if(_gAct==="tuna") guideAdvance();
}
function trainMenu(){
  let html=MODAL_X+"<h2>闭关苦修</h2><p class='tag'>闭关越久，进境越深，亦耗寿元。择年限：</p><div class='row'>";
  [3,5,10,20,50].forEach(n=> html+="<button class='btn' onclick='doTrain("+n+")'>"+n+" 年</button>");
  html+="</div>"+MODAL_BACK;
  showModal(html);
}
function doTrain(n){ if(!guard())return; closeModal();
  sfx("meditate");   // ★ 2026-11-01 音效：闭关苦修 → 打坐入定（磬一声）
  const got=gainExp(n); if(!passYears(n)) return;   // ★ 2026-11-08 下午：坐化时直接返回（doAlchemy/doBreak 同口径）——死后不再记任务/发成就/掷机缘
  questCount('train'); rollChanceEvent(); if(P.alive){ floatText("闭关"+n+"载 · 修为+"+got,"cy"); render(); } }

function statusMenu(){
  const r=ROOTS[P.root];
  let html=MODAL_X+"<h2>人物状态</h2>";
  html+="<div class='stat-line'><span>道号</span><span>"+P.name+"</span></div>";
  html+="<div class='stat-line'><span>境界</span><span>"+realmName()+"</span></div>";
  html+="<div class='stat-line'><span>灵根</span><span>"+r.name+"（修炼×"+rootRate()+"，突破+"+r.brk+"%）</span></div>";
  // ★ 灵根专属特性（修仙文风）
  if(r.trait) html+="<p class='tag' style='margin:6px 0;font-size:13px;color:var(--gold2)'>✦ "+r.trait+"</p>";
  html+="<div class='stat-line'><span>年岁 / 寿元</span><span>"+P.age+" / "+P.lifeMax+"（余 "+P.life+"）</span></div>";
  html+="<div class='stat-line'><span>修为</span><span>"+Engine.formatNumber(P.exp)+" / "+Engine.formatNumber(expNeed())+(isPeak()?"（圆满）":"")+"</span></div>";
  html+="<div class='stat-line'><span>灵石</span><span>"+Engine.formatNumber(P.stone)+"</span></div>";
  html+="<div class='stat-line'><span>门派 / 贡献</span><span>"+P.sect+" / "+P.contrib+"</span></div>";
  html+="<div class='stat-line'><span>本命法宝</span><span>"+P.art.name+"（攻"+P.art.atk+" 防"+P.art.def+" 识"+P.art.sense+"）</span></div>";
  const _tb2=temperBonus();
  if(_tb2.atk>0||_tb2.def>0) html+="<div class='stat-line'><span>肉身淬炼</span><span>攻击+"+_tb2.atk+" 防御+"+_tb2.def+"（转世即散）</span></div>";
  html+="<div class='stat-line'><span>玄玉瓶</span><span>第"+P.bottle.level+"重</span></div>";
  // ★ 道途四课称号：初窥门径
  if(P.flags._title_chukui) html+="<div class='stat-line'><span>道途印记</span><span class='gold'>初窥门径</span></div>";
  else if(P.realmIdx===0) html+="<div class='stat-line'><span>道途四课</span><span>其"+(tutorialStep()+1)+"（"+TUTORIALS[tutorialStep()].hint+"）</span></div>";
  html+="<p class='tag' style='margin-top:10px'>功法：太初诀（自墨渊遗册所得）、流云剑诀（感悟）</p>";
  html+=MODAL_BACK;
  showModal(html);
}
/** 道途履历：纯展示玩家修仙生涯统计，零商业数据（2026-10-10）
 *  ★ 2026-10-30 晚间：终身累计口径——转生时今世计数已并入 REBIRTH.life*（accumulateCareerStats，
 *  doRebirth 唯一入口），此处展示"历代累计+今世"，与"跨越 N 世轮回"/"轮回印记（终身口径）"同框不再打架。
 *  此前 bug：岁月/交手/炼丹/灵草/叩关/因果六行全只数今世，玩了多世的人看履历像被游戏"失忆"了。 */
function careerMenu(){
  const st=(P.stats||{});
  const n=function(k){ const v=st[k]; return (typeof v==="number"&&v>=0)?Math.floor(v):0; };
  const rb=(typeof REBIRTH!=="undefined")?REBIRTH:{};
  const L=function(k){ const v=rb[k]; return (typeof v==="number"&&v>=0)?Math.floor(v):0; };
  const life=function(k){ return L("life"+k)+n("total"+k); };   // 历代累计 + 今世
  // 因果：种下总数（终身）vs 已了（终身）→ 未了=种下-已了（恒等于当前 pending 键数，carried 跨世不重复计）
  const cm=(P.flags&&P.flags.causality)||{};
  let curEchoed=0;
  Object.keys(cm).forEach(function(k){ if(cm[k]&&cm[k].state==="echoed") curEchoed++; });
  const planted=L("lifePlanted")+n("totalCausality");
  const echoed=L("lifeEchoed")+curEchoed;
  const pending=Math.max(0,planted-echoed);
  // 轮回数据
  const lives=(typeof rb.rebirths==="number"?rb.rebirths:0)+1;
  const ascN=(typeof rb.ascendedN==="number"?rb.ascendedN:0);
  const dieN=(typeof rb.diedN==="number"?rb.diedN:0);
  const bestR=(typeof rb.bestRealm==="number"&&REALMS[rb.bestRealm])?REALMS[rb.bestRealm].name:"炼气期";
  const big=function(x){ return "<b class='career-num'>"+x+"</b>"; };
  let html=MODAL_X+"<div class='career'>"+
    "<h2>道途履历</h2>"+
    "<p class='career-sub'>一笔一划，皆是道途</p>"+
    "<div class='career-item'><div class='career-t'>岁月沧桑</div><div class='career-d'>你在漫漫仙途中跋涉了 "+big(life("TrainYears"))+" 载，跨越了 "+big(lives)+" 世轮回。</div></div>"+
    "<div class='career-item'><div class='career-t'>杀伐决断</div><div class='career-d'>你曾与人交手 "+big(life("Combat"))+" 次，御敌于山门之外。</div></div>"+
    "<div class='career-item'><div class='career-t'>丹道造诣</div><div class='career-d'>你共炼成 "+big(life("Alchemy"))+" 炉丹药，曾获 "+big(life("Herbs"))+" 株天地灵草。</div></div>"+
    "<div class='career-item'><div class='career-t'>破境之路</div><div class='career-d'>你叩开仙门 "+big(life("Breakthrough"))+" 次，道基愈发坚实。</div></div>"+
    "<div class='career-item'><div class='career-t'>因果羁绊</div><div class='career-d'>你种下 "+big(planted)+" 段因果，至今仍有 "+big(pending)+" 段未了。</div></div>"+
    "<div class='career-item'><div class='career-t'>轮回印记</div><div class='career-d'>前世飞升 "+big(ascN)+" 次，坐化 "+big(dieN)+" 次，最高修至 "+big(bestR)+"。</div></div>"+
    MODAL_BACK+"</div>";
  showModal(html);
}
/** 更多弹窗：收纳低频功能（用户协议/隐私政策/引导开关）★ 数据看板已移至 DEV 控制台 */
function moreMenu(){
  const html=MODAL_X+"<h2>更多与设置</h2><div class='row'>"+
    "<button class='btn' onclick=\"legalMenu('terms')\">用户协议</button>"+
    "<button class='btn' onclick=\"legalMenu('privacy')\">隐私政策</button>"+
    "</div>"+
    "<div class='stat-line' style='margin-top:12px'><span>新手引导</span><span>"+(P.flags._guideOff?"已关闭":"已开启")+"</span></div>"+
    "<div class='row'><button class='btn' onclick='toggleGuide()'>"+(P.flags._guideOff?"重新开启引导":"关闭新手引导")+"</button></div>"+
    "<p class='tag' style='margin-top:12px'>凡尘仙途 · 16+ · 休闲文字放置</p>"+
    MODAL_BACK;
  showModal(html);
}
/** 单页版条款：避免离开游戏或打开缺失的外部页面 */
function legalMenu(kind){
  const terms = "<h2>用户服务协议</h2>"+
    "<p>《凡尘仙途》是一款免费的文字修仙休闲游戏。进入游戏或继续使用，即视为你已阅读并同意本协议。</p>"+
    "<ul class='list'><li><b>存档</b>　游戏进度保存在当前浏览器；清除浏览器数据、更换设备可能导致存档丢失。</li>"+
    "<li><b>费用</b>　游戏不设充值、内购或提现；虚拟奖励不具有现实货币价值。</li>"+
    "<li><b>使用规范</b>　不得以外挂、脚本或修改器篡改游戏数据，不得将游戏内容用于未经许可的商业分发。</li>"+
    "<li><b>适龄提示</b>　未满 18 周岁的用户应在监护人知情与同意下使用。</li></ul>";
  const privacy = "<h2>隐私政策与免责声明</h2>"+
    "<ul class='list'><li><b>本地数据</b>　道号、境界、修为、灵草与丹药等进度保存在当前浏览器。</li>"+
    "<li><b>广告说明</b>　如接入第三方激励广告，广告平台可能依其政策处理设备与互动信息；是否观看由你自愿决定。</li>"+
    "<li><b>虚构声明</b>　修仙、境界、丹药等内容均为艺术想象，不构成科学、医疗、投资或其他专业建议。</li>"+
    "<li><b>数据清除</b>　可在浏览器设置中清除本地游戏数据；清除后无法恢复。</li></ul>";
  showModal(MODAL_X+(kind==="privacy"?privacy:terms)+"<p class='tag'>最近更新：2026 年</p><div class='row'><button class='btn primary' onclick='moreMenu()'>返回设置</button></div>");
}
/** 引导开关 */
function toggleGuide(){
  P.flags._guideOff=P.flags._guideOff?0:1; save();
  closeModal(); moreMenu(); render();
}
function bagMenu(){
  const _gAct=guideActive()?GUIDE_STEPS[_guideIdx].act:null;
  P.bagSeen=P.herbs.length;   // 查看即清除"新灵草"红点
  save(); render();
  let html=MODAL_X+"<h2>行囊</h2>";
  html+="<h3 style='color:var(--gold);font-size:14px'>灵草（"+P.herbs.length+"）</h3><p style='font-size:13px'>"+(P.herbs.length?P.herbs.map(h=>h.year+"年").sort().join("、"):"无")+"</p>";
  html+="<h3 style='color:var(--gold);font-size:14px'>丹药</h3><ul class='list'>";
  let any=false;
  for(const k in P.pills){ if(P.pills[k]>0){ any=true; html+="<li><b>"+k+"</b> ×"+P.pills[k]+" <span style='font-size:13px;color:var(--dim)'>"+(RECIPES[k]?RECIPES[k].desc:"突破之助")+"</span></li>"; } }
  if(!any) html+="<li style='color:var(--dim)'>无丹</li>";
  html+="</ul><h3 style='color:var(--gold);font-size:14px'>法宝</h3><p style='font-size:13px'>"+P.art.name+" — 攻击+"+P.art.atk+"，防御+"+P.art.def+"，神识+"+P.art.sense+"</p>";
  if(_gAct==="bag") html+="<div class='row'><button class='btn primary guide-bag-next' onclick='closeModal();guideAdvance()'>已查看 · 继续</button></div>";
  else html+=MODAL_BACK;
  showModal("<div class='modal-fullscreen'>"+html+"</div>");
  if(_gAct==="bag") guideAdvance();
}

/* ============================ 因果回响·引擎（一期，2026-10-10） ============================
 * plantMark：种因（幂等，key 已存在不覆盖）；echoMark：了因（pending→echoed，并写死冷却）。
 * 回响文案时间戳：vague 标记（老档追认）用"当年"，精确标记用"X 年前"。 */
/** 种因（幂等，key 已存在不覆盖；gen 为因果代数，默认 0） */
function plantMark(key, kind, note, gen){
  if(!P.flags.causality || typeof P.flags.causality!=="object") P.flags.causality={};
  if(P.flags.causality[key]) return false;
  P.flags.causality[key]={ t:P.year, realm:P.realmIdx, kind:kind, state:"pending", note:note,
    life:(typeof P.rebirths==="number"?P.rebirths:0), gen:(typeof gen==="number"?gen:0) };
  if(P.stats) P.stats.totalCausality=(P.stats.totalCausality||0)+1;   // ★ 道途履历
  return true;
}
/** 了因：pending→echoed；★ 冷却写死在此：回响后 ECHO_COOLDOWN 次历练不再 roll */
function echoMark(key){
  const m=P.flags.causality && P.flags.causality[key];
  if(!m || m.state!=="pending") return false;
  m.state="echoed";
  P.flags._echoCd=ECHO_COOLDOWN;
  save();
  return true;
}
/** 标记时间文案（life 感知）：前世之因显示"前世"，与今生隔代显示"X 世之前" */
function markTimeText(m){
  if(!m) return "当年";
  const curLife=(typeof REBIRTH!=="undefined"&&typeof REBIRTH.rebirths==="number")?REBIRTH.rebirths:0;
  const ml=(typeof m.life==="number"?m.life:curLife);
  if(ml<curLife) return (curLife-ml>1)?(curLife-ml+" 世之前"):"前世";
  if(m.vague) return "当年";
  const d=Math.max(0,(P.year||1)-(m.t||1));
  return d<=0?"当年":d+" 年前";
}
/** 是否有某类因果标记 */
function hasCausalityKind(kind){
  const cm=P.flags.causality||{};
  return Object.keys(cm).some(function(k){ return cm[k] && cm[k].kind===kind; });
}
/** 是否有前世带走的未了因果（carried pending） */
function hasCarriedPending(){
  const cm=(P&&P.flags&&P.flags.causality)||{};
  return Object.keys(cm).some(function(k){ return cm[k]&&cm[k].state==="pending"&&cm[k].carried; });
}
/** 前世因果回响：化神期强制触发（想逃也逃不掉）——从 carried 标记中随机挑一个显形 */
function carriedEchoShow(){
  const cm=P.flags.causality||{};
  const carried=Object.keys(cm).filter(function(k){ return cm[k]&&cm[k].state==="pending"&&cm[k].carried; });
  if(!carried.length) return false;
  const key=carried[Engine.rint(0, carried.length-1)];
  const m=cm[key];
  const kindName={shan:"善缘",sha:"恶因",qian:"亏欠",dao:"道缘"};
  let html="<div class='story'><h2>前世回响</h2><p class='tag'>因果找上门 · 躲不掉</p>";
  html+="<p>历练途中，你忽感心头一悸——前世未了的因果，循着命数的牵引找上门来。</p>";
  html+="<div class='card' style='margin:8px 0;padding:10px'><p style='margin:0'><b>「"+(m.note||"一段因果")+"」</b></p>"
    +"<p class='tag' style='margin:4px 0 0'>"+(kindName[m.kind]||m.kind)+" · 前世未了</p></div>";
  html+="<p>你可以选择在此了却它，或任由它继续纠缠。</p>";
  html+="<div class='row'><button class='btn hot' onclick='carriedEchoResolve(\""+key+"\")'>了却此因</button></div>";
  html+="<div class='row'><button class='btn' onclick='closeModal()'>暂且不管</button></div></div>";
  showModal(html);
  log("【前世回响】前世未了的因果找上门来——想逃，也逃不掉。","event");
  return true;
}
/** 了却前世因果（→echoed） */
function carriedEchoResolve(key){
  closeModal();
  // ★ 2026-11-09 上午：死后不了却因果、不记手札、不落盘
  if(!P || P.ended || !P.alive) return;
  /* ★ 2026-11-06 上午：纵深防御——echoMark 非 pending 返回 false 时，不再记“了却前世”。
   *   状态本就守住了，这里只补日志不撒谎：不存在的因、已了的因，都不再重复记账。 */
  if(!echoMark(key)) return;
  log("【了却前世】你直面这段前世因果，将其了却。心头一轻，似有重担落地。","good");
  render(); save();
}
/** 回响 roll（doExplore 调用）：化神+ / 有对应因 / 冷却结束 / 10% → 回响接管本次历练 */
function tryCausalityEcho(){
  if(!P || !P.alive || P.ended || P.realmIdx<3) return false;
  // ★ 前世因果优先：化神期（realmIdx 4）有 carried pending 时，无视权重强制触发
  if(P.realmIdx===4 && hasCarriedPending()){
    return carriedEchoShow();
  }
  const cm=P.flags.causality;
  if(!cm || typeof cm!=="object") return false;
  if((P.flags._echoCd||0)>0){ P.flags._echoCd--; return false; }   // 冷却中：递减
  if(P.flags._echoFoxDone) return false;                            // 一期只做青丘小狐一次
  if(!hasCausalityKind("shan")) return false;                       // 无善因 → 无回响可应
  if(Math.random()>=ECHO_BASE_RATE) return false;
  plantMark("fox_fate","shan","化神期历练途中遇青丘小狐");
  foxEchoShow();
  return true;
}

/* ============================ 因果回响·青丘小狐（一期唯一实装回响，2026-10-10） ============================
 * 前置：任一 shan 类标记（"善待妖族"之名声，含追认的 saved_spirit_dog）。
 * 中间变量：无 sha 标记 且 道心≥3 → 报恩线；否则 → 试剑线（战而不死：life>50 方可应战）。 */
let _foxBranch=null;
let _foxDuelActive=false;   // ★ 2026-11-06 下午：试剑进行中——foxDuelEnd 唯一的合法入口
/** 狐线新因代数 = 父标记(fox_fate)代数 + 1（防套娃：三代而止见草案） */
function foxGen(){
  const p=P.flags.causality && P.flags.causality["fox_fate"];
  return ((p&&typeof p.gen==="number")?p.gen:0)+1;
}
/** 狐线种新因（三代而止：父标记 gen≥3 时只了断、不再种新因，causalityGenCapped 的唯一调用处） */
function plantFoxBond(note){
  const parent=P.flags.causality && P.flags.causality["fox_fate"];
  if(causalityGenCapped(parent)){
    log("【因果】三世缘法已尽——此番只了断旧因，不再续新缘。","event");
    return false;
  }
  return plantMark("fox_bond","shan",note, foxGen());
}
function foxBranch(){
  const cm=P.flags.causality||{};
  const hasSha=Object.keys(cm).some(function(k){ return cm[k]&&cm[k].kind==="sha"; });
  return (!hasSha && (P.heart||0)>=3) ? "baoen" : "shijian";
}
function foxEchoShow(){
  guideShow("echo","🌀 因果找上门",
    "你曾种下的因，终将在某日回响。因果不是奖惩，而是你亲手写下的故事，在未来的某一天回来找你。去手札里看看你的因果记录吧。",
    "查看手札","toggleLog(true)");
  _foxBranch=foxBranch();
  const m=P.flags.causality["fox_fate"], when=markTimeText(m);
  let body="<p>你行至深山，忽闻林间有女子轻笑。雾气分开，走出一位青衣女修，眉眼间带着三分狐媚、七分郑重。她上下打量你，忽而一揖：</p><p>「青丘白氏，见过道友。」</p>";
  let opts;
  if(_foxBranch==="baoen"){
    body+="<p>「"+when+"，道友善待我妖族幼崽，此事在青丘传为美谈。」她掌心一翻，现出两株灵草与一只锦囊，「些许谢礼，不成敬意。道友之恩，青丘记下了。」</p>";
    opts=[
      {label:"收下谢礼，结个善缘"},
      {label:"婉拒谢礼，只叙旧情"},
    ];
  } else {
    body+="<p>「听闻道友曾救我妖族幼崽，也听闻道友杀伐果断。」她指尖剑气吞吐，似笑非笑，「今日白某倒要试试——道友的剑，是护生之剑，还是杀生之剑。」</p>";
    const canDuel=(P.life||0)>50;
    opts=[
      {label:"与她切磋一场"+(canDuel?"":"（气血不足）"), disabled:!canDuel},
      {label:"不愿与故人之后动武"},
    ];
  }
  let html=MODAL_X+"<h2>🦊 青丘小狐</h2><div class='story-text'>"+body+"</div><div class='story-opts'>";
  opts.forEach(function(o,i){
    html+="<button class='story-opt' "+(o.disabled?"disabled style='opacity:.45;cursor:not-allowed'":"onclick='foxEchoChoose("+i+")'")+"><span class='so-label'>"+o.label+"</span></button>";
  });
  html+="</div>";
  showModal(html);
  log("【因果回响】"+when+"种下的善因，今日有了回响——青丘小狐拦路。","event");
}
function foxEchoChoose(i){
  const branch=_foxBranch; _foxBranch=null;
  closeModal();
  // ★ 2026-11-09 上午：死后不发青丘谢礼、不加道心、不种因、不落盘
  if(!P || P.ended || !P.alive) return;
  /* ★ 2026-11-06 上午：纵深防御——没弹过狐弹窗（_foxBranch 为空）时直接调结算，
   *   原会掉进试剑分支：i=0 白开一场战斗、i=1 白拿道心+1 并种下 fox_bond。
   *   弹窗是唯一的合法入口，分支为空即拒收。 */
  if(!branch) return;
  P.flags._echoFoxDone=1;   // 一期只回响一次
  if(branch==="baoen"){
    if(i===0){
      P.stone=(P.stone||0)+800;
      _pushHerb(50); _pushHerb(50);
      plantFoxBond("与青丘结善缘，大乘可再见");
      echoMark("fox_fate");
      log("【了因】你收下谢礼。她欣然道：「日后道友若至青丘，报我之名。」<b class='good'>得灵石 +800、50 年灵草×2</b>。你们约好了，大乘之日再见。","good");
    } else {
      P.heart=(P.heart||0)+1;
      echoMark("fox_fate");
      log("【了因】你婉拒谢礼，只与她叙了半日旧情。她一怔，随即郑重还礼：「道友不受嗟来之食，白某敬你。」<b class='good'>道心 +1</b>。","good");
    }
  } else {
    if(i===0){
      log("你横剑当胸：「请。」","event");
      _foxDuelActive=true;   // ★ 2026-11-06 下午：试剑开战才置位，结算时消费
      startCombat(1.0, "青丘小狐·试剑", function(win, result){ foxDuelEnd(win, result); }, "elite");   // ★ 2026-11-01 Phase2：试剑按精英规格
      // ★ 2026-11-06 晚间：回调接住 combatFinish 透传的 result——平局本是 win=false，
      //   只接 win 会把平局当成败。历练遭遇战（1119 行）早就是 function(win, result) 的写法。
      return;   // 战斗结算后再 render
    } else {
      P.heart=(P.heart||0)+1;
      plantFoxBond("以德服青丘小狐，大乘可再见");
      echoMark("fox_fate");
      log("【了因】你收剑入鞘：「故人之后，不动干戈。」她沉默良久，忽而笑了，收剑离去。<b class='good'>道心 +1</b>。不战而屈人之兵，亦是缘法。","good");
    }
  }
  render(); save();
}
/** 试剑结算（战而不死：应战前已校验 life>50，落败惩罚 8~25 点寿元不可能致死）
 * ★ 2026-11-06 下午：纵深防御——结算口再验一次“这场仗真打过”。
 *   foxDuelEnd 是全局具名函数，改前直接调 foxDuelEnd(true) 就能白拿 fox_bond
 *   （连 fox_fate 都没有也能种）、调 foxDuelEnd(false) 就能无限刷修为+300，
 *   胜场重复调还重复记“好剑法”。唯一的合法入口是 foxEchoChoose 点“切磋”
 *   开的那场战斗：开战时置位 _foxDuelActive，结算时消费，一场仗只结一次账。
 * ★ 2026-11-06 晚间：平局单立个说法——平局不是败：三十合未分胜负 / DEV 脱战
 *   进来都是 draw，不拿败场感悟修为 +300（通用战斗平局本来就“双方均无奖惩”，
 *   试剑不能比它特殊），不记“你虽败”，不了却 fox_fate，清掉 _echoFoxDone
 *   让这场回响以后还能再来——否则因悬着、回响又锁死，等于死因。
 *   result 为空时按旧口径走败场（战斗陨落回调只传 false，见 combatEnd）。 */
function foxDuelEnd(win, result){
  if(!_foxDuelActive) return;
  _foxDuelActive=false;
  // ★ 2026-11-09 上午：试剑战死（combatEnd 陨落回调 cb(false)）或已死时，不给尸体加 300 修为、不了因、不落盘
  if(!P || P.ended || !P.alive) return;
  if(result==="draw"){
    P.flags._echoFoxDone=0;   // 平局：回响没做完，下次历练还能再撞见她
    log("【未分胜负】三十合已过，你与她皆未讨得便宜。她收剑笑道：「今日未分胜负——改日再战。」","event");
    render(); save();
    return;
  }
  if(win){
    plantFoxBond("青丘欠你一个人情，大乘可再见");
    echoMark("fox_fate");
    log("【了因】她收剑认输，抚掌而笑：「好剑法！恩仇两清——青丘欠你一个人情。」","good");
  } else {
    echoMark("fox_fate");
    P.exp=(P.exp||0)+300;
    log("【了因】她点到即止，收了神通：「你虽败，倒有胆色。」这一战令你对剑道别有感悟，<b class='mp'>修为 +300</b>。","event");
  }
  render(); save();
}


/* ============================ 故犬之缘（Phase 2 第二批，大乘期压轴） ============================ */
/** 大乘期回响判定：前置灵犬已至妖兽阶；10% 权重与冷却全池共享
 * ★ 2026-11-05 晚间：门收紧了——此前 fox_bond pending 也能触发，没救过狗、甚至没开
 *   洞府的玩家，大乘历练会撞见一只不存在的“灵犬”叼着妖丹来献，接下还白拿 _dogWard
 *   （飞升挡一次致命）并种下 dog_sacrifice；狐约也被顺带了却，青丘那位一次面都没露。
 *   狗事件只认真狗（已迎回洞府、妖兽阶、未灵力尽失）；狐约自有青丘重逢来兑现。 */
function tryDogEcho(){
  if(!P || !P.alive || P.ended || P.realmIdx!==7) return false;
  if(P.flags._echoDogDone) return false;
  const beastYao=!!(P.cave && P.cave.beast && P.cave.beast.id && P.cave.beast.level>=3 && !P.cave.beast.drained);
  if(!beastYao) return false;
  if((P.flags._echoCd||0)>0){ P.flags._echoCd--; return false; }
  if(Math.random()>=ECHO_BASE_RATE) return false;
  dogEchoShow();
  return true;
}
function dogEchoShow(){
  const b=(P.cave&&P.cave.beast)||null, bName=(b&&b.name)||"灵犬";
  let html="<div class='story'><h2>🐕 故犬之缘</h2>";
  html+="<p class='tag'>大乘期 · 天劫前夜 · 前世之因，今生来见</p>";
  html+="<p>天劫在即，你于洞府中静坐。深夜，门扉轻响——「"+bName+"」叼着一颗流转着本命精华的妖丹，轻轻放在你面前，喉间发出低低的呜咽。<br><br>你瞬间明白了它的意思：它要把自己千年修出的<b>本命妖丹</b>给你，替你挡下天雷中的一道致命劫数。而失去本命妖丹的它，将陷入漫长的<b>灵力尽失</b>——被动全无，但它这些年的成长不会白费，多年喂养可助它复原。</p>";
  html+="<div class='row'><button class='btn hot' onclick='dogEchoChoose(1)'>接下妖丹（天劫挡一次致命 · 灵犬灵力尽失）</button></div>";
  html+="<div class='row'><button class='btn' onclick='dogEchoChoose(0)'>拒绝（道心+2 · 灵犬为你守山）</button></div></div>";
  showModal(html);
}
function dogEchoChoose(accept){
  closeModal();
  /* ★ 2026-11-06 上午：纵深防御——结算口再验一次前置，与 tryDogEcho 同口径。
   *   入口堵死不等于结算安全：昨晚之前直接调 dogEchoChoose(1) 就能白拿 _dogWard、
   *   调 dogEchoChoose(0) 就能白拿道心+2 与守山，弹窗之外的路全是漏的。
   *   DEV 强制触发走 devDogEcho（先把犬补齐再弹窗），不受影响。 */
  const beastOk=!!(P && P.alive && !P.ended && P.realmIdx===7 && P.cave && P.cave.beast
    && P.cave.beast.id && P.cave.beast.level>=3 && !P.cave.beast.drained);
  if(!beastOk || (P.flags && P.flags._echoDogDone)){
    log("【故犬之缘】机缘已散——洞府中并无那只妖兽阶的灵犬，这场缘法无从兑现。","event");
    render(); save();
    return;
  }
  const b=P.cave&&P.cave.beast, bName=(b&&b.name)||"灵犬";
  if(accept){
    P.flags._dogWard=1;                                   // ★ 天劫挡一次致命（飞升劫战斗读取，见 combatEnemyTurn）
    if(b&&b.id){ b.drained=true; b.drainHeal=0; }         // ★ 灵力尽失：被动全失效，成长进度保留
    plantMark("dog_sacrifice","shan","灵犬以本命妖丹护你渡天劫");
    log("【故犬之缘】你接下了那颗本命妖丹。「"+bName+"」的气息骤然萎靡下去，卧在你脚边，轻轻蹭了蹭你的手——它把千年道行给了你，自己却陷入灵力尽失。多年喂养，可助它复原。它的情义，你都记着。","event");
  } else {
    P.heart=(P.heart||0)+2;
    if(P.cave) P.cave.dogWard=true;                       // ★ 灵犬守山：洞府挂机修为 +5%
    log("【故犬之缘】你把妖丹推了回去：「你的道行自己留着，护好洞府，等我回来。」它怔怔地望着你，忽而长啸一声，声震群山——自此，它为你守山，寸步不离。","good");
  }
  /* ★ 2026-11-05 晚间：删掉此处顺带了却 fox_bond——狐约由青丘重逢自己兑现。
   *   狗事件只了自己的因，狐约不再被一只狗悄悄勾销；狗狐双全的玩家，两桩回响
   *   各有各的场面。 */
  P.flags._echoDogDone=1;
  P.flags._echoCd=ECHO_COOLDOWN;   // 2026-10-23：走常量（原写死 5，与 ECHO_COOLDOWN 巧合相等，调参会漏）
  render(); save();
}

/* ============================ 青丘重逢（2026-11-05 晚间） ============================
 * 狐约“大乘可再见”的兑现。以前只有两种了法：狗事件顺带勾销（青丘一次面不露），
 * 或飞升走马灯里当一条待清算的 pending 列出来。约是约在人前的，兑现也该在人前——
 * 大乘期历练 10% 权重，与狗事件共用冷却（_echoCd），各有各的场面。纯文案+了因，
 * 不送任何资源、不动数值；走马灯仍是最后的兜底（一次没摇到也不赖账）。 */
function tryFoxReunion(){
  if(!P || !P.alive || P.ended || P.realmIdx!==7) return false;
  const cm=P.flags.causality||{};
  const bond=cm["fox_bond"];
  if(!bond || bond.state!=="pending") return false;
  if((P.flags._echoCd||0)>0) return false;   // 冷却中不 roll（冷却由 tryCausalityEcho/tryDogEcho 递减，共用一池）
  if(Math.random()>=ECHO_BASE_RATE) return false;
  foxReunionShow();
  return true;
}
function foxReunionShow(){
  const m=(P.flags.causality||{})["fox_bond"];
  const note=(m&&m.note)||"与青丘结善缘，大乘可再见";
  let html="<div class='story'><h2>🦊 青丘再见</h2>";
  html+="<p class='tag'>大乘期 · 飞升前夜 · 当年之约，今日来赴</p>";
  html+="<p>飞升在即，你于洞府中静坐。门外忽有女子轻笑——雾气分开，仍是当年那位青衣女修，眉眼间三分狐媚、七分郑重，向你一揖：</p><p>「道友，昔日「"+note+"」——今日大乘已至，我来赴约。」</p><p>你们在月下叙了半夜旧情。她起身告辞时，只留下一句话：「前尘已了，山水有相逢。道友，飞升路上，珍重。」</p>";
  html+="<div class='row'><button class='btn hot' onclick='foxReunionChoose()'>笑着应下这声再见</button></div></div>";
  showModal(html);
}
function foxReunionChoose(){
  closeModal();
  if(!P || P.ended || !P.alive) return;
  /* ★ 2026-11-06 上午：纵深防御——无 pending 狐约时不记“青丘再见”。
   *   echoMark 本就守住了状态（非 pending 返回 false），这里只补一句谎：直接调
   *   也不会凭空记下一次不存在的重逢。 */
  const bond=(P.flags.causality||{})["fox_bond"];
  if(!bond || bond.state!=="pending") return;
  echoMark("fox_bond");   // ★ 了因 + 冷却写死在 echoMark 里
  log("【青丘再见】青衣女修如约而至——当年的「大乘可再见」，今日兑现了。你们叙了半夜旧情，她只留下一句「山水有相逢」，便没入月色。","good");
  render(); save();
}
/* ============================ 云梦泽·故人阿萝（2026-11-09 下午） ============================ */
function tryAluoEcho(){
  if(!P || !P.alive || P.ended || P.realmIdx<5) return false;
  const cm=(P.flags && P.flags.causality)||{};
  const m=cm["mijing_hs_03_c0"];
  if(!m || m.state!=="pending") return false;
  if((P.flags._echoCd||0)>0) return false;
  if(Math.random()>=ECHO_BASE_RATE) return false;
  aluoEchoShow();
  return true;
}
function aluoEchoShow(){
  let html="<div class='story'><h2>🌊 云梦泽 · 故人信物</h2><p class='tag'>因果回响 · 百廿年之约 · 受人之托，终人之事</p><p>你途经云梦泽畔，水雾茫茫间见一座孤坟，坟前立着一位鬓生华发的女修。你认出她气机与当年那枚储物戒同源——正是等了一百二十年的阿萝。</p><p>你将那枚储物戒与半部《虚空凝神术》双手奉上，将荒原断碑下那人的临终之言原原本本道来。她接过旧戒，指尖微颤，良久，朝荒原方向深深一拜：「多谢道友，替他走完这最后一程。」</p><div class='row'><button class='btn hot' onclick='aluoEchoChoose()'>物归原主，了此一诺</button></div></div>";
  showModal(html);
}
function aluoEchoChoose(){
  closeModal();
  if(!P || P.ended || !P.alive) return;
  const m=(P.flags && P.flags.causality || {})["mijing_hs_03_c0"];
  if(!m || m.state!=="pending") return;
  echoMark("mijing_hs_03_c0");
  log("【云梦泽之诺】你将故人遗戒与半部功法送到阿萝手中——荒原断碑下的临终之托，今日终得兑现。","good");
  render(); save();
}
/* ============================ 雾夜之诺·散修重逢（2026-11-09 下午） ============================ */
function tryRogueEcho(){
  if(!P || !P.alive || P.ended || P.realmIdx<3) return false;
  const cm=(P.flags && P.flags.causality)||{};
  const m=cm["spared_rogue"];
  if(!m || m.state!=="pending" || P.year<=(m.t||1)) return false;
  if((P.flags._echoCd||0)>0) return false;
  if(Math.random()>=ECHO_BASE_RATE) return false;
  rogueEchoShow();
  return true;
}
function rogueEchoShow(){
  let html="<div class='story'><h2>🗡 雾夜之诺 · 散修重逢</h2><p class='tag'>因果回响 · 一念之仁 · 当年放生，今日重逢</p><p>山道茶棚避雨，邻桌一名独臂修士忽然起身，朝你抱拳深深一揖：「道友可还记得坊市暗巷那个雾夜？」</p><p>你定睛看去，正是当年重伤靠在墙根、被你放过一条生路的散修。这些年他虽失了一臂，却活了下来，改做山野引路的营生。他指点了一条少有人知的避险山径，目送你走入雨幕：「当年道友不取我性命、不夺我玉简——今日这一揖，我记挂半生了。」</p><div class='row'><button class='btn hot' onclick='rogueEchoChoose()'>颔首受礼，前尘两清</button></div></div>";
  showModal(html);
}
function rogueEchoChoose(){
  closeModal();
  if(!P || P.ended || !P.alive) return;
  const m=(P.flags && P.flags.causality || {})["spared_rogue"];
  if(!m || m.state!=="pending") return;
  echoMark("spared_rogue");
  log("【雾夜之诺】当年坊市暗巷放过一命的散修，于山道茶棚向你深深一揖——一念之仁，今日有了回响。","good");
  render(); save();
}
/* ============================ 孤坟新绿·梦醒人间（2026-11-09 晚间） ============================ */
function tryDreamEcho(){
  if(!P || !P.alive || P.ended || P.realmIdx<5) return false;
  const cm=(P.flags && P.flags.causality)||{};
  const m=cm["mijing_hs_01_c0_shan"];
  if(!m || m.state!=="pending") return false;
  if((P.flags._echoCd||0)>0) return false;
  if(Math.random()>=ECHO_BASE_RATE) return false;
  dreamEchoShow();
  return true;
}
function dreamEchoShow(){
  let html="<div class='story'><h2>🕯 孤坟新绿 · 梦醒人间</h2><p class='tag'>因果回响 · 三十年执念 · 入梦斩魇，魂归天地</p><p>你御风掠过一处凡人村落，忽感一缕熟悉而温和的愿力自山坡升起。低头望去，当年那座荒冢旁已添了一方新碑，碑前野花盛放，两名白发儿孙正焚香祭拜：「爹临终前笑着说，娘托梦来接他了，走得极安详。」</p><p>清风拂过碑前青草，仿佛那位老者隔着生死向云端的你遥遥一揖。</p><div class='row'><button class='btn hot' onclick='dreamEchoChoose()'>驻云目送，了此善缘</button></div></div>";
  showModal(html);
}
function dreamEchoChoose(){
  closeModal();
  if(!P || P.ended || !P.alive) return;
  const m=(P.flags && P.flags.causality || {})["mijing_hs_01_c0_shan"];
  if(!m || m.state!=="pending") return;
  echoMark("mijing_hs_01_c0_shan");
  log("【孤坟新绿】当年入梦斩魇救下的那位凡人老者，终得安详善终——人间一缕清愿，为你洗去尘劳。","good");
  render(); save();
}
/* ============================ 社庙分香·四时风调（2026-11-09 晚间） ============================ */
function tryShrineEcho(){
  if(!P || !P.alive || P.ended || P.realmIdx<5) return false;
  const cm=(P.flags && P.flags.causality)||{};
  const m=cm["mijing_hs_02_c0"];
  if(!m || m.state!=="pending") return false;
  if((P.flags._echoCd||0)>0) return false;
  if(Math.random()>=ECHO_BASE_RATE) return false;
  shrineEchoShow();
  return true;
}
function shrineEchoShow(){
  let html="<div class='story'><h2>⛩ 社庙分香 · 四时风调</h2><p class='tag'>因果回响 · 一念止戈 · 野神归位，万民安居</p><p>你途经昔日调停过香火的那座山村，只见稻浪翻涌、炊烟袅袅。村头并立着两座修葺一新的小祠，香火各安其位，再无争端。</p><p>两尊野神察觉你的气机，自神像中显化虚影，齐齐向云端稽首：「全赖上仙当年一言止戈，如今这一方水土风调雨顺，我二人亦免去兵解之祸。」</p><div class='row'><button class='btn hot' onclick='shrineEchoChoose()'>受此一礼，善因得果</button></div></div>";
  showModal(html);
}
function shrineEchoChoose(){
  closeModal();
  if(!P || P.ended || !P.alive) return;
  const m=(P.flags && P.flags.causality || {})["mijing_hs_02_c0"];
  if(!m || m.state!=="pending") return;
  echoMark("mijing_hs_02_c0");
  log("【社庙分香】当年调停过的两尊野神隔空稽首，山村稻浪翻涌、四时安宁——止戈之善，今日回响。","good");
  render(); save();
}
/* ============================ 虚空传讯·死生之谊（2026-11-09 晚间） ============================ */
function tryVoidRescueEcho(){
  if(!P || !P.alive || P.ended || P.realmIdx<6) return false;
  const cm=(P.flags && P.flags.causality)||{};
  const m=cm["mijing_lx_03_c0"];
  if(!m || m.state!=="pending") return false;
  if((P.flags._echoCd||0)>0) return false;
  if(Math.random()>=ECHO_BASE_RATE) return false;
  voidRescueEchoShow();
  return true;
}
function voidRescueEchoShow(){
  let html="<div class='story'><h2>🌌 虚空传讯 · 死生之谊</h2><p class='tag'>因果回响 · 裂隙援手 · 昔年开路，今日回音</p><p>你行至绝域边陲，天际忽有一道传音剑符破空而来，悬在你身前化作数道苍老身影——正是当年被困空间褶皱逾甲子、由你出手撕开生路的那队炼虚修士。</p><p>为首老者拱手朗声道：「当年若非道友不贪重宝、仗义援手，我等早已化作虚空尘埃。如今我等各自归山安顿，特遣剑符相告：往后道友但有所需，万里亦赴！」</p><div class='row'><button class='btn hot' onclick='voidRescueEchoChoose()'>收下剑符，了此善缘</button></div></div>";
  showModal(html);
}
function voidRescueEchoChoose(){
  closeModal();
  if(!P || P.ended || !P.alive) return;
  const m=(P.flags && P.flags.causality || {})["mijing_lx_03_c0"];
  if(!m || m.state!=="pending") return;
  echoMark("mijing_lx_03_c0");
  log("【虚空传讯】当年自空间褶皱救出的那队修士飞剑传书，感念昔年援手之恩——虚空一诺，至此圆满。","good");
  render(); save();
}
/* ============================ 正道碑铭·荒洞止戈（2026-11-09 晚间） ============================ */
function tryOrthodoxEcho(){
  if(!P || !P.alive || P.ended || P.realmIdx<6) return false;
  const m=((P.flags && P.flags.causality)||{})["wuming_ht_01_c0"];
  if(!m || m.state!=="pending" || P.year<=(m.t||1)) return false;
  if((P.flags._echoCd||0)>0) return false;
  if(Math.random()>=ECHO_BASE_RATE) return false;
  orthodoxEchoShow();
  return true;
}
function orthodoxEchoShow(){
  let html="<div class='story'><h2>🗡 正道碑铭 · 荒洞止戈</h2><p class='tag'>因果回响 · 扶危镇魔 · 昔日出手，今朝留名</p><p>你路过一处正道盟会驻地，见广场石碑上新刻了一列姓名，居首赫然是你的道号。几名年轻修士正驻足仰望，低声交谈：「当年荒洞道统出世、群魔环伺，若非这位前辈出手镇住场面，在场各宗长老怕是十不存一。」</p><p>驻地执事远远认出你，忙率众弟子躬身长揖，目送你踏云而过。</p><div class='row'><button class='btn hot' onclick='orthodoxEchoChoose()'>颔首而过，了此善缘</button></div></div>";
  showModal(html);
}
function orthodoxEchoChoose(){
  closeModal();
  if(!P || P.ended || !P.alive) return;
  const m=(P.flags && P.flags.causality || {})["wuming_ht_01_c0"];
  if(!m || m.state!=="pending") return;
  echoMark("wuming_ht_01_c0");
  log("【正道碑铭】昔年荒洞助正道镇魔之举，已被各宗刻石铭记——扶危止戈之因，今日回响。","good");
  render(); save();
}
/* ============================ 护山余荫·云澜安澜（2026-11-09 晚间） ============================ */
function trySectArrayEcho(){
  if(!P || !P.alive || P.ended || P.realmIdx<6) return false;
  const m=((P.flags && P.flags.causality)||{})["wuming_ht_03_c0_shan"];
  if(!m || m.state!=="pending" || P.year<=(m.t||1)) return false;
  if((P.flags._echoCd||0)>0) return false;
  if(Math.random()>=ECHO_BASE_RATE) return false;
  sectArrayEchoShow();
  return true;
}
function sectArrayEchoShow(){
  let html="<div class='story'><h2>🏔 护山余荫 · 云澜安澜</h2><p class='tag'>因果回响 · 临危护阵 · 一念回山，满门俱全</p><p>你自外归来，远远望见云澜宗护山大阵灵光流转，比昔年更加稳固。山门前两名值守小弟子正指着阵眼闲话：「听长老说，那年天劫异变、雷云压境，是祖师堂里那位老祖亲自回山坐镇三日，才替咱们满门挡下了灭顶之灾。」</p><p>山风拂过钟楼，传来一声清越悠长的钟鸣，似是整座山门在向你致意。</p><div class='row'><button class='btn hot' onclick='sectArrayEchoChoose()'>听钟入山，前尘心安</button></div></div>";
  showModal(html);
}
function sectArrayEchoChoose(){
  closeModal();
  if(!P || P.ended || !P.alive) return;
  const m=(P.flags && P.flags.causality || {})["wuming_ht_03_c0_shan"];
  if(!m || m.state!=="pending") return;
  echoMark("wuming_ht_03_c0_shan");
  log("【护山余荫】当年天劫前兆你回山主持大阵、护下满门弟子，如今云澜钟鸣悠长——护山之善，今日回响。","good");
  render(); save();
}
/** [DEV] 强制触发故犬之缘（大乘+前置自动补齐） */
function devDogEcho(){
  if(P.realmIdx<7){ P.realmIdx=7; log("[DEV] 境界已提至大乘","event"); }
  // ★ 2026-11-05 晚间：狗事件前置改成“真有妖兽阶灵犬”后，DEV 也要把犬补齐，
  //   否则弹出来的是幽灵狗；狐约不再是狗事件的前置，不再顺带种 fox_bond。
  if(!P.cave) P.cave={level:1,fields:[null,null],guests:[],beast:{id:"spiritDog",level:3,name:"灵犬"},array:null};
  if(!P.cave.beast || !P.cave.beast.id) P.cave.beast={id:"spiritDog",level:3,name:"灵犬"};
  else { P.cave.beast.level=Math.max(P.cave.beast.level||0,3); P.cave.beast.drained=false; }
  P.flags._echoCd=0; P.flags._echoDogDone=0;
  dogEchoShow();
}

/* ============================ 了断因果（最小可用版，2026-10-10） ============================
 * 大乘期终局清算。按已批准草案实现：走马灯列出全部 pending →
 * 一键斩尘缘（30%灵石+道心-1）/ 带因果飞升（转 chained，飞升评价降档）。
 * 注：此前只有草案无代码；为 DEV"一键大乘清算"按钮可用，此处补最小实现。 */
/* ============================ 了断因果 · 走马灯清算（大乘终局，2026-10-10） ============================
 * 独立函数，不污染突破逻辑。doBreak 仅在突破至大乘时调一次 settleCausality()。
 * 流程：走马灯卡片 → 斩尘缘（一键）/ 直面因果（逐条放下or带走） → 带走转 chained，快照给下一世。 */
var __settleDecisions={};   // 逐条确认暂存：{key: "release"|"carry"}
/* ★ 2026-11-03 下午：飞升 defer 标记（模块级，不落盘）——走马灯清算在"飞升前一刻"补触发时，
 * 三条确认路径（斩尘缘/直面因果/带因果飞升）走完后自动接 endGame("ascend")。
 * 不落盘：读档/崩溃中断后靠"仍有 pending 因果"重触发，避免脏标记把玩家卡在渡劫。 */
var __ascendDeferred=false;
/** 是否还有未了因果（pending）：飞升前清算的触发条件 */
function hasPendingCausality(){
  const cm=(P&&P.flags&&P.flags.causality)||{};
  return Object.keys(cm).some(function(k){ return cm[k]&&cm[k].state==="pending"; });
}
/** 飞升前清算确认后的统一收尾：defer 的飞升在此接续 */
function __afterSettleMaybeAscend(){
  if(__ascendDeferred){ __ascendDeferred=false; endGame("ascend"); }
}
function settleCausality(){
  sfx("karmaEcho");   // ★ 2026-11-01 音效：因果清算 → 编钟宿命音
  guideShow("settle","⚖️ 飞升前夕，了断因果",
    "你已至大乘，飞升之前须先了断尘缘。往事将如走马灯般闪过——你可以【斩尘缘】一刀两断（耗30%灵石，道心-1），也可以【直面因果】逐条放下或带走。带走的因果将影响飞升评价，并随你转世。",
    null,null);
  const cm=P.flags.causality||{};
  const pend=Object.keys(cm).filter(function(k){ return cm[k]&&cm[k].state==="pending"; });
  if(!pend.length){ log("【了断因果】尘缘已尽，无因可了，道心澄澈。","good"); return; }
  __settleDecisions={};
  const kindName={shan:"善缘",sha:"恶因",qian:"亏欠",dao:"道缘"};
  let html="<div class='story'><h2>了断因果</h2><p class='tag'>大乘期 · 飞升前 · 未了之因 "+pend.length+" 段</p>";
  html+="<p>你静坐云端，往事如走马灯般闪过——每一张，都是你亲手写下的因。</p>";
  pend.forEach(function(k){
    const m=cm[k];
    html+="<div class='card' style='margin:6px 0;padding:8px'>"
      +"<p style='margin:0 0 4px'><b>「"+(m.note||"一段因果")+"」</b></p>"
      +"<p class='tag' style='margin:0'>"+(kindName[m.kind]||m.kind)+" · "+markTimeText(m)+"</p></div>";
  });
  html+="<div class='row' style='margin-top:8px'><button class='btn hot' onclick='settleCut()' title='耗 30% 灵石，道心-1，一刀两断'>【斩尘缘】一刀两断</button></div>";
  html+="<div class='row'><button class='btn' onclick='settleFace()' title='逐条确认：放下或带走'>【直面因果】逐条了断</button></div>";
  html+="<div class='row'><button class='btn' onclick='settleCarry()' title='全部未了因果转 chained：飞升评价降档，来世再了'>【带因果飞升】全部带走</button></div></div>";
  showModal(html);
  log("【了断因果】"+pend.length+" 段未了之因如走马灯般闪过——斩，还是直面？","event");
}
/** 直面因果：逐条确认（放下 →echoed / 带走 →chained） */
function settleFace(){
  const cm=P.flags.causality||{};
  const pend=Object.keys(cm).filter(function(k){ return cm[k]&&cm[k].state==="pending"; });
  if(!pend.length){ closeModal(); log("【了断因果】尘缘已尽。","good"); return; }
  const kindName={shan:"善缘",sha:"恶因",qian:"亏欠",dao:"道缘"};
  let html="<div class='story'><h2>直面因果</h2><p class='tag'>逐条了断：放下则了，带走则 chained 随身</p>";
  pend.forEach(function(k){
    const m=cm[k], d=__settleDecisions[k];
    html+="<div class='card' style='margin:6px 0;padding:8px'>"
      +"<p style='margin:0 0 4px'><b>「"+(m.note||"一段因果")+"」</b></p>"
      +"<p class='tag' style='margin:0 0 6px'>"+(kindName[m.kind]||m.kind)+" · "+markTimeText(m)+"</p>"
      +"<div class='row'>"
      +"<button class='btn' style='"+(d==="release"?"opacity:1;border:2px solid var(--gold)":"opacity:.7")+"' onclick='settleFaceDecide(\""+k+"\",\"release\")'>放下</button>"
      +"<button class='btn' style='"+(d==="carry"?"opacity:1;border:2px solid var(--red)":"opacity:.7")+"' onclick='settleFaceDecide(\""+k+"\",\"carry\")'>带走</button>"
      +"</div></div>";
  });
  const decided=pend.filter(function(k){ return __settleDecisions[k]; }).length;
  if(decided===pend.length)
    html+="<div class='row' style='margin-top:8px'><button class='btn hot' onclick='settleFaceConfirm()'>确认了断（"+pend.length+" 段）</button></div>";
  else
    html+="<p class='tag'>已决 "+decided+" / "+pend.length+"，全部决断后方可确认。</p>";
  html+="<div class='row'><button class='btn' onclick='settleCausality()'>返回</button></div></div>";
  showModal(html);
}
/** 记录单条决断（不关弹窗，可连续点） */
function settleFaceDecide(key, decision){
  __settleDecisions[key]=decision;
  settleFace();
}
/** 确认了断：放下→echoed，带走→chained + 快照给下一世 */
function settleFaceConfirm(){
  const cm=P.flags.causality||{};
  let nRelease=0, nCarry=0;
  Object.keys(__settleDecisions).forEach(function(k){
    const m=cm[k];
    if(!m||m.state!=="pending") return;
    if(__settleDecisions[k]==="carry"){
      m.state="chained"; nCarry++;
      if(!Array.isArray(REBIRTH.chainedCausality)) REBIRTH.chainedCausality=[];
      // ★ 快照时剥离"前世未了："前缀（恢复时统一加，避免多世叠加）
      const snapNote=(m.note||"").replace(/^前世未了：/, "");
      REBIRTH.chainedCausality.push({key:k, kind:m.kind, note:snapNote, t:m.t, life:m.life, gen:(m.gen||0)+1});
    } else {
      m.state="echoed"; nRelease++;
    }
  });
  // ★ 2026-11-03 下午：累加口径——大乘清算带走 N 段、渡劫前又带走 M 段时，评价按 N+M 降档，
  //   与 REBIRTH.chainedCausality 的去重累加保持一致（单次清算时 (0)+nCarry，与旧口径等价）。
  P.flags._ascendChained=(P.flags._ascendChained||0)+nCarry;
  __settleDecisions={};
  closeModal();
  log("【直面因果】放下 "+nRelease+" 段，带走 "+nCarry+" 段。"+(nCarry?"带走的因果将随你飞升，天道有感，飞升评价降档；来世亦不得解脱。":"尘缘已尽，一身轻松。"), nCarry?"event":"good");
  try{ saveRebirth(); }catch(e){}
  render(); save();
  __afterSettleMaybeAscend();
}
function settleCut(){
  closeModal();
  const cm=P.flags.causality||{};
  let n=0;
  Object.keys(cm).forEach(function(k){ if(cm[k]&&cm[k].state==="pending"){ cm[k].state="echoed"; n++; } });
  const cost=Math.round((P.stone||0)*0.3);
  P.stone=Math.max(0,(P.stone||0)-cost); P.heart=(P.heart||0)-1;
  log("【斩尘缘】你挥剑斩去 "+n+" 段尘缘，耗灵石 "+cost+"，道心 -1。自此一身轻松，可登天门。","good");
  render(); save();
  __afterSettleMaybeAscend();
}
/** 带因果飞升（一键全部带走）：pending→chained，飞升评价降档，来世再了。
 *  快照口径与 settleFaceConfirm / doRebirth 兜底一致（gen+1、剥离"前世未了："前缀、去重）。 */
function settleCarry(){
  closeModal();
  const cm=P.flags.causality||{};
  let n=0;
  Object.keys(cm).forEach(function(k){ if(cm[k]&&cm[k].state==="pending"){ cm[k].state="chained"; n++; } });
  // ★ 2026-11-03 下午：累加口径（同 settleFaceConfirm），多次清算时评价按累计带走段数降档。
  P.flags._ascendChained=(P.flags._ascendChained||0)+n;
  syncChainedToRebirth();
  try{ saveRebirth(); }catch(e){}
  log("【带因果飞升】"+n+" 段因果未断，你选择带着它们飞升——天道有感，飞升评价降档。","event");
  render(); save();
  __afterSettleMaybeAscend();
}
/** chained 标记同步进 REBIRTH.chainedCausality（去重；gen+1；剥离"前世未了："前缀防多世叠加）。
 *  供 settleCarry 与 doRebirth 兜底共用，同一口径。 */
function syncChainedToRebirth(){
  try{
    const cm=(P.flags&&P.flags.causality)||{};
    if(!Array.isArray(REBIRTH.chainedCausality)) REBIRTH.chainedCausality=[];
    Object.keys(cm).forEach(function(k){
      const m=cm[k];
      if(m&&m.state==="chained"){
        const exists=REBIRTH.chainedCausality.some(function(sx){ return sx.key===k; });
        if(!exists){ const _sn=(m.note||"").replace(/^前世未了：/, ""); REBIRTH.chainedCausality.push({key:k, kind:m.kind, note:_sn, t:m.t, life:m.life, gen:(m.gen||0)+1}); }
      }
    });
  }catch(e){}
}

/* ============================ 开发者控制台（DEV Console，2026-10-10 重构） ============================
 * 仅 DEV_MODE（URL ?dev=1）可见，正式版完全不可见。
 * 左下角悬浮按钮 #devFab → devFabOpen() 弹出分组模态框（2026-10-10 重构：原角色页 <details> 已移除）。 */
/* ★ DEV 控制台已移至左下角悬浮按钮（2026-10-10），此函数保留空实现防外部调用报错 */
function devConsoleHtml(){ return ""; }
/** DEV 悬浮按钮点击 → 弹出分组模态框（复用 showModal） */
function devFabOpen(){
  if(typeof DEV_MODE==="undefined" || !DEV_MODE) return;
  const B=function(label,fn,title){
    return "<button class='btn' style='font-size:13px;margin:3px;padding:8px 10px' onclick='"+fn+"' title='"+title+"'>"+label+"</button>";
  };
  const G=function(name){ return "<div style='margin:10px 0 4px'><b style='color:var(--gold)'>"+name+"</b></div><div>"; };
  // 只让外层 .modal 负责滚动，避免手机端双层滚动导致底部“关闭”按钮难以触达。
  let h="<div class='story'><h2>🛠️ 开发者控制台</h2>";
  // —— 境界调整 ——
  h+=G("【境界调整】");
  [[0,9,"炼气9层"],[1,3,"筑基大圆满"],[2,3,"结丹大圆满"],[3,3,"元婴大圆满"],
   [4,3,"化神大圆满"],[5,3,"炼虚大圆满"],[6,3,"合体大圆满"],[7,0,"大乘初期"]].forEach(function(r){
    h+=B(r[2],"devGotoRealm("+r[0]+","+r[1]+");closeModal()","境界→"+r[2]);
  });
  h+="</div>";
  // —— 因果测试 ——
  h+=G("【因果测试】");
  h+=B("触发青丘小狐","devForceFox();closeModal()","强制弹出青丘小狐");
  h+=B("触发故犬之缘","devForceDog();closeModal()","强制弹出故犬之缘");
  h+=B("重置青丘小狐","devResetFox();closeModal()","清除狐线标记+冷却");
  h+=B("触发前世回响","devForceCarriedEcho()","前世回响界面（已自带 closeModal 逻辑）");
  h+=B("强置四种标记","devPlantMarkMenu()","shan/sha/dao/qian 各 1 个");
  h+=B("清空pending","devClearPending();closeModal()","全部→echoed");
  h+=B("显示所有标记","devShowMarks()","弹窗列出 causality 详情");
  h+="</div>";
  // —— 战斗辅助（控制台备份，战斗中另有专区） ——
  h+=G("【战斗辅助】<span style='font-size:11px;color:var(--dim)'>（战斗中另有专区，此处为备份）</span>");
  h+=B("一击必杀","devCombatKill();closeModal()","战斗中：敌方血量清零");
  h+=B("瞬间脱战","devCombatFlee();closeModal()","战斗中：平局脱战");
  h+="</div>";
  // —— 结算与飞升 ——
  h+=G("【结算与飞升】");
  h+=B("一键大乘清算","devSettle()","了断因果走马灯");
  h+=B("一键飞升","devAscend();closeModal()","endGame(ascend)");
  h+=B("一键天灵根","devSetTianRoot();closeModal()","本世改天灵根");
  h+=B("洞府测试资粮","devCaveTest();closeModal()","3万石/200贡献/草/妖丹");
  h+="</div>";
  // —— 数据（商业数据，仅开发者可见） ——
  h+=G("【数据】");
  h+=B("数据看板","statsMenu()","广告触发次数/eCPM/预估收益（仅 DEV）");
  h+="</div>";
  h+="<div class='row' style='margin-top:12px'><button class='btn hot' onclick='closeModal()'>关闭</button></div></div>";
  showModal(h);
}
/** DEV 悬浮按钮可见性（仅 DEV_MODE） */
function devFabRefresh(){
  try{
    const f=document.getElementById("devFab");
    if(f) f.style.display=(typeof DEV_MODE!=="undefined"&&DEV_MODE)?"flex":"none";
  }catch(e){}
}
/** 一键直达境界（DEV）：境界/修为/资粮一步到位
 * （2026-10-27 晚间：旧 devMaxJindan / devHuashenEcho / devFoxEcho 已删——
 *  10-10 控制台重构后面板不再引用它们，境界跳转走本函数、青丘触发走 devForceFox；勿复加） */
function devGotoRealm(ri, stage){
  if(!P||P.ended) return;
  P.realmIdx=ri; P.stage=stage;
  P.exp=Engine.expNeed(ri, stage);
  P.stone=99999; P.contrib=999;
  P.lifeMax=Math.max(LIFE_MAX[ri]||500, P.lifeMax); P.life=P.lifeMax;
  P.bottle.level=9;
  log("[DEV] 已直达 <b>"+Engine.realmName(ri,stage)+"</b>，修为拉满，资粮备足。","event");
  render(); buildTabs(); save();
}
/** [DEV] 强制触发青丘小狐（无视权重/冷却/境界） */
function devForceFox(){
  if(!P||P.ended) return;
  if(!hasCausalityKind("shan")) plantMark("saved_spirit_dog","shan","DEV强置：前世曾救灵犬");
  P.flags._echoCd=0; P.flags._echoFoxDone=0;
  if(!P.flags.causality["fox_fate"]) plantMark("fox_fate","shan","化神期历练途中遇青丘小狐");
  foxEchoShow(); render();
}
/** [DEV] 强制触发故犬之缘（无视权重/冷却/境界） */
function devForceDog(){ if(!P||P.ended) return; devDogEcho(); render(); }
let _devMarkN=0;
/** [DEV] 强置因果标记：选 kind */
function devPlantMarkMenu(){
  let html="<div class='story'><h2>[DEV] 强置因果标记</h2><p class='tag'>各强置 1 个 pending 标记（note=DEV测试标记）</p>";
  ["shan","sha","dao","qian"].forEach(function(k){
    html+="<div class='row'><button class='btn' onclick='devPlantMarkGo(\""+k+"\")'>强置 "+k+" 标记</button></div>";
  });
  html+="</div>";
  showModal(html);
}
function devPlantMarkGo(kind){
  closeModal();
  _devMarkN++;
  const key="dev_"+kind+"_"+_devMarkN;
  plantMark(key, kind, "DEV测试标记（"+kind+"）");
  log("[DEV] 已强置 "+kind+" 标记："+key+"（pending）。","event");
  render(); save();
}
/** [DEV] 清空全部 pending（模拟清算完成） */
function devClearPending(){
  if(!P||!P.flags||!P.flags.causality) return;
  let n=0;
  Object.keys(P.flags.causality).forEach(function(k){
    if(P.flags.causality[k]&&P.flags.causality[k].state==="pending"){ P.flags.causality[k].state="echoed"; n++; }
  });
  log("[DEV] 已清空 "+n+" 个 pending 标记（→echoed，模拟清算完成）。","event");
  render(); save();
}
/** [DEV] 强制触发前世回响（无视年份/境界） */
function devForceCarriedEcho(){
  if(!P||P.ended) return;
  if(!hasCarriedPending()){
    plantMark("dev_carried","qian","DEV测试：前世欠下的一笔债");
    P.flags.causality["dev_carried"].carried=true;
    log("[DEV] 已补一个 carried 标记：dev_carried。","event");
  }
  carriedEchoShow();
  render();
}
/** [DEV] 显示全部因果标记详情 */
function devShowMarks(){
  const cm=(P&&P.flags&&P.flags.causality)||{};
  const keys=Object.keys(cm);
  let html="<div class='story'><h2>[DEV] 因果标记一览</h2><p class='tag'>共 "+keys.length+" 个</p>";
  if(!keys.length) html+="<p>（无）</p>";
  keys.forEach(function(k){
    const m=cm[k];
    html+="<p style='font-size:12px;border-bottom:1px solid var(--line);padding:4px 0'>"
      +"<b>"+k+"</b> · "+m.kind+" · "+m.state
      +" · t="+(m.t==null?"-":m.t)+" · life="+(m.life==null?"-":m.life)+" · gen="+(m.gen==null?"-":m.gen)
      +"<br><span class='tag'>"+(m.note||"")+"</span></p>";
  });
  html+="<div class='row'><button class='btn' onclick='closeModal()'>关闭</button></div></div>";
  showModal(html);
}
/** [DEV] 重置青丘小狐标记（反复测试同一条线用） */
function devResetFox(){
  if(!P||P.ended) return;
  const cm=P.flags.causality||{};
  ["fox_fate","fox_bond"].forEach(function(k){ if(cm[k]) delete cm[k]; });
  P.flags._echoFoxDone=0;
  P.flags._echoCd=0;
  log("[DEV] 青丘小狐已重置：fox_fate/fox_bond 标记清除，冷却清零，可重新触发同一条线。","event");
  render(); save();
}
/** [DEV] 一键大乘清算 */
function devSettle(){ if(!P||P.ended) return; settleCausality(); }
/** [DEV] 一键飞升（验证快照） */
function devAscend(){
  if(!P||P.ended) return;
  P.realmIdx=8; P.stage=0; P.exp=20000000;   // 渡劫期，修为拉满
  P.lifeMax=Math.max(30000,P.lifeMax); P.life=P.lifeMax;
  snapshotCausality();                        // ★ 飞升前快照（验证用）
  const n=(REBIRTH.carryCausality||[]).length;
  log("[DEV] 飞升前快照："+n+" 个 pending 因果已存入轮回。","event");
  endGame('ascend');
}

/* ============================ 跨世因果携带（Phase 2，2026-10-10） ============================
 * 快照：doRebirth 删档前，把本世 pending 标记按 dao>shan>qian>sha 取前 5 存入 REBIRTH；
 * 恢复：newGame 开局读回（t=1 今生元年，life 保留原世次），消费制（恢复即清空）。
 * 防套娃：只带 pending（echoed 落车）；gen+1/世；gen≥3 的回响只了断不种新因。 */
function snapshotCausality(){
  if(!P || !P.flags) return;
  const cm=P.flags.causality||{};
  const prio={dao:0, shan:1, qian:2, sha:3};
  const list=Object.keys(cm).filter(function(k){
    return cm[k] && cm[k].state==="pending";
  }).map(function(k){
    return { key:k, kind:cm[k].kind, note:cm[k].note,
             life:(typeof cm[k].life==="number"?cm[k].life:0),
             gen:(typeof cm[k].gen==="number"?cm[k].gen:0) };
  }).sort(function(a,b){
    const pa=(prio[a.kind]==null?9:prio[a.kind]), pb=(prio[b.kind]==null?9:prio[b.kind]);
    if(pa!==pb) return pa-pb;
    const cm2=P.flags.causality||{};
    return ((cm2[a.key]&&cm2[a.key].t)||0)-((cm2[b.key]&&cm2[b.key].t)||0);
  });
  REBIRTH.carryCausality=list.slice(0,5);
  rebirthSave(REBIRTH);
}
/** 了断因果"带走"的标记：新世恢复为 pending（前世未了，今生再了） */
function restoreChainedCausality(){
  const list=(typeof REBIRTH!=="undefined"&&REBIRTH.chainedCausality)||[];
  if(!list.length) return;
  if(!P.flags.causality) P.flags.causality={};
  list.forEach(function(s){
    const key="carried_"+s.key;
    if(P.flags.causality[key]) return;
    const rawNote=s.note||"一段因果";
    // ★ 防重复前缀：多世连续带走时，快照的 note 可能已带"前世未了："
    const note=rawNote.indexOf("前世未了：")===0 ? rawNote : "前世未了："+rawNote;
    P.flags.causality[key]={t:1, life:REBIRTH.rebirths||1, gen:s.gen||1, kind:s.kind, state:"pending",
      note:note, vague:true, carried:true};
  });
  REBIRTH.chainedCausality=[];
  try{ saveRebirth(); }catch(e){}
}
/** 新世恢复因果（newGame 调用） */
function restoreCausality(){
  const carry=(REBIRTH&&Array.isArray(REBIRTH.carryCausality))?REBIRTH.carryCausality:[];
  if(!carry.length) return;
  if(!P.flags.causality || typeof P.flags.causality!=="object") P.flags.causality={};
  const validKind={shan:1, sha:1, dao:1, qian:1};
  let n=0;
  carry.forEach(function(c){
    if(!c || !c.key || !validKind[c.kind]) return;          // 非法条目丢弃（防手改档）
    if(P.flags.causality[c.key]) return;                     // 幂等
    P.flags.causality[c.key]={ t:1, realm:0, kind:c.kind, state:"pending",
      note:String(c.note||""), life:(typeof c.life==="number"?c.life:0),
      gen:(typeof c.gen==="number"?c.gen+1:1), vague:true, carried:true };
    n++;
  });
  REBIRTH.carryCausality=[];                                  // 消费制
  rebirthSave(REBIRTH);
  if(n>0) log("<span class='gold'>【前世因果】</span>"+n+" 段未了之因随你入轮回——前世种下的因，今生会来相见。","event");
}
/** 回响新因代数是否已达上限（三代而止：只了断，不再种新因） */
function causalityGenCapped(mark){
  return !!mark && (typeof mark.gen==="number") && mark.gen>=3;
}

/* ============================ 道誓应验（Phase 2 第二批，2026-10-10） ============================
 * 底线：违背必须是玩家亲手选的功利分支，永不自动判定。钩子只埋在 data.js 的
 * choice.breakOath=true 分支里，由 pickChoice 触发。 */
/** 玩家是否立过"守此世之人"道誓且未违背 */
function hasOathGuard(){
  const cm=P.flags.causality||{};
  return !!(cm["oath_guard"] && cm["oath_guard"].state==="pending");
}
/** 玩家是否处于"违背道誓"状态（心魔劫前置） */
function hasOathBroken(){
  const cm=P.flags.causality||{};
  return !!(cm["oath_broken"] && cm["oath_broken"].state==="pending");
}
/** 心魔劫 debuff 强度（%，阶梯：10→7→5→0） */
function oathDebuffPct(){
  if(!hasOathBroken()) return 0;
  const m=P.flags.causality["oath_broken"];
  return (typeof m.strength==="number")?m.strength:10;
}
/** 违背道誓（仅由功利抉择分支调用） */
function breakOathIfSworn(){
  if(!hasOathGuard()) return false;
  echoMark("oath_guard");   // 以"违背"的方式了断旧誓
  plantMark("oath_broken","sha","违背炼气期所立道誓");  /* ★ 2026-10-29 上午正名：道誓立于炼气期 c12「玄玉低语」，非金丹期 */
  const m=P.flags.causality["oath_broken"];
  if(m) m.strength=10;      // 初始压制 -10%
  log("【誓言蒙尘】你亲手违背了当年「守此世之人」的道誓。识海深处，似有什么悄然滋生……","bad");
  return true;
}
/** 心魔劫（合体→大乘叩关前置）：镜像之敌，败不死；胜负皆削减一档 debuff */
function startInnerDemon(onWin){
  const deb=oathDebuffPct();
  log("【心魔劫】你闭目叩关，识海中却浮现一张熟悉的脸——那是你违背誓言那天的自己。它笑着，用的全是你的招式：「道友，欠的债，该还了。」"+(deb>0?"（道心有缺：全属性 -"+deb+"%）":""),"bad");
  startCombat(1.0, "心魔·背誓之影", function(win){
    const cm=P.flags.causality||{}, m=cm["oath_broken"];
    if(m && m.state==="pending"){
      const tiers=[10,7,5,0];
      const cur=(typeof m.strength==="number")?m.strength:10;
      const idx=tiers.indexOf(cur);
      m.strength=(idx>=0 && idx<tiers.length-1)?tiers[idx+1]:0;   // ★ 阶梯消退：胜负皆削减一档
      if(win){
        echoMark("oath_broken");
        log("【斩心魔】你直面了自己的背叛，一剑斩去心头之影。誓言之尘，今日洗尽。","good");
      } else if(m.strength<=0){
        echoMark("oath_broken");
        log("【屡败屡战】三度直面心魔而不退，你以不屈之心洗尽了誓言之尘。心魔散去，道心反更坚定。","good");
      } else {
        log("【心魔未灭】你败下阵来，心魔却也被你的直面之勇削弱（压制降至 -"+m.strength+"%）。调养之后，可再战。","event");
      }
    }
    save(); render();
    if(win && typeof onWin==="function") onWin();
  }, "boss");   // ★ 2026-11-01 Phase2：心魔劫按首领规格（多回合拉锯）
  if(CB){ CB.noDeath=true; CB.oathDebuff=deb;   // 败不死；debuff 快照
    if(deb>0){ CB.myAtk=Math.max(1,Math.round(CB.myAtk*(1-deb/100)));
      CB.hpMax=Math.max(1,Math.round(CB.hpMax*(1-deb/100))); CB.hp=CB.hpMax; } }
}

/* ============================ 自动挂机 ============================ */
/*
 * 设计要点：
 * 1. 解锁门槛（满足其一）：炼气期达 9 层（圆满）；完成一次门派任务。双通道避免卡死。
 * 2. 挂机效率（0.3）刻意远低于手动，在线手动更划算，挂机只作离线/后台补充，不主导玩法。
 * 3. 离线收益上限 8 小时，低于 60 秒不计；系统时间回退不产生负收益。
 * 4. 收益采用小数累积，避免低速率被取整抹平（否则每秒 <1 的收益永远为 0）。
 */
/* ---------- 自动挂机：玄玉瓶代你吐纳（离线放置） ----------
 * 解锁后玄玉瓶自行运转：在线每秒结算收益，离线（切后台/关页面）照常累积，
 * 归来一键收取（上限 8 小时）。
 * 解锁条件（满足其一）：炼气期达 9 层（圆满）；完成一次门派任务。 */
const IDLE_STAGE_GATE = 9;                 // 解锁门槛：炼气期 9 层（圆满）
                                             // ★ 2026-11-13 上午：原 10 层不可达——REALMS[0].max=9，stage 恒≤9，
                                             //   旧门槛只能靠门派任务/突破解锁，见 probe_idle_pacing.js §E；改 9 层与 max 对齐。
/** 离线收益上限（秒）：8 小时 */
const OFFLINE_CAP_SEC = Engine.TUNE.OFFLINE_CAP_SEC;
/** 离线收益最小计算阈值（秒）：低于 60 秒不计收益，防止频繁切换刷收益 */
const OFFLINE_MIN_SEC = Engine.TUNE.OFFLINE_MIN_SEC;
/** 挂机效率系数：挂机速率 ≈ 手动理论速率 × 0.3 × 玄玉瓶等级系数（挂机仅作补充，不主导玩法） */
const IDLE_EFFICIENCY = Engine.TUNE.IDLE_EFFICIENCY;
/** 折算基准：游戏内 1 年 ≈ 20 秒挂机时间 */
const SEC_PER_GAME_YEAR = Engine.TUNE.SEC_PER_GAME_YEAR;

let IDLE = idleNewState();
function idleNewState(){
  const t=Date.now();
  return {lastTick:t, lastOnline:t, lastLogout:t, unlocked:false, enabled:false, expFrac:0, stoneFrac:0, pending:null};
}
/** 门槛判定（满足其一即解锁）：已过炼气期；炼气期达 9 层（圆满）；完成过门派任务 */
function idleIsUnlocked(){
  if(!P) return false;
  if(P.realmIdx >= 1) return true;                              // 已踏入筑基（炼气已圆满）
  if(P.realmIdx===0 && P.stage>=IDLE_STAGE_GATE) return true;   // 炼气期 9 层（圆满）
  if((P.flags.sectTaskDone||0) >= 1) return true;               // 完成过门派任务
  return false;
}

/** 门槛进度（UI 用）：炼气层数映射 0~90%（达 9 层或完成任务即解锁，不会落到未解锁分支） */
function idleProgress(){
  const unlocked = idleIsUnlocked();
  if(unlocked) return {unlocked:true, current:realmName(), target:"自动挂机", percent:100, remain:"已解锁"};
  const isQi = (P.realmIdx===0);
  const pct = isQi ? Math.min(90, Math.floor((P.stage-1)/(IDLE_STAGE_GATE-1)*90)) : 0;
  const remain = isQi
    ? "再升 "+Math.max(0,IDLE_STAGE_GATE-P.stage)+" 层即可（或完成一次门派任务）"
    : "已达门槛 · 可挂机";
  return {unlocked:false, current:realmName(), target:"炼气期 "+IDLE_STAGE_GATE+" 层 / 门派任务", percent:pct, remain:remain};
}
/** 挂机速率：每秒收益（随境界、灵根、玄玉瓶重数成长） */
/* —— 挂机速率公式已迁移至 engine.js；此处保留同名薄封装 —— */
function idleRate(){
  if(!IDLE.unlocked || !P) return {exp:0, stone:0};
  // 游戏内「年收益」-> 每秒收益；玄玉瓶重数为线性成长系数（1~9 重）
  const r=Engine.calcIdleRate({
    realmIdx:P.realmIdx, rootKey:P.root, rebirthBonus:rebirthSpeedBonus(),
    bottleLevel:P.bottle.level, blessing:P.blessing>0,
    secPerYear:SEC_PER_GAME_YEAR, efficiency:IDLE_EFFICIENCY,
  });
  // ★ 洞府二期：聚灵阵加成（只作用于修为）+ 灵犬挂机被动；加算防叠超（灵力尽失时被动失效）
  if(P.cave){
    const drained=!!(P.cave.beast&&P.cave.beast.drained);
    const aMult=Engine.caveArrayMult(P.cave.array);
    if(aMult>0){
      const bp=Engine.beastPassive(P.cave.beast?P.cave.beast.level:0);
      const beastB=(P.cave.beast&&P.cave.beast.id&&!drained&&bp.arrayMult)?(bp.arrayMult-1):0;  // 灵犬镇守：阵效加算
      r.exp=r.exp*(1+aMult+beastB);
    }
    const ip=Engine.beastPassive(P.cave.beast?P.cave.beast.level:0);
    if(P.cave.beast&&P.cave.beast.id&&!drained&&ip.idleMult) r.exp=r.exp*ip.idleMult;
    if(P.cave.dogWard) r.exp=r.exp*1.05;   // ★ 故犬之缘·灵犬守山：挂机修为 +5%
  }
  return r;
}
/** 发放收益（小数累积，避免低速率被 floor 归零） */
function idleApply(rawExp, rawStone){
  IDLE.expFrac += rawExp; IDLE.stoneFrac += rawStone;
  const e=Math.floor(IDLE.expFrac), s=Math.floor(IDLE.stoneFrac);
  if(e>0){ IDLE.expFrac-=e; P.exp+=e; }
  if(s>0){ IDLE.stoneFrac-=s; P.stone+=s; }
}
/** 在线心跳：结算自上次以来的收益 */
function idleTick(){
  if(!P || P.ended) return {exp:0, stone:0, seconds:0};
  const now=Date.now();
  if(!IDLE.unlocked || !IDLE.enabled){
    IDLE.lastTick=now; IDLE.lastOnline=now; return {exp:0, stone:0, seconds:0};
  }
  let dt=(now-IDLE.lastTick)/1000;
  if(dt<=0){ IDLE.lastTick=now; IDLE.lastOnline=now; return {exp:0, stone:0, seconds:0}; }
  dt=Math.min(dt, 3600);                 // 单次结算上限 1 小时，防后台久挂一次性爆收益
  const rate=idleRate();
  const rawExp=rate.exp*dt, rawStone=rate.stone*dt;
  idleApply(rawExp, rawStone);
  IDLE.lastTick=now; IDLE.lastOnline=now;
  if(rawExp>0) checkLevelUp();
  return {exp:Math.floor(rawExp), stone:Math.floor(rawStone), seconds:dt};
}
/** 计算离线收益（不发放） */
function idleCalcOffline(){
  if(!IDLE.unlocked || !P) return {seconds:0, exp:0, stone:0, capped:false};
  // 离线收益核心计算见 Engine.calcOffline（engine.js，纯函数）
  return Engine.calcOffline({
    nowMs:Date.now(), lastOnlineMs:IDLE.lastOnline,
    rate:idleRate(), capSec:OFFLINE_CAP_SEC, minSec:OFFLINE_MIN_SEC,
  });
}
/** 广告加速：立即获得 2 小时挂机收益 */
function idleBoost(){
  // ★ 2026-11-08 晚间：死后不发加速收益（按钮本身已在 guard() 之后，此处是漏斗层兜底）
  if(!P || P.ended || !P.alive) return {exp:0, stone:0};
  const rate=idleRate();
  const sec=7200, exp=rate.exp*sec, stone=rate.stone*sec;
  idleApply(exp, stone);
  IDLE.lastTick=Date.now();
  checkLevelUp();
  return {exp:Math.floor(exp), stone:Math.floor(stone)};
}
/** 切换挂机开关 */
function idleToggle(){
  if(!IDLE.unlocked) return false;
  IDLE.enabled=!IDLE.enabled;
  IDLE.lastTick=Date.now();
  return IDLE.enabled;
}
/** 尝试解锁：达到门槛则置位并返回 true（用于弹出一次引导） */
function idleTryUnlock(){
  if(IDLE.unlocked || !P) return false;
  if(idleIsUnlocked()){
    IDLE.unlocked=true; IDLE.enabled=true;   // 解锁后默认开启
    log("【挂机解锁】你已修行初成（炼气小成或门派有功），可开启<b>自动挂机</b>，玄玉瓶将代你吐纳，离线亦有进益。","good");
    idleUnlockDialog();
    return true;
  }
  return false;
}
/** 文本进度条 */
function idleBar(pct){
  const n=Math.max(0,Math.min(10,Math.round(pct/10)));
  let s="";
  for(let i=0;i<10;i++) s += (i<n?"█":"░");
  return s;
}

/* ---------- 挂机界面 ---------- */
function idleMenu(){
  if(!guard())return;
  if(!IDLE.unlocked){ idleLockedDialog(); return; }
  const rate=idleRate();
  const g=idleCalcOffline();
  // 2026-10-23：面板也要认挂账——自动结算后 lastOnline 已推进，实时测算≈0，
  // 光看 g 会把"待收离线"显示成 0、连领取按钮都不给，挂账的钱只能干瞪眼。
  const pend=(IDLE.pending && IDLE.pending.exp>0)?IDLE.pending:null;
  let html=MODAL_X+"<h2>自动挂机</h2>";
  html+="<p class='tag'>玄玉瓶代你吐纳，效率约为手动修行的 <b>"+(IDLE_EFFICIENCY*10)+" 成</b>。在线时手动更划算，挂机宜作离线/后台之补。</p>";
  html+="<div class='stat-line'><span>状态</span><span>"+(IDLE.enabled?"<b class='mp'>挂机中</b>":"<span style='color:var(--dim)'>已暂停</span>")+"</span></div>";
  html+="<div class='stat-line'><span>当前速率</span><span>+"+rate.exp.toFixed(1)+" 修为 / +"+rate.stone.toFixed(1)+" 灵石 每秒</span></div>";
  html+="<div class='stat-line'><span>离线上限</span><span>"+(OFFLINE_CAP_SEC/3600)+" 小时</span></div>";
  if(pend){
    html+="<div class='stat-line'><span>待收离线</span><span class='mp'>+"+Engine.formatNumber(pend.exp)+" 修为 / +"+Engine.formatNumber(pend.stone)+" 灵石（闭关 "+idleFmtDur(pend.seconds)+"）</span></div>";
  } else if(g.seconds>0){
    html+="<div class='stat-line'><span>待收离线</span><span class='mp'>+"+Math.floor(g.exp)+" 修为 / +"+Math.floor(g.stone)+" 灵石（"+idleFmtDur(g.seconds)+"）</span></div>";
  }
  html+="<div class='row'>";
  html+="<button class='btn' onclick='idleToggleUI()'>"+(IDLE.enabled?"⏸ 暂停挂机":"▶ 开启挂机")+"</button>";
  if(pend || g.seconds>0) html+="<button class='btn hot' onclick='idleClaimEntry()'>🧺 收取离线收益</button>";
  if(!HIDE_AD_UI) html+="<button class='btn' onclick='idleBoostAd()'>📺 观广告 · 立得 2 小时收益</button>";   // ★ TG 渠道版隐藏
  html+="</div>";
  html+=MODAL_BACK;
  showModal(html);
}
function idleToggleUI(){
  idleToggle(); closeModal(); render(); idleMenu();
}
function idleBoostAd(){
  _adArmed="idle_boost"; showRewardedAd("idle_boost", function(){
    const r=idleBoost();
    log("<span class='gold'>【观广告加速】</span>灵气倒灌，瞬间获得 2 小时挂机收益：修为 +<b class='mp'>"+Engine.formatNumber(r.exp)+"</b>、灵石 +<b class='mp'>"+Engine.formatNumber(r.stone)+"</b>。","good");
    closeModal(); render();
  });
}
/** 未解锁时的引导弹窗 */
function idleLockedDialog(){
  const p=idleProgress();
  let html=MODAL_X+"<h2>自动挂机 · 尚未解锁</h2>";
  html+="<p class='tag'>修仙之路，先苦后甜。待你以双手亲历吐纳、炼丹、历练诸般法门，达到<b>"+p.target+"</b>时，玄玉瓶将自行运转，代你挂机修行。</p>";
  html+="<div class='stat-line'><span>当前境界</span><span>"+p.current+"</span></div>";
  html+="<div class='stat-line'><span>解锁进度</span><span class='mp'>"+idleBar(p.percent)+" "+p.percent+"%</span></div>";
  html+="<div class='stat-line'><span>还差</span><span>"+p.remain+"</span></div>";
  html+="<div class='row'><button class='btn' onclick='closeModal()'>继续手动修行</button></div>";
  showModal(html);
}
/** 解锁瞬间的醒目引导 */
function idleUnlockDialog(){
  let html=MODAL_X+"<h2 style='color:var(--gold)'>❖ 修行初成 · 解锁自动挂机 ❖</h2>";
  html+="<p class='tag'>玄玉瓶嗡鸣轻颤，一丝暖流自瓶身没入你的丹田——你已修行初成，可开启「自动挂机」了！</p>";
  html+="<ul class='list'>";
  html+="<li>挂机中，玄玉瓶代你持续吐纳，稳步积累修为与灵石（效率约为手动的 "+(IDLE_EFFICIENCY*10)+" 成）。</li>";
  html+="<li>即便离线，最多可累积 <b>"+(OFFLINE_CAP_SEC/3600)+" 小时</b> 收益，归来即可一键收取。</li>";
  html+="<li>但修士不可只依赖外物——<b>手动修行、突破境界，仍需你亲自抉择</b>。</li>";
  html+="</ul>";
  html+="<div class='row'><button class='btn hot' onclick='closeModal();render();idleMenu()'>▶ 立即进入挂机（已默认开启）</button></div>";
  showModal(html, true);
}
/** 待领取的离线收益快照：弹窗一旦打开就固定数值，
 *  避免心跳推进 lastOnline 后，玩家晚点几秒就领不到（或金额缩水）。 */
let idlePending=null;

/** 收菜弹窗：离线收益明细 + 领取 / 看广告 ×2 */
function idleHarvestDialog(){
  const g=idleCalcOffline();
  if(g.seconds<=0){ log("尚无可收取的离线收益（离线需满 1 分钟）。","event"); closeModal(); return; }
  idlePending=g;                       // ← 锁定快照
  const exp=Math.floor(g.exp), stone=Math.floor(g.stone);
  let html=MODAL_X+"<h2>闭关归来</h2>";
  html+="<p class='tag'>玄玉瓶自行运转，共获得修为：<b class='mp'>"+exp+"</b>，灵石：<b class='mp'>"+stone+"</b>。</p>";
  html+="<div class='stat-line'><span>闭关时长</span><span>"+idleFmtDur(g.seconds)+(g.capped?"（已达 "+(OFFLINE_CAP_SEC/3600)+" 小时上限）":"")+"</span></div>";
  html+="<div class='row'>";
  html+="<button class='btn hot' onclick='idleDoClaim(false)'>收下机缘</button>";
  if(!HIDE_AD_UI) html+="<button class='btn' onclick='idleDoClaim(true)'>📺 观看广告 · 离线收益翻倍（+"+(exp*2)+" / +"+(stone*2)+"，今日剩余 "+Math.max(0, AD_DOUBLE_DAILY_LIMIT-adDoubleUsed())+" 次）</button>";   // ★ TG 渠道版隐藏
  html+="</div>";
  html+="<div class='row'><button class='btn' onclick='closeModal()'>暂不收取</button></div>";
  showModal(html);
}
function idleDoClaim(doubled){
  sfx("morningBell");   // ★ 2026-11-01 音效：离线收益到账 → 晨钟
  // 用弹窗打开时锁定的快照发放，保证"看到的数字 = 拿到的数字"
  const g=idlePending||idleCalcOffline();
  if(!g || g.seconds<=0){ idlePending=null; closeModal(); return; }
  // ★ 2026-11-08 晚间：死后不再入账（快照作废、弹窗关掉）
  if(!P || P.ended || !P.alive){ idlePending=null; closeModal(); return; }
  const finish=function(mul){
    idleApply(g.exp*mul, g.stone*mul);
    const now=Date.now(); IDLE.lastOnline=now; IDLE.lastTick=now;
    idlePending=null;
    checkLevelUp();
    offlineSummaryLog(g.seconds, g.exp, g.stone, mul);
    floatText("闭关归来 · 修为+"+Engine.formatNumber(Math.floor(g.exp*mul))+" 灵石+"+Engine.formatNumber(Math.floor(g.stone*mul)),"good");
    closeModal(); render();
  };
  if(doubled){
    // 与自动结算弹窗的 offlineDoubleAd 同口径：每日限 3 次，看完广告才扣次数
    if(adDoubleUsed()>=AD_DOUBLE_DAILY_LIMIT){ toast("今日次数已用完", 2400); return; }
    _adArmed="idle_offline_x2"; showRewardedAd("idle_offline_x2", function(){
      if(adDoubleUsed()>=AD_DOUBLE_DAILY_LIMIT){ toast("今日次数已用完", 2400); return; }
      adDoubleConsume();
      finish(2);
    });
  } else {
    finish(1);
  }
}
function idleFmtDur(sec){
  const h=Math.floor(sec/3600), m=Math.floor((sec%3600)/60);
  if(h>0) return h+" 小时"+(m>0?m+" 分":"");
  return m+" 分钟";
}
/** 每秒心跳 */
let idleAccum=0, idleGainExp=0, idleGainStone=0, idleGainSec=0;
function idleHeartbeat(){
  if(!P || P.ended) return;
  if(isReadingJournal) return;   // 手札阅读中：跳过本次结算（不生成日志、不加修为），关闭手札后自动恢复
  const g=idleTick();
  if(g.exp<=0 && g.stone<=0){ idleLogEl=null; return; }   // 挂机停止：打断合并，下次恢复重新开条
  idleAccum+=g.seconds; idleGainSec+=g.seconds; idleGainExp+=g.exp; idleGainStone+=g.stone;
  if(idleAccum>=5){
    idleAccum=0;
    if(idleGainExp>0||idleGainStone>0){
      idleJournalLog(idleGainExp, idleGainStone, idleGainSec);   // 合并进手札最新一条挂机日志（原地更新）
    }
    idleGainExp=0; idleGainStone=0; idleGainSec=0; render();
  }
}
/* ---------- 自动挂机日志合并 ----------
 * 挂机持续期间不新增条目，原地更新手札最新一条「（自动挂机）」日志：修为/灵石累加，
 * 年份显示为区间（第A-B年，B 按 SEC_PER_GAME_YEAR 真实秒=玄玉瓶运转1游戏年换算）。
 * 任何其他日志写入或挂机停止都会打断合并 → 下次挂机日志重新开条；累计值与实际收益一致。 */
let idleLogEl=null;   // 当前可合并的挂机日志条目 DOM 引用（null=需重新开条）
let idleLogExp=0, idleLogStone=0, idleLogYearA=0, idleLogIdleSec=0;
function idleJournalLog(dExp, dStone, dSec){
  try{
    const body=$("#logBody");
    // 仅当该条目仍是手札末条时才原地更新，否则视为已被打断（兜底，正常由 log() 重置）
    const canMerge = !!(idleLogEl && body && idleLogEl.parentNode===body && body.lastElementChild===idleLogEl);
    if(!canMerge){ idleLogExp=0; idleLogStone=0; idleLogIdleSec=0; idleLogYearA=P.year; }
    idleLogExp+=dExp; idleLogStone+=dStone; idleLogIdleSec+=dSec;
    const yB=idleLogYearA+Math.floor(idleLogIdleSec/SEC_PER_GAME_YEAR);
    const yr=(yB>idleLogYearA? "第"+idleLogYearA+"-"+yB+"年" : "第"+idleLogYearA+"年")+" · "+realmName();
    const txt="（自动挂机）玄玉瓶自行运转，修为 +<b class='mp'>"+Engine.formatNumber(idleLogExp)+"</b>、灵石 +<b class='mp'>"+Engine.formatNumber(idleLogStone)+"</b>。";
    if(canMerge){
      idleLogEl.innerHTML="<div class='t'>"+yr+"</div><div>"+hlWords(txt)+"</div>";
      // 未读红点：与 log() 同规则——抽屉未打开时点亮（新信息提醒）
      try{ const dr=$("#logDrawer"); if(dr && !dr.classList.contains("show")){ const fab=$("#logFab"); if(fab) fab.classList.add("has-unread"); } }catch(e2){}
    } else {
      log(txt,"event");
      idleLogEl=body?body.lastElementChild:null;
    }
  }catch(e){ idleLogEl=null; }
}

/* ============================ 通用 ============================ */
function guard(){ if(P.ended){ log("此世已终，请重开。","bad"); return false;} return true; }
function showModal(html,noClose){
  const modal=$("#modal");
  modal.innerHTML=html;
  try{ modal.classList.toggle("fullscreen-shell", !!(modal.querySelector && modal.querySelector(".modal-fullscreen"))); }catch(e){}
  if(noClose){ const c=$("#modal .close"); if(c) c.remove(); }
  $("#mask").classList.add("show");
}

/* 轻提示条：非阻塞，2.8 秒后自动淡出。用于替代"一进游戏就弹窗"的做法。
 * 若提示时正有弹窗打开（如主线剧情），则先排队，等弹窗关闭后再补显示，
 * 避免"提示被弹窗盖住、玩家根本没看见"。 */
let __toastTimer=null;
let __toastPending=null;
function toast(msg, ms){
  const el=$("#toast");
  if(!el) return;
  const mask=$("#mask");
  if(mask && mask.classList.contains("show")){
    // 有弹窗遮挡 → 排队，等它关掉再提示
    __toastPending={msg:msg, ms:ms};
    return;
  }
  __toastPending=null;
  el.textContent=msg;
  el.classList.add("show");
  if(__toastTimer) clearTimeout(__toastTimer);
  __toastTimer=setTimeout(function(){ el.classList.remove("show"); __toastTimer=null; }, ms||2800);
}
/* 弹窗关闭后补发排队的提示（由 closeModal 调用） */
function toastFlush(){
  if(!__toastPending) return;
  const p2=__toastPending;
  __toastPending=null;
  // 延后一点，等弹窗关闭动画结束，避免视觉上贴着弹窗
  setTimeout(function(){ toast(p2.msg, p2.ms); }, 350);
}

function idleOfflineTipOpen(){
  const el=$("#offtip");
  if(el) el.classList.remove("show");
  // 2026-10-23 修：提示条对应的是挂账结算弹窗（读 IDLE.pending）。
  // 原调 idleHarvestDialog() 走实时测算——自动结算已把 lastOnline 推到现在，
  // 点进来只会看到"尚无可收取的离线收益"，这条通路从出生就没通。
  offlineSettleRender();
}
function idleOfflineTipClose(){
  const el=$("#offtip");
  if(el) el.classList.remove("show");
}
/** 轻提示条：有待收离线收益时在底部浮出（温和提醒，不打断操作），点击才展开结算弹窗。
 *  2026-10-23 修：#offtip 自 10-09 建成就没有任何 add("show")——HTML/CSS/JS 全套建好、
 *  注释写明"不打断操作"，却从没亮过；自动结算一直是直接弹模态。与设计注释相悖，现接通。 */
function idleOfflineTipShow(){
  // ★ 2026-11-08 晚间：死后不亮提示条（调用方已有守卫，此处是最后一道）
  if(!P || P.ended || !P.alive) return false;
  const tip=$("#offtip"), txt=$("#offtipTxt");
  const s=(typeof IDLE!=="undefined" && IDLE.pending)||null;
  if(!tip || !s || !(s.exp>0)) return false;
  if(txt) txt.innerHTML="玄玉瓶自行运转，闭关 <em>"+idleFmtDur(s.seconds)+"</em>，得修为 <em>+"+Engine.formatNumber(s.exp)+"</em>、灵石 <em>+"+Engine.formatNumber(s.stone)+"</em>——点「收取离线收益」领回。";
  tip.classList.add("show");
  return true;
}
/** 离线收益领取统一入口：有挂账走结算弹窗（读 IDLE.pending），无挂账走实时收菜弹窗 */
function idleClaimEntry(){
  if(IDLE.pending && IDLE.pending.exp>0) offlineSettleRender();
  else idleHarvestDialog();
}

/* ---------- 离线挂机自动修炼（v2.2 规则版） ----------
 * 1. 退出（关闭页面/切后台）时显式记录退出时间戳 lastLogout 并存档；
 * 2. 重进游戏以 lastLogout 为基准自动结算离线收益（计算公式不变）：
 *    修为 = 离线时长 × 每秒挂机速率（速率内含灵根系数、玄玉瓶重数、轮回加速、福缘等加成）；
 *    全程只加修为/灵石，绝不扣除寿元；
 * 3. 收益上限 8 小时，超出部分不累计；不足 1 分钟不计（防频繁刷新刷收益）；
 * 4. 收益先挂账到 IDLE.pending（随存档持久化），登录后底部浮出「闭关归来」轻提示条
 *    （#offtip，温和提醒不打断），玩家点「收取离线收益」才展开结算弹窗、点「收下机缘」正式入账，
 *    手札只记一条简短【闭关结束】；未点收下就退出也不丢收益，下次进入提示条照常浮出。 */
function idleMarkLogout(){
  if(!P || P.ended) return;
  try{
    IDLE.lastLogout=Date.now();
    IDLE.lastOnline=IDLE.lastLogout;
    save();
  }catch(e){}
}
function idleOfflineAutoSettle(){
  if(!IDLE.unlocked || !P || P.ended) return;
  // 上次挂账尚未收下：提示条照常浮出，不重复结算（收益等待「收下机缘」入账）
  if(IDLE.pending && IDLE.pending.exp>0){ idleOfflineTipShow(); return; }
  // 以显式记录的退出时间戳为基准（老档无该字段则回退 lastOnline）
  const base=(typeof IDLE.lastLogout==="number"&&IDLE.lastLogout>0)?IDLE.lastLogout:IDLE.lastOnline;
  let sec=(Date.now()-base)/1000;
  if(sec<0) sec=0;                       // 系统时间回退防护
  let capped=false;
  if(sec>OFFLINE_CAP_SEC){ sec=OFFLINE_CAP_SEC; capped=true; }   // 上限 8 小时
  const now=Date.now();
  if(sec<OFFLINE_MIN_SEC){ IDLE.lastLogout=now; return; }
  const rate=idleRate();
  const g={seconds:sec, exp:rate.exp*sec, stone:rate.stone*sec, capped:capped};
  // 收益挂账（计算公式不变）：点「收下机缘」才正式入账；lastOnline 推进防止重复结算
  IDLE.pending={exp:Math.floor(g.exp), stone:Math.floor(g.stone), seconds:g.seconds, capped:capped, doubled:false};
  IDLE.lastLogout=now; IDLE.lastOnline=now; IDLE.lastTick=now;
  save();
  const show=function(){
    // 若此刻有更重要弹窗在展示（如突破剧情）：保持挂账，下次进入再提示，收益不丢
    if($("#mask").classList.contains("show")){
      toast("玄玉瓶自行运转，已有闭关收益待收下", 4200);
      return;
    }
    idleOfflineTipShow();   // 2026-10-23 改：温和提示条代替自动弹模态（HTML 注释本意：不打断操作）
  };
  setTimeout(show, 350);
}

/* ---------- 离线收益翻倍（观广告，每日 3 次，自然日 0 点重置） ---------- */
/* 待收收益挂在 IDLE.pending {exp,stone,seconds,capped,doubled}：随存档持久化，
   点「收下机缘」才正式入账；翻倍只做标记，收下时按翻倍后总量一次性入账。 */
const AD_DOUBLE_KEY="xiuxian_ad_double";     // localStorage 键：{date:"YYYY-MM-DD", count:n}
const AD_DOUBLE_DAILY_LIMIT=3;
/** 今日已用翻倍次数：跨日自动归零；本地持久化，重启游戏不重置 */
function adDoubleUsed(){
  try{
    const d=JSON.parse(localStorage.getItem(AD_DOUBLE_KEY)||"{}");
    if(d && d.date===todayStr() && typeof d.count==="number") return d.count;
  }catch(e){}
  return 0;
}
function adDoubleConsume(){
  try{ localStorage.setItem(AD_DOUBLE_KEY, JSON.stringify({date:todayStr(), count:adDoubleUsed()+1})); }catch(e){}
}
/** 结算弹窗渲染（初始与翻倍后共用）：展示待收收益，「收下机缘」后才入账 */
function offlineSettleRender(){
  const s=IDLE.pending;
  if(!s || !(s.exp>0)) return;
  // ★ 2026-11-08 晚间：死后不弹结算——否则结算弹窗会盖掉结局弹窗，玩家关掉就回不去转生界面
  if(!P || P.ended || !P.alive) return;
  const remain=AD_DOUBLE_DAILY_LIMIT-adDoubleUsed();
  let html="<span class='close' onclick='offlineSettleClose()'>×</span><h2>闭关归来</h2>";
  html+="<p class='tag'>玄玉瓶自行运转，共获得修为：<b class='mp'>"+(s.doubled?s.exp*2:s.exp)+"</b>，灵石：<b class='mp'>"+(s.doubled?s.stone*2:s.stone)+"</b>。</p>";
  html+="<div class='stat-line'><span>闭关时长</span><span>"+idleFmtDur(s.seconds)+(s.capped?"（已达 "+(OFFLINE_CAP_SEC/3600)+" 小时上限）":"")+"</span></div>";
  // 翻倍按钮：本次结算只可翻倍一次；每日 3 次，用完置灰
  if(!HIDE_AD_UI){   // ★ TG 渠道版隐藏整段广告翻倍按钮
  if(s.doubled){
    html+="<div class='row'><button class='btn' disabled style='opacity:.45;cursor:not-allowed'>✅ 已翻倍</button></div>";
  } else if(remain<=0){
    html+="<div class='row'><button class='btn' disabled style='opacity:.45;cursor:not-allowed'>📺 离线收益翻倍 · 今日次数已用完</button></div>";
  } else {
    html+="<div class='row'><button class='btn hot' onclick='offlineDoubleAd()'>📺 观看广告 · 离线收益翻倍（剩余"+remain+"次）</button></div>";
  }
  }
  html+="<div class='row'><button class='btn hot' onclick='offlineSettleClose()'>收下机缘</button></div>";
  showModal(html);
  render();
}
/** 离线总结手札：离线收益只记一条总结（不逐条刷屏），概括离线时长、玄玉瓶运转年数与累计收益。
 *  运转年数按挂机时间换算：SEC_PER_GAME_YEAR 真实秒 = 玄玉瓶运转 1 个游戏年。 */
function offlineSummaryLog(seconds, exp, stone, mul){
  const yrs=Math.floor(seconds/SEC_PER_GAME_YEAR);
  log("<b>【闭关结束】</b>（离线 "+idleFmtDur(seconds)+"）玄玉瓶运转 "+yrs+" 年，累计获得修为+<b class='mp'>"+Engine.formatNumber(Math.floor(exp*mul))+"</b>"+(stone>0?"、灵石+<b class='mp'>"+Engine.formatNumber(Math.floor(stone*mul))+"</b>":"")+"。","good");
}
/** 收下机缘：收益至此才正式入账（只加修为/灵石，绝不扣寿元）；手札只记一条离线总结 */
function offlineSettleClose(){
  const s=IDLE.pending;
  IDLE.pending=null;
  closeModal();
  const tip=$("#offtip"); if(tip) tip.classList.remove("show");  // 2026-10-23：收下后提示条同步消失
  // ★ 2026-11-08 晚间：死后不再入账（挂账已清、提示条已藏，只是不发收益、不记手札、不落盘）
  if(!P || P.ended || !P.alive) return;
  if(s && s.exp>0){
    const mul=s.doubled?2:1;
    idleApply(s.exp*mul, s.stone*mul);
    checkLevelUp();
    save();
    offlineSummaryLog(s.seconds, s.exp, s.stone, mul);
    render();
  }
}
/** 观广告翻倍：完整观看后本次待收收益翻倍（收下机缘时按翻倍总量入账）；
 *  广告加载失败或中途退出不会触发回调 → 不翻倍、不扣次数、弹窗保持原结果。 */
function offlineDoubleAd(){
  const s=IDLE.pending;
  if(!s || !(s.exp>0)){ closeModal(); return; }
  // ★ 2026-11-08 晚间：死后不翻倍——不标记 doubled、不记手札、不扣每日次数
  if(!P || P.ended || !P.alive) return;
  if(s.doubled) return;                                  // 本次结算已翻倍，防重复
  if(adDoubleUsed()>=AD_DOUBLE_DAILY_LIMIT){ toast("今日次数已用完", 2400); offlineSettleRender(); return; }
  _adArmed="offline_double"; showRewardedAd("offline_double", function(){
    const s2=IDLE.pending;
    if(!s2 || s2.doubled) return;                        // 弹窗已被收下/已翻倍（防重复结算）
    if(adDoubleUsed()>=AD_DOUBLE_DAILY_LIMIT){ toast("今日次数已用完", 2400); offlineSettleRender(); return; }
    adDoubleConsume();
    s2.doubled=true;                                     // 只做标记，入账统一在「收下机缘」
    save();
    log("<span class='gold'>【观广告 · 翻倍】</span>闭关收益翻倍：修为再 +<b class='mp'>"+Engine.formatNumber(s2.exp)+"</b>"+(s2.stone>0?"、灵石再 +<b class='mp'>"+Engine.formatNumber(s2.stone)+"</b>":"")+"。","good");
    floatText("翻倍成功 · 修为+"+Engine.formatNumber(s2.exp)+(s2.stone>0?" 灵石+"+Engine.formatNumber(s2.stone):""),"good");
    render();
    offlineSettleRender();                               // 刷新弹窗为翻倍后状态
  });
}
function closeModal(){
  RECIPE_SHOP_OPEN=false;             // 弹窗关闭 → 重置「获取丹方」标记，避免影响坊市 / 门派的购买刷新
  $("#mask").classList.remove("show");
  $("#mask").classList.remove("somber");   // ★ 结局肃穆背景随弹窗关闭而清除
  // 关闭后补发被弹窗挡住的轻提示（若有）
  if(typeof toastFlush==="function"){ try{ toastFlush(); }catch(e){} }
  // ★ P0修复1：剧情弹窗关闭后，恢复暂停的新手引导
  if(_guidePaused && guideActive()){
    _guidePaused=false;
    setTimeout(function(){ guideShowStep(_guideIdx); }, 300);
  }
}

/* 存档结构：{v:版本号, p:玩家, idle:挂机状态}；兼容旧版（直接存玩家对象） */
const SAVE_VERSION = 10;   // 存档版本号：每次改动存档字段结构时 +1，并在 migrateSave() 里补迁移逻辑（v3：knownRecipes 丹方掌握；v4：fragments 丹方残卷；v5：skills/mp/mpMax 战斗技能与灵力；v6：龟息功并入 P.skills，作为独立技能卡；v7：talismans 战斗消耗品；v8：cave 洞府系统 + items 通用物品容器；v9：flags.causality 因果标记底座；v10：飞升评价三档 + chained 跨世闭环）
function save(){
  const payload = {v:SAVE_VERSION, p:P, idle:IDLE};
  try{ localStorage.setItem("xiuxian_save", JSON.stringify(payload)); }catch(e){}
  /* 云存档预留：启用后自动把同一份快照镜像到云端（当前 enabled=false，此处不产生任何请求） */
  try{
    if(typeof cloudScheduleUpload==="function"){
      cloudScheduleUpload({v:SAVE_VERSION, p:P, idle:IDLE});
    }
  }catch(e){}
}
/* 供将来云存档回写用：用云端数据覆盖本地并重载 */
// [重要预留] 云存档系统接口，未实装，禁止删除。
function applyCloudSave(payload){
  if(!payload || !payload.p) return false;
  try{
    P = migrateSave(payload.p, payload.idle);
    if(!P) return false;
    IDLE = Object.assign(idleNewState(), payload.idle||{});
    localStorage.setItem("xiuxian_save", JSON.stringify({v:SAVE_VERSION, p:P, idle:IDLE}));
    return true;
  }catch(e){ return false; }
}
/* 存档迁移：把任意历史版本的存档补齐到当前版本所需字段，避免玩家更新后进度/功能异常 */
/* —— 存档迁移已迁移至 engine.js（Engine.migrateSave，可单测）；此处保留同名薄封装 ——
 *  附带修复了原实现的一个隐性 bug：原 migrateSave 内调 questEnsure() 操作的是全局旧 P
 *  而非本次载入的 p，导致任务容器初始化被静默吞掉；现直接在 p 上补齐。 */
function migrateSave(p, idle){
  return Engine.migrateSave(p, idle, todayStr());
}
function load(){
  try{
    const s=localStorage.getItem("xiuxian_save");
    if(!s) return false;
    const d=JSON.parse(s);
    if(!d || typeof d!=="object") return false;
    if(d.p){                        // 新版存档（带 {v,p,idle} 包装）
      P=migrateSave(d.p, d.idle);
      if(!P) return false;
      IDLE=Object.assign(idleNewState(), d.idle||{});
    }
    else if(d.realmIdx!==undefined){ // 旧版存档（直接存玩家对象）
      P=migrateSave(d, null);
      if(!P) return false;
      IDLE=idleNewState();
    }
    else return false;
    // 旧版存档缺 v 字段，视为 v1；迁移后回写一次，之后即带版本号
    if(d.v===undefined){ try{ save(); }catch(e){} }
    // 时间回退防护：存档时间戳若在未来（改过系统时间），重置为当前
    const now=Date.now();
    if(IDLE.lastTick>now) IDLE.lastTick=now;
    if(IDLE.lastOnline>now) IDLE.lastOnline=now;
    // —— 离线收益退出时间戳（v2.2 新增）：老档缺该字段则回退到 lastOnline ——
    if(typeof IDLE.lastLogout!=="number"||isNaN(IDLE.lastLogout)||IDLE.lastLogout<=0) IDLE.lastLogout=IDLE.lastOnline;
    if(IDLE.lastLogout>now) IDLE.lastLogout=now;
    // 待收收益挂账校验：老档无该字段，或数据异常则清空
    if(!IDLE.pending || typeof IDLE.pending.exp!=="number" || !(IDLE.pending.exp>0)) IDLE.pending=null;
    // 老存档已达双通道门槛则补解锁，避免"够条件却永远锁着"
    if(!IDLE.unlocked && idleIsUnlocked()){ IDLE.unlocked=true; IDLE.enabled=true; }
    return true;
  }catch(e){ return false; }
}

/* ============================ 云存档预留接口（当前未启用） ============================ */
/* ============================================================
 *  这一段是**为将来接入云存档预留的口子**，现在完全不影响游戏运行。
 *
 *  为什么预留：本游戏目前是纯单机（存档在玩家手机本地），代价是
 *  「玩家换手机 / 卸载重装会丢档」。将来若要做云存档，只需：
 *    1) 在微信公众平台开通「云开发」，创建数据库集合（如 saves）
 *    2) 把 CLOUD_CONFIG.enabled 改为 true，填入 env 环境 ID
 *    3) 在 cloudUpload() / cloudDownload() 里补上云开发的几行调用
 *  业务代码**不需要任何改动**——save() 已经自动镜像上传。
 *
 *  ⚠️ 重要：开启云存档后，会出现网络请求。届时请同步更新：
 *    - privacy.html（隐私政策需声明"上传存档至云端"）
 *    - 《运行架构与运维说明.md》（架构从"零后端"变为"轻后端"）
 * ============================================================ */
const CLOUD_CONFIG = {
  enabled: false,        // ⬅️ 将来接入云开发后改为 true
  env: '',               // 云开发环境 ID，例如 'fanchen-prod-1a2b3c'
  collection: 'saves',   // 存档集合名
  keyField: 'openid',    // 以玩家 openid 作为文档标识
  uploadDebounceMs: 8000,// 上传防抖：避免每次 save() 都发请求，8 秒内合并为一次
  timeoutMs: 6000        // 单次云调用超时（超时静默失败，不影响本地存档）
};

/* 云存档状态（仅用于调试与状态展示，不影响游戏逻辑） */
const CLOUD_STATE = {
  lastUpload: 0,      // 上次成功上传时间戳
  lastDownload: 0,    // 上次成功下载时间戳
  pending: false,     // 是否有待上传的改动
  lastError: null     // 上次错误信息
};

/**
 * 取玩家唯一标识（微信小游戏为 openid）。
 * 当前尚未接云开发，返回 null；接入后在此补 wx.cloud 初始化。
 */
function cloudPlayerId(){
  if(!CLOUD_CONFIG.enabled) return null;
  // TODO(接入时)：微信小游戏环境改为
  //   return (wx.getStorageSync('__openid') || null);
  //   或在云函数中通过 cloud.getWXContext() 获取，避免前端伪造。
  return (typeof localStorage!=='undefined' && localStorage.getItem('xiuxian_openid')) || null;
}

/**
 * 上传存档到云端（异步、静默失败）。
 * 现在 CLOUD_CONFIG.enabled=false → 函数直接返回，不产生任何网络请求。
 */
function cloudUpload(snapshot){
  if(!CLOUD_CONFIG.enabled) return;          // 未启用 → 零网络请求
  const pid = cloudPlayerId();
  if(!pid){ return; }
  CLOUD_STATE.pending = true;
  try{
    // TODO(接入时)：替换为真实云开发调用，例如
    //   wx.cloud.database().collection(CLOUD_CONFIG.collection)
    //     .doc(pid).set({ data: { payload: snapshot, updatedAt: Date.now() } })
    //     .then(()=>{ CLOUD_STATE.lastUpload=Date.now(); CLOUD_STATE.pending=false; })
    //     .catch(e=>{ CLOUD_STATE.lastError=String(e&&e.message||e); CLOUD_STATE.pending=false; });
    void snapshot;
  }catch(e){ CLOUD_STATE.lastError = String(e&&e.message||e); CLOUD_STATE.pending=false; }
}

/**
 * 从云端拉取存档（异步）。返回 null 表示"无云端存档或用不上"。
 * 现在未启用 → 直接返回 null，调用方自动回退到本地存档。
 */
function cloudDownload(){
  if(!CLOUD_CONFIG.enabled) return null;
  // TODO(接入时)：改为 await wx.cloud.database()...doc(pid).get()
  //   并返回 payload；注意与本地存档按 updatedAt 比较，取较新的那份。
  return null;
}

/* 上传防抖调度：合并短时间内的多次保存，避免频繁请求 */
let __cloudTimer = null;
function cloudScheduleUpload(snapshot){
  if(!CLOUD_CONFIG.enabled) return;
  if(__cloudTimer) clearTimeout(__cloudTimer);
  __cloudTimer = setTimeout(function(){
    __cloudTimer = null;
    cloudUpload(snapshot);
  }, CLOUD_CONFIG.uploadDebounceMs);
}

/**
 * 云存档状态查询（供设置页/调试用）。
 * 返回人类可读的中文状态描述。
 */
// [重要预留] 云存档系统接口，未实装，禁止删除。
function cloudStatusText(){
  if(!CLOUD_CONFIG.enabled) return "未启用（存档仅在本地）";
  if(CLOUD_STATE.lastError) return "同步异常：" + CLOUD_STATE.lastError;
  if(CLOUD_STATE.pending)   return "正在同步…";
  if(CLOUD_STATE.lastUpload){
    const d = new Date(CLOUD_STATE.lastUpload);
    const p2 = function(n){ return n<10 ? "0"+n : ""+n; };
    return "已同步（" + p2(d.getHours()) + ":" + p2(d.getMinutes()) + "）";
  }
  return "已启用，等待首次同步";
}

/* ============================ 激励视频广告（接入点） ============================ */
/* ============================================================
 *  激励视频广告 · 多平台接入模板
 *  怎么用：在下方 AD_CONFIG 里填你申请的广告位 ID，即可启用真实广告。
 *  - 未填 ID（或 provider='none'）时，自动降级为「本地直接发奖」，
 *    方便你还没有广告账号时先测试玩法。
 *  - 接入真实广告后，奖励只在「广告完整观看」回调里发放（见 onReward），
 *    切勿在播放前发奖，否则会被广告平台判定作弊、封号扣量。
 *  支持平台（填 provider 并对应填 ID）：
 *    adSense : Google AdSense for Games（H5 激励视频）
 *    csj     : 穿山甲（巨量引擎）激励视频
 *    gdt     : 优量汇 / 腾讯广告 H5 激励视频
 *  各家 SDK 真实接入：在 index.html 引入对应 <script>，并补全对应分支
 *  里被注释的官方调用。隐私与数据说明见 privacy.html。
 * ============================================================ */
const AD_CONFIG = {
  provider: 'none',            // 'adSense' | 'csj' | 'gdt' | 'none'
  adSenseId: '',               // AdSense：例如 'ca-pub-123456:abcdef'
  csjCodeId:  '',              // 穿山甲：你的 codeId
  gdtPosId:   '',              // 优量汇：你的 posId
  testMode: true               // 联调期设 true，正式上线前改为 false
};

/* 上线自检：上线前用真实广告配置替换上面 4 个字段。
 * 若检测到仍处于占位/联调状态，在控制台给出明确告警，避免"忘了配置就上线"。 */
(function adConfigGuard(){
  const c=AD_CONFIG;
  const hasReal = (c.provider==='adSense'&&c.adSenseId)||(c.provider==='csj'&&c.csjCodeId)||(c.provider==='gdt'&&c.gdtPosId);
  if(!hasReal) console.warn('[上线自检] 广告位为占位模式（provider='+c.provider+'），点击广告将直接发奖、无真实收益。');
  if(c.testMode) console.warn('[上线自检] AD_CONFIG.testMode = true（联调模式），正式发布前请改为 false。');
  if(!hasReal||c.testMode) console.warn('[上线自检] 详见《上线前检查清单》——请在上线前完成广告配置。');
})();

/* ★ 2026-11-07 上午：广告发奖纵深防御——入口与发奖分开验。
 *  HIDE_AD_UI 藏的是按钮，grantReward / showRewardedAd 本身还是裸的具名函数，
 *  控制台直接调就能白拿。门分两道：watchAd 等入口函数先置位 _adArmed，
 *  showRewardedAd 消费它才放行并跑回调；grantReward 只认 showRewardedAd
 *  内部置的 _adGrantArmed，两道门缺一不发奖、不跑回调。 */
let _adArmed=null;       // 入口→showRewardedAd：待发放的 rewardId
let _adGrantArmed=null;  // showRewardedAd→grantReward：待发放的 rewardId
function showRewardedAd(rewardId, onDone){
  if(_adArmed!==rewardId){ console.warn('[广告] 未经入口调用 showRewardedAd，已拒收：', rewardId); return; }
  _adArmed=null;
  const c = AD_CONFIG;
  const hasAd =
    (c.provider==='adSense' && c.adSenseId) ||
    (c.provider==='csj'     && c.csjCodeId) ||
    (c.provider==='gdt'     && c.gdtPosId);
  if(!hasAd){                       // —— 未接入：本地发奖，便于测试 ——
    console.log('[广告位] 占位模式 rewardId =', rewardId, '（未配置广告 ID）');
    _adGrantArmed=rewardId; grantReward(rewardId);
    if(onDone) onDone();
    return;
  }
  // —— 已配置真实广告：完整观看后才发奖 ——
  const onReward = ()=>{ _adGrantArmed=rewardId; grantReward(rewardId); };   // ← 真实接入时，在 SDK 的「奖励回调」里调用它
  const onClose  = ()=>{ if(onDone) onDone(); }; // ← 在 SDK 的「关闭回调」里调用它
  try {
    if(c.provider==='adSense'){
      // 引入：<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"><\/script>
      // 官方激励广告文档：https://developers.google.com/ad-manager/web/guides/rewarded-ads
      // 在 reward 回调里执行 onReward()，close 回调里执行 onClose()
      console.log('[广告] AdSense 激励视频 → 请按官方文档补全 SDK 调用');
      _adGrantArmed=rewardId; grantReward(rewardId);  onClose();   // 占位：接入真实 SDK 后【整行删除】
    } else if(c.provider==='csj'){
      // 穿山甲 H5 激励视频文档：https://www.csjplatform.com/
      console.log('[广告] 穿山甲激励视频 → 请按官方文档补全 SDK 调用');
      _adGrantArmed=rewardId; grantReward(rewardId);  onClose();   // 占位：接入真实 SDK 后【整行删除】
    } else if(c.provider==='gdt'){
      // 优量汇 H5 激励视频文档：https://e.qq.com/ads/
      console.log('[广告] 优量汇激励视频 → 请按官方文档补全 SDK 调用');
      _adGrantArmed=rewardId; grantReward(rewardId);  onClose();   // 占位：接入真实 SDK 后【整行删除】
    }
  } catch(e){
    console.warn('[广告] 播放异常，降级本地发奖：', e);
    _adGrantArmed=rewardId; grantReward(rewardId);
    if(onDone) onDone();
  }
}
function grantReward(rewardId){
  if(_adGrantArmed!==rewardId){ console.warn('[广告] 未经 showRewardedAd 调用 grantReward，已拒收：', rewardId); return; }
  _adGrantArmed=null;
  // ★ 2026-11-25 上午：死后不发广告奖励（与 2026-11-09 丹方口径一致；武装已消耗，不可重放）
  if(!P || P.ended || !P.alive) return;
  switch(rewardId){
    case 'extra_bottle': {            // 额外催熟一次
      const y=Engine.rint(P.bottle.level, P.bottle.level*4);
      _pushHerb(y);
      log("观广告一篇，玄玉瓶灵机微动，多催得灵草一株（"+y+"年）。","good"); break;
    }
    case 'restore_life': {             // 续寿元
      P.life=Math.min(P.lifeMax, P.life+15);
      log("广告之赐，得续寿元 <b class='hp'>+15</b>。","good"); break;
    }
    case 'break_shield': {             // 突破护体（下次突破失败不折损）
      P.flags._adShield=true;
      log("天眷降临：本次突破有广告金光护体，即便失败亦不折损修为、不减寿元。","event"); break;
    }
    case 'explore_bonus': {            // 历练额外灵石
      const s=Engine.rint(20,60); P.stone+=s;
      log("广告酬谢，行囊多得灵石 <b class='mp'>+"+Engine.formatNumber(s)+"</b>。","good"); break;
    }
  }
  adStatPush(rewardId);
  render();
}
/* ============================================================
 *  广告数据看板：统计触发次数与粗略收益趋势（数据仅存本机 localStorage）
 * ============================================================ */
const AD_STAT_KEY="xiuxian_adstats", AD_ECPM_KEY="xiuxian_ecpm";
function adStats(){ try{ return JSON.parse(localStorage.getItem(AD_STAT_KEY)||"[]"); }catch(e){ return []; } }
function adStatPush(rid){
  try{ const a=adStats(); a.push({t:Date.now(), r:rid}); localStorage.setItem(AD_STAT_KEY, JSON.stringify(a.slice(-2000))); }catch(e){}
}
function adStatsClear(){
  showModal("<div class='story'><h2>清空广告统计</h2><p>清空本机广告统计数据？此操作不可撤销。</p><div class='row'><button class='btn danger' onclick='adStatsClearConfirm()'>确认清空</button><button class='btn' onclick='statsMenu()'>取消</button></div></div>");
}
function adStatsClearConfirm(){ try{ localStorage.removeItem(AD_STAT_KEY); }catch(e){} statsMenu(); }
function adEcpm(){ try{ const v=parseFloat(localStorage.getItem(AD_ECPM_KEY)); return (v>0?v:30); }catch(e){ return 30; } }
function adEcpmSet(v){ try{ localStorage.setItem(AD_ECPM_KEY, String(parseFloat(v)||30)); }catch(e){} }
function dayKey(ts){ const d=new Date(ts); return d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2); }

function statsMenu(){
  // ★ 商业数据隔离：仅 DEV_MODE 可见，玩家界面无任何入口
  if(typeof DEV_MODE==="undefined" || !DEV_MODE) return;
  const a=adStats(), total=a.length;
  const today=dayKey(Date.now());
  const todayN=a.filter(x=>dayKey(x.t)===today).length;
  const days=[]; for(let i=6;i>=0;i--){ const d=new Date(); d.setDate(d.getDate()-i); days.push(dayKey(d.getTime())); }
  const cnt={}; days.forEach(k=>cnt[k]=0);
  a.forEach(x=>{ const k=dayKey(x.t); if(k in cnt) cnt[k]++; });
  const max=Math.max(1,...days.map(k=>cnt[k]));
  const NM={extra_bottle:"额外催熟",restore_life:"续命+15",break_shield:"突破护体",explore_bonus:"历练厚赏",
            idle_boost:"挂机加速2h",idle_offline_x2:"离线收益×2"};
  const dist={}; a.forEach(x=>dist[x.r]=(dist[x.r]||0)+1);
  const ecpm=adEcpm(), est=(total*ecpm/1000).toFixed(2);
  const bars=days.map(k=>{
    const h=Math.max(2, Math.round(cnt[k]/max*52));
    return "<div style='flex:1;text-align:center'><div title='"+cnt[k]+" 次' style='height:"+h+"px;background:linear-gradient(180deg,#d4af37,#8a6f1f);border-radius:3px 3px 0 0'></div><span style='font-size:11px;color:var(--dim)'>"+k.slice(5)+"</span><div style='font-size:10px;color:var(--gold2)'>"+cnt[k]+"</div></div>";
  }).join("");
  let html=MODAL_X+"<h2>数据看板</h2>"+
    "<p class='tag'>统计仅存于本机浏览器，用于粗估广告频次与收益，非精确结算。</p><ul class='list'>"+
    "<li><b>总触发</b> "+total+" 次　<b>今日</b> "+todayN+" 次</li>"+
    "<li><b>eCPM</b>（元 / 千次曝光）：<input id='ecpmIn' type='number' min='0' step='1' value='"+ecpm+"' style='width:90px;padding:5px;background:#0a0d12;border:1px solid var(--line);color:var(--gold2);border-radius:6px;font-family:inherit'>　<button class='btn' onclick='adEcpmSet($(\"#ecpmIn\").value);statsMenu()'>保存</button></li>"+
    "<li><b>预估累计收益</b> ≈ <b style='color:var(--gold2)'>¥"+est+"</b>　<span style='font-size:12px;color:var(--dim)'>（"+total+" 次 × "+ecpm+" 元 / 1000）</span></li>"+
    "</ul>"+
    "<h3 style='color:var(--gold);font-size:15px;margin:14px 0 8px'>近 7 日触发</h3>"+
    "<div style='display:flex;gap:5px;align-items:flex-end;height:78px;background:#0a0d12;border:1px solid var(--line);border-radius:8px;padding:8px'>"+bars+"</div>"+
    "<h3 style='color:var(--gold);font-size:15px;margin:14px 0 8px'>奖励分布</h3>"+
    "<div class='list'>"+Object.keys(NM).map(k=>"<li><b>"+NM[k]+"</b>："+(dist[k]||0)+" 次</li>").join("")+"</div>"+
    "<div class='row'><button class='btn' onclick='adStatsClear()'>清空统计</button><button class='btn' onclick='closeModal()'>返回</button></div>";
  showModal(html);
}

/* ============================================================
 * ============================ 每日任务 + 成就系统 ============================
 * 纯免费奖励，无任何充值入口。每日任务按自然日刷新，成就终身累计一次。
 * 计数器挂在 P.flags._q（每日）与 P.flags._qAll（终身）下，随存档持久。
 * ============================================================ */

const ACHIEVEMENTS = [
  { id:'a_first_train', name:'初入门径', desc:'完成首次吐纳修炼', check:(p,c)=>(c.train||0)>=1,     stone:30,   exp:50 },
  { id:'a_train50',     name:'勤勉不怠', desc:'累计吐纳修炼 50 次', check:(p,c)=>(c.train||0)>=50,   stone:200,  exp:500 },
  { id:'a_bottle10',    name:'瓶中生春', desc:'累计照料玄玉瓶 10 次', check:(p,c)=>(c.bottle||0)>=10, stone:150,  exp:300 },
  { id:'a_alchemy5',    name:'丹道初成', desc:'累计炼丹成功 5 次',  check:(p,c)=>(c.alchemy||0)>=5, stone:180,  exp:400 },
  { id:'a_combat10',    name:'身经百战', desc:'累计交手 10 次',     check:(p,c)=>(c.combat||0)>=10, stone:250,  exp:600 },
  { id:'a_zhuji',       name:'筑基立命', desc:'突破至筑基期',       check:(p)=>p.realmIdx>=1,       stone:300,  exp:800 },
  { id:'a_jiedan',      name:'金丹大道', desc:'突破至结丹期',       check:(p)=>p.realmIdx>=2,       stone:600,  exp:1600 },
  { id:'a_yuanying',    name:'元婴出窍', desc:'突破至元婴期',       check:(p)=>p.realmIdx>=3,       stone:1200, exp:3000 },
  { id:'a_sign7',       name:'七日不辍', desc:'累计签到 7 天',      check:(p,c)=>(p.signDays||0)>=7, stone:400,  exp:900 },
  { id:'a_rich',        name:'富甲一方', desc:'灵石累计拥有 10000', check:(p)=>p.stone>=10000,      stone:500,  exp:1200 },
  { id:'a_rebirth',     name:'轮回不灭', desc:'完成一次转生',       check:(p)=>(p.rebirths||0)>=1,  stone:800,  exp:2000 },
];

/* 计数器累加（同时进每日与终身） */
function questCount(key, n){
  if(!P) return; n=n||1;
  questEnsure();
  P.flags._q[key] = (P.flags._q[key]||0) + n;
  P.flags._qAll[key] = (P.flags._qAll[key]||0) + n;
  checkAchievements();
}
/* 成就检查：满足即自动发奖 */
function checkAchievements(){
  if(!P) return;
  P.flags._qAll = P.flags._qAll || {};
  P.flags._ach = P.flags._ach || {};
  ACHIEVEMENTS.forEach(function(a){
    if(P.flags._ach[a.id]) return;
    let ok=false;
    try{ ok=a.check(P, P.flags._qAll); }catch(e){ ok=false; }
    if(ok){
      P.flags._ach[a.id]=1;
      P.stone+=a.stone; P.exp+=a.exp; checkLevelUp();
      log("【成就达成】<b class='gold'>"+a.name+"</b> —— "+a.desc+"。奖励：灵石 +"+Engine.formatNumber(a.stone)+"、修为 +"+Engine.formatNumber(a.exp)+"。","good");
    }
  });
}
function questDone(q){ return ((P.flags._q && P.flags._q[q.key])||0) >= q.target; }
function questClaimed(q){ return !!(P.flags._qClaimed && P.flags._qClaimed[q.id]); }
/* 确保任务数据结构存在（跨天则刷新每日进度） */
function questEnsure(){
  P.flags._q = P.flags._q || {};
  P.flags._qAll = P.flags._qAll || {};
  P.flags._qClaimed = P.flags._qClaimed || {};
  if(P.flags._qDay !== todayStr()){
    P.flags._q = {}; P.flags._qClaimed = {}; P.flags._qDay = todayStr();
  }
}
function questDailyProgress(){
  questEnsure();
  const total=DAILY_QUESTS.length;
  const done=DAILY_QUESTS.filter(q=>questClaimed(q)).length;
  return {done:done, total:total};
}
function questMenu(){
  questEnsure();
  const dp=questDailyProgress();
  let html=MODAL_X+"<h2>每日任务</h2>"+
    "<p class='tag'>今日已完成 "+dp.done+" / "+dp.total+"（每日 0 点刷新，奖励免费发放）</p><ul class='list'>";
  DAILY_QUESTS.forEach(function(q){
    const cur=Math.min(P.flags._q[q.key]||0, q.target);
    const done=questDone(q), claimed=questClaimed(q);
    html+="<li><b>"+q.name+"</b> <span class='pill'>"+cur+" / "+q.target+"</span>"+
      "<br><span style='font-size:13px;color:var(--dim)'>"+q.desc+" ｜ 奖励：灵石 "+q.stone+"、修为 "+q.exp+"</span>"+
      "<div class='row'><button class='btn' onclick='claimDaily(\""+q.id+"\")' "+(done&&!claimed?"":"disabled style='opacity:.5'")+">"+
        (claimed?"已领取":(done?"领取奖励":"未完成"))+"</button></div></li>";
  });
  html+="</ul><div class='row'><button class='btn' onclick='achMenu()'>查看成就 ("+Object.keys(P.flags._ach||{}).length+"/"+ACHIEVEMENTS.length+")</button>"+
        "<button class='btn' onclick='closeModal()'>返回</button></div>";
  showModal(html);
}
function claimDaily(id){
  // ★ 2026-11-27 下午（step116，用户拍板 A）：死后福利口补守卫，与洞府十三口同口径
  if(!P || P.ended || !P.alive) return;
  questEnsure();
  const q=DAILY_QUESTS.find(x=>x.id===id);
  if(!q || !questDone(q) || questClaimed(q)) return;
  P.flags._qClaimed[q.id]=1;
  P.stone+=q.stone; P.exp+=q.exp; checkLevelUp();
  log("每日任务「"+q.name+"」完成，得灵石 +"+Engine.formatNumber(q.stone)+"、修为 +"+Engine.formatNumber(q.exp)+"。","good");
  questMenu(); render(); save();
}
function achMenu(){
  P.flags._ach = P.flags._ach || {};
  let html=MODAL_X+"<h2>成就殿堂</h2>"+
    "<p class='tag'>终身累计，达成即自动发放，共 "+ACHIEVEMENTS.length+" 项。</p><ul class='list'>";
  ACHIEVEMENTS.forEach(function(a){
    const got=P.flags._ach[a.id];
    const c=P.flags._qAll||{};
    // 进度提示（仅计数类成就）
    let prog="";
    if(a.id==='a_train50') prog="　("+Math.min(c.train||0,50)+"/50)";
    else if(a.id==='a_bottle10') prog="　("+Math.min(c.bottle||0,10)+"/10)";
    else if(a.id==='a_alchemy5') prog="　("+Math.min(c.alchemy||0,5)+"/5)";
    else if(a.id==='a_combat10') prog="　("+Math.min(c.combat||0,10)+"/10)";
    html+="<li><b class='"+(got?"gold":"")+"'>"+(got?"✦ ":"🔒 ")+a.name+"</b>"+
      "<span class='pill'>"+(got?"已达成":"未达成")+prog+"</span>"+
      "<br><span style='font-size:13px;color:var(--dim)'>"+a.desc+" ｜ 奖励：灵石 "+a.stone+"、修为 "+a.exp+"</span></li>";
  });
  html+="</ul><div class='row'><button class='btn' onclick='questMenu()'>返回任务</button>"+
        "<button class='btn' onclick='closeModal()'>关闭</button></div>";
  showModal(html);
}

/* ============================ 福利体系（全免费 · 零充值入口） ============================
 *  —— 与"氪金/代金券"模式的区别：这里所有奖励都是免费赠送，
 *     不涉及任何虚拟支付，因此个人主体上架小游戏也无需版号。
 * ============================================================ */
function todayStr(){ const d=new Date(); return d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2); }

function signMenu(){
  const today=todayStr();
  const signed = P.lastSign===today;
  const nextDay = (P.signDays||0)+1;
  // 第7天大奖
  const isBig = (nextDay%7===0);
  let html=MODAL_X+"<h2>每日签到 · 免费福利</h2>"+
    "<p class='tag'>本游戏<span class='good'>无任何充值入口</span>，所有奖励纯免费赠送。</p>"+
    "<ul class='list'>"+
    "<li><b>连签天数</b>："+(P.signDays||0)+" 天　"+(signed?"<span class='good'>（今日已签到）</span>":"")+"</li>"+
    "<li><b>第 "+nextDay+" 日奖励</b>："+(isBig?"<span class='gold'>【七日大礼】</span>":"")+"</li>"+
    "</ul>";
  if(!signed){
    html+="<div class='row'><button class='btn primary' onclick='doSign()'>立即签到</button>"+
          "<button class='btn' onclick='closeModal()'>稍后</button></div>";
  } else {
    html+="<div class='row'><button class='btn' onclick='closeModal()'>知道了</button></div>";
  }
  showModal(html);
}

function doSign(){
  // ★ 2026-11-27 下午（step116，用户拍板 A）：死后福利口补守卫
  if(!P || P.ended || !P.alive) return;
  const today=todayStr();
  if(P.lastSign===today){ closeModal(); return; }
  P.lastSign=today; P.signDays=(P.signDays||0)+1;
  questCount('sign');
  const d=P.signDays, big=(d%7===0);
  let rewards=[];
  // 基础：灵石 + 修为
  const st = big? Engine.rint(300,600) : Engine.rint(50,150);
  P.stone+=st; rewards.push("灵石 +"+Engine.formatNumber(st));
  const ex = big? Engine.rint(800,1500) : Engine.rint(150,400);
  P.exp+=ex; rewards.push("修为 +"+Engine.formatNumber(ex));
  // 灵草
  const hb = big? Engine.rint(3,5) : 1;
  for(let i=0;i<hb;i++) _pushHerb(Engine.rint(1,P.bottle.level*6));
  rewards.push("灵草 +"+hb+" 株");
  // 续寿
  const lf = big? 30 : 5;
  P.life=Math.min(P.lifeMax,P.life+lf); rewards.push("寿元 +"+lf);
  // 七日大礼：富哥体验
  if(big){
    P.blessing=(P.blessing||0)+10;
    rewards.push("<span class='gold'>富哥体验 +10 年（修炼收益×2）</span>");
    log("【七日大礼】你以七日诚心叩开仙缘，获赠 <b>富哥体验</b> 十载！金光罩体，修炼事半功倍。","good");
  } else {
    log("签到第 "+d+" 日，天降福泽：天赐 "+rewards.join("、")+"。","good");
  }
  if(big){ /* 已在上面记录 */ }
  floatText(big? "七日大礼 · 灵石+"+st : "签到 · 灵石+"+st+" 修为+"+ex, "good");
  closeModal(); render(); save();
  // 签到后展示福利总览
  setTimeout(()=>welfareMenu(), 30);
}

// 富哥体验（免费赠送，非充值；自然日限领 1 次，防无限白嫖）
const BLESSING_DAILY_KEY="xiuxian_blessing_daily";   // localStorage 键：{date:"YYYY-MM-DD"}
/** 今日是否已领取富哥体验 */
function blessingClaimedToday(){
  try{
    const d=JSON.parse(localStorage.getItem(BLESSING_DAILY_KEY)||"{}");
    return !!(d && d.date===todayStr());
  }catch(e){ return false; }
}
function blessingMarkClaimed(){
  try{ localStorage.setItem(BLESSING_DAILY_KEY, JSON.stringify({date:todayStr()})); }catch(e){}
}
function blessingWin(){
  // ★ 2026-11-27 下午（step116，用户拍板 A）：死后福利口补守卫
  if(!P || P.ended || !P.alive) return;
  if(blessingClaimedToday()){ toast("今日已领取，明日再来", 2400); welfareMenu(); return; }
  blessingMarkClaimed();
  if((P.blessing||0)<=0){
    // 未激活：给予一次免费体验（签到/广告可得，这里直接赠送3年作为保底体验）
    P.blessing=3;
    log("【富哥体验】仙缘垂青，你获赠三年「富哥体验」，修炼收益翻倍！","good");
  } else {
    P.blessing+=3;
    log("【富哥体验】续期三载，如今尚余 "+(P.blessing||0)+" 年。","good");
  }
  closeModal(); render(); save(); welfareMenu();
}

function welfareMenu(){
  const signed=P.lastSign===todayStr();
  const bl=P.blessing||0;
  const dp=questDailyProgress();
  const achN=Object.keys(P.flags._ach||{}).length;
  let html=MODAL_X+"<h2>福利中心</h2>"+
    "<p class='tag'>全部免费，无充值入口。签到与福利仅用于回馈玩家。</p><ul class='list'>"+
    "<li><b>每日任务</b>："+dp.done+" / "+dp.total+" 已完成"+(dp.done<dp.total?"　<span class='gold'>可领取</span>":"")+"<div class='row'><button class='btn' onclick='questMenu()'>做任务 / 领奖</button></div></li>"+
    "<li><b>成就殿堂</b>："+achN+" / "+ACHIEVEMENTS.length+" 已达成<div class='row'><button class='btn' onclick='achMenu()'>查看成就</button></div></li>"+
    "<li><b>今日签到</b>："+(signed?"<span class='good'>已签到</span>":"<span class='gold'>未签到</span>")+"　累计 "+(P.signDays||0)+" 天<div class='row'><button class='btn' onclick='signMenu()'>"+(signed?"查看":"去签到")+"</button></div></li>"+
    "<li><b>富哥体验</b>：剩余 <b>"+bl+"</b> 年"+(bl>0?"（修炼收益 ×2）":"")+"<br><span style='font-size:13px;color:var(--dim)'>七日签到可续，每日也可免费领取 1 次（+3 年）</span><div class='row'><button class='btn' onclick='blessingWin()' "+(blessingClaimedToday()?"disabled style='opacity:.5'":"")+">"+(blessingClaimedToday()?"今日已领取":(bl>0?"续期 +3 年":"立即免费领取"))+"</button></div></li>"+
    "<li><b>新手大礼包</b>：灵石/灵草/丹药一次性免费领取<div class='row'><button class='btn' onclick='starterPack()' "+(P.flags.starter?"disabled style='opacity:.5'":"")+">"+(P.flags.starter?"已领取":"领取")+"</button></div></li>"+
    "</ul>"+
    MODAL_BACK;
  showModal(html);
}

function starterPack(){
  // ★ 2026-11-27 下午（step116，用户拍板 A）：死后福利口补守卫
  if(!P || P.ended || !P.alive) return;
  if(P.flags.starter){ closeModal(); return; }
  P.flags.starter=1;
  P.stone+=888; P.exp+=666;
  for(let i=0;i<5;i++) _pushHerb(Engine.rint(5,20));
  P.pills["聚气丹"]=(P.pills["聚气丹"]||0)+3;
  P.life=Math.min(P.lifeMax,P.life+20);
  log("【新手大礼包】灵石+888、修为+666、灵草×5、聚气丹×3、寿元+20，尽数入囊！","good");
  closeModal(); render(); save(); welfareMenu();
}

function watchAd(rewardId){ _adArmed=rewardId; showRewardedAd(rewardId, ()=>closeModal()); }
function adMenu(){
  let html=MODAL_X+"<h2>观广告 · 换机缘</h2>"+
    "<p class='tag'>（此为激励视频广告位；观看后可得修仙助益，不影响正常游玩）</p><ul class='list'>";
  const items=[
    ['extra_bottle','额外催熟','玄玉瓶多催生一株灵草'],
    ['restore_life','续命十五','寿元 +15（伤势不愈）'],
    ['break_shield','突破护体','下次突破失败不折损修为'],
    ['explore_bonus','历练厚赏','立即多得灵石 20~60'],
  ];
  items.forEach(it=> html+="<li><b>"+it[1]+"</b><br><span style='font-size:13px;color:var(--dim)'>"+it[2]+"</span><div class='row'><button class='btn' onclick=\"watchAd('"+it[0]+"')\">观看广告</button></div></li>");
  html+="</ul><div class='row'><button class='btn' onclick='render();closeModal()'>返回</button></div>";
  showModal(html);
}

/* ============================ 启动页逻辑 ============================ */
/* 说明：H5 是网页、资源本身就小，这里的"加载进度"是**仪式感 + 合规信息展示位**，
 * 并非真的在加载大资源。进度条走完后显示"点击进入"，点击才淡出到游戏界面。 */
function splashRun(onEnter){
  const bar=$("#sbBar"), pct=$("#sbPct"), btn=$("#sbEnter"), sp=$("#splash");
  if(!bar||!sp){ if(onEnter) onEnter(); return; }
  // —— 开发专属直通：URL 带 ?dev=1（或 #dev）时跳过启动页加载动画，直接进游戏。
  // 用法：浏览器打开 index.html?dev=1 并存为书签/收藏，此后一键直达。
  // 正常玩家入口完全不受影响（启动页的适龄提示/协议入口/健康忠告合规展示位保留）。
  const __q=(location.search||"")+"#"+(location.hash||"");
  if(/[?&]dev(=1)?(?=&|#|$)/.test(__q) || /#dev(?=&|#|$)/.test(__q)){
    try{ sp.style.display="none"; }catch(e){}
    window.__splashEntered=true;
    if(onEnter){ try{ onEnter(); }catch(e){} }
    return;
  }
  // —— 老玩家加速（2026-10-18）：非首次启动时加载动画加速到约 1.5 秒（保留仪式感）
  let __seen=false;
  try{ __seen=localStorage.getItem("xiuxian_splash_seen")==="1"; }catch(e){}
  const __tick=__seen?15:90;   // 90ms→15ms，约 6 倍速，8~10 秒→1.5 秒
  let v=0, done=false;
  const steps=[
    {to:32,  txt:"正在唤醒玄玉瓶"},
    {to:61,  txt:"正在推演周天星斗"},
    {to:86,  txt:"正在铺开仙途画卷"},
    {to:100, txt:"准备就绪"}
  ];
  let si=0;
  const timer=setInterval(function(){
    // 分阶段推进，每阶段速度略有差异，观感更自然
    const target=steps[si]?steps[si].to:100;
    v += Math.max(0.6, (target-v)*0.16);
    if(v>=target-0.4){ v=target; si++; }
    if(v>100) v=100;
    bar.style.width=v.toFixed(1)+"%";
    const label=steps[Math.min(si,steps.length-1)];
    pct.textContent=(v>=100?"准备就绪 100%":(label?label.txt:"正在加载")+" "+Math.floor(v)+"%");
    if(v>=100 && !done){
      done=true; clearInterval(timer);
      pct.textContent="准备就绪 · 点击进入";
      btn.classList.add("show");
      btn.focus&&btn.focus();
    }
  }, __tick);

  function enterGame(){
    if(!done) return;   /* ★ 修复：进度条未走完时拒绝进入（防提前点击/键盘绕过） */
    if(sp.classList.contains("hide")) return;
    try{ localStorage.setItem("xiuxian_splash_seen","1"); }catch(e){}   /* ★ 老玩家标记：下次秒进 */
    sp.classList.add("hide");
    setTimeout(function(){ try{ sp.style.display="none"; }catch(e){} }, 620);
    // 淡出后交由游戏引导流程（读档或选根骨界面），并在其后弹签到/收菜
    setTimeout(function(){
      window.__splashEntered=true;
      if(onEnter) try{ onEnter(); }catch(e){}
    }, 260);
  }
  btn.addEventListener("click", enterGame);
  // 键盘支持（回车/空格进入）
  document.addEventListener("keydown", function(e){
    if((e.key==="Enter"||e.key===" ") && btn.classList.contains("show")){ e.preventDefault(); enterGame(); }
  });
}

/* ============================ 开局测灵根（Roll 灵根） ============================
 * 概率严格固定（取自 data.js 的 ROLL_WEIGHTS，总和 100）：
 *   天灵根 0.5% / 变异灵根 5% / 真灵根 20% / 伪灵根 60.5% / 废灵根 14%。
 * 流程：新档/转生开局先进测灵根页 → 点「测灵根」免费首测 → 最多 5 次免费重Roll
 *   （localStorage 持久化，刷新页面不回退；踏入仙途锁定灵根时重置，下一世重新计）→
 *   免费用完后按钮变为「🔮 观天机（测灵根）」，可无限次（HIDE_AD_UI 时直接重Roll，不走广告流程）。
 * 天灵根保底：每广告重Roll一次 rerollCount+1，达到 ROLL_PITY_MAX(50) 必出天灵根并清零。
 *   该进度持久化于 localStorage 键 xiuxian_roll_pity（与免费次数键 xiuxian_roll_free 并列），
 *   刷新/关页再进来都不回退；点「踏入仙途」锁定灵根时清零，下一世重新攒。
 * 锁定：点「踏入仙途」后灵根本世不可更改，轮回转世后重新开测。
 * 轮回印记重Roll：接口预留（rebirthMarksAvailable），当前转生系统无可消耗印记变量，恒为 0 不显示。 */
const ROLL_FREE_KEY = "xiuxian_roll_free";
const ROLL_PITY_KEY = "xiuxian_roll_pity";   // 天灵根保底进度（rerollCount）持久化键：刷新页面不清零
let rollCurRoot = null;   // 当前测出的具体灵根（与档次同名，key 即 ROOTS 的键）；踏入仙途后清空
let rollCurTier = null;   // 当前测出的档次（ROOT_TIER_CONFIG id，取配色/文案用）
let rerollCount = 0;      // 天灵根保底计数：仅天机重Roll 累加，达到 ROLL_PITY_MAX(50) 触发保底后清零；值持久化于 ROLL_PITY_KEY

/* rollPityMax 已迁移至 engine.js（Engine.rollPityMax） */

/** 读取持久化的保底进度：键缺失/非法 → 0；越界 → 截断到 [0, ROLL_PITY_MAX] */
function rollPityLoad(){
  try{
    if(typeof localStorage==="undefined" || !localStorage) return 0;
    const v=parseInt(localStorage.getItem(ROLL_PITY_KEY),10);
    return isNaN(v) ? 0 : Math.max(0, Math.min(Engine.rollPityMax(), v));
  }catch(e){ return 0; }
}
/** 写入持久化的保底进度，并同步内存变量 rerollCount（两者永远同值） */
function rollPitySave(v){
  rerollCount = Math.max(0, Math.min(Engine.rollPityMax(), v|0));
  try{
    if(typeof localStorage!=="undefined" && localStorage) localStorage.setItem(ROLL_PITY_KEY, String(rerollCount));
  }catch(e){}
}
/** 踏入仙途 / 灵根锁定：保底进度清零并落盘（下一世重新攒） */
function rollPityReset(){ rollPitySave(0); }

/** 轮回印记可用数（接口预留）：未来加入可消耗的「轮回印记」后，在此返回真实数量即可 */
function rebirthMarksAvailable(){ return 0; }

function rollFreeLeft(){
  try{ const v=parseInt(localStorage.getItem(ROLL_FREE_KEY),10);
    return isNaN(v)?ROLL_FREE_MAX:Math.max(0,Math.min(ROLL_FREE_MAX,v)); }
  catch(e){ return ROLL_FREE_MAX; }
}
function rollFreeConsume(){ const v=rollFreeLeft(); if(v<=0) return; try{ localStorage.setItem(ROLL_FREE_KEY, String(v-1)); }catch(e){} }
function rollFreeReset(){ try{ localStorage.setItem(ROLL_FREE_KEY, String(ROLL_FREE_MAX)); }catch(e){} }

/** 严格按 ROLL_WEIGHTS 概率抽档次（0.5/5/20/60.5/14，总和 100） */
/* rollRootTier 已迁移至 engine.js（Engine.rollTier） */
/** 档次 → 具体灵根：ROOTS 的键已与 ROOT_TIER_CONFIG 的 id 完全同名，故为恒等映射（非法档次兜底伪灵根） */
function rollTierToRoot(tier){
  return ROOT_TIER_MAP[tier] ? tier : "wei";
}
/** 测灵根页的灵根文案：只保留文字描述（神秘感），不显示具体百分比 */
function rollOddsText(){
  return ROLL_WEIGHTS.map(function(w){
    const t=ROOT_TIER_MAP[w[0]];
    const r=ROOTS[w[0]];
    return (t? t.name : w[0])+"·"+(r? r.rarity : "");
  }).join(" ｜ ");
}
function rollRootOnce(){
  rollCurTier=Engine.rollTier();
  rollCurRoot=rollTierToRoot(rollCurTier);
  rollPageRender();
}
/** 重Roll：优先消耗免费次数；免费次数用完后重Roll（天机推演）。
 *  HIDE_AD_UI 为真时不走广告流程，直接执行重Roll回调（保底计数与重Roll逻辑原样）；
 *  为假时走 showRewardedAd（完整观看回调后才重Roll，失败/中途退出不重Roll）。
 *  天机重Roll每次 rerollCount+1 并写入 localStorage（键 xiuxian_roll_pity，刷新页面不清零）；
 *  达到 ROLL_PITY_MAX(50) 触发天灵根保底（本次必定天灵根），触发后计数清零并落盘。免费重Roll不计入。 */
function rollReroll(){
  if(rollFreeLeft()>0){ rollFreeConsume(); rollRootOnce(); return; }
  const doReroll = function(){
    rollPitySave(rerollCount+1);           // 累加并持久化：刷新页面进度不回退
    if(rerollCount>=Engine.rollPityMax()){        // 天灵根保底：必定出天灵根并清零计数
      rollPitySave(0);                     // 清零并落盘
      rollCurTier="tian"; rollCurRoot="tian";
      rollPageRender();
      return;
    }
    rollRootOnce();
  };
  if(typeof HIDE_AD_UI!=="undefined"&&HIDE_AD_UI){ doReroll(); return; }
  _adArmed="roll_root"; showRewardedAd("roll_root", doReroll);
}
/** 轮回印记重Roll（接口预留）：印记可用时由 rollPageRender 渲染此入口 */
function rollRerollByMark(){
  if(rebirthMarksAvailable()<=0) return;
  // TODO: 未来转生系统加入「轮回印记」后，在此扣减 1 枚再重Roll
  rollRootOnce();
}
function startScreen(subtitle){ rerollCount=rollPityLoad(); rollPageRender(); }   // 进入测灵根页即从存档恢复保底进度
function rollPageRender(){
  const nmVal=($("#nm")&&$("#nm").value)?$("#nm").value:"苏尘";   // 重渲染时保留已输入的道号
  let html="<h2 class='end-title'>凡尘仙途</h2>"+
    "<p class='center' style='color:var(--dim)'>一介凡人，掌中玄玉瓶，于弱肉强食之修仙界，步步登天。</p>";
  // 轮回遗产提示（仅转生玩家可见）
  if(REBIRTH.rebirths>0){
    html+="<div class='rebirth-box' style='margin:10px 0'>"+
      "<p class='center gold'>☯ 轮回第 "+REBIRTH.rebirths+" 世 ｜ 称号「"+rebirthTitleName()+"」</p>"+
      "<p class='center' style='font-size:13px;color:var(--dim)'>"+
        "修炼速度 +"+Math.round(rebirthSpeedBonus()*100)+"% ｜ 起始瓶重 "+rebirthStartBottle()+" ｜ 初始灵石 "+rebirthStartStone()+
      "</p></div>";
  } else {
    html+="<p class='center tag'>飞升或坐化后，可将感悟凝为轮回印记，转生继承 —— 越玩越快，越修越强。</p>";
  }
  html+="<p>请输入你的道号：</p><p><input id='nm' value='"+nmVal+"' style='width:100%;padding:8px;background:#0a0d12;border:1px solid var(--line);color:var(--gold2);border-radius:8px;font-family:inherit;font-size:16px'></p>";
  // 天灵根保底进度提示（醒目位置：测灵根区上方，实时随天机重Roll刷新）
  html+="<p class='center' style='margin:8px 0 4px;font-size:13px;color:var(--gold2)'>🔮 天机推演：<b style='font-size:15px'>"+rerollCount+" / "+Engine.rollPityMax()+"</b>"+(rerollCount>0?"（"+(Engine.rollPityMax()-rerollCount)+" 次观天机内必出天灵根）":"（观天机，可重测根骨）")+"<span style='font-size:11px;color:var(--dim)'> · 进度已存档，刷新不清零</span></p>";
  // —— 测灵根区 ——
  const tier=rollCurTier?ROOT_TIER_MAP[rollCurTier]:null;
  const root=rollCurRoot?ROOTS[rollCurRoot]:null;
  if(!tier){
    html+="<div class='rebirth-box' style='text-align:center;margin:12px 0'>"+
      "<p class='center' style='font-size:15px;color:var(--dim)'>仙途第一步，先问根骨。</p></div>";
    html+="<div class='row'><button class='btn hot' style='width:100%' onclick='rollRootOnce()'>测 灵 根</button></div>";
  } else {
    html+="<div class='rebirth-box' style='text-align:center;margin:12px 0'>"+
      "<p class='center' style='font-size:13px;color:var(--dim)'>灵根已测出</p>"+
      "<p class='center root-reveal' style='font-size:22px;font-weight:bold;color:"+tier.color+";text-shadow:0 0 12px "+tier.color+"55'>"+root.name+"</p>"+
      "<p class='center'><span class='pill' style='color:"+tier.color+";border-color:"+tier.color+"'>"+tier.name+" · "+tier.desc+"</span> <span class='pill'>"+root.rarity+"</span></p>"+
      "<p class='center tag' style='font-size:13px'>"+root.desc+"</p></div>";
    const left=rollFreeLeft(), marks=rebirthMarksAvailable();
    html+="<div class='row'>";
    if(left>0) html+="<button class='btn' onclick='rollReroll()'>重Roll（剩余 "+left+" 次）</button>";
    else html+="<button class='btn' onclick='rollReroll()'>🔮 观天机（测灵根）</button>";
    if(marks>0) html+="<button class='btn' onclick='rollRerollByMark()'>☯ 消耗 1 枚轮回印记重Roll（余 "+marks+"）</button>";
    html+="<button class='btn hot' onclick='confirmRollRoot()'>踏入仙途</button></div>";
  }
  html+="<p class='tag' style='margin-top:10px'>灵根天定："+rollOddsText()+"。<br>灵根一经踏入仙途即锁定，本世不可更改；轮回转世后方可重新测灵。</p>";

  html+="<p class='center' style='margin-top:14px;font-size:13px'><a href='terms.html' target='_blank' style='color:var(--dim);text-decoration:underline'>用户服务协议</a> · <a href='privacy.html' target='_blank' style='color:var(--dim);text-decoration:underline'>隐私政策与免责声明</a></p>";
  showModal(html,true);
}
function confirmRollRoot(){
  if(!rollCurRoot) return;      // 未测出灵根不可进入
  begin(rollCurRoot);
}
function begin(rootKey){
  const nm=$("#nm")?$("#nm").value.trim():"苏尘";
  newGame(rootKey, nm||"无名");
  IDLE=idleNewState();          // 新档重置挂机状态，避免继承上一世的解锁/时间戳
  rollFreeReset();              // 灵根已锁定：免费重Roll次数重置，下一世开测时重新计 5 次
  rollPityReset();              // 灵根已锁定：天灵根保底进度清零并落盘，下一世重新攒
  rollCurRoot=null; rollCurTier=null;   // 清空测灵根页状态
  closeModal();
  log("你本是山野凡人，机缘巧合被 <b>云澜宗</b> 收入门墙。怀中那只玄玉瓶，将在今夜改变你的命数。","title");
  // 新手开局面板：首次进入主界面前，先给一条醒目的「寿元即命数」道途警示（仅新开局触发一次）
  log("【道途警示】修仙无岁月，寿元即命数。世间吐纳、闭关、历练、炼丹皆需光阴，每过一载便折损一年寿元。唯有突破大境界，夺天地造化，方可重铸寿元上限！切记：莫等寿元枯竭，空悲切。","title");
  mainStory();
  render();
  switchTab("home", true);     // 新开局固定落在主页，先看主角与修为
  save();
  // 启动挂机心跳（读档分支在 load 事件里已启动）
  if(!window.__idleTimer){ window.__idleTimer=setInterval(idleHeartbeat, 1000); }
  // 不再自动弹出福利中心，仅轻提示引导玩家主动点击
  setTimeout(function(){ toast("每日福利可领，点下方「福利中心」"); }, 600);
}
/* ============================ 轮回殿堂 ============================ */
function rebirthMenu(){
  const nextBonus = Math.round(Math.min(1.2,(REBIRTH.rebirths+1)*0.12)*100);
  let html=MODAL_X+"<h2>轮回殿堂</h2>"+
    "<p class='tag'>飞升或坐化后转生，可继承前世遗产，越轮回越强。</p>"+
    "<div class='rebirth-box'>"+
      "<div class='rebirth-grid'>"+
        "<div><span>轮回次数</span><b>"+REBIRTH.rebirths+"</b></div>"+
        "<div><span>当前称号</span><b class='gold'>"+rebirthTitleName()+"</b></div>"+
        "<div><span>名望值</span><b>"+REBIRTH.fame+"</b></div>"+
        "<div><span>最高境界</span><b>"+(REBIRTH.bestRealm>0?REALMS[REBIRTH.bestRealm].name:"—")+"</b></div>"+
        "<div><span>累计飞升</span><b>"+REBIRTH.ascendedN+" 次</b></div>"+
        "<div><span>累计坐化</span><b>"+REBIRTH.diedN+" 次</b></div>"+
      "</div>"+
    "</div>"+
    "<h3>当前遗产</h3><ul class='list'>"+
      "<li><b>修炼速度</b><span class='pill'>+"+Math.round(rebirthSpeedBonus()*100)+"%</span></li>"+
      "<li><b>玄玉瓶起始重数</b><span class='pill'>第 "+rebirthStartBottle()+" 重</span></li>"+
      "<li><b>初始灵石</b><span class='pill'>"+rebirthStartStone()+"</span></li>"+
    "</ul>"+
    "<h3>称号之路</h3><ul class='list'>";
  REBIRTH_TITLES.forEach(function(t){
    const got = REBIRTH.fame>=t.need;
    html+="<li><b class='"+(got?"gold":"")+"'>"+(got?"✦ ":"🔒 ")+t.name+"</b>"+
      "<span class='pill'>名望 "+t.need+"</span></li>";
  });
  html+="</ul>"+
    "<p class='center tag'>再转生一次，下世修炼加成将达 <b class='gold'>+"+nextBonus+"%</b>。</p>"+
    MODAL_BACK;
  showModal(html);
}

/* 重开一世：清除全部本机数据并强制刷新，回到开局测灵根页。
 * 注意顺序：先停心跳定时器、置 P=null（防止 pagehide 的 idleMarkLogout→save 把存档写回去），
 * 再 localStorage.clear()，最后 location.reload()。 */
function restart(){
  showModal(MODAL_X+"<h2>重开一世</h2>"+
    "<p class='tag'>将清除本机全部数据（localStorage.clear）：当前存档、轮回印记与转生记录、每日离线翻倍次数、测灵根免费重Roll次数等，并回到开局「测灵根」界面。此操作不可恢复，确定重来？</p>"+
    "<div class='row'><button class='btn' onclick='closeModal()'>再想想</button>"+
    "<button class='btn danger' onclick='doFullRestart()'>确认清除 · 重开一世</button></div>", true);
}
function doFullRestart(){
  try{ if(window.__idleTimer){ clearInterval(window.__idleTimer); window.__idleTimer=null; } }catch(e){}
  P=null;                 // 置空后 pagehide/beforeunload 的存档打点自动跳过，不会把旧档写回
  try{ localStorage.clear(); }catch(e){}
  location.reload();
}

/* 每次操作后存档 */
const _render=render;
render=function(){ _render(); if(P&&!P.ended) save(); };

/* ============================ 开发者调试模式 ============================ */
/* 地址栏带 ?dev=1（或 #dev=1）时进入调试模式：
 *   1) boot() 跳过本地存档读取，直接进「测灵根」开局界面（只跳过读档，不删除存档本身）；
 *   2) 测灵根页显示隐藏按钮「一键出天灵根」；
 *   3) 角色页显示隐藏按钮「一键结丹期大圆满」。
 * 正常访问（无参数）时 DEV_MODE=false，原有存档逻辑与界面零变化。 */
const DEV_MODE=(function(){
  try{ return location.search.indexOf("dev=1")>=0 || location.hash.indexOf("dev=1")>=0; }
  catch(e){ return false; }
})();
/** ★ 全局广告隐藏开关（2026-10-28：玩家界面不再出现广告入口/广告位/触发点；true=隐藏，false=恢复）。只影响 UI 渲染与玩家流程是否经过广告函数，不动广告逻辑与统计本身；数据看板仍只在 ?dev=1 开发者控制台。 */
const HIDE_AD_UI=true;
/** [DEV] 测灵根页隐藏按钮：跳过概率直接测出天灵根 */
function devSetTianRoot(){
  rollCurTier="tian"; rollCurRoot="tian";
  rollPageRender();
}

/** [DEV] 洞府页隐藏按钮：一键备足洞府一期测试资粮（种/收/升级/妖丹闭环验证用） */
function devCaveTest(){
  if(!P||P.ended) return;
  if(P.realmIdx<1){ P.realmIdx=1; P.stage=0; }          // 保底筑基
  if(!P.cave){ P.contrib=Math.max(P.contrib||0,20); openCave(); }
  P.stone=(P.stone||0)+30000;
  P.contrib=(P.contrib||0)+200;
  [15,15,15,10,10,10,3,3].forEach(y=>_pushHerb(y));
  P.items=P.items||{}; P.items["妖丹"]=(P.items["妖丹"]||0)+2;
  P.flags._spiritDog=1;   // 二期测试：默认救过灵犬，可迎回
  log("[DEV] 洞府测试资粮已发放：灵石+30000、贡献+200、灵草×8（15年×3/10年×3/3年×2）、妖丹×2、灵犬伏笔已埋。","event");
  render(); save();
}

/* ============================ 启动 ============================ */
/* boot()：启动页点击进入后才执行真正的游戏引导（读档 / 选灵根 / 起心跳）。
 * 注意：**不再自动弹出福利/签到窗口**——玩家嫌烦，改为主动点击菜单进入。
 * 可领提醒通过菜单「福利中心」条目的红点(hot)体现，不打断操作。 */
function boot(){
  devFabRefresh();   // ★ DEV 悬浮按钮（开局界面也显示）
  syncSndBtn();      // ★ 2026-11-01 音效：按 localStorage 偏好同步静音按钮图标
  if(DEV_MODE){ startScreen(); return; }   // 调试模式：跳过读档，直接进「测灵根」（不删档，正常访问不受影响）
  // 恢复上次停留的 Tab（默认主页）
  try{
    const t=localStorage.getItem(TAB_KEY);
    if(t && TABS.some(x=>x.id===t)) ACTIVE_TAB=t;
  }catch(e){}
  if(load() && P && !P.ended){
    // ★ 2026-11-03 下午：读档兜底——渡劫期存档若仍有未了因果（老档/崩溃中断错过走马灯），
    //   读档即补一次清算并 defer 飞升。离线收益流程会检测 mask 已弹而自动让路，不会被盖掉。
    if(P.realmIdx>=8 && hasPendingCausality()){ P.flags._settled=1; __ascendDeferred=true; settleCausality(); }
    render();
    switchTab(ACTIVE_TAB, true);          // 按记忆切页，避免开局仍是默认页
    log("（读取昔日存档，继续你的仙途。）","event");
    // 顺序很关键：必须先结算离线收益，再启动心跳。
    // 心跳会把 lastOnline 推进到当前时刻，若先跑心跳，离线收益会被"吃掉"。
    setTimeout(function(){
      if(IDLE.unlocked && ((IDLE.pending && IDLE.pending.exp>0) || idleCalcOffline().seconds>0)){
        // 离线收益自动结算（公式不变）：先挂账 IDLE.pending 并弹「闭关归来」，
        // 玩家点「收下机缘」才正式入账；上次未收下的挂账也会在这里恢复弹窗
        idleOfflineAutoSettle();
      } else if(P.lastSign!==todayStr()){
        // 今日未签到：只做轻提示，不弹窗
        toast("每日签到可领，点下方「福利中心」");
      }
    }, 500);
    setTimeout(function(){                                 // 心跳延后启动
      if(!window.__idleTimer) window.__idleTimer=setInterval(idleHeartbeat, 1000);
    }, 1500);
  }
  else { startScreen(); }
}

/* 记录退出时间戳：关闭页面 / 切后台时打点并存档，作为下次离线收益的计算基准 */
window.addEventListener("pagehide", idleMarkLogout);
window.addEventListener("beforeunload", idleMarkLogout);
document.addEventListener("visibilitychange", function(){ if(document.hidden) idleMarkLogout(); });

window.addEventListener("load",()=>{
  // 启动页：显示适龄提示 / 协议入口 / 健康忠告，点击"进入"后淡出并调用 boot()
  if(window.__splashEntered){ boot(); return; }   // 防止重复初始化
  splashRun(boot);
});
// 点击遮罩关闭（结局与战斗面板除外：战斗必须点「普通攻击/技能/防御」推进或「收势离去」结束）
$("#mask").addEventListener("click",e=>{ if(e.target.id==="mask"){ const m=$("#modal").innerHTML; if(!m.includes("end-title") && !m.includes("combat-lock") && !m.includes("choice-lock")) closeModal(); } });
