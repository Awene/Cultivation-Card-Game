// BEGIN CULTIVATION_TASKS (源: 前端 util/cultivation-tasks.js)
/** 统一楼层中的历练字典。旧委托的追踪与结案记录独立于剧情事件归档。 */
function normalizeTasks(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return state;
  const entries = Object.create(null);
  const safeName = name => typeof name === 'string' && name.trim() && !['__proto__', 'constructor', 'prototype'].includes(name.trim());
  const decode = value => {
    if (typeof value === 'string' && /^[{[]/.test(value.trim())) {
      try { return JSON.parse(value); } catch { /* 保留纯文字进展 */ }
    }
    return value;
  };
  const legacy = decode(state.任务);
  const eventInput = decode(state.事件);
  const event = eventInput && typeof eventInput === 'object' && !Array.isArray(eventInput) ? { ...eventInput } : {};
  for (const key of ['标题', '阶段']) {
    if (event[key] != null && typeof event[key] !== 'string') event[key] = '';
    if (event[key] === null) delete event[key];
  }
  if (Object.hasOwn(event, '进度')) {
    const progress = decode(event.进度);
    if (progress && typeof progress === 'object' && !Array.isArray(progress)) event.进度 = progress;
    else delete event.进度;
  }
  function collect(input, legacyRoot = false) {
    const source = decode(input);
    if (!source || typeof source !== 'object') return;
    for (const [key, value] of Object.entries(source)) {
      if (legacyRoot && ['聚焦任务', '已完成任务', '条目'].includes(key)) continue;
      const item = decode(value);
      const name = Array.isArray(source) ? item?.名称 ?? item?.任务名 ?? item?.标题 : key;
      if (!safeName(name)) continue;
      const fields = typeof item === 'string' ? { 进展: item } : item;
      if (!fields || typeof fields !== 'object' || Array.isArray(fields)) continue;
      const title = name.trim();
      entries[title] = { ...entries[title], ...fields };
    }
    if (legacyRoot) collect(source.条目);
  }
  collect(legacy, true);
  const current = decode(state.历练);
  // AI 偶尔沿用旧包装。真正名为“条目”的历练仍按普通条目处理。
  const wrapped = current?.条目 && typeof current.条目 === 'object'
    && !['状态', '类别', '目标', '进展', '当前节点'].some(key => Object.hasOwn(current.条目, key))
    && Object.values(current.条目).every(item => item && typeof item === 'object');
  collect(current, Boolean(wrapped));
  for (const task of Object.values(entries)) {
    task.类别 = task.类别 === '剧情' || (task.类别 !== '委托' && (task.当前节点 || task.幕次 || task.阶段)) ? '剧情' : '委托';
    for (const key of ['进展', '目标', '奖励', '交付', '委托方', '难度', '当前节点', '阶段', '幕次', '分支', '局势', '契机', '焦点', '紧迫', '牵涉', '推进线索']) {
      const value = task[key];
      if (Array.isArray(value)) task[key] = value.map(item => typeof item === 'object' ? JSON.stringify(item) : String(item)).join('；');
      else if (value && typeof value === 'object') task[key] = JSON.stringify(value);
    }
    const aliases = { 待交付: '待结算', 待选择: '待抉择' };
    const rawStatus = String(task.状态 ?? '').trim();
    const status = Object.hasOwn(aliases, rawStatus) ? aliases[rawStatus] : rawStatus;
    task.状态 = ['待结算', '待平息', '待抉择'].includes(status) ? status : '进行中';
    if (task.本幕进行中 != null) task.本幕进行中 = /^(true|1|是|进行中)$/i.test(String(task.本幕进行中).trim());
  }
  const names = input => {
    const value = decode(input);
    return (Array.isArray(value) ? value : typeof value === 'string' ? [value] : [])
      .filter(safeName).map(name => name.trim());
  };
  event.已完成任务 = [...new Set([...names(legacy?.已完成任务), ...names(event.已完成任务)])];
  const focus = event.聚焦任务 === undefined ? legacy?.聚焦任务 : event.聚焦任务;
  event.聚焦任务 = safeName(focus) && Object.hasOwn(entries, focus.trim()) ? focus.trim() : null;
  const { 任务, ...rest } = state;
  return { ...rest, 历练: entries, 事件: event };
}
// END CULTIVATION_TASKS

/**
 * 【本格修仙】MVU核验
 * 每轮 MVU 更新结束后核验：
 * - 主角与所有「人物」NPC 的气血/灵气上限及基础遁速，并按原百分比折算气血/灵气现值；
 * - 主角与所有「人物」NPC 的出生年份及年龄（年龄 = 当前年份 - 生日）；
 * - 主角与所有「人物」NPC 的上次突破时间点：仅当既有角色的境界字段实际变化时，记录当回合年份；
 * - 为旧存档补齐任务根节点，保证后续 JSON Patch 可以直接写入任务；
 * - 保留原「性器随机」功能，仍只为主角和在场女性 NPC 首次补齐。
 * 角色"首次出场/生成"时,对女性(体质.元阴非null 且 体质.元阳==null)按其灵根五行随机
 * 抽取四类名器(口腔/屄穴/肛门/乳房),把名器"描述"写入 stat_data.性器(不写名器名)。
 * - 混沌 / 无灵根 / 未检测 → 全池随机(不按五行过滤)。
 * - 男性/其他性别:不随机(性器保持空,玩家可在状态栏编辑模式自填)。
 * - 幂等:仅当某角色 性器 为空时才填,已填/玩家改过的不动。
 * - AI 只读不更新:该字段由本脚本写入,并已从常规变量输出中剔除,仅 NSFW 基础指导开启时经专属条目发给 AI。
 * 名器库(POOL)由 Doc/世界书设定相关/名器特征表.csv + 名器五行映射表.csv 生成。
 */
(function () {
  "use strict";

  const POOL=[{c:"乳",w:["土","金"],d:"乳房弧度近乎完美、羊脂玉质，饱满不垂、按压强弹回，散发神性压迫感"},{c:"乳",w:["阴","水"],d:"乳晕色极淡几近透明，受刺激由无色渐染粉红的\"雪融\"过程，皮肤脆薄"},{c:"乳",w:["木","阳"],d:"韧带松弛成水滴形悬垂，稍动即大幅摇曳，弹拨后持续数秒震颤回响"},{c:"乳",w:["土","水"],d:"腺少脂多、触感近液态绵软，手指无阻力深陷被接纳，松手缓慢回弹留压痕"},{c:"乳",w:["阴","水"],d:"乳房体表恒低体温约两度、白皙透明如玉，越兴奋越冰凉、内外温差冲击"},{c:"乳",w:["土","阳"],d:"体量极端巨大、双手无法包裹溢出，重量牵拉、动则大幅滞后摆动，俯身窒息压迫"},{c:"乳",w:["阳","木"],d:"腺脂向两侧展翼、横宽大于纵高，运动时优先横向涌动震颤，背后可见外突轮廓"},{c:"乳",w:["土","阴"],d:"双乳天然强内聚、无需支撑自然合拢成深乳沟，外力分开即向心弹回夹合"},{c:"乳",w:["阳","金"],d:"锥形前突顶端收窄成尖峰、侧廓锐利，乳头极度前伸如刺，前后冲击感强"},{c:"乳",w:["土","阴"],d:"弹性极低、脂集下方成泪滴形自然下垂，托举重量集中掌心，俯身完整悬挂"},{c:"乳",w:["火","阳"],d:"乳晕浓朱砂红、面积宽大边缘锐利如烙印，充血向绯红加深，与雪肤强色差"},{c:"乳",w:["火","阳"],d:"乳头极小挺翘、纯粉樱桃色，敏感极高一触即勃，热气靠近即细微预反应"},{c:"乳",w:["木","土"],d:"乳晕布蜂窝状细密凸粒、由内向外渐变，摩擦后颗粒充血更突出、砂柔并存"},{c:"乳",w:["阴","火"],d:"乳头静止内陷成凹坑如花蕾，温热刺激下数十秒缓慢外翻绽放，翻出后极敏感"},{c:"乳",w:["水","阴"],d:"乳头顶端细腺开口，兴奋时如蛇吐信渗出晶莹催情液珠，接触皮肤微热"},{c:"乳",w:["阴","阳"],d:"乳晕色素随情绪实时变色，由中心向边缘水彩晕染渐变，快感越强变色越快"},{c:"乳",w:["阴","木"],d:"乳头散发体香混幽兰的独特气息，随兴奋扩散达二十厘米，久吸神经微松弛"},{c:"乳",w:["阴","金"],d:"乳晕霜白几近融于肤色、仅存细深边界线，寒冷/兴奋时竖毛成细密颗粒反光"},{c:"乳",w:["阴","土"],d:"乳头乳晕墨褐深色、内敛玉泽、与肤强对比，充血后添油润光泽、强迫凝视"},{c:"乳",w:["阳","木"],d:"乳头饱满翻卷如微张双唇、珊瑚橘红，吮吸时细微开合回应，如两唇相贴"},{c:"乳",w:["火","木"],d:"乳房内肌纤维随心跳自发同频震颤，兴奋时可见律动起伏，掌心可感搏动共振"},{c:"乳",w:["水","火","阴"],d:"乳晕分泌微量油状物，接触约五秒起薄荷凉麻、反放大触觉，越摩越上瘾失控"},{c:"乳",w:["水","土"],d:"乳腺发达、兴奋即大量渗稀薄乳白乳液持续流淌，甜腥味触发依恋，阈值极低"},{c:"乳",w:["阴","火"],d:"乳房蒸散微量神经活性气态物，密闭久处令意识边界模糊、思维迟缓愉悦漂浮"},{c:"乳",w:["阴","木"],d:"皮下情绪感应神经网，贴合可单向渗知对方隐藏情绪，面积越大层次越细"},{c:"乳",w:["水","土","阳"],d:"皮脂旺盛覆薄琥珀色油釉、莹润反光，兴奋时油光更亮，摩擦近乎失重顺滑"},{c:"乳",w:["金","木"],d:"弹性纤维密度极高、坚挺强抵抗，压后强劲极速回弹，快拍产生反向弹推手掌"},{c:"乳",w:["土","阳"],d:"表皮超强自愈、指压痕十秒消退不留痕，形态不随时衰退，每次触碰如初"},{c:"屄",w:["阳","火"],d:"阴阜光洁无毛如剥壳蛋、大阴唇饱满闭合成一线，无毛致触觉极敏、温度摩擦反应强"},{c:"屄",w:["木","火"],d:"内壁密布蚯蚓状颗粒凸起，颗粒摩擦酥麻、快速提升对方兴奋，人称磨人精"},{c:"屄",w:["土","木"],d:"内部褶皱极多极深、层峦叠嶂一层套一层，包裹感极强如陷棉堆又被紧裹"},{c:"屄",w:["金","水"],d:"内壁肌纹螺旋排列如盘龙绕柱，产生旋转绞杀吸力，欲将阴茎吸入深处绞断"},{c:"屄",w:["水","阴"],d:"全程湿滑无比、水声啧啧，如在温热水流中抽送、摩擦阻力极小，宜长时冲刺"},{c:"屄",w:["金","木"],d:"口与内壁肌肉独立收缩力极强，静止也能缩放吮吸吞吐，如有生命般主动"},{c:"屄",w:["金","阳"],d:"内部七道环状肌凸如连珠，龟头每过一环受一次强挤压，突破段落感明显"},{c:"屄",w:["阴","土"],d:"内部紧致窄小、弹性极佳如暖香囊，暖紧包裹加迷离香气，嗅触双重催情"},{c:"屄",w:["金","土","阳"],d:"口部耻尾肌肥厚强力成天然闸门，瞬间发力如钝器重击/液压钳夹根，痛快紧箍"},{c:"屄",w:["金","土"],d:"大阴唇紧闭仅动情裂细缝，进入极难、强插四面窒息压迫，包裹度居首易秒射"},{c:"屄",w:["水","阴"],d:"强负压吸盘，拔出如开密封罐塞般巨阻带\"啵\"声，精液仿佛被强行抽吸"},{c:"屄",w:["木","火"],d:"内壁密布柔软肉质绒毛，非紧致而是极度酥麻瘙痒，直作用皮下神经令人颤栗"},{c:"屄",w:["木","土"],d:"通道呈S形复杂弯曲、软肉厚实，龟头反复撞弯道敏感点，不规则阻碍激征服欲"},{c:"屄",w:["金","土"],d:"口环状括约肌强、内部宽敞温暖如荷包，锁根延射、使龟头淤血胀大增填充"},{c:"屄",w:["金","火"],d:"中段左右各一软肉结交错闭合，侧向压力专刮冠状沟，如两小嘴左右同吸"},{c:"屄",w:["火","阴"],d:"子宫颈敏感肌发达、形如含苞花蕾，最深处细腻吮吸颤抖，顶撞引全身痉挛"},{c:"屄",w:["火","木"],d:"内壁自发高频震颤如恒温震动棒，连绵酥麻爬升脊椎、令大脑空白难站立"},{c:"屄",w:["木","火"],d:"左右壁分布紧绷条状肉筋，进出感两侧细密弹力震动，如珠落玉盘的酥麻节奏"},{c:"屄",w:["金","阳"],d:"内壁软肉呈阶梯状、越深台阶越高窄，退出时逐格跌落刮擦冠状沟，跌宕起伏"},{c:"屄",w:["火","阳"],d:"插入瞬间如置身滚烫岩浆炼丹炉，软肉炽热如火，仅包裹即令人大汗淋漓"},{c:"屄",w:["木","阳"],d:"各处肌群独立控制、软肉灵活如有自主意识，静止也蠕动按摩，如与活物搏斗"},{c:"屄",w:["水","阴"],d:"极恐怖榨取感，令精关失守精液不由自主喷涌，名副其实榨汁机易早泄虚脱"},{c:"屄",w:["金","火","阳"],d:"上/下壁正中一条贯穿硬质肉脊如独木桥，快感汇于一线、电流贯穿般尖锐爽"},{c:"屄",w:["阳","木"],d:"小阴唇丰满外翻如鲤鱼嘴、穴口肌发达，门口活物般吞咽配丰唇，宜浅插磨蹭"},{c:"屄",w:["土","火"],d:"内壁密布沙砾状细小颗粒，如磨砂纸通道、深入骨髓的粗糙微刺，神经易过载"},{c:"屄",w:["金","阳","火"],d:"前壁G点或深处生珍珠般圆硬肉核，抽插时嚣张顶撞刮蹭马眼系带，硬碰硬火花"},{c:"屄",w:["木","水"],d:"内壁布大量Q弹圆润肉珠如鱼子珍珠米，抽送在滚珠中穿行、滑腻充实连绵按摩"},{c:"屄",w:["金","水"],d:"皱襞呈细密紧凑螺旋纹如内螺纹，细腻旋转吸附，顺纹极滑、逆纹阻力倍增"},{c:"屄",w:["阳","水"],d:"穴道上翘，后入时与阴茎弯曲契合、精准重击宫颈前壁G点，易致喷水高潮"},{c:"屄",w:["阴","金"],d:"插入瞬间沁凉，冷刺激致血管收缩充血、硬度倍增，纯粹冰肌顺滑"},{c:"屄",w:["木","土"],d:"双通道分隔，双龙入洞可夹击中间肉膜、单根可左右切换或感侧壁挤压，探趣极强"},{c:"屄",w:["金","土"],d:"口宽松而越深越紧、括约肌纹向内倾如倒钩，进易出难如无数小手死拽，拔时易爆射"},{c:"屄",w:["金","火"],d:"内壁密布软/硬质倒钩状突起如猫舌，抽动狠刮阴茎表面带轻痛，电流火花刺爽"},{c:"屄",w:["水","阴"],d:"气压吸力，龟头顶端如被拔火罐狠吸，不需动作即将精液从马眼扯出，灵魂出窍"},{c:"屄",w:["木","土"],d:"内壁两侧延出薄宽半月形肉膜如蝠翼，极致温柔包裹填缝、丝绸刮擦、羽毛拂痒"},{c:"屄",w:["木","阳"],d:"宫颈韧带强韧富弹性、位置非固定，深顶后被软绵推回的推推乐Q弹，满足征服欲"},{c:"屄",w:["金","水"],d:"旋转搓揉力，阴茎被一股旋力扭动搓挤，360度动态搓挤，不抽插仅包裹即高潮"},{c:"屄",w:["水","阴"],d:"极致滑溜几无摩擦、却因太滑无法固定，欲深入时穴肉如泥鳅滑开挤出"},{c:"屄",w:["阳","火"],d:"内壁前后左右及顶部准确分布五个肉瘤敏感凸起，如五龙争抢精准咬住，立体丰富"},{c:"屄",w:["水","木"],d:"由极干涩抗拒转泛滥顺从的剧烈反差，前后触感对比鲜明，如亲手赋予生命成就感"},{c:"屄",w:["木","金"],d:"褶皱长短不一、形状不规则柔韧有力如乱指，无法预判、忽刮冠状沟忽掐根，混乱惊喜"},{c:"屄",w:["金","土","阳"],d:"仅一道最难攻破防线，每次需用力冲撞挤过、瞬间挤压惊人，拔出阻滞、痛快卡顿"},{c:"屄",w:["木","阴"],d:"遇强则缩、遇弱则松，加速即关紧死夹、停下即羞松，捕捉游戏般极具调情"},{c:"屄",w:["土","水"],d:"英雄冢级温柔乡，撞击力被温柔化解吸收，软绵却无处不在的吸附令人松弛缴械"},{c:"屄",w:["土","水","阴"],d:"如陷流沙泥沼，越挣扎狂冲吸得越紧阻力越大，逼放慢细品，遇强刚遇弱柔"},{c:"屄",w:["火","阳"],d:"口或褶皱成哨状空腔，每次抽插伴独特声响、高频气流震动，声波按摩酥麻"},{c:"屄",w:["水","金","阴"],d:"内壁罕见无褶皱纹理、平滑如镜面水晶，真空贴合力惊人如两湿玻璃、抽拔抗大气压"},{c:"屄",w:["土","金"],d:"插入后如入深海高压舱，四壁千斤重量均匀压柱身每寸，沉厚充实、移动需克压"},{c:"屄",w:["水","火"],d:"内壁布许多独立小凹室如石榴蜂巢，挤压时啵啵成百上千微吸盘交替吸附爆裂，密集"},{c:"屄",w:["阴","阳"],d:"冰火物理版，抽插中血管冷热交替剧烈收舒，冷热流迷惑神经，混乱快感速缴械"},{c:"屄",w:["阴","阳"],d:"极致吞噬坠落感，四壁紧致而前方永远虚无，找不到尽头激起原始填满欲疯狂深插"},{c:"屄",w:["水","木"],d:"甬道自身连绵蠕动\"吃\"并运送阴茎，如温柔海潮一浪推向高潮、极省力，享受型"},{c:"屄",w:["金","阴"],d:"深处或宫口一微小强吸凹陷/肌环恰吸住马眼，针对尿道尖锐吸吮传遍全身、精被抽离"},{c:"屄",w:["金","火","阳"],d:"硬化通道硬碰硬如磨刀石，强行挤过高热高阻，痛觉转极爽，受虐/强刺激福音"},{c:"屄",w:["火","阳"],d:"壁上G点附近生游离长条肉芽灵活如鸟舌，既像插入又像被口交，无孔不入挑逗"},{c:"屄",w:["火","木"],d:"内壁极密横向环状褶如手风琴风箱，接触面数倍、成百上千褶刮过如洗毛孔，细腻麻"},{c:"屄",w:["金","阳"],d:"进滑退阻，插入顺滑、回抽时阻力瞬间叠加如逆鳞，易进难退逼更猛深撞至力竭"},{c:"屄",w:["阴","火"],d:"吸精补气、消疲滋润，射精时引最高级痉挛吮吸榨干精华，事后掏空却精神亢奋"},{c:"口",w:["木","水"],d:"舌异常修长、舌尖尖锐分叉、控制力非人，如无骨蛇钻缝探马眼、缠柱身360度挤压"},{c:"口",w:["金","火"],d:"舌面密布柔软肉质倒刺颗粒如猫舌苔，粗糙颗粒摩擦酥麻如电流"},{c:"口",w:["阳","火"],d:"舌速极快，狭小口腔内高密度往复拍打点刺，残影般急促连续刺激"},{c:"口",w:["土","阴"],d:"深喉无呕吐，整根没入深不见底，喉结吞咽蠕动、直抵灵魂的深度"},{c:"口",w:["木","金"],d:"咽喉深处生凸起敏感肉粒/肉环，深处阻碍研磨、卡住冠状沟的酸爽"},{c:"口",w:["金","土"],d:"吞入后喉咙如上锁玉环死扣阴茎难拔，紧致锁死、进退两难的绞杀"},{c:"口",w:["水","阴"],d:"真空吸附，双颊凹陷、仿佛将精液骨髓灵魂经马眼强抽，灵魂出窍般吸力"},{c:"口",w:["水","阴"],d:"无换气停顿持续强吸，如江水连绵一浪高过一浪，窒息般无法打断"},{c:"口",w:["水"],d:"体液丰沛，拉丝满溢、清甜气味、水声淋漓、极度润滑"},{c:"口",w:["火","阳"],d:"口腔高温如火炉，滚烫融化感、耐力流失"},{c:"口",w:["阴","水"],d:"口腔低温，冰凉温差刺激、玉石般触感、战栗"},{c:"口",w:["土","木"],d:"舌体宽厚柔韧可随意卷叠，用舌苔全方位包裹龟头翻卷、云朵般陷落温柔挤压"},{c:"口",w:["土","木"],d:"口腔两侧肉壁肥厚饱满几乎挤占全部空间，肉嘟嘟陷入感、软肉推挤堆叠"},{c:"口",w:["金","水"],d:"强吸配舌尖画圈成向喉牵引的螺旋气流，搅拌离心、无法聚焦的混乱快感"},{c:"口",w:["阴","火"],d:"体香/嗅觉杀，呼吸体温升致香浓成倍、费洛蒙力场，热气幽香迷醉侵略"},{c:"口",w:["金","阳"],d:"天生口裂极小、唇薄乏延展，吞入须极力撑开嘴角泛白、入口即巅峰紧致强开拓"},{c:"口",w:["火","阳"],d:"声带震动，口腔作共鸣腔将震动无损传导至阴茎，哼鸣共振震得发麻"},{c:"口",w:["土","木"],d:"牙龈肥厚柔软近乎包住牙齿、无硬物感，无齿韧包、可大胆深冲"},{c:"口",w:["金","火"],d:"两颗尖锐虎牙隐于唇下，用尖牙顶端在冠状沟系带走钢丝般轻刮，刺痛快感危险挑逗"},{c:"口",w:["水","阳"],d:"爆破吸吮，专制真空爆破、吐出瞬间响亮啵声，瞬间负压拔罐感、血液汇聚"},{c:"口",w:["木","土"],d:"口腔两侧内壁布天生肉质褶皱如千层酥风琴，肉棱此起彼伏摩擦、藏精"},{c:"后庭",w:["金","土"],d:"括约肌完美圆形韧极强、常态闭合如未穿孔铜钱，入口金属环般硬极难突破、勒住根部"},{c:"后庭",w:["金","土","阳"],d:"带攻击性猛烈夹击如坠石，无法抗拒的咬合力、夹断感、肌肉暴动"},{c:"后庭",w:["木","土"],d:"狭窄弯曲崎岖，紧贴肉壁、内脏震颤"},{c:"后庭",w:["火","阴"],d:"炉火般高温异香，冶炼感、异香扑鼻、干净得反常"},{c:"后庭",w:["水","木"],d:"肠壁如吸盘吸附、拔出带长银丝，带阻力的粘腻如无数丝线缠龟头阻你离开"},{c:"后庭",w:["金","土"],d:"肉壁绕阴茎慢速有力研磨旋转，磨盘碾碎圆周运动、不由自主节奏"},{c:"后庭",w:["木","土"],d:"肠壁生许多肉质突起肉瘤如绳结，凹凸不平、连环碰撞颗粒感"},{c:"后庭",w:["火","阳"],d:"前列腺特攻敏感，敏感点主动迎合、极乐颤抖、前列腺肿胀销魂忘忧"},{c:"后庭",w:["土","阴"],d:"外正常而内部延展性异常、只进不出，无底深渊贪婪吞吃容纳一切"},{c:"后庭",w:["阴","火"],d:"周围皮肤极白薄嫩、隐见青紫血管如易碎玻璃，苍白透明、痛并快乐"},{c:"后庭",w:["金","土"],d:"内约一指深横亘发达条状括约肌如门栓，死卡通道、突破后豁然开朗"},{c:"后庭",w:["金","土"],d:"紧箍硬化，橡胶轮胎般硬度、勒得发痛、毫不退让紧致"},{c:"后庭",w:["木","土"],d:"肠壁褶皱远超常人层层叠叠如压缩风琴，层层突破、褶皱边缘敏感波浪颤动"},{c:"后庭",w:["木","阴"],d:"静止时肉壁如蛇蜿蜒游走蠕动主动寻敏感点，被捕食感"},{c:"后庭",w:["土","水"],d:"蜡质分泌密封，浓稠蜜蜡质感、行动迟缓、密闭啵声"},{c:"后庭",w:["水","阳"],d:"异常出水，湿滑喷涌、噗嗤水声、违反常识的潮湿"},{c:"后庭",w:["木","金"],d:"肠壁多组环肌分段独立收缩如无数小手，点状捏揉掐握精确打击敏感点"},{c:"后庭",w:["阴","水"],d:"低温冰火，幽冷玉石凉意、极度温差、透心凉"},{c:"后庭",w:["阳","木"],d:"肛口软肉丰厚艳红，兴奋撑开时如花瓣层层外翻露鲜红粘膜，吞吐视觉美"},{c:"后庭",w:["火","木"],d:"极度敏感连锁，一碰就碎、剧烈弹跳过电、神经质痉挛"},{c:"后庭",w:["金","火"],d:"肠壁生细密稍硬绒毛状肉刺，磨砂微痛快感、毛绒内壁、逆向阻力"},{c:"后庭",w:["水","阴"],d:"极致负压，强吸主动吞没、如被吸入旋涡、灵魂被抽离"}];

  const CAT2KEY = { 口: "口腔", 屄: "屄穴", 后庭: "肛门", 乳: "乳房" };
  const ELS = ["金", "木", "水", "火", "土", "阴", "阳"];

  const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];

  // 女性判定:元阴非null(true/false 皆可) 且 元阳==null(不存在)
  function isFemale(体质) {
    return !!体质 && 体质.元阴 != null && 体质.元阳 == null;
  }

  // 按五行随机四类名器 → { 口腔, 屄穴, 肛门, 乳房: 描述 }
  function rollGenitals(五行) {
    const els = (Array.isArray(五行) ? 五行 : []).filter((e) => ELS.includes(e));
    const full = els.length === 0; // 混沌/无/未检测/未知 → 无具体五行 → 全池
    const out = {};
    for (const cat of Object.keys(CAT2KEY)) {
      let cands = POOL.filter((m) => m.c === cat);
      if (!full) {
        const matched = cands.filter((m) => m.w.some((e) => els.includes(e)));
        if (matched.length) cands = matched; // 有匹配用匹配,否则回退全类,保证四类都有
      }
      if (cands.length) out[CAT2KEY[cat]] = rand(cands).d;
    }
    return out;
  }

  const OPT = { type: "message", message_id: "latest" };
  const REALM_L_BASE = {
    凡人: 0,
    炼气: 1,
    练气: 1,
    筑基: 2,
    金丹: 3,
    元婴: 4,
    化神: 5,
    返虚: 6,
    炼虚: 6,
    合体: 7,
    大乘: 8,
    渡劫: 9,
    飞升: 9,
  };
  const SUB_L_OFFSET = { 初期: 0, 前期: 0, 中期: 0.2, 后期: 0.4 };

  const finiteNumber = (value) => {
    if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  };

  function normalizeCultivationRealm(value) {
    const text = String(value || "").trim();
    return /^凡人(?:初期|前期|中期|后期)$/.test(text) ? "凡人" : text;
  }

  function realmL(境界) {
    const text = normalizeCultivationRealm(境界);
    const realm = Object.keys(REALM_L_BASE).find((name) => text.includes(name));
    if (!realm) return null;
    const base = REALM_L_BASE[realm];
    if (base === 0) return 0;
    const sub = Object.keys(SUB_L_OFFSET).find((name) => text.includes(name));
    return base + (sub ? SUB_L_OFFSET[sub] : 0);
  }

  function scaledCurrent(pool, newMax) {
    const oldCurrent = finiteNumber(pool && pool.现值);
    const oldMax = finiteNumber(pool && pool.上限);
    if (oldCurrent != null && oldMax != null && oldMax > 0) {
      const ratio = Math.max(0, Math.min(1, oldCurrent / oldMax));
      return Math.round(newMax * ratio);
    }
    if (oldCurrent != null) return Math.max(0, Math.min(newMax, Math.round(oldCurrent)));
    return newMax;
  }

  // 本地隐藏字段：仅以修仙历年份记录最近一次境界变动。
  // 新建 NPC / 旧档补齐仅设 null，不能把“首次出场”误记为突破。
  function breakthroughYearOf(time) {
    const year = finiteNumber(time && time.年);
    return year == null ? null : Math.trunc(year);
  }

  function realmName(character) {
    return normalizeCultivationRealm(character && character.修炼进度 && character.修炼进度.境界);
  }

  // 此事件同时给出更新前后的 MVU 数据；在此刻比较，才不会因核验脚本延后执行而丢失旧境界。
  function recordBreakthroughTimepoint(nextCharacter, previousCharacter, year) {
    if (!nextCharacter || typeof nextCharacter !== "object") return;
    if (!nextCharacter.修炼进度 || typeof nextCharacter.修炼进度 !== "object") nextCharacter.修炼进度 = {};
    const previousRealm = realmName(previousCharacter);
    const nextRealm = realmName(nextCharacter);
    if (previousRealm && nextRealm && previousRealm !== nextRealm && year != null) {
      nextCharacter.修炼进度.上次突破时间点 = year;
      return;
    }
    const previousYear = finiteNumber(previousCharacter && previousCharacter.修炼进度 && previousCharacter.修炼进度.上次突破时间点);
    // AI 看不到此字段；若其完整覆盖角色对象，恢复本地历史。新角色一律以 null 建立基线。
    nextCharacter.修炼进度.上次突破时间点 = previousYear == null ? null : Math.trunc(previousYear);
  }

  function recordBreakthroughTimepoints(newVariables, oldVariables) {
    const nextData = _.get(newVariables, "stat_data");
    const previousData = _.get(oldVariables, "stat_data");
    const nextRelations = nextData && nextData.关系列表;
    const previousRelations = previousData && previousData.关系列表;
    if (!nextData || typeof nextData !== "object") return;
    const year = breakthroughYearOf(nextData.时间);
    recordBreakthroughTimepoint(nextData, previousData, year);
    if (!nextRelations || typeof nextRelations !== "object") return;

    for (const name of Object.keys(nextRelations)) {
      const nextNpc = nextRelations[name];
      if (!nextNpc || nextNpc.类型 !== "人物") continue;
      const previousNpc = previousRelations && previousRelations[name];
      recordBreakthroughTimepoint(nextNpc, previousNpc && previousNpc.类型 === "人物" ? previousNpc : null, year);
    }
  }

  function setIfChanged(target, key, value) {
    if (Object.is(target[key], value)) return false;
    target[key] = value;
    return true;
  }

  function verifyBirthday(character, currentYear) {
    if (!character || typeof character !== "object") return false;
    if (!character.寿元 || typeof character.寿元 !== "object" || Array.isArray(character.寿元)) character.寿元 = {};
    const lifespan = character.寿元;
    // 冥族不受凡俗寿数流逝影响：冻结年龄，并留下本地转换标记。
    if (String(character.种族 || "").trim() === "冥族") {
      return setIfChanged(lifespan, "冥族停龄", true);
    }
    if (currentYear == null) return false;
    const storedBirthYear = finiteNumber(lifespan.生日);
    const recordedAge = finiteNumber(lifespan.年龄);
    // 离开冥族时，以冻结期间保留的年龄重新锚定生日，避免补算冥族期间的年份。
    const resumedFromNether = lifespan.冥族停龄 === true;
    const birthYear = Math.trunc(
      resumedFromNether || storedBirthYear == null
        ? currentYear - Math.max(0, recordedAge || 0)
        : storedBirthYear,
    );
    const age = Math.max(0, Math.trunc(currentYear - birthYear));
    let changed = setIfChanged(lifespan, "生日", birthYear);
    changed = setIfChanged(lifespan, "年龄", age) || changed;
    if (resumedFromNether) {
      delete lifespan.冥族停龄;
      changed = true;
    }
    return changed;
  }

  function verifyResources(character) {
    if (!character || typeof character !== "object") return false;
    const L = realmL(character.修炼进度 && character.修炼进度.境界);
    if (L == null) return false; // 无法识别境界时不猜测，避免覆盖有效数据。
    const physique = character.体质 && typeof character.体质 === "object" ? character.体质 : {};
    const 根骨 = Math.max(0, finiteNumber(physique.根骨) || 0);
    const 气感 = Math.max(0, finiteNumber(physique.气感) || 0);
    const tenPowL = Math.pow(10, L);
    // 严格采用《突破规则/角色生成规则》的资源公式，不附加开局特例下限。
    const hpMax = Math.max(1, Math.floor(tenPowL * (1 + 根骨 * 0.1)));
    const mpMax = Math.max(1, Math.floor(tenPowL * (1 + 气感 * 0.1)));
    const speed = Math.max(1, Math.floor(tenPowL * (1 + 根骨 * 0.02)));

    if (!character.资源池 || typeof character.资源池 !== "object" || Array.isArray(character.资源池)) character.资源池 = {};
    const resources = character.资源池;
    const oldHp = resources.气血 && typeof resources.气血 === "object" ? resources.气血 : {};
    const oldMp = resources.灵气 && typeof resources.灵气 === "object" ? resources.灵气 : {};
    const nextHp = { 现值: scaledCurrent(oldHp, hpMax), 上限: hpMax };
    const nextMp = { 现值: scaledCurrent(oldMp, mpMax), 上限: mpMax };
    let changed = false;
    if (finiteNumber(oldHp.现值) !== nextHp.现值 || finiteNumber(oldHp.上限) !== nextHp.上限) {
      resources.气血 = nextHp;
      changed = true;
    }
    if (finiteNumber(oldMp.现值) !== nextMp.现值 || finiteNumber(oldMp.上限) !== nextMp.上限) {
      resources.灵气 = nextMp;
      changed = true;
    }
    // 这里只核验人物自身的基础遁速；身法、装备与状态加成由战斗规则动态结算。
    changed = setIfChanged(resources, "遁速", speed) || changed;
    return changed;
  }

  // 仅纠正实体的境界字段；品质、数量和已有属性保持原值。
  function verifyEntityRealm(entity) {
    if (!entity || typeof entity !== "object") return false;
    if (normalizeCultivationRealm(entity.境界) !== "凡人") return false;
    return setIfChanged(entity, "境界", "炼气初期");
  }

  function verifyStorageRealms(character) {
    let changed = false;
    for (const key of ["物品", "装备", "功法", "灵兽", "傀儡"]) {
      for (const entity of Object.values(character[key] || {})) {
        changed = verifyEntityRealm(entity) || changed;
      }
    }
    return changed;
  }

  function verifyCharacter(character, currentYear) {
    let realmChanged = false;
    const cultivation = character && character.修炼进度;
    if (cultivation && typeof cultivation === "object") {
      const realm = normalizeCultivationRealm(cultivation.境界);
      if (realm && realm !== cultivation.境界) realmChanged = setIfChanged(cultivation, "境界", realm);
    }
    const birthdayChanged = verifyBirthday(character, currentYear);
    const resourcesChanged = verifyResources(character);
    const storageChanged = verifyStorageRealms(character);
    return realmChanged || resourcesChanged || birthdayChanged || storageChanged;
  }

// 旧数组/旧类别兼容；新条目只保留类别、内容、难度。重名加序号，避免覆盖。
function migrateRumorEntries(value) {
  if (value == null) return {};
  if (typeof value !== 'object') return value;
  const array = Array.isArray(value);
  const result = Object.create(null);
  for (const [key, raw] of Object.entries(value)) {
    if (!raw || typeof raw !== 'object') { result[key] = raw; continue; }
    const content = String(raw.内容 ?? '');
    const base = array ? String(raw.标题 || content.split(/[，。；\n]/)[0].slice(0,24) || raw.类别 || ('旧传闻' + key)) : key;
    let title = base, suffix = 2;
    while (Object.hasOwn(result, title)) title = base + '（' + suffix++ + '）';
    const location = String(raw.地点 || [raw.世界, raw.地域].filter(Boolean).join('·'));
    const category = raw.类别 === '通缉魔修' ? '通缉逃犯' : raw.类别 === '灵植奇遇' ? '素材奇遇' : raw.类别;
    result[title] = { 类别: category ?? '', 内容: location && !content.includes(location) ? location + '：' + content : content, 难度: raw.难度 ?? raw.境界 ?? '待查' };
  }
  return result;
}

// BEGIN CULTIVATION_CALENDAR (源: 前端 util/cultivation-calendar.js)
// 修仙历兼容层：仅代码识别旧历输入；提示词和界面始终使用修仙历。
/** @param {unknown} value */
function calendarNumber(value) {
  if (typeof value === 'number') return Number.isInteger(value) ? value : NaN;
  let text = String(value ?? '').normalize('NFKC').trim().replace(/[年月日号]$/, '').replace(/^初/, '');
  text = ({ 正: '一', 冬: '十一', 腊: '十二', 臘: '十二' })[text] ?? text;
  if (/^\d+$/.test(text)) return Number(text);
  text = text.replace(/〇/g, '零').replace(/两/g, '二').replace(/廿/g, '二十').replace(/卅/g, '三十');
  const digits = '零一二三四五六七八九';
  if (!/^[零一二三四五六七八九十百千万]+$/.test(text)) return NaN;
  if (!/[十百千万]/.test(text)) return Number([...text].map(c => digits.indexOf(c)).join(''));
  let total = 0, section = 0, n = 0;
  for (const c of text) {
    const digit = digits.indexOf(c);
    if (digit >= 0) n = digit;
    else if (c === '万') { total += (section + n) * 10000; section = 0; n = 0; }
    else { section += (n || 1) * ({ 十: 10, 百: 100, 千: 1000 })[c]; n = 0; }
  }
  return total + section + n;
}

/** @param {unknown} value @param {string} world */
function cultivationYear(value, world = '') {
  const text = String(value ?? '').normalize('NFKC').trim();
  const explicitCultivation = /^修仙[历曆]/.test(text);
  const explicitOld = /^(?:公元|公[历曆]|西[历曆]|阳历|AD\b|CE\b)/i.test(text);
  let year = calendarNumber(text.replace(/^(?:修仙[历曆]|公元|公[历曆]|西[历曆]|阳历|AD\b|CE\b)\s*/i, ''));
  // 无前缀的现代年份仅在地球纠正，避免改动其他世界的古代年份。
  if (explicitOld || (!explicitCultivation && world === '地球' && year >= 1900 && year <= 2999)) year += 5000;
  return Number.isSafeInteger(year) && year >= 1 && year <= 275000 ? year : NaN;
}

/** @param {unknown} input @returns {any} */
function calendarParts(input) {
  if (input && typeof input === 'object' && !Array.isArray(input)) return { ...input };
  if (typeof input !== 'string') return {};
  const text = input.normalize('NFKC').trim();
  const match = text.match(/^((?:(?:修仙[历曆]|公元|公[历曆]|西[历曆]|阳历|AD\b|CE\b)\s*)?[\d零〇一二两三四五六七八九十百千万]+)(?:年|[-/.])([\d正冬腊臘一二三四五六七八九十]+)(?:月|[-/.])([\d初廿卅一二三四五六七八九十]+)(?:日|号)?(?:\s*(.*))?$/i);
  return match ? { 年: match[1], 月: match[2], 日: match[3], ...(match[4] ? { 时辰: match[4] } : {}) } : {};
}

/** @param {unknown} input @param {string} world @param {any} fallback */
function cultivationDate(input, world = '', fallback = { 年: 7026, 月: 1, 日: 1 }) {
  const value = calendarParts(input);
  const year = cultivationYear(value.年 ?? value.year, world);
  const month = calendarNumber(value.月 ?? value.month);
  const day = calendarNumber(value.日 ?? value.day);
  return {
    ...value,
    年: Number.isFinite(year) ? year : fallback.年,
    月: month >= 1 && month <= 12 ? month : fallback.月,
    日: day >= 1 && day <= 30 ? day : fallback.日,
  };
}

/** 只处理时间字段，不把年龄、耗时或现实元数据误当年份。 @param {any} input @returns {any} */
function normalizeCalendarState(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return input;
  const world = input.地点?.世界 ?? '';
  const fallback = { 年: world === '地球' ? 7026 : 1, 月: 1, 日: 1 };
  const rawYear = calendarParts(input.时间).年 ?? calendarParts(input.时间).year;
  const legacyTime = /^(?:公元|公[历曆]|西[历曆]|阳历|AD\b|CE\b)/i.test(String(rawYear ?? '').trim())
    || (world === '地球' && cultivationYear(rawYear, world) !== cultivationYear(rawYear) && Number.isFinite(cultivationYear(rawYear, world)));
  const normalize = value => cultivationDate(value, world, fallback);
  const normalizeOptional = value => Object.keys(calendarParts(value)).length ? normalize(value) : value;
  const mapRecords = (records, fn) => Array.isArray(records) ? records.map(fn) : Object.fromEntries(Object.entries(records).map(([key, value]) => [key, fn(value)]));
  const result = { ...input, 时间: normalize(input.时间) };
  const characterYears = character => {
    const copy = { ...character };
    for (const [section, field] of [['寿元', '生日'], ['修炼进度', '上次突破时间点']]) {
      const value = character?.[section]?.[field];
      if (value == null) continue;
      const year = cultivationYear(value, legacyTime ? '地球' : '');
      if (Number.isFinite(year)) copy[section] = { ...character[section], [field]: year };
    }
    return copy;
  };
  Object.assign(result, characterYears(result));
  if (input.关系列表) result.关系列表 = Object.fromEntries(Object.entries(input.关系列表).map(([name, c]) => [name, characterYears(c)]));
  if (input.传闻 && !Array.isArray(input.传闻)) {
    result.传闻 = { ...input.传闻 };
    if (input.传闻.上次世界推进时间点 != null) result.传闻.上次世界推进时间点 = normalizeOptional(input.传闻.上次世界推进时间点);
  }
  if (input.任务) {
    const convertTask = raw => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
      const task = { ...raw };
      if (task.截止时间 != null) task.截止时间 = normalizeOptional(task.截止时间);
      return task;
    };
    result.任务 = Object.fromEntries(Object.entries(input.任务).map(([key, value]) => [key,
      key === '条目' ? mapRecords(value || {}, convertTask)
        : ['聚焦任务', '已完成任务'].includes(key) ? value : convertTask(value),
    ]));
  }
  if (input.历练 && typeof input.历练 === 'object') result.历练 = mapRecords(input.历练, task => {
    if (!task || typeof task !== 'object') return task;
    const entry = { ...task };
    for (const field of ['截止时间', '触发时间']) if (entry[field] != null) entry[field] = normalizeOptional(entry[field]);
    return entry;
  });
  if (input.固定资产) result.固定资产 = mapRecords(input.固定资产, raw => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
    const asset = { ...raw };
    if (asset.设施) asset.设施 = mapRecords(asset.设施, rawFacility => {
      if (!rawFacility || typeof rawFacility !== 'object' || Array.isArray(rawFacility)) return rawFacility;
      const facility = { ...rawFacility };
      if (facility.上次收取日期 != null) facility.上次收取日期 = normalizeOptional(facility.上次收取日期);
      return facility;
    });
    return asset;
  });
  return result;
}
// END CULTIVATION_CALENDAR

  function verifyStatData(sd) {
    if (!sd || typeof sd !== "object") return false;
    const normalized = normalizeTasks(normalizeCalendarState(sd));
    const calendarChanged = !_.isEqual(sd, normalized);
    if (calendarChanged) { Object.assign(sd, normalized); delete sd.任务; }
    const rawYear = finiteNumber(sd.时间 && sd.时间.年);
    const currentYear = rawYear == null ? null : Math.trunc(rawYear);
    let changed = verifyCharacter(sd, currentYear) || calendarChanged;
    if (Array.isArray(sd.传闻)) {
      sd.传闻 = { 条目: sd.传闻, 上次世界推进时间点: null };
      changed = true;
    } else if (!sd.传闻 || typeof sd.传闻 !== "object") {
      sd.传闻 = { 条目: {}, 上次世界推进时间点: null };
      changed = true;
    }
    // 仅补空，不能在普通回合或失败重试时覆盖已记录的推进起点。
    const rumors = migrateRumorEntries(sd.传闻.条目);
    if (!_.isEqual(rumors, sd.传闻.条目)) {
      sd.传闻.条目 = rumors;
      changed = true;
    }
    const worldTime = sd.时间;
    const timeIsValid = worldTime && [worldTime.年, worldTime.月, worldTime.日].every(v =>
      v !== null && v !== undefined && String(v).trim() !== "" && Number.isInteger(Number(v))) &&
      Number(worldTime.月) >= 1 && Number(worldTime.月) <= 12 &&
      Number(worldTime.日) >= 1 && Number(worldTime.日) <= 30 &&
      /^(子|丑|寅|卯|辰|巳|午|未|申|酉|戌|亥)时$/.test(worldTime.时辰);
    if (_.isEmpty(sd.传闻.上次世界推进时间点) && timeIsValid) {
      sd.传闻.上次世界推进时间点 = { 年: Number(worldTime.年), 月: Number(worldTime.月), 日: Number(worldTime.日), 时辰: worldTime.时辰 };
      changed = true;
    }
    if (!sd.修炼进度 || typeof sd.修炼进度 !== "object") sd.修炼进度 = {};
    if (!("上次突破时间点" in sd.修炼进度)) {
      sd.修炼进度.上次突破时间点 = null;
      changed = true;
    }

    // 保留原功能：主角首次补齐性器。
    if (isFemale(sd.体质) && _.isEmpty(sd.性器)) {
      sd.性器 = rollGenitals(sd.灵根 && sd.灵根.五行);
      changed = true;
    }

    const relations = sd.关系列表 || {};
    for (const name of Object.keys(relations)) {
      const npc = relations[name];
      if (npc && (npc.类型 === "灵兽" || npc.类型 === "傀儡")) {
        changed = verifyEntityRealm(npc) || changed;
      }
      if (!npc || npc.类型 !== "人物") continue;
      if (!npc.修炼进度 || typeof npc.修炼进度 !== "object") npc.修炼进度 = {};
      if (!("上次突破时间点" in npc.修炼进度)) {
        npc.修炼进度.上次突破时间点 = null;
        changed = true;
      }
      if (typeof npc.关系 !== "string") {
        npc.关系 = typeof npc.关系类型 === "string" ? npc.关系类型 : "";
        changed = true;
      }
      changed = verifyCharacter(npc, currentYear) || changed;
      // 原性器逻辑仍只作用于在场女性 NPC。
      if (npc.在场 && isFemale(npc.体质) && _.isEmpty(npc.性器)) {
        npc.性器 = rollGenitals(npc.灵根 && npc.灵根.五行);
        changed = true;
      }
    }
    return changed;
  }

  let running = false;
  let queued = false;
  async function verifyMvu() {
    if (running) {
      queued = true;
      return;
    }
    running = true;
    try {
      let variables;
      try { variables = getVariables(OPT); } catch (e) { return; }
      const current = _.get(variables, "stat_data");
      if (!current || typeof current !== "object") return;
      const checked = _.cloneDeep(current);
      if (!verifyStatData(checked)) return;
      await updateVariablesWith((value) => {
        const latest = _.get(value, "stat_data");
        if (latest && typeof latest === "object") verifyStatData(latest);
        return value;
      }, OPT);
    } catch (e) {
      console.error("[MVU核验] 写入失败:", e);
    } finally {
      running = false;
      if (queued) {
        queued = false;
        schedule();
      }
    }
  }

  // MVU 更新完成是主触发；新消息、切换聊天和脚本加载作为旧存档补齐兜底。
  let timer = null;
  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(verifyMvu, 160);
  }
  if (typeof eventOn === "function") {
    eventOn("mag_variable_update_ended", (newVariables, oldVariables) => {
      recordBreakthroughTimepoints(newVariables, oldVariables);
      schedule();
    });
    if (typeof tavern_events === "object" && tavern_events) {
      if (tavern_events.MESSAGE_RECEIVED) eventOn(tavern_events.MESSAGE_RECEIVED, schedule);
      if (tavern_events.CHAT_CHANGED) eventOn(tavern_events.CHAT_CHANGED, schedule);
    }
  }
  schedule();
})();
