/* ============================================================================
 * 凡尘仙途 · Web Audio 纯合成音频引擎（2026-11-01）
 * ----------------------------------------------------------------------------
 * 设计约束：
 *  ① 零外部音频文件：全部实时合成，不增包体积、无版权问题、离线可玩；
 *  ② 浏览器自动播放策略：AudioContext 懒创建，首次用户手势后解锁；
 *  ③ 无 AudioContext 环境静默降级，任何调用都不抛异常；
 *  ④ 偏好只存 localStorage（"fc_sound"），不进游戏存档、不升 SAVE_VERSION；
 *  ⑤ 审美统一"古风修仙"：音色以 sine/triangle 为主，忌 sawtooth/square 科幻感；
 *      旋律只用 A 宫五声音阶（宫商角徵羽），打击用滤波噪声。
 * 打磨 bar（用户定）：
 *  ① ADSR：所有声源 attack ≥ 0.005（防爆音/咔哒），衰减指数自然；
 *  ② 无 clipping：单个声源峰值 ≤ 0.6，总线 master 0.9 / sfx 0.5 / bgm 0.16；
 *  ③ BGM 始终垫底（约为 SFX 的 1/3 感知响度），手机外放不炸；
 *  ④ 高频触发音（uiClick/swordHit/tradeCoin/guard）短（≤0.35s）、轻（vol≤0.35），
 *      带 ±5% 音高/时长随机微调，防机械重复疲劳；
 *  ⑤ BGM 纯 generative 调度，无固定循环点 → 天然无缝，无咔哒声。
 * ========================================================================== */
(function(){
'use strict';

/* ---------------- 0. 偏好与基础 ---------------- */
var PREF_KEY = 'fc_sound';
var on = true;
try{
  if(typeof localStorage !== 'undefined' && localStorage.getItem(PREF_KEY) === '0') on = false;
}catch(e){}

var AC = null, master = null, sfxBus = null, bgmBus = null, verbDelay = null;
var BUS = { master: 0.9, sfx: 0.5, bgm: 0.16 };   // BGM ≈ SFX 的 1/3 感知响度

function ac(){
  if(AC) return AC;
  try{
    var Ctor = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
    if(!Ctor) return null;
    AC = new Ctor();
    master = AC.createGain(); master.gain.value = BUS.master; master.connect(AC.destination);
    sfxBus = AC.createGain(); sfxBus.gain.value = BUS.sfx; sfxBus.connect(master);
    bgmBus = AC.createGain(); bgmBus.gain.value = BUS.bgm; bgmBus.connect(master);
    // 简易空间混响：delay 0.29s + feedback 0.38，营造洞府/山野的空间感
    verbDelay = AC.createDelay(1.0); verbDelay.delayTime.value = 0.29;
    var fb = AC.createGain(); fb.gain.value = 0.38;
    var wet = AC.createGain(); wet.gain.value = 0.5;
    verbDelay.connect(fb); fb.connect(verbDelay);
    verbDelay.connect(wet); wet.connect(master);
  }catch(e){ AC = null; }
  return AC;
}

/* 人性化微调：±amt 随机（高频音防疲劳） */
function human(v, amt){ amt = amt || 0.05; return v * (1 + (Math.random()*2-1)*amt); }

/* 挂起守卫：context 被浏览器挂起时跳过本次发声（防 pile-up 爆音），并尝试 resume */
function guardSuspended(c){
  if(!c) return true;
  if(c.state === 'suspended'){ try{ c.resume(); }catch(e){} return true; }
  return false;
}

/* ---------------- 1. 合成基元 ----------------
 * tone: {f, f2(滑音目标), dur, type, vol, attack, delay, dest, send(混响量), lp(低通), human(音高微调量)}
 * noise:{dur, vol, attack, delay, dest, send, fType, freq, freq2, Q}
 * 包络：attack 线性起音 → 指数衰减到 0.0001（自然收尾，无咔哒） */
function tone(o){
  var c = ac(); if(!c || !on || guardSuspended(c)) return;
  var t0 = c.currentTime + (o.delay || 0);
  var osc = c.createOscillator();
  osc.type = o.type || 'sine';
  osc.frequency.setValueAtTime(Math.max(20, human(o.f, o.human || 0)), t0);
  if(o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t0 + o.dur);
  var g = c.createGain();
  var atk = Math.max(0.005, o.attack || 0.008);
  var vol = Math.min(0.6, o.vol || 0.3);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  var tail = g;
  if(o.lp){ var flt = c.createBiquadFilter(); flt.type='lowpass'; flt.frequency.value=o.lp; osc.connect(flt); flt.connect(g); }
  else osc.connect(g);
  tail.connect(o.dest || sfxBus);
  if(o.send && verbDelay){ var s = c.createGain(); s.gain.value = o.send; tail.connect(s); s.connect(verbDelay); }
  try{ osc.start(t0); osc.stop(t0 + o.dur + 0.05); }catch(e){}
}

function noise(o){
  var c = ac(); if(!c || !on || guardSuspended(c)) return;
  var t0 = c.currentTime + (o.delay || 0);
  var len = Math.max(1, Math.floor(c.sampleRate * o.dur));
  var buf = c.createBuffer(1, len, c.sampleRate);
  var d = buf.getChannelData(0);
  for(var i = 0; i < len; i++) d[i] = Math.random()*2 - 1;
  var src = c.createBufferSource(); src.buffer = buf;
  var flt = c.createBiquadFilter();
  flt.type = o.fType || 'lowpass';
  flt.frequency.setValueAtTime(o.freq || 1000, t0);
  if(o.freq2) flt.frequency.exponentialRampToValueAtTime(Math.max(40, o.freq2), t0 + o.dur);
  flt.Q.value = o.Q || 0.8;
  var g = c.createGain();
  var atk = Math.max(0.005, o.attack || 0.008);
  var vol = Math.min(0.6, o.vol || 0.3);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  src.connect(flt); flt.connect(g); g.connect(o.dest || sfxBus);
  if(o.send && verbDelay){ var s = c.createGain(); s.gain.value = o.send; g.connect(s); s.connect(verbDelay); }
  try{ src.start(t0); src.stop(t0 + o.dur + 0.05); }catch(e){}
}

/* 拨弦 pluck：古风主音色（triangle + 快 attack + 指数长衰减 + 低通） */
function pluck(t, f, vol, dur, dest, lp){
  var c = ac(); if(!c || !on || guardSuspended(c)) return;
  var osc = c.createOscillator(); osc.type = 'triangle';
  osc.frequency.setValueAtTime(f, t);
  var flt = c.createBiquadFilter(); flt.type='lowpass'; flt.frequency.value = lp || 1800;
  var g = c.createGain();
  vol = Math.min(0.6, vol);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 1.2));
  osc.connect(flt); flt.connect(g); g.connect(dest || sfxBus);
  if(verbDelay){ var s = c.createGain(); s.gain.value = 0.25; g.connect(s); s.connect(verbDelay); }
  try{ osc.start(t); osc.stop(t + (dur || 1.2) + 0.05); }catch(e){}
}

/* 编钟 bell：sine 基频 + 2.76x 泛音（钟的特征分频）+ 长衰减；t 为绝对时间 */
function bell(t, f, vol, dur, dest, send){
  var c0 = ac(); if(!c0) return;
  var dt = Math.max(0, t - c0.currentTime);
  tone({f:f, dur:dur, type:'sine', vol:vol, attack:0.008, delay:dt, dest:dest, send:send});
  tone({f:f*2.76, dur:dur*0.6, type:'sine', vol:vol*0.25, attack:0.008, delay:dt, dest:dest});
}

/* ---------------- 2. SFX 注册 ----------------
 * defSfx(name, attack, peak, fn)：attack/peak 在加载时注册进盲审表（单源头）。
 * 每条注释 = 设计意图（一句话）+ 关键参数。 */
var SFX = {};
var _attacks = {}, _peaks = {};
function defSfx(name, attack, peak, fn){ _attacks[name] = attack; _peaks[name] = peak; SFX[name] = fn; }

/* 通用：玉石轻叩，短促清亮，一切按钮的触感反馈（高频，短轻+微调） */
defSfx('uiClick', 0.006, 0.22, function(){
  tone({f:740, dur:human(0.07,0.05), type:'triangle', vol:0.22, attack:0.006, human:0.05});
});
/* 修炼/吐纳：磬一声 + 气息悠长，打坐入定的仪式感（低频按钮用 uiClick，闭关式吐纳用此） */
defSfx('meditate', 0.01, 0.3, function(){
  tone({f:660, dur:1.6, type:'sine', vol:0.28, attack:0.01, send:0.5});
  tone({f:1320, dur:1.0, type:'sine', vol:0.08, attack:0.01, send:0.4});
  noise({dur:0.9, vol:0.06, attack:0.25, fType:'lowpass', freq:500});
});
/* 战斗·剑击：脆。金属感=高频噪声 + 下扫 triangle（高频，短轻+微调） */
defSfx('swordHit', 0.005, 0.32, function(){
  noise({dur:human(0.1,0.05), vol:0.28, attack:0.003, fType:'highpass', freq:2500});
  tone({f:340, f2:150, dur:0.14, type:'triangle', vol:0.3, attack:0.005, human:0.05});
});
/* 战斗·重击/爆发技：沉。低频正弦下潜 + 低通噪声冲击 */
defSfx('heavyHit', 0.006, 0.5, function(){
  tone({f:110, f2:38, dur:0.45, type:'sine', vol:0.5, attack:0.006});
  noise({dur:0.3, vol:0.32, attack:0.006, fType:'lowpass', freq:700});
});
/* 战斗·束缚命中：闷。低频顿挫 + 丝弦紧绷的高频 shimmer */
defSfx('bindHit', 0.006, 0.4, function(){
  tone({f:95, dur:0.18, type:'sine', vol:0.38, attack:0.006});
  noise({dur:0.06, vol:0.12, attack:0.005, fType:'highpass', freq:4000});
});
/* 战斗·回春治疗：润。上行柔波，attack 放缓到 0.02 去攻击性 */
defSfx('heal', 0.02, 0.25, function(){
  tone({f:420, f2:840, dur:0.5, type:'sine', vol:0.24, attack:0.02, send:0.3});
  tone({f:630, f2:1260, dur:0.4, type:'sine', vol:0.08, attack:0.02, delay:0.05});
});
/* 战斗·格挡：木质敲击。短促 triangle + 带通噪声（高频，短轻+微调） */
defSfx('guard', 0.005, 0.35, function(){
  tone({f:190, dur:0.08, type:'triangle', vol:0.33, attack:0.005, human:0.05});
  noise({dur:0.06, vol:0.18, attack:0.005, fType:'bandpass', freq:900, Q:2});
});
/* 战斗·胜利：五声短句上扬（D4 E4 F#4 A4），明快不吵 */
defSfx('victory', 0.008, 0.3, function(){
  var ns=[293.66,329.63,369.99,440];
  for(var i=0;i<ns.length;i++)
    tone({f:ns[i], dur:0.3, type:'triangle', vol:0.28, attack:0.008, delay:i*0.12, send:0.25});
});
/* 战斗·落败：低鸣下沉，sine 196→98Hz，1.1s */
defSfx('defeat', 0.02, 0.35, function(){
  tone({f:196, f2:98, dur:1.1, type:'sine', vol:0.33, attack:0.02, send:0.4});
});
/* 历练·遭遇强敌：战鼓三连击 + 号角泛音长音，只用于 elite/boss 开场 */
defSfx('battleDrum', 0.006, 0.45, function(){
  var hits=[0,0.28,0.56,0.72];
  for(var i=0;i<hits.length;i++){
    tone({f:85, f2:42, dur:0.4, type:'sine', vol:0.42, attack:0.006, delay:hits[i]});
    noise({dur:0.12, vol:0.2, attack:0.005, fType:'lowpass', freq:400, delay:hits[i]});
  }
  tone({f:98, dur:1.2, type:'sine', vol:0.18, attack:0.05, delay:0.1, send:0.3});
  tone({f:147, dur:1.2, type:'sine', vol:0.1, attack:0.05, delay:0.1});
});
/* 突破成功：编钟琶音上行（A3 B3 C#4 E4 A4），亮，节奏明快 */
defSfx('breakthrough', 0.008, 0.32, function(){
  var ns=[220,246.94,277.18,329.63,440], t=ac().currentTime;
  for(var i=0;i<ns.length;i++) pluck(t + i*0.14, ns[i], 0.32, 0.9, sfxBus, 2200);
});
/* 境界提升：恢弘乐句（A2 E3 A3 C#4 E4 A4）+ 低鼓点，与 breakthrough 的"亮"区分出"重" */
defSfx('realmUp', 0.01, 0.34, function(){
  var ns=[110,164.81,220,277.18,329.63,440], t=ac().currentTime;
  for(var i=0;i<ns.length;i++) pluck(t + i*0.18, ns[i], 0.34, 1.4, sfxBus, 2000);
  tone({f:70, f2:40, dur:0.5, type:'sine', vol:0.3, attack:0.01, delay:0.1});
});
/* 渡劫·雷劫：先声（高频 crack）后雷（低频轰鸣 1.8s），与普通突破彻底区分 */
defSfx('thunder', 0.02, 0.5, function(){
  noise({dur:0.05, vol:0.2, attack:0.005, fType:'highpass', freq:3000});
  noise({dur:1.8, vol:0.45, attack:0.02, delay:0.12, fType:'lowpass', freq:140});
  tone({f:55, f2:28, dur:1.6, type:'sine', vol:0.42, attack:0.02, delay:0.12});
});
/* 炼丹·丹成：暖钟（E4+B4），润 */
defSfx('pillDone', 0.008, 0.3, function(){
  var t=ac().currentTime;
  bell(t, 329.63, 0.3, 0.9, sfxBus, 0.5);
  bell(t+0.12, 493.88, 0.22, 0.8, sfxBus, 0.4);
});
/* 炼丹·开炉：风箱渐起（噪声 swell，attack 0.15）+ 炉火 crackle */
defSfx('furnaceStart', 0.15, 0.25, function(){
  noise({dur:0.7, vol:0.22, attack:0.15, fType:'lowpass', freq:900});
  for(var i=0;i<3;i++)
    noise({dur:0.05, vol:0.12, attack:0.005, fType:'bandpass', freq:human(2000,0.2), Q:3, delay:0.2+i*0.18});
});
/* 炼丹·炸炉：闷爆（低频 burst）+ 碎裂（高频簇） */
defSfx('furnaceFail', 0.005, 0.5, function(){
  noise({dur:0.35, vol:0.48, attack:0.003, fType:'lowpass', freq:500});
  noise({dur:0.15, vol:0.2, attack:0.005, fType:'highpass', freq:2500, delay:0.08});
  tone({f:120, f2:50, dur:0.3, type:'sine', vol:0.4, attack:0.005});
});
/* 历练·出发：御风声（带通噪声 500→1400Hz 扫过，0.9s） */
defSfx('departWind', 0.1, 0.22, function(){
  noise({dur:0.9, vol:0.2, attack:0.1, fType:'bandpass', freq:500, freq2:1400, Q:1.5, send:0.3});
});
/* 历练·奇遇：风铃（高频 sine 簇随机 2-3 个），机缘清音，极轻 */
defSfx('fortuneChime', 0.005, 0.16, function(){
  var ns=[1318.5,1568,1975.5].sort(function(){return Math.random()-0.5;}).slice(0,2+Math.floor(Math.random()*2));
  for(var i=0;i<ns.length;i++)
    tone({f:ns[i], dur:1.2, type:'sine', vol:0.14, attack:0.005, delay:i*0.16, send:0.5});
});
/* 洞府·灵田成熟：三音上行（E5 G5 A5），木质清亮的生机感 */
defSfx('harvestLife', 0.006, 0.26, function(){
  var ns=[659.25,783.99,880];
  for(var i=0;i<ns.length;i++){
    tone({f:ns[i], dur:0.4, type:'sine', vol:0.24, attack:0.006, delay:i*0.09, send:0.2});
    tone({f:ns[i]*2, dur:0.25, type:'triangle', vol:0.06, attack:0.006, delay:i*0.09});
  }
});
/* 洞府·访客到：木质叩门两声 */
defSfx('visitorKnock', 0.005, 0.4, function(){
  for(var i=0;i<2;i++){
    tone({f:210, dur:0.07, type:'triangle', vol:0.38, attack:0.005, delay:i*0.28});
    noise({dur:0.05, vol:0.15, attack:0.005, fType:'bandpass', freq:800, Q:2, delay:i*0.28});
  }
});
/* 洞府·聚灵阵运转：低频嗡鸣起落（65Hz+130Hz），attack 0.2 缓起 */
defSfx('arrayHum', 0.2, 0.28, function(){
  tone({f:65, dur:1.4, type:'sine', vol:0.26, attack:0.2, send:0.3});
  tone({f:130, dur:1.2, type:'sine', vol:0.1, attack:0.2, delay:0.1});
});
/* 洞府·灵犬互动：两声短吠（带通噪声 + 音高下扫），生活气 */
defSfx('dogBark', 0.005, 0.3, function(){
  for(var i=0;i<2;i++){
    noise({dur:0.1, vol:0.22, attack:0.005, fType:'bandpass', freq:900, Q:3, delay:i*0.22});
    tone({f:320, f2:140, dur:0.14, type:'sine', vol:0.26, attack:0.005, delay:i*0.22, human:0.08});
  }
});
/* 坊市·交易成功：算盘珠连打（高频，短轻+微调）+ 铜钱"叮" */
defSfx('tradeCoin', 0.005, 0.22, function(){
  var fs=[2200,2600,2900];
  for(var i=0;i<fs.length;i++)
    tone({f:fs[i], dur:human(0.035,0.05), type:'triangle', vol:0.18, attack:0.005, delay:i*0.05, human:0.05});
  tone({f:2500, dur:0.5, type:'sine', vol:0.2, attack:0.005, delay:0.16, send:0.3});
});
/* 战斗·战利品入账：铜钱单"叮"（与 tradeCoin 的算盘区分） */
defSfx('coin', 0.005, 0.22, function(){
  tone({f:2500, dur:0.45, type:'sine', vol:0.2, attack:0.005, send:0.3, human:0.04});
});
/* 坊市·购买失败：闷的木鱼"笃"下行 */
defSfx('tradeFail', 0.006, 0.3, function(){
  tone({f:170, f2:120, dur:0.18, type:'sine', vol:0.28, attack:0.006});
});
/* 门派·接任务：竹简展开（摩擦扫 + 轻"哒"） */
defSfx('questAccept', 0.02, 0.18, function(){
  noise({dur:0.22, vol:0.16, attack:0.02, fType:'bandpass', freq:1800, freq2:900, Q:1.5});
  tone({f:520, dur:0.06, type:'triangle', vol:0.14, attack:0.005, delay:0.2});
});
/* 门派·交任务：印信落印（顿挫 + 0.14s 后轻印） */
defSfx('questDone', 0.006, 0.45, function(){
  tone({f:105, f2:60, dur:0.22, type:'sine', vol:0.42, attack:0.006});
  tone({f:90, f2:55, dur:0.12, type:'sine', vol:0.22, attack:0.006, delay:0.14});
});
/* 因果·回响/了断：编钟单音（A3）+ 大混响，宿命感 */
defSfx('karmaEcho', 0.01, 0.32, function(){
  bell(ac().currentTime, 220, 0.32, 2.2, sfxBus, 0.8);
});
/* 飞升：空灵上行琶音 + 高频 shimmer + 大混响（慢、空，与 breakthrough 的"亮/快"区分） */
defSfx('ascend', 0.02, 0.28, function(){
  var ns=[220,277.18,329.63,440,554.37,659.25];
  for(var i=0;i<ns.length;i++)
    tone({f:ns[i], dur:1.4, type:'sine', vol:0.24, attack:0.02, delay:i*0.22, send:0.7});
  tone({f:1760, dur:2.0, type:'sine', vol:0.05, attack:0.1, delay:0.6, send:0.6});
});
/* 坐化/陨落：低钟长衰减 3s，肃穆收尾 */
defSfx('passing', 0.02, 0.35, function(){
  bell(ac().currentTime, 110, 0.35, 3.0, sfxBus, 0.6);
  tone({f:220, f2:110, dur:1.5, type:'sine', vol:0.12, attack:0.02, delay:0.2, send:0.4});
});
/* 离线结算：晨钟（G3 196Hz + 钟泛音），2.6s */
defSfx('morningBell', 0.008, 0.34, function(){
  bell(ac().currentTime, 196, 0.34, 2.6, sfxBus, 0.55);
});
/* 注：手札翻页音（pageTurn）空缺——手札为滑动交互，无翻页按钮/动作可挂，宁缺毋滥。 */

/* ---------------- 3. BGM：五声音阶 generative 氛围 ----------------
 * 无固定循环点，scheduler 随机漫步 → 天然无缝。
 * calm：拨弦 + 低音 drone，~2.1s/拍；combat：~1.15s/拍 + 战鼓点 + 滤波打开。 */
var PENTA = [0, 2, 4, 7, 9];          // A 宫五声半音级
function pentaFreq(deg){
  var oct = Math.floor(deg / 5), st = PENTA[((deg % 5) + 5) % 5];
  var midi = 57 + oct*12 + st;        // 57 = A3
  return 440 * Math.pow(2, (midi - 69) / 12);
}
var bgmMode = 'calm', bgmTimer = null, droneNodes = [], nextT = 0, beatN = 0, walkDeg = 4;

function startDrone(){
  var c = ac(); if(!c || droneNodes.length) return;
  var flt = c.createBiquadFilter(); flt.type='lowpass'; flt.frequency.value = 240;
  var g = c.createGain(); g.gain.value = 0.5;
  flt.connect(g); g.connect(bgmBus);
  [55, 82.41, 110].forEach(function(f, i){
    var o = c.createOscillator(); o.type='triangle';
    o.frequency.value = f * (i===1 ? 1.003 : 1);   // 微失谐，暖
    o.connect(flt); try{ o.start(); }catch(e){}
    droneNodes.push(o);
  });
  var lfo = c.createOscillator(); lfo.frequency.value = 0.07;   // 慢 LFO：drone 呼吸感
  var lg = c.createGain(); lg.gain.value = 0.12;
  lfo.connect(lg); lg.connect(g.gain); try{ lfo.start(); }catch(e){}
  droneNodes.push(lfo);
}
function stopDrone(){
  droneNodes.forEach(function(n){ try{ n.stop(); }catch(e){} try{ n.disconnect(); }catch(e){} });
  droneNodes = [];
}
function scheduleBgm(){
  var c = ac(); if(!c || !on) return;
  if(c.state === 'suspended') return;
  var combat = (bgmMode === 'combat');
  while(nextT < c.currentTime + 1.2){
    if(nextT < c.currentTime - 0.5) nextT = c.currentTime + 0.1;
    walkDeg += [-2,-1,-1,1,1,2][Math.floor(Math.random()*6)];
    if(walkDeg < -2) walkDeg = -2; if(walkDeg > 12) walkDeg = 12;
    (function(t, f){
      var o = c.createOscillator(); o.type='triangle';
      o.frequency.setValueAtTime(f, t);
      var flt = c.createBiquadFilter(); flt.type='lowpass'; flt.frequency.value = combat ? 2600 : 1700;
      var g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(combat ? 0.4 : 0.5, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (combat ? 1.0 : 1.6));
      o.connect(flt); flt.connect(g); g.connect(bgmBus);
      if(verbDelay){ var s = c.createGain(); s.gain.value = 0.25; g.connect(s); s.connect(verbDelay); }
      try{ o.start(t); o.stop(t + 1.7); }catch(e){}
    })(nextT, pentaFreq(walkDeg));
    if(combat && beatN % 4 === 0){
      (function(t){
        var o = c.createOscillator(); o.type='sine';
        o.frequency.setValueAtTime(75, t); o.frequency.exponentialRampToValueAtTime(40, t+0.3);
        var g = c.createGain(); g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.4, t+0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t+0.35);
        o.connect(g); g.connect(bgmBus);
        try{ o.start(t); o.stop(t+0.4); }catch(e){}
      })(nextT);
    }
    nextT += human(combat ? 1.15 : 2.1, 0.25);
    beatN++;
  }
}
function startBgm(){
  var c = ac(); if(!c) return;
  if(bgmTimer) return;
  startDrone();
  nextT = c.currentTime + 0.3; beatN = 0;
  bgmTimer = setInterval(scheduleBgm, 450);
}
function stopBgm(){
  if(bgmTimer){ clearInterval(bgmTimer); bgmTimer = null; }
  stopDrone();
}

/* ---------------- 4. 对外 API ---------------- */
function unlock(){
  var c = ac(); if(!c) return;
  if(c.state === 'suspended'){ try{ c.resume(); }catch(e){} }
  if(on) startBgm();
}
if(typeof window !== 'undefined' && window.addEventListener){
  var _h = function(){ unlock(); };
  var evs = ['pointerdown', 'touchstart', 'keydown'];
  for(var i = 0; i < evs.length; i++){
    try{ window.addEventListener(evs[i], _h, {once:true, passive:true}); }
    catch(e){ try{ window.addEventListener(evs[i], _h); }catch(e2){} }
  }
  try{
    if(typeof document !== 'undefined')
      document.addEventListener('visibilitychange', function(){ if(!document.hidden) unlock(); });
  }catch(e){}
}

var AudioSys = {
  play: function(name){
    try{
      if(!on) return;
      var fn = SFX[name];
      if(typeof fn !== 'function') return;   // 未知音名静默忽略
      fn();
    }catch(e){/* 任何合成异常都不应打断游戏 */}
  },
  toggle: function(){
    on = !on;
    try{ if(typeof localStorage !== 'undefined') localStorage.setItem(PREF_KEY, on ? '1' : '0'); }catch(e){}
    try{ if(on){ unlock(); } else { stopBgm(); } }catch(e){}
    return on;
  },
  isOn: function(){ return on; },
  bgm: function(mode){
    try{
      if(mode !== 'calm' && mode !== 'combat') return;
      bgmMode = mode;
      if(on) unlock();
    }catch(e){}
  },
  /* 盲审/测试用：参数表（加载时注册，单源头） */
  _debug: {
    bus: BUS,
    attacks: _attacks,
    peaks: _peaks,
    sfxNames: function(){ return Object.keys(SFX); }
  }
};
if(typeof window !== 'undefined') window.AudioSys = AudioSys;
if(typeof globalThis !== 'undefined' && typeof window === 'undefined') globalThis.AudioSys = AudioSys;

})();
