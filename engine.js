/* ===========================================================================
 *  凡尘仙途 · engine.js —— 纯逻辑核心（无 DOM、无 localStorage、无全局可变状态）
 *  ---------------------------------------------------------------------------
 *  设计契约：
 *   · 只读显式传入的参数 + data.js 的数值常量；绝不触碰 window/document/
 *     localStorage/P/REBIRTH/IDLE 等全局。
 *   · 允许原地修改「显式传入」的 state 对象（调用方传 P 进来），但必须返回
 *     机器可读的结果（{ok, gains, died} / {leveled, events}），由 UI 层决定
 *     如何渲染日志、弹窗与结局。
 *   · 随机数一律走 Engine.rand()，可通过 Engine.setRng(fn) 注入种子随机源
 *     （数值仿真 / 单元测试用）；默认 Math.random。
 *   · 所有数值公式与迁移前的 main.js 实现逐字一致（迁移时已核对）。
 *  加载顺序：data.js → engine.js → main.js（见 xiuxian.html）。
 * =========================================================================== */
const Engine = {

  /* ============================ 调优常量（唯一来源） ============================
   *  原分散在 main.js 各处的 const，集中于此；main.js 保留同名别名指向 Engine.TUNE，
   *  既有调用点无需改动。改数值只改这里。 */
  TUNE: Object.freeze({
    SEC_PER_GAME_YEAR: 20,   // 挂机：多少真实秒 = 1 游戏年
    IDLE_EFFICIENCY: 0.3,    // 挂机效率系数
    OFFLINE_CAP_SEC: 8*3600, // 离线收益封顶 8 小时
    OFFLINE_MIN_SEC: 60,     // 离线不足 60 秒不计
    BOTTLE_CD: 2,            // 玄玉瓶月夜冷却（年）
    BOTTLE_RUSH_COST: 80,    // 冷却中强行引动的灵石费用
    ALCHEMY_YEARS: 1,        // 炼一炉丹推进的岁月（年）
    BREAK_DAMAGE_YEARS: 5,   // 突破失败「道基受损」持续年数
    CB_MAX_ROUNDS: 30,       // 战斗回合上限（强制平局）
    BASE_ATTACK_MULT: 1.0,   // 普通攻击倍率
    CB_ENEMY_ATTACK_RATE: 0.6, // 敌方 AI：普攻概率（其余蓄力）
    CB_CHARGE_MULT: 2.0,     // 蓄力重击倍率
  }),

  /* ============================ 随机数（可注入） ============================ */
  _rand: Math.random,
  /** 注入随机源（测试/仿真时传入种子函数）；传空恢复默认 */
  setRng: function(fn){ Engine._rand = (typeof fn==="function") ? fn : Math.random; },
  resetRng: function(){ Engine._rand = Math.random; },
  rand: function(){ return Engine._rand(); },
  /** [a,b] 闭区间整数 */
  rint: function(a,b){ return Math.floor(Engine.rand()*(b-a+1))+a; },

  /* ============================ 显示 ============================ */
  /** 大数显示格式化（仅影响显示）：<1万原样；1万~1亿用"万"；≥1亿用"亿" */
  formatNumber: function(num){
    const n=Number(num);
    if(!isFinite(n)) return "0";
    const neg=n<0, r=Math.round(Math.abs(n));
    const trim=v=>v.toFixed(2).replace(/\.?0+$/,"");
    let out;
    if(r<1e4)               out=String(r);
    else if(r<1e8){
      if(Math.round(r/1e4*100)/100>=1e4) out=trim(r/1e8)+"亿";
      else out=trim(r/1e4)+"万";
    }
    else                    out=trim(r/1e8)+"亿";
    return (neg && r>0 ? "-" : "")+out;
  },

  /* ============================ 境界 / 修为 ============================ */
  realmName: function(realmIdx, stage){
    const r=REALMS[realmIdx]; if(!r) return "";
    return r.kind==="layer" ? r.name+" "+stage+"层" : r.name+(r.subs[stage]||"");
  },
  expNeed: function(realmIdx, stage){
    const r=REALMS[realmIdx]; if(!r) return Infinity;
    if(r.kind==="layer") return 160*stage;
    return r.need[stage];
  },
  isPeak: function(realmIdx, stage, exp){
    const r=REALMS[realmIdx]; if(!r) return false;
    if(r.kind==="layer") return stage>=r.max && exp>=Engine.expNeed(realmIdx, stage);
    return stage>=r.need.length-1 && exp>=r.need[stage];
  },
  isBreakDamaged: function(flags){ return !!(flags && flags._breakDamage>0); },
  /** 心境枯竭中？（闭死关后遗症：10 年内修炼减半；不可丹药化解，唯岁月可平） */
  isMindDrained: function(flags){ return !!(flags && flags._mindDrain>0); },
  /** 破境新生中？（闭死关成功奖励：5 年内修炼 +50%，与心境枯竭叠乘） */
  isReborn: function(flags){ return !!(flags && flags._reborn>0); },

  /* ============================ 洞府系统（2026-10-10 一期） ============================ */
  /** 灵田是否成熟：成熟时间 = 种子年份（1:1），按 P.year 差值判定（离线自动生效） */
  caveFieldMature: function(field, currentYear){
    return !!(field && currentYear >= field.matureAt);
  },
  /** 灵田成熟剩余年数 */
  caveFieldLeft: function(field, currentYear){
    if(!field) return 0;
    return Math.max(0, field.matureAt - currentYear);
  },
  /** 收获株数（2026-10-23 修：伪灵根 +20% 曾用 Math.round(2*1.2)=2，
   *  在洞府 Lv1-3（基数 2）下加成被 round 静默吃掉，60.5% 玩家全程无感；
   *  现改用进位累积器，长期精确 +20%）。
   *  纯函数：base=收获倍率，rootKey=灵根，carry=上次剩余小数 → {mult, carry}；
   *  奇遇翻倍由调用方在 mult 上做（mult*2），毒草分支直接不用 mult */
  caveHarvestN: function(baseMult, rootKey, carry){
    var base = Math.max(0, Math.floor(Number(baseMult)||0));
    var c = Number(carry); if(!(c>=0)) c=0;
    if(rootKey!=="wei") return {mult:base, carry:c};
    var acc = c + base*0.2;
    var bonus = Math.floor(acc + 1e-9);   // 浮点尘埃兜底（如 2.999999999 → 3）
    return {mult: base+bonus, carry: acc-bonus};
  },

  /* ============================ 洞府访客（2026-10-24 晚间） ============================
   * 纯函数：rand 由调用方注入（0~1），测试可掷确定性序列。
   * guestPick：有未了狐缘时 35% 出青丘故人（foxOnly），否则在普通池均抽；无池返回 null。
   * guestGap：下次到访间隔（游戏年），GUEST_GAP_MIN~GUEST_GAP_MAX，够稀疏不成收菜点。 */
  guestPick: function(hasFoxBond, rand){
    var pool = (typeof CAVE_GUESTS!=="undefined") ? CAVE_GUESTS : [];
    var normal = pool.filter(function(g){ return !g.foxOnly; });
    if(hasFoxBond && rand()<0.35){
      var fox = pool.filter(function(g){ return g.foxOnly; })[0];
      if(fox) return fox.id;
    }
    if(!normal.length) return null;
    return normal[Math.floor(rand()*normal.length)].id;
  },
  guestGap: function(rand){
    var lo = (typeof GUEST_GAP_MIN!=="undefined") ? GUEST_GAP_MIN : 8;
    var hi = (typeof GUEST_GAP_MAX!=="undefined") ? GUEST_GAP_MAX : 20;
    return lo + Math.floor(rand()*(hi-lo+1));
  },

  /* ============================ 洞府二期：聚灵阵 & 灵兽（2026-10-10） ============================ */
  /** 聚灵阵修为加成（纯函数）：阵等级→基础加成；阵眼期内 ×1.5。dormant/broken/未布阵 → 0 */
  caveArrayMult: function(array){
    if(!array || !array.built || array.level<1 || !array.on || array.dormant || array.broken) return 0;
    const cfg=(typeof SPIRIT_ARRAY!=="undefined" && SPIRIT_ARRAY[array.level]) || null;
    if(!cfg) return 0;
    return cfg.mult * (array.core>0 ? ARRAY_CORE_MULT : 1);
  },
  /** 阵法是否有效运转（加成生效中） */
  caveArrayEffective: function(array){
    return Engine.caveArrayMult(array) > 0;
  },
  /** 灵犬被动（纯函数，数据驱动）：读 BEAST_TIERS，战斗/挂机代码只调此处，数值不进逻辑 */
  beastPassive: function(level){
    const t=(typeof BEAST_TIERS!=="undefined" && BEAST_TIERS[level]) || null;
    return (t && t.passive) ? t.passive : {};
  },
  canBreak: function(s){
    return Engine.isPeak(s.realmIdx, s.stage, s.exp)
        && s.realmIdx<REALMS.length-1 && !!s.alive
        && !Engine.isBreakDamaged(s.flags);
  },
  /** 时间推进（岁月=寿元）：原地修改 state{year,age,life,injured,blessing,flags}；
   *  返回 true=存活；false=寿元耗尽（UI 层负责进结局）。 */
  passYears: function(state, n){
    n=n|0;
    state.year+=n; state.age+=n;
    state.life-=n;
    if(state.injured>0){ state.injured-=n; if(state.injured<0) state.injured=0; }
    if(state.blessing>0){ state.blessing-=n; if(state.blessing<0) state.blessing=0; }
    if(state.flags && state.flags._breakDamage>0){
      state.flags._breakDamage-=n;
      if(state.flags._breakDamage<0) state.flags._breakDamage=0;
    }
    // 心境枯竭（闭死关后遗症）：以「年」为单位的倒计时，逐年递减（修炼减半，不可丹药化解）
    if(state.flags && state.flags._mindDrain>0){
      state.flags._mindDrain-=n;
      if(state.flags._mindDrain<0) state.flags._mindDrain=0;
    }
    // 破境新生：同样按年递减
    if(state.flags && state.flags._reborn>0){
      state.flags._reborn-=n;
      if(state.flags._reborn<0) state.flags._reborn=0;
    }
    if(state.life<=0){ state.life=0; return false; }
    return true;
  },
  /** 升级检查：修为满自动进阶（while 连升）；返回 {leveled, events:[{text,cls}]}，
   *  events 为预渲染的手札文本，由 UI 层写入日志。 */
  applyLevelUps: function(state){
    let leveled=false;
    const events=[];
    while(true){
      const need=Engine.expNeed(state.realmIdx, state.stage);
      if(state.exp>=need){
        const R=REALMS[state.realmIdx];
        if(R.kind==="layer"){
          if(state.stage<R.max){
            state.stage++; state.exp=0; leveled=true;
            const bonus=Engine.rint(3,5);
            state.lifeMax+=bonus; state.life+=bonus;
            events.push({text:"灵气充盈，水到渠成——你突破至 <b>"+R.name+" "+state.stage+"层</b>！寿元 <b class='hp'>+"+bonus+"</b> 年。", cls:"good"});
            continue;
          } else break;
        } else {
          if(state.stage<R.need.length-1){
            state.stage++; state.exp=0; leveled=true;
            events.push({text:"瓶颈松动，你迈入 <b>"+R.name+(R.subs[state.stage]||"")+"</b>！", cls:"good"});
            continue;
          } else break;
        }
      } else break;
    }
    return {leveled:leveled, events:events};
  },
  /** 年修为公式（唯一算法）：YEAR_EXP × 灵根倍率 × debuff × (1+轮回加成) × 年数 */
  calcExpGain: function(o){
    let per = YEAR_EXP[o.realmIdx]*Engine.rootRateOf(o.rootKey);
    if(o.injured) per*=0.5;
    if(o.breakDamaged) per*=0.5;
    if(o.mindDrained) per*=0.5;   // 心境枯竭（闭死关后遗症）：修炼收益减半，可与伤/道基叠加
    if(o.reborn) per*=1.5;          // 破境新生（闭死关成功奖励）：修炼 +50%，与心境枯竭叠乘
    if(o.blessing) per*=2;
    per *= (1 + (o.rebirthBonus||0));
    return Math.round(per*o.years);
  },

  /* ============================ 灵根 ============================ */
  rootTierKeyOf: function(rootKey){
    if(ROOT_TIER_MAP[rootKey]) return rootKey;
    if(rootKey==="shuang") return "zhen";
    if(rootKey==="san"||rootKey==="si") return "wei";
    return "wei";
  },
  /** 修炼倍率唯一入口（数值取自 ROOT_TIER_CONFIG） */
  rootRateOf: function(rootKey){
    const t=ROOT_TIER_MAP[Engine.rootTierKeyOf(rootKey)];
    return t ? t.rate : 1;
  },
  /** 灵根抽取：按 ROLL_WEIGHTS 加权 */
  rollTier: function(){
    const r=Engine.rand()*100; let acc=0;
    for(let i=0;i<ROLL_WEIGHTS.length;i++){ acc+=ROLL_WEIGHTS[i][1]; if(r<acc) return ROLL_WEIGHTS[i][0]; }
    return "wei";
  },
  /** 保底阈值兜底（部分测试沙箱不会载入 data.js 的 ROLL_PITY_MAX） */
  rollPityMax: function(){ return (typeof ROLL_PITY_MAX==="number" && ROLL_PITY_MAX>0) ? ROLL_PITY_MAX : 50; },

  /* ============================ 突破 ============================ */
  breakBaseRate: function(o){
    const brk=(ROOTS[o.rootKey]||ROOTS.wei).brk;
    let rate=42 + brk;
    if(o.hasPill) rate+=22;
    if(o.bottleLevel>=2) rate+=8;
    return rate;
  },
  breakRateFor: function(o){
    // ★ 天灵根专属：突破成功率额外 +20
    const tianBonus=(o.rootKey==="tian")?20:0;
    return Math.max(15, Math.min(95, Engine.breakBaseRate(o)+(o.rateMod||0)+tianBonus));
  },
  /** 突破掷骰：rand*100 < rate 即成功 */
  rollBreak: function(rate){ return Engine.rand()*100 < rate; },

  /* ============================ 法宝 ============================ */
  /** 按 ARTIFACT_CONFIG 模板生成法宝；区间 min===max 时不消耗随机数 */
  forgeArt: function(key, curArt){
    const c=ARTIFACT_CONFIG[key];
    const cur=curArt||{atk:0,def:0,sense:0,name:""};
    if(!c) return cur;
    const roll=function(r){ return r[0]===r[1] ? r[0] : Engine.rint(r[0],r[1]); };
    if(c.mode==="add") return {atk:cur.atk+roll(c.atk), def:cur.def+roll(c.def), sense:cur.sense+roll(c.sense), name:c.name||cur.name};
    return {atk:roll(c.atk), def:roll(c.def), sense:roll(c.sense), name:c.name};
  },

  /* ============================ 炼丹 / 服丹 ============================ */
  /** 选炼丹用灵草：年份≥门槛中取年份最高的 count 株；不足返回 null */
  /* 炼丹选草：优先消耗「刚达标里年份最低」的（升序），保住高年份存货——
   * 旧版降序先扣最高年份，炼一颗聚气丹会烧掉攒着炼渡仙丹的 40 年灵草（2026-10-20 修复） */
  pickAlchemyHerbs: function(herbs, minYear, count){
    const usable=herbs.filter(h=>h.year>=minYear).sort((a,b)=>a.year-b.year);
    return usable.length>=count ? usable.slice(0,count) : null;
  },
  /** 炼丹掷骰：{success}（灵根专属加成：天灵根 +10%、伪灵根 +20%、废灵根 +10%） */
  rollAlchemy: function(recipeKey, rootKey){
    const r=RECIPES[recipeKey]; if(!r) return {success:false};
    // ★ 灵根专属：伪灵根炼丹 +20%，废灵根 +10%（天灵根原有 +10% 保留）
    const bonus=(rootKey==="tian"?0.1:0)+(rootKey==="wei"?0.2:0)+(rootKey==="fei"?0.1:0);
    const success=Engine.rand() < r.rate+bonus;
    return {success:success};
  },
  /** 服丹立得修为（唯一算法） */
  pillExpGain: function(o){
    const m=(RECIPES[o.pillKey]&&RECIPES[o.pillKey].expMul)||0;
    return m>0 ? Math.round(YEAR_EXP[o.realmIdx]*Engine.rootRateOf(o.rootKey)*m) : 0;
  },

  /* ============================ 坊市 ============================ */
  herbPrice: function(year){ return Math.round(8*Math.pow(1.22, year-1)); },

  /* ============================ 战斗 ============================ */
  mpMaxFor: function(realmIdx, rootKey){
    // ★ 变异灵根专属：战斗初始灵力 +50%
    const base=40 + Math.max(0, realmIdx|0)*20;
    return rootKey==="variant" ? Math.round(base*1.5) : base;
  },
  /** 敌方类型配置唯一入口（读 data.js 的 FOE_TYPE；未知类型回落 normal；只读表、不写死类型名） */
  foeConfig: function(type){
    const t = (typeof FOE_TYPE === "object" && FOE_TYPE) ? FOE_TYPE : {};
    if(type && t[type]) return t[type];
    return t.normal || { hpMult:1, atkMult:1, label:"" };
  },
  /** 战斗初始攻防（敌方围绕玩家境界取基值，带浮动 × mult）
   * ★ 2026-11-14 下午场复核：渡劫期普通怪不加血 —— 探针 probe_dujie_hp.js：
   *   ×1.0 普攻流胜率合体/大乘/渡劫约 43/49/53%，技能流约 99/98/97%；
   *   ×1.3 普攻流大乘/渡劫跌至约 21/22%（技能流仍约 89/90%），×1.6 跌至约 5/9%
   *   （技能流仍约 70/73%）：加血只会拉大流派差距，与「普通怪保持脆爽清图」相悖。
   *   结论：维持 ×1.0，normal hpMult=1 不动；口径锁在 step75_dujie_hp_test.js。 */
  calcCombatStats: function(realmIdx, artAtk, artDef, mult){
    const base=COMBAT[Math.min(realmIdx,COMBAT.length-1)];
    return {
      myHp: base.hp + artDef*4,
      myAtk: base.atk + artAtk,
      eHp: Math.round((base.hp*(0.7+Engine.rand()*0.7))*mult) + artDef*2,
      eAtk: Math.round((base.atk*(0.7+Engine.rand()*0.7))*mult),
    };
  },
  /** 玩家伤害（普攻/技能共用模型）：atk×mult×浮动 − 敌攻×0.15，保底 1 */
  calcPlayerDamage: function(myAtk, mult, eAtk){
    return Math.max(1, Math.round(myAtk*mult*(0.85+Engine.rand()*0.3) - eAtk*0.15));
  },
  /** 敌方伤害：eAtk×mult×浮动 − 法宝防×0.4，保底 1 */
  calcEnemyDamage: function(eAtk, mult, artDef){
    return Math.max(1, Math.round(eAtk*mult*(0.8+Engine.rand()*0.5) - artDef*0.4));
  },
  /** 灼烧每跳伤害 */
  calcBurnDamage: function(myAtk){ return Math.max(1, Math.round(myAtk*0.4)); },
  /** 敌方 AI：已蓄势→必定重击；否则 60% 普攻 / 40% 蓄力 */
  enemyDecide: function(charged){
    if(charged) return "heavy";
    return Engine.rand()<Engine.TUNE.CB_ENEMY_ATTACK_RATE ? "attack" : "charge";
  },

  /* ============================ 历练 ============================ */
  /** 按地点抽 n 条不重复事件 */
  pickExploreEvents: function(place, n, realmIdx, seenOnce){
    const pool=(EXPLORE_EVENTS[place]||[]).filter(function(e){
      if(e.minRealm && (realmIdx||0)<e.minRealm) return false;
      if(e.minRealm>=4 && seenOnce && seenOnce.indexOf(e.id)>=0) return false;  // ★ 高阶专属一次性
      return true;
    }).slice();
    const out=[];
    while(out.length<n && pool.length) out.push(pool.splice(Engine.rint(0,pool.length-1),1)[0]);
    return out;
  },
  /** 事件 effect 前置校验：灵石/灵草不够扣则整条作废 */
  effectAffordable: function(state, eff){
    if(!eff || typeof eff!=="object") return true;
    if(eff.stone<0 && state.stone+eff.stone<0) return false;
    if(eff.herb<0 && state.herbCount+eff.herb<0) return false;
    return true;
  },
  knowsRecipe: function(state, k){
    return !!state && Array.isArray(state.knownRecipes) && state.knownRecipes.indexOf(k)>=0;
  },
  /** 习得丹方（不落盘，落盘由 UI 层负责）；已掌握/不存在返回 false */
  learnRecipe: function(state, k){
    if(!RECIPES[k] || Engine.knowsRecipe(state, k)) return false;
    if(!Array.isArray(state.knownRecipes)) state.knownRecipes=[];
    state.knownRecipes.push(k);
    return true;
  },
  /** 结算一条事件 effect：原地修改 state，返回 {ok, gains:[预渲染文本], died}；
   *  died=true 表示寿元折损致死（UI 层负责进结局），此时后续项不再结算。 */
  applyExploreEffect: function(state, eff, opt){
    opt=opt||{};
    // ★ 2026-11-09 上午：补 !state.ended 守卫，与 !state.alive 对齐
    if(!eff || typeof eff!=="object" || !state || !state.alive || state.ended) return {ok:true, gains:[], died:false};
    if(!Engine.effectAffordable({stone:state.stone, herbCount:(state.herbs||[]).length}, eff))
      return {ok:false, gains:[], died:false};
    const gains=[];
    if(eff.life){
      state.life=Math.min(state.lifeMax, state.life+eff.life);
      gains.push(eff.life>0 ? ("寿元 +"+eff.life) : ("<span class='hl-red'>寿元 "+eff.life+"</span>"));
      if(state.life<=0){ state.life=0; return {ok:false, gains:gains, died:true}; }
    }
    if(eff.stone){
      state.stone+=eff.stone;
      gains.push("灵石 "+(eff.stone>0?"+":"")+Engine.formatNumber(eff.stone));
    }
    if(eff.herb){
      if(eff.herb>0){
        const rg=(eff.herbYear && eff.herbYear.length===2) ? eff.herbYear
               : ((opt.herbYear && opt.herbYear.length===2) ? opt.herbYear : [1,3]);
        for(let k=0;k<eff.herb;k++) state.herbs.push({year:Engine.rint(rg[0],rg[1])});
        gains.push("灵草 +"+eff.herb+"（"+rg[0]+"~"+rg[1]+" 年）");
      } else {
        const need=-eff.herb;
        const idx=state.herbs.map(function(h,k){ return k; })
          .sort(function(a,b){ return state.herbs[a].year-state.herbs[b].year; }).slice(0,need)
          .sort(function(a,b){ return b-a; });
        idx.forEach(function(k){ state.herbs.splice(k,1); });
        gains.push("灵草 "+eff.herb);
      }
    }
    if(eff.item){
      state.art=Engine.forgeArt(eff.item, state.art);
      gains.push("法器 · "+((state.art&&state.art.name)||eff.item));
    }
    /* ★ 妖丹机缘（2026-11-02 下午·妖丹经济对账）：探索事件可配 yaodanChance（0~1），
     * 掷中则妖丹×1。来源不再只有门派战斗任务——妖兽山脉杀妖/白骨祭坛拾遗皆可得，
     * 与"剖妖腹得妖丹"的既有 fiction 对齐。走 Engine.rand()，可单测注种子。 */
    if(eff.yaodanChance>0 && Engine.rand()<eff.yaodanChance){
      state.items=state.items||{};
      state.items["妖丹"]=(state.items["妖丹"]||0)+1;
      gains.push("剖妖腹，得 <b class='gold'>妖丹×1</b>");
    }
    if(eff.recipe){
      gains.push(Engine.learnRecipe(state, eff.recipe)
        ? ("丹方 · "+eff.recipe) : ("丹方 · "+eff.recipe+"（已掌握）"));
    }
    if(eff.exp){
      state.exp+=eff.exp;
      gains.push("修为 +"+Engine.formatNumber(eff.exp));
    }
    return {ok:true, gains:gains, died:false};
  },

  /* ============================ 玄玉瓶 ============================ */
  /** 催熟掷骰：{years:[年份], surge, crit}（70% 普通 / 25% 异变 / 5% 暴击） */
  rollBottleYield: function(level){
    const roll=Engine.rand();
    const surge=(roll>=0.70 && roll<0.95), crit=(roll>=0.95);
    const n=Engine.rint(1,2)+Math.floor(level/3)+(surge?1:0);
    const years=[];
    for(let i=0;i<n;i++) years.push(Engine.rint(level*3, level*9));
    if(crit) years.push(Math.min(level*9+6, 40));
    return {years:years, surge:surge, crit:crit};
  },

  /* ============================ 道心 ============================ */
  heartLabelOf: function(heart, gain){
    const d=(heart||0)-(gain||0);
    if(d>=4) return {t:"道心圆满", c:"gold", desc:"你一生守心护道，凡尘与仙途皆不曾负。"};
    if(d>=2) return {t:"心存仁念", c:"good", desc:"你重情重义，纵在仙途亦留三分温厚。"};
    if(d<=-4) return {t:"功利滔天", c:"bad", desc:"你为道成可舍一切，终登绝顶，亦独行绝顶。"};
    if(d<=-2) return {t:"务实冷峻", c:"event", desc:"你行事果决，取舍之间少有迟疑。"};
    return {t:"道功双修", c:"tag", desc:"你既不迂腐，亦不冷酷，心中自有一杆秤。"};
  },

  /* ============================ 轮回遗产 ============================ */
  rebirthSpeedBonus: function(rebirths){ return Math.min(1.2, rebirths*0.12); },
  rebirthStartStone: function(rebirths){ return 60 + rebirths*120; },
  rebirthStartBottle: function(rebirths){ return Math.min(5, 1+rebirths); },

  /* ============================ 挂机 ============================ */
  /** 每秒收益（纯函数；解锁判断由 UI 层做） */
  calcIdleRate: function(o){
    const yearExp = YEAR_EXP[o.realmIdx]*Engine.rootRateOf(o.rootKey)*(1+(o.rebirthBonus||0));
    let expPerSec = (yearExp / o.secPerYear) * o.efficiency * o.bottleLevel;
    expPerSec = Math.max(expPerSec, 0.5);
    let stonePerSec = (8 + o.realmIdx * 12) / o.secPerYear * o.efficiency;
    stonePerSec = Math.max(stonePerSec, 0.3);
    if(o.blessing){ expPerSec *= 2; stonePerSec *= 2; }
    return {exp:expPerSec, stone:stonePerSec};
  },
  /** 离线收益核心计算（纯函数；挂账/弹窗由 UI 层做） */
  calcOffline: function(o){
    let sec=o.nowMs/1000 - o.lastOnlineMs/1000;
    if(!(sec>0)) sec=0;
    const capped = sec>o.capSec;
    if(capped) sec=o.capSec;
    if(sec<o.minSec) return {seconds:0, exp:0, stone:0, capped:false};
    return {seconds:sec, exp:o.rate.exp*sec, stone:o.rate.stone*sec, capped:capped};
  },

  /* ============================ 存档迁移 ============================ */
  /** 存档结构迁移（纯数据变换，可单测）。today 为 "YYYY-MM-DD" 字符串，由调用方传入
   *  （todayStr()），保证可测性。附带修复了原实现的一个隐性 bug：原 migrateSave 内
   *  调 questEnsure() 操作的是全局旧 P 而非本次载入的 p，导致任务容器初始化被静默
   *  吞掉；此处直接在 p 上补齐。 */
  migrateSave: function(p, idle, today){
    if(!p || typeof p!=="object") return null;
    if(typeof p.heart!=="number" || isNaN(p.heart)) p.heart=0;
    if(typeof p.gain!=="number"  || isNaN(p.gain))  p.gain=0;
    if(!p.flags || typeof p.flags!=="object") p.flags={};
    if(typeof p.flags._breakDamage!=="number" || isNaN(p.flags._breakDamage) || p.flags._breakDamage<0) p.flags._breakDamage=0;
    else if(p.flags._breakDamage>Engine.TUNE.BREAK_DAMAGE_YEARS) p.flags._breakDamage=Engine.TUNE.BREAK_DAMAGE_YEARS;
    else p.flags._breakDamage=Math.floor(p.flags._breakDamage);
    // 心境枯竭（闭死关后遗症）：非法值归零、超出 10 年则收敛
    if(typeof p.flags._mindDrain!=="number" || isNaN(p.flags._mindDrain) || p.flags._mindDrain<0) p.flags._mindDrain=0;
    else if(p.flags._mindDrain>10) p.flags._mindDrain=10;
    else p.flags._mindDrain=Math.floor(p.flags._mindDrain);
    // 破境新生：非法值归零、超出 5 年则收敛
    if(typeof p.flags._reborn!=="number" || isNaN(p.flags._reborn) || p.flags._reborn<0) p.flags._reborn=0;
    else if(p.flags._reborn>5) p.flags._reborn=5;
    else p.flags._reborn=Math.floor(p.flags._reborn);
    // 道途履历（2026-10-10）：老档缺字段则给默认 0，不影响旧存档
    if(!p.stats || typeof p.stats!=="object") p.stats={};
    ["totalTrainYears","totalCombat","totalAlchemy","totalHerbs","totalBreakthrough","totalCausality"].forEach(function(k){
      if(typeof p.stats[k]!=="number" || isNaN(p.stats[k]) || p.stats[k]<0) p.stats[k]=0;
      else p.stats[k]=Math.floor(p.stats[k]);
    });
    // 道途四课：老档默认 0（未开始）；已出炼气期的老档直接视为功成，不打扰
    if(typeof p.flags.tutorial!=="number" || p.flags.tutorial<0 || p.flags.tutorial>4) p.flags.tutorial=0;
    if(p.realmIdx>0 && p.flags.tutorial<4) p.flags.tutorial=4;
    // 道途四课称号（2026-11-19 下午场 step91）：tutorial=4 即视为功成，补齐初窥门径旗标——
    // 迁移强制置 4 的老档未走 completeTutorial(3)，否则称号永久缺失（人物状态页既无印记也无课程进度）。
    // 仅补旗标（展示用，唯一读取点为 statusMenu），不补灵石/灵草奖励（不改经济）。
    if(p.flags.tutorial===4 && !p.flags._title_chukui) p.flags._title_chukui=1;
    // 洞府系统（2026-10-10 一期）：P.cave 独立对象；P.items 通用物品容器（妖丹等）
    if(!p.items || typeof p.items!=="object") p.items={};
    if(!p.cave || typeof p.cave!=="object") p.cave=null;
    else {
      if(typeof p.cave.level!=="number" || p.cave.level<1 || p.cave.level>5) p.cave.level=1;
      if(!Array.isArray(p.cave.fields)) p.cave.fields=[null,null];
      // 田块数量按等级收敛（多余的田若有作物则保留，无作物则裁掉）
      var maxF = (typeof CAVE_LEVELS!=="undefined" && CAVE_LEVELS[p.cave.level]) ? CAVE_LEVELS[p.cave.level].fields : 2;
      while(p.cave.fields.length>maxF && !p.cave.fields[p.cave.fields.length-1]) p.cave.fields.pop();
      while(p.cave.fields.length<maxF) p.cave.fields.push(null);
      if(!Array.isArray(p.cave.guests)) p.cave.guests=[];   // 访客到访记录（2026-10-24 起）；旧"预留道侣"注释已结账：道侣系统未立项，guests[] 现为访客史
      if(typeof p.cave._weiCarry!=="number" || !(p.cave._weiCarry>=0)) p.cave._weiCarry=0;  // 2026-10-23：伪灵根田地 +20% 进位累积器（老档归一化，无需升 SAVE_VERSION）
      // 走法B：灵兽结构预埋（老档 beast:null → 标准结构；已有结构则补齐字段）
      if(!p.cave.beast || typeof p.cave.beast!=="object")
        p.cave.beast={ id:null, level:0, passive:null, active:null };
      else {
        if(!("id" in p.cave.beast)) p.cave.beast.id=null;
        if(typeof p.cave.beast.level!=="number") p.cave.beast.level=0;
        if(!("passive" in p.cave.beast)) p.cave.beast.passive=null;
        if(!("active" in p.cave.beast)) p.cave.beast.active=null;
      }
      if(!("array" in p.cave)) p.cave.array=null;            // 二期聚灵阵
      // 洞府二期：array 归一化（null/缺字段 → 标准结构；老档无缝）
      if(!p.cave.array || typeof p.cave.array!=="object")
        p.cave.array={ level:0, built:false, on:false, core:0, dormant:false, dormantYears:0, broken:false };
      else {
        const a=p.cave.array;
        if(typeof a.level!=="number"||a.level<0||a.level>3) a.level=0;
        if(typeof a.built!=="boolean") a.built=a.level>=1;
        if(typeof a.on!=="boolean") a.on=false;
        if(typeof a.core!=="number"||a.core<0) a.core=0;
        if(typeof a.dormant!=="boolean") a.dormant=false;
        if(typeof a.dormantYears!=="number"||a.dormantYears<0) a.dormantYears=0;
        if(typeof a.broken!=="boolean") a.broken=false;
      }

    }
    /* 因果标记底座（v9）：归一化 + 老档追认（幂等）。
       * 追认的 t 取当前年份并标 vague（旧 flag 无时间戳，回响文案用"当年"而非"X年前"）；
       * 转世删档（P 全清）故无跨世时间戳错乱之虞；key 已存在不覆盖。 */
    if(!p.flags.causality || typeof p.flags.causality!=="object") p.flags.causality={};
    if(!Array.isArray(p.flags._exploreOnce)) p.flags._exploreOnce=[];   // ★ 高阶事件一次性（老档兼容）
    if(p.flags._ascendChained==null) p.flags._ascendChained=0;   // ★ v10：飞升带走因果计数（老档兼容）
    if(typeof p.flags._fragPityDC!=="number" || isNaN(p.flags._fragPityDC) || p.flags._fragPityDC<0) p.flags._fragPityDC=0;   // ★ 大乘丹残卷保底计数（老档兼容）
    else p.flags._fragPityDC=Math.floor(p.flags._fragPityDC);
    (function(){
      const cm=p.flags.causality;
      function _t(key, kind, note, state){
        if(cm[key]) return;
        cm[key]={ t:(typeof p.year==="number"&&p.year>0)?p.year:1,
                  realm:(typeof p.realmIdx==="number"&&p.realmIdx>=0)?p.realmIdx:0,
                  kind:kind, state:state||"pending", note:note, vague:true };
      }
      if(p.flags._spiritDog){
        const claimed=!!(p.cave && p.cave.beast && p.cave.beast.id);
        _t("saved_spirit_dog","shan","崖边救下灵犬幼崽"+(claimed?"，后于洞府重逢":""), claimed?"echoed":"pending");
      }
      if(p.flags._oath==="guard") _t("oath_guard","dao","曾立誓护一方水土","pending");
      if(p.flags._saveRealm) _t("saved_realm","shan","曾救一界生灵","pending");
      if(p.flags._soul) _t("soul_debt","qian","欠下一段魂债","pending");
      if(p.flags._refuse) _t("refused_fate","dao","曾拒天命","pending");
    })();
    if(!Array.isArray(p.bag)) p.bag=[];
    if(typeof p.herb!=="number" || isNaN(p.herb)) p.herb=0;
    if(typeof p.stone!=="number"|| isNaN(p.stone)) p.stone=0;
    // 任务/成就容器（直接在本次载入的 p 上补齐；跨天则重置每日容器）
    if(!p.flags._q || typeof p.flags._q!=="object") p.flags._q={};
    if(!p.flags._qAll || typeof p.flags._qAll!=="object") p.flags._qAll={};
    if(!p.flags._qClaimed || typeof p.flags._qClaimed!=="object") p.flags._qClaimed={};
    if(today && p.flags._qDay!==today){ p.flags._q={}; p.flags._qClaimed={}; p.flags._qDay=today; }
    if(!p.art || typeof p.art!=="object") p.art={atk:0,def:0,sense:0,name:"凡铁飞剑"};
    else{
      if(typeof p.art.atk!=="number"||isNaN(p.art.atk))     p.art.atk=0;
      if(typeof p.art.def!=="number"||isNaN(p.art.def))     p.art.def=0;
      if(typeof p.art.sense!=="number"||isNaN(p.art.sense)) p.art.sense=0;
      if(!p.art.name) p.art.name="凡铁飞剑";
    }
    if(!p.bottle || typeof p.bottle!=="object") p.bottle={level:1,unsealed:true};
    else{
      if(typeof p.bottle.level!=="number"||isNaN(p.bottle.level)) p.bottle.level=1;
      if(p.bottle.unsealed===undefined) p.bottle.unsealed=true;
    }
    if(typeof p.lastBottle!=="number"||isNaN(p.lastBottle)) p.lastBottle=-999;
    if(typeof p.bagSeen!=="number"||isNaN(p.bagSeen)) p.bagSeen=0;
    if(!p.pills || typeof p.pills!=="object" || Array.isArray(p.pills)) p.pills={};
    // 灵草归一化（2026-10-22）：坏条目（null/年份非数字）会让炼丹选草抛错——过滤+年份取整收敛
    if(!Array.isArray(p.herbs)) p.herbs=[];
    else p.herbs=p.herbs.filter(function(h){ return h && typeof h==="object" && typeof h.year==="number" && !isNaN(h.year) && h.year>0; })
                        .map(function(h){ h.year=Math.floor(h.year); return h; });
    if(!Array.isArray(p.knownRecipes)) p.knownRecipes=["聚气丹","培元丹"];
    p.knownRecipes=p.knownRecipes.filter(function(k,i){ return RECIPES[k] && p.knownRecipes.indexOf(k)===i; });
    if(!p.knownRecipes.length) p.knownRecipes=["聚气丹","培元丹"];
    if(!p.fragments || typeof p.fragments!=="object" || Array.isArray(p.fragments)) p.fragments={};
    else Object.keys(p.fragments).forEach(function(k){
      const n=p.fragments[k];
      if(typeof n!=="number" || isNaN(n) || n<=0 || !RECIPES[k]) delete p.fragments[k];
      else p.fragments[k]=Math.floor(n);
    });
    // —— 战斗消耗品（v7 新增）：老档无该字段则以空表补齐；剔除非法/负数张数与不存在的道具名 ——
    if(!p.talismans || typeof p.talismans!=="object" || Array.isArray(p.talismans)) p.talismans={};
    else Object.keys(p.talismans).forEach(function(k){
      const n=p.talismans[k];
      if(typeof n!=="number" || isNaN(n) || n<=0 || !COMBAT_ITEMS[k]) delete p.talismans[k];
      else p.talismans[k]=Math.floor(n);
    });
    if(p.root==="shuang") p.root="zhen";
    else if(p.root==="san"||p.root==="si") p.root="wei";
    if(!p.root || !ROOTS[p.root]) p.root="wei";
    if(!Array.isArray(p.skills)) p.skills=["御剑术","烈火掌","龟息功"];
    p.skills=p.skills.filter(function(k,i){ return SKILLS[k] && p.skills.indexOf(k)===i; });
    if(SKILLS["龟息功"] && p.skills.indexOf("龟息功")<0) p.skills.push("龟息功");
    if(!p.skills.length) p.skills=["御剑术","烈火掌","龟息功"];
    if(typeof p.mpMax!=="number" || isNaN(p.mpMax) || p.mpMax<=0) p.mpMax=Engine.mpMaxFor(p.realmIdx);
    if(typeof p.mp!=="number"    || isNaN(p.mp)    || p.mp<0)       p.mp=p.mpMax;
    if(p.mp>p.mpMax) p.mp=p.mpMax;
    if(typeof p.realmIdx!=="number" || isNaN(p.realmIdx) || p.realmIdx<0) p.realmIdx=0;
    /* ★ 2026-10-30 上午补：坏档 realmIdx 越界（如 99）钳回 0~8。此前只处理 null，
     *   probe_migrate.js（2026-10-22）一直断言钳制到 0~8，属预置失败。合法存档 realmIdx 恒为 0~8 整数，不受影响。 */
    else if(p.realmIdx>8) p.realmIdx=8;
    else p.realmIdx=Math.floor(p.realmIdx);
    /* ★ 2026-10-31 晚间 Phase1：老档按当前境界补发 SKILL_UNLOCK 解锁技能（只加不减，不重复） */
    if(typeof SKILL_UNLOCK!=="undefined"){
      for(const k in SKILL_UNLOCK){
        if(p.realmIdx>=SKILL_UNLOCK[k] && SKILLS[k] && p.skills.indexOf(k)<0) p.skills.push(k);
      }
    }
    if(p.stage==null)     p.stage=1;
    if(p.year==null||p.year<0) p.year=0;
    if(typeof p.speed!=="number"||isNaN(p.speed)||p.speed<=0) p.speed=1;
    if(typeof p.age!=="number"||isNaN(p.age)||p.age<0) p.age=18;
    if(typeof p.lifeMax!=="number"||isNaN(p.lifeMax)||p.lifeMax<=0) p.lifeMax=70;
    if(typeof p.life!=="number"||isNaN(p.life)) p.life=p.lifeMax;
    return p;
  },

};

/* 浏览器全局暴露（Node 测试时通过 vm 上下文读取 Engine 即可） */
if(typeof window!=="undefined") window.Engine=Engine;
