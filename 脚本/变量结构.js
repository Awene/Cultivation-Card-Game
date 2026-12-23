import { registerMvuSchema } from "https://testingcf.jsdelivr.net/gh/StageDog/tavern_resource/dist/util/mvu_zod.js";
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
    const facilities = asset.设施 ?? asset.建筑 ?? asset.功能区;
    if (facilities) asset.设施 = mapRecords(facilities, rawFacility => {
      const facility = rawFacility && typeof rawFacility === 'object' && !Array.isArray(rawFacility)
        ? { ...rawFacility } : typeof rawFacility === 'string' ? { 效果: rawFacility } : {};
      const dates = [facility.上次收取日期, facility.上次收取, facility.收取日期, facility.建造时间, facility.投产时间];
      const effects = facility.效果 ?? facility.效用 ?? facility.功能;
      const summary = typeof effects === 'string' ? effects : effects?.概况;
      const recorded = typeof summary === 'string'
        ? summary.match(/(?:建造|建成|投产)(?:时间)?[:：于\s]*([^；;，,]+)/)?.[1]?.trim() : undefined;
      dates.push(recorded);
      const date = dates.find(value => {
        const parts = calendarParts(value);
        return Number.isFinite(cultivationYear(parts.年 ?? parts.year, world));
      });
      facility.上次收取日期 = { ...result.时间, ...cultivationDate(date, world, result.时间) };
      return facility;
    });
    return asset;
  });
  return result;
}
// END CULTIVATION_CALENDAR

// ===== 公用枚举 =====
const FiveElementValues = ["金", "木", "水", "火", "土", "阴", "阳", "混沌"];

function normalizeStringArray(input) {
  const result = [];
  const append = (value) => {
    const text = value.trim().replace(/^[-•]\s+/, '').replace(/：/g, ':');
    if (text && !result.includes(text)) result.push(text);
  };
  const visit = (value, split) => {
    if (value == null) return;
    if (Array.isArray(value)) {
      value.forEach(item => visit(item, false));
      return;
    }
    if (typeof value === 'object') {
      Object.entries(value).forEach(([key, item]) => {
        if (item != null && typeof item !== 'object') append(`${key}:${item}`);
      });
      return;
    }
    let text = String(value).trim();
    if (!text || /^(null|undefined)$/i.test(text)) return;
    const structured = /^[[{［【]/.test(text);
    if (!split && !structured && !/^[-•]\s/.test(text)) {
      append(text);
      return;
    }
    try {
      const parsed = JSON.parse(text);
      if (parsed === null || typeof parsed === 'object') {
        visit(parsed, false);
        return;
      }
      if (typeof parsed === 'string') {
        visit(parsed, false);
        return;
      }
    } catch { /* Read legacy brackets, YAML lists, and loosely quoted arrays below. */ }
    text = text.replace(/[［【]/g, '[').replace(/[］】]/g, ']').replace(/(^|\n)\s*[-•]\s+/g, '$1');
    let token = '';
    let quote = '';
    let quoted = false;
    let parentheses = 0;
    const flush = () => {
      const part = token.trim();
      if (quoted || !/^(null|undefined)$/i.test(part)) append(part);
      token = '';
      quoted = false;
    };
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (quote) {
        if (char === '\\' && i + 1 < text.length) token += text[++i];
        else if (char === quote) quote = '';
        else token += char;
        continue;
      }
      if (['"', "'", '“', '‘'].includes(char) && !token.trim()) {
        quote = char === '“' ? '”' : char === '‘' ? '’' : char;
        quoted = true;
      } else if ('(（'.includes(char)) {
        parentheses++;
        token += char;
      } else if (')）'.includes(char)) {
        parentheses = Math.max(0, parentheses - 1);
        token += char;
      } else if (!parentheses && (/[[\]{},，、;；|\r\n]/.test(char) ||
        (char === '/' && /\s/.test(text[i - 1] || '') && /\s/.test(text[i + 1] || '')))) {
        flush();
      } else token += char;
    }
    flush();
  };
  visit(input, true);
  return result;
}

function normalizeBoolean(input) {
  if (typeof input === "boolean" || input === null || input === undefined) return input;
  if (typeof input === "number") return input !== 0;
  const text = String(input).trim().toLowerCase();
  if (["true", "1", "是", "有", "开启", "启用", "在场", "已使用"].includes(text)) return true;
  if (["false", "0", "否", "无", "关闭", "禁用", "不在场", "未使用"].includes(text)) return false;
  return undefined;
}

function normalizeStringRecord(input) {
  if (input === undefined || input === null || input === "") return undefined;
  if (typeof input === "string") return { 说明: input };
  if (Array.isArray(input)) {
    return Object.fromEntries(
      input.map((value, index) => [`效果${index + 1}`, typeof value === "string" ? value : JSON.stringify(value)]),
    );
  }
  if (typeof input !== "object") return { 说明: String(input) };
  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => [
      key,
      typeof value === "string" ? value : value === null || value === undefined ? "" : JSON.stringify(value),
    ]),
  );
}

const StringArraySchema = z.preprocess(normalizeStringArray, z.array(z.string()).prefault([]));
const StringRecordSchema = z.preprocess(
  normalizeStringRecord,
  z.record(z.string(), z.string()).optional(),
);

// AI 有时会把单值五行写成数组、复合字符串或变异属性名；统一取输入中最先出现的可识别属性。
// 变异属性映射遵循世界书《世界设定-灵根与体质》，并补充常见的同义描述。
const FIVE_ELEMENT_ALIAS_MAP = {
  金: "金",
  木: "木",
  水: "水",
  火: "火",
  土: "土",
  阴: "阴",
  阳: "阳",
  混沌: "混沌",
  剑: "金",
  血: "金",
  metal: "金",
  风: "木",
  毒: "木",
  wood: "木",
  冰: "水",
  雾: "水",
  霜: "水",
  雪: "水",
  寒: "水",
  water: "水",
  ice: "水",
  雷: "火",
  冥火: "火",
  炎: "火",
  焰: "火",
  fire: "火",
  磁: "土",
  沙: "土",
  岩: "土",
  earth: "土",
  soil: "土",
  幽: "阴",
  煞: "阴",
  暗: "阴",
  影: "阴",
  冥: "阴",
  yin: "阴",
  龙: "阳",
  梵: "阳",
  光: "阳",
  日: "阳",
  yang: "阳",
  虚空: "混沌",
  混元: "混沌",
  时空: "混沌",
  chaos: "混沌",
};

const FiveElementAliases = Object.entries(FIVE_ELEMENT_ALIAS_MAP).sort(
  ([left], [right]) => right.length - left.length,
);

function normalizeFiveElement(input) {
  const candidates = Array.isArray(input) ? input.flat(Infinity) : [input];

  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    const normalizedCandidate = candidate.toLowerCase();

    for (let index = 0; index < normalizedCandidate.length; index += 1) {
      const matched = FiveElementAliases.find(([alias]) => normalizedCandidate.startsWith(alias, index));
      if (matched) return matched[1];
    }
  }

  // 完全无法识别时删除这个可选字段，避免一个非法五行导致整个人物或物品更新失败。
  return undefined;
}

const FiveElementsEnum = z.preprocess(normalizeFiveElement, z.enum(FiveElementValues).optional());
const FiveElementsExtEnum = z.preprocess(
  (input) => {
    if (input === "未知" || input === "无") return input;
    return normalizeFiveElement(input) ?? "未知";
  },
  z.enum(["金", "木", "水", "火", "土", "阴", "阳", "混沌", "未知", "无"]),
);
const QualityValues = ["凡", "黄", "玄", "地", "天"];
const QUALITY_ALIAS_MAP = {
  普通: "凡", 常见: "凡", 粗劣: "凡", 基础: "凡",
  精良: "黄", 精品: "黄", 优良: "黄", 优秀: "黄",
  稀有: "玄", 珍稀: "玄", 罕见: "玄",
  史诗: "地", 极品: "地", 绝品: "地",
  传说: "天", 神话: "天", 仙品: "天", 神品: "天",
};

function normalizeQuality(input) {
  if (input === undefined || input === null || input === "") return "凡";
  const text = String(input).trim();
  if (QualityValues.includes(text)) return text;
  for (const quality of [...QualityValues].reverse()) {
    if (text.includes(quality)) return quality;
  }
  for (const [alias, quality] of Object.entries(QUALITY_ALIAS_MAP)) {
    if (text.includes(alias)) return quality;
  }
  // 品质是展示/平衡用枚举；无法识别时降级为最低品质，比整条物品更新失败更安全。
  return "凡";
}

const QualityEnum = z.preprocess(normalizeQuality, z.enum(QualityValues).prefault("凡"));
const SpiritualRootRankValues = ["无灵根", "未检测", "单灵根", "双灵根", "三灵根", "四灵根", "五灵根"];
const SpiritualRootRankEnum = z.preprocess(
  (input) => {
    const text = String(input ?? "未检测").trim();
    return SpiritualRootRankValues.find((value) => text.includes(value)) ?? "未检测";
  },
  z.enum(SpiritualRootRankValues),
);

// ===== 寿元 Schema =====
const LifespanSchema = z
  .object({
    // 生日仅记录年份，由「MVU核验」脚本维护；不向 AI 输出。
    生日: z.coerce.number().int().optional(),
    // 冥族停龄是本地转换标记：离开冥族时用于重置生日，不向 AI 输出。
    冥族停龄: z.preprocess(normalizeBoolean, z.boolean().optional()),
    年龄: z.coerce
      .number()
      .transform((n) => _.clamp(n, 0, Infinity))
      .prefault(0),
    寿命: z.coerce
      .number()
      .transform((n) => _.clamp(n, 0, Infinity))
      .prefault(100),
    外观年龄: z.coerce
      .number()
      .transform((n) => _.clamp(n, 0, Infinity))
      .prefault(18),
  })
  .prefault({ 年龄: 0, 寿命: 100, 外观年龄: 18 });

// ===== 灵根 Schema =====
const SpiritualRootSchema = z
  .object({
    名称: z.string().prefault("未检测"),
    五行: z.preprocess(normalizeStringArray, z.array(FiveElementsExtEnum)).prefault(["未知"]),
    品阶: SpiritualRootRankEnum.prefault("未检测"),
  })
  .prefault({ 名称: "未检测", 五行: ["未知"], 品阶: "未检测" });

// ===== 体质 Schema =====
const PhysiqueSchema = z
  .object({
    名称: z.string().prefault("凡体"),
    效果: StringRecordSchema,
    悟性: z.coerce
      .number()
      .transform((n) => _.clamp(n, 0, Infinity))
      .prefault(0),
    根骨: z.coerce
      .number()
      .transform((n) => _.clamp(n, 0, Infinity))
      .prefault(0),
    气感: z.coerce
      .number()
      .transform((n) => _.clamp(n, 0, Infinity))
      .prefault(0),
    // 元阴/元阳: 性征三态(true 处子 / false 已破 / null 不存在)。null≡该性征不适用,
    //   据 (元阴,元阳) 值组合判定性别(单边成立=女/男, 其余=其他)。缺失时 prefault 补 null。
    元阴: z.preprocess(normalizeBoolean, z.boolean().nullable().prefault(null)),
    元阳: z.preprocess(normalizeBoolean, z.boolean().nullable().prefault(null)),
  })
  .prefault({ 名称: "凡体", 悟性: 0, 根骨: 0, 气感: 0, 元阴: null, 元阳: null });

// ===== 修炼进度 Schema =====
const CultivationProgressFieldsSchema = z
  .object({
    境界: z.string().prefault("凡人"),
    // 本地隐藏字段：主角与 NPC 均由 MVU 核验脚本在境界变动时写入，单位为修仙历年份。
    上次突破时间点: z.coerce.number().int().nullable().prefault(null),
    当前进度: z.coerce
      .number()
      .transform((n) => _.clamp(n, 0, Infinity))
      .prefault(0),
    进度上限: z.coerce
      .number()
      .transform((n) => _.clamp(n, 1, Infinity))
      .prefault(100),
    天谴: z.coerce
      .number()
      .transform((n) => _.clamp(n, 0, Infinity))
      .prefault(0),
    丹毒: z.coerce
      .number()
      .transform((n) => _.clamp(n, 0, Infinity))
      .prefault(0),
  });

const CultivationProgressSchema = CultivationProgressFieldsSchema.prefault({
  境界: "凡人", 上次突破时间点: null, 当前进度: 0, 进度上限: 100, 天谴: 0, 丹毒: 0,
});

// ===== 技艺 Schema =====
const SkillSchema = z
  .object({
    生产类: z
      .object({
        炼器: z.coerce
          .number()
          .transform((n) => _.clamp(n, 0, Infinity))
          .prefault(0),
        驯兽: z.coerce
          .number()
          .transform((n) => _.clamp(n, 0, Infinity))
          .prefault(0),
        培育: z.coerce
          .number()
          .transform((n) => _.clamp(n, 0, Infinity))
          .prefault(0),
        医术: z.coerce
          .number()
          .transform((n) => _.clamp(n, 0, Infinity))
          .prefault(0),
        炼丹: z.coerce
          .number()
          .transform((n) => _.clamp(n, 0, Infinity))
          .prefault(0),
        制符: z.coerce
          .number()
          .transform((n) => _.clamp(n, 0, Infinity))
          .prefault(0),
      })
      .prefault({}),
    战斗类: z
      .object({
        御物: z.coerce
          .number()
          .transform((n) => _.clamp(n, 0, Infinity))
          .prefault(0),
        咒法: z.coerce
          .number()
          .transform((n) => _.clamp(n, 0, Infinity))
          .prefault(0),
        幻术: z.coerce
          .number()
          .transform((n) => _.clamp(n, 0, Infinity))
          .prefault(0),
        阵法: z.coerce
          .number()
          .transform((n) => _.clamp(n, 0, Infinity))
          .prefault(0),
        神识: z.coerce
          .number()
          .transform((n) => _.clamp(n, 0, Infinity))
          .prefault(0),
        炼体: z.coerce
          .number()
          .transform((n) => _.clamp(n, 0, Infinity))
          .prefault(0),
      })
      .prefault({}),
  })
  .prefault({});

// ===== 资源池 Schema (气血/灵气/遁速) =====
const ResourcePoolSchema = z
  .object({
    气血: z
      .object({
        现值: z.coerce
          .number()
          .transform((n) => _.clamp(n, 0, Infinity))
          .prefault(100),
        上限: z.coerce
          .number()
          .transform((n) => _.clamp(n, 1, Infinity))
          .prefault(100),
      })
      .prefault({ 现值: 100, 上限: 100 }),
    灵气: z
      .object({
        现值: z.coerce
          .number()
          .transform((n) => _.clamp(n, 0, Infinity))
          .prefault(100),
        上限: z.coerce
          .number()
          .transform((n) => _.clamp(n, 1, Infinity))
          .prefault(100),
      })
      .prefault({ 现值: 100, 上限: 100 }),
    遁速: z.coerce
      .number()
      .transform((n) => _.clamp(n, 0, Infinity))
      .describe("单位：m/s")
      .prefault(10),
  })
  .prefault({
    气血: { 现值: 100, 上限: 100 },
    灵气: { 现值: 100, 上限: 100 },
    遁速: 10,
  });

// ===== 状态效果 Schema =====
const StatusEffectSchema = z.object({
  类型: z.enum(["增益", "减益", "特殊"]).prefault("特殊"),
  效果: StringRecordSchema,
  层数: z.coerce
    .number()
    .transform((n) => _.clamp(n, 0, Infinity))
    .prefault(1),
  剩余时间: z.string().prefault("永久"),
  来源: z.string().prefault(""),
});

// ===== 功法 Schema =====
const CultivationArtSchema = z.object({
  使用中: z.preprocess(normalizeBoolean, z.boolean().prefault(false)),
  品质: QualityEnum.prefault("凡"),
  境界: z.string().prefault("练气期"),
  五行: FiveElementsEnum.optional(),
  类型: z
    .enum(["心法", "攻击", "幻术", "神识", "咒法", "身法", "护体", "阵法"])
    .prefault("心法"),
  消耗: z.string().optional(),
  标签: StringArraySchema,
  效果: StringRecordSchema,
  描述: z.string().prefault(""),
});

// ===== 物品 Schema =====
const ItemSchema = z.object({
  品质: QualityEnum.prefault("凡"),
  境界: z.string().optional(),
  类型: z.preprocess(value => {
    const type = typeof value === "string" ? value.trim() : value;
    return ["阵盘", "阵旗", "陣盤", "陣旗", "陣物"].includes(type) ? "阵物" : type;
  }, z.enum(["秘籍", "配方", "符箓", "阵物", "丹药", "素材", "工具"]).prefault("素材")),
  消耗: z.string().optional(),
  五行: FiveElementsEnum.optional(),
  标签: StringArraySchema,
  数量: z.coerce
    .number()
    .transform((n) => _.clamp(n, 0, Infinity))
    .prefault(0),
  效果: StringRecordSchema,
  描述: z.string().prefault(""),
});

// ===== 装备 Schema (法宝/护甲/饰品 合并) =====
const EquipmentSchema = z.object({
  品质: QualityEnum.prefault("凡"),
  境界: z.string().optional(),
  类型: z.enum(["法宝", "护甲", "饰品"]).prefault("法宝"),
  消耗: z.string().optional(),
  五行: FiveElementsEnum.optional(),
  标签: StringArraySchema, // 法宝→[攻击力:N]、护甲→[防御力:N]
  效果: StringRecordSchema,
  描述: z.string().prefault(""),
  位置: z.string().prefault("储物袋"),
});

// ===== 傀儡/灵兽 技能 Schema =====
const CombatSkillSchema = z.object({
  攻击力: z.coerce
    .number()
    .transform((n) => _.clamp(n, 0, Infinity))
    .prefault(0),
  消耗: z.string().optional(),
  效果: StringRecordSchema,
});

// ===== 傀儡/灵兽 Schema =====
const CombatUnitSchema = z.object({
  使用中: z.preprocess(normalizeBoolean, z.boolean().prefault(false)),
  品质: QualityEnum.prefault("凡"),
  境界: z.string().prefault("凡人"),
  五行: FiveElementsEnum.optional(),
  标签: StringArraySchema,
  描述: z.string().prefault(""),
  资源池: ResourcePoolSchema,
  防御力: z.coerce
    .number()
    .transform((n) => _.clamp(n, 0, Infinity))
    .prefault(0),
  技能: z.record(z.string(), CombatSkillSchema).prefault({}),
});

// ===== 储物字段(根级 + NPC 共用,直接 spread 进 z.object) =====
const StorageFields = {
  灵石: z.coerce
    .number()
    .transform((n) => _.clamp(n, 0, Infinity))
    .describe("默认单位为下品灵石")
    .prefault(0),
  物品: z.record(z.string(), ItemSchema).prefault({}),
  装备: z.record(z.string(), EquipmentSchema).prefault({}),
  傀儡: z.record(z.string(), CombatUnitSchema).prefault({}),
  灵兽: z.record(z.string(), CombatUnitSchema).prefault({}),
};

// ===== NPC Schema (类型='人物') =====
const NPCSchema = z.object({
  类型: z.literal("人物").prefault("人物"),
  在场: z.preprocess(normalizeBoolean, z.boolean().prefault(false)),
  种族: z.string().prefault("人族"),
  身份: StringArraySchema,
  修炼进度: CultivationProgressSchema,
  寿元: LifespanSchema,
  灵根: SpiritualRootSchema,
  体质: PhysiqueSchema, // 元阴/元阳 已并入 体质
  技艺: SkillSchema,
  资源池: ResourcePoolSchema,
  状态效果: z.record(z.string(), StatusEffectSchema).prefault({}),
  功法: z.record(z.string(), CultivationArtSchema).prefault({}),
  ...StorageFields, // 灵石 / 物品 / 装备 / 傀儡 / 灵兽 直接挂在 NPC 根级,与 user 一致
  性格: z.string().prefault(""),
  外貌: z.string().prefault(""),
  着装: z.string().prefault(""),
  道侣: z.preprocess(normalizeBoolean, z.boolean().prefault(false)),
  好感度: z.coerce
    .number()
    .transform((n) => _.clamp(n, -100, 100))
    .prefault(0),
  关系: z.string().prefault(""), // NPC 与 <user> 的当前双方关系，一句话描述
  // 细节可见(前端偏好, 默认true; false时变量输出EJS隐去该NPC的物品/功法/装备/傀儡/灵兽)
  细节可见: z.preprocess(normalizeBoolean, z.boolean().prefault(true)),
  // 性器(外部脚本按五行随机填充, AI只读不更新; key=口腔/屄穴/肛门/乳房, value=描述)
  性器: z.record(z.string(), z.string()).prefault({}),
});

// ===== 无主战斗单位 (关系列表条目, 类型='傀儡'|'灵兽') =====
// 用于 关系列表 中表达 "野生妖兽 / 遗弃傀儡 / 临时随从" 等无主形态
const WildPuppetSchema = z.object({
  类型: z.literal("傀儡"),
  在场: z.preprocess(normalizeBoolean, z.boolean().prefault(true)),
  品质: QualityEnum.prefault("凡"),
  境界: z.string().prefault("凡人"),
  五行: FiveElementsEnum.optional(),
  标签: StringArraySchema,
  描述: z.string().prefault(""),
  资源池: ResourcePoolSchema,
  防御力: z.coerce
    .number()
    .transform((n) => _.clamp(n, 0, Infinity))
    .prefault(0),
  技能: z.record(z.string(), CombatSkillSchema).prefault({}),
  状态效果: z.record(z.string(), StatusEffectSchema).prefault({}),
  好感度: z.coerce
    .number()
    .transform((n) => _.clamp(n, -100, 100))
    .prefault(-50), // 无主战斗单位默认敌对
});

const WildBeastSchema = WildPuppetSchema.extend({
  类型: z.literal("灵兽"),
});

// ===== 关系列表 条目 = 人物 | 傀儡 | 灵兽 =====
// preprocess 仅做最低限度的"类型字段补全"以兼容老存档;
// AI 新写入数据的全套清洗放在文末的 JSONPatch 预处理器里完成
const RelationEntrySchema = z.preprocess(
  (val) => {
    if (!val || typeof val !== "object" || Array.isArray(val)) return val;
    let normalized = val;
    if (!normalized.类型) normalized = { ...normalized, 类型: "人物" };
    if (normalized.类型 === "人物" && !("关系" in normalized) && typeof normalized.关系类型 === "string") {
      normalized = { ...normalized, 关系: normalized.关系类型 };
    }
    return normalized;
  },
  z.discriminatedUnion("类型", [NPCSchema, WildPuppetSchema, WildBeastSchema]),
);

// ===== 地点 Schema =====
const LocationSchema = z
  .object({
    世界: z.enum(["凡界", "灵界", "仙界", "冥界", "地球"]).prefault("凡界"),
    地域: z.string().prefault("中原"),
    具体地点: z.string().prefault("荒野"),
  })
  .prefault({ 世界: "凡界", 地域: "中原", 具体地点: "荒野" });

// ===== 时间 Schema =====
const TIME_PERIODS = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];
const TIME_PERIOD_ALIASES = {
  夜半: "子",
  子夜: "子",
  午夜: "子",
  鸡鸣: "丑",
  平旦: "寅",
  日出: "卯",
  食时: "辰",
  隅中: "巳",
  日中: "午",
  日昳: "未",
  晡时: "申",
  日入: "酉",
  黄昏: "戌",
  人定: "亥",
};

function normalizeTimePeriod(input) {
  const text = String(input ?? "").normalize('NFKC').replace(/\s/g, '');
  const period = TIME_PERIODS.find((item) =>
    text === item || ["时", "初", "正", "刻", "中", "末", "半"].some((suffix) => text.includes(`${item}${suffix}`)),
  );
  if (period) return `${period}时`;
  const clock = text.match(/^(凌晨|清晨|早上|上午|中午|下午|傍晚|晚上|晚间|夜间)?(\d{1,2}|[零〇一二两三四五六七八九十]+)(?:点|时|:)(?:(\d{1,2})分?|半|整)?$/);
  if (clock) {
    let hour = parseCalendarNumber(clock[2]);
    if (clock[3] && Number(clock[3]) > 59) return undefined;
    if (hour < 0 || hour > 23) return undefined;
    if (/下午|傍晚|晚上|晚间|夜间/.test(clock[1] ?? '') && hour < 12) hour += 12;
    if (/晚上|晚间|夜间/.test(clock[1] ?? '') && hour === 12) hour = 0;
    if (/凌晨|上午|早上/.test(clock[1] ?? '') && hour === 12) hour = 0;
    if (clock[1] === '中午' && hour < 11) hour += 12;
    return `${TIME_PERIODS[Math.floor((hour + 1) / 2) % 12]}时`;
  }
  const alias = Object.entries(TIME_PERIOD_ALIASES).find(([name]) => text.includes(name));
  if (alias) return `${alias[1]}时`;
  const vague = { 凌晨:'丑', 清晨:'卯', 早:'卯', 早上:'卯', 上午:'巳', 中午:'午', 白天:'午', 日间:'午', 下午:'申', 傍晚:'酉', 晚:'戌', 晚间:'戌', 晚上:'戌', 夜间:'戌', 深夜:'亥' };
  return vague[text] ? `${vague[text]}时` : undefined;
}

// 接受中文数字及月份别名；无法理解时返回 NaN，由命令钩子保留原值。
function parseCalendarNumber(input) {
  if (typeof input === 'number') return Number.isFinite(input) ? Math.trunc(input) : NaN;
  let text = String(input ?? '').normalize('NFKC').trim().replace(/[年月日号]$/, '').replace(/^初/, '');
  text = ({ 正:'一', 冬:'十一', 腊:'十二', 臘:'十二' })[text] ?? text;
  if (/^\d+$/.test(text)) return Number(text);
  const digits = '零一二三四五六七八九';
  text = text.replace(/〇/g,'零').replace(/两/g,'二').replace(/廿/g,'二十').replace(/卅/g,'三十');
  if (!/^[零一二三四五六七八九十百千万]+$/.test(text)) return NaN;
  if (!/[十百千万]/.test(text)) return Number([...text].map(c=>digits.indexOf(c)).join(''));
  let total=0, section=0, n=0;
  for (const c of text) {
    const digit=digits.indexOf(c);
    if (digit>=0) n=digit;
    else if(c==='万') { total+=(section+n)*10000; section=0; n=0; }
    else { section+=(n||1)*({十:10,百:100,千:1000})[c]; n=0; }
  }
  return total+section+n;
}

const TimeSchema = z
  .object({
    年: z.preprocess(value => cultivationYear(value), z.number().min(1).catch(1)).prefault(1),
    月: z.preprocess(parseCalendarNumber, z.number().transform(n=>_.clamp(n,1,12)).catch(1)).prefault(1),
    日: z.preprocess(parseCalendarNumber, z.number().transform(n=>_.clamp(n,1,30)).catch(1)).prefault(1),
    // “子时中 / 子时三刻 / 子初 / 子正”等可理解写法统一收敛到所属时辰。
    时辰: z.preprocess(normalizeTimePeriod, z.enum(TIME_PERIODS.map((item) => `${item}时`)).catch('午时')).prefault("午时"),
  })
  .prefault({ 年: 1, 月: 1, 日: 1, 时辰: "午时" });

// ===== 固定资产 Schema (仅主角根级持有) =====
// 分配人物仅保存实际在该资产工作的 NPC 姓名数组；人物详细资料仍统一维护在关系列表，避免双处存储发生冲突。
// 所在地复用 LocationSchema；上次收取日期复用 TimeSchema，初始为建造时间。
function normalizeLooseString(input, fallback) {
  if (input === undefined || input === null) return fallback;
  return typeof input === "string" ? input : String(input);
}

function normalizeNonNegativeInteger(input) {
  if (typeof input === "number" && Number.isFinite(input)) return Math.max(0, Math.trunc(input));
  const matched = String(input ?? "").match(/-?\d+(?:\.\d+)?/);
  return Math.max(0, Math.trunc(matched ? Number(matched[0]) : 0));
}

function normalizeAssetType(input) {
  const text = String(input ?? "").trim().toLowerCase();
  if (/宗门|宗派|门派|宗族|sect/.test(text)) return "宗门";
  if (/店铺|商铺|铺面|坊市|商行|商会|store|shop/.test(text)) return "店铺";
  return "洞府";
}

function normalizeAssetLocation(input) {
  if (typeof input === "string") {
    const parts = input.split(/\s*(?:[·•>＞/／|]|\s+-\s+)\s*/).filter(Boolean);
    const hasWorld = !!parts[0] && /^(?:[凡灵仙冥]界|地球)$/.test(parts[0]);
    return {
      世界: hasWorld ? parts[0] : "凡界",
      地域: hasWorld ? parts[1] || "中原" : parts.length >= 2 ? parts[0] : "中原",
      具体地点: hasWorld
        ? parts.length >= 3 ? parts.slice(2).join("·") : "荒野"
        : parts.length >= 2 ? parts.slice(1).join("·") : parts[0] || "荒野",
    };
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  return {
    世界: input.世界 ?? input.界域 ?? input.位面 ?? "凡界",
    地域: input.地域 ?? input.区域 ?? input.州域 ?? "中原",
    具体地点: input.具体地点 ?? input.地点 ?? input.地址 ?? input.位置 ?? "荒野",
  };
}

function normalizeAssetWorld(input) {
  const text = String(input ?? "");
  return /地球/.test(text) ? "地球" : /冥/.test(text) ? "冥界" : /仙/.test(text) ? "仙界" : /灵/.test(text) ? "灵界" : "凡界";
}

function normalizeAssetTime(input) {
  if (input === undefined || input === null || ["", "无", "暂无", "从未", "未收取", "null"].includes(String(input).trim())) {
    return null;
  }
  if (typeof input === "string") {
    const numbers = (input.match(/\d+/g) || []).map(Number);
    if (numbers.length === 0) return null;
    return { 年: numbers[0], 月: numbers[1] ?? 1, 日: numbers[2] ?? 1, 时辰: normalizeTimePeriod(input) };
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  return {
    年: normalizeNonNegativeInteger(input.年 ?? input.year ?? 1) || 1,
    月: _.clamp(normalizeNonNegativeInteger(input.月 ?? input.month ?? 1) || 1, 1, 12),
    日: _.clamp(normalizeNonNegativeInteger(input.日 ?? input.day ?? 1) || 1, 1, 30),
    时辰: normalizeTimePeriod(input.时辰 ?? input.时间 ?? "午时"),
  };
}

function normalizeNamedRecord(input, fallbackName) {
  if (input === undefined || input === null || input === "") return {};
  if (!Array.isArray(input)) return typeof input === "object" ? input : {};
  return Object.fromEntries(input.map((entry, index) => {
    const value = entry && typeof entry === "object" ? { ...entry } : { 效果: entry };
    const name = String(value.名称 ?? value.设施名 ?? value.资产名 ?? `${fallbackName}${index + 1}`).trim();
    delete value.名称;
    delete value.设施名;
    delete value.资产名;
    return [name || `${fallbackName}${index + 1}`, value];
  }));
}

// 资产文本保留结构化误输入的内容，不执行其中的公式。
function normalizeAssetText(input, fallback = '无') {
  if (input == null || input === '') return fallback;
  if (typeof input === 'string') {
    const text = input.trim();
    if (/^[{[]/.test(text)) {
      try { return normalizeAssetText(JSON.parse(text), fallback); } catch { /* 普通文本按原文保留。 */ }
    }
    return text || fallback;
  }
  if (Array.isArray(input)) return input.map(value => normalizeAssetText(value, '')).filter(Boolean).join('；') || fallback;
  if (typeof input === 'object') return Object.entries(input)
    .map(([key, value]) => key + '：' + normalizeAssetText(value, '')).join('；') || fallback;
  return String(input);
}
function normalizeAssetEffects(input) {
  if (input == null || input === '') return {};
  if (typeof input === 'string') {
    try { return normalizeAssetEffects(JSON.parse(input)); } catch { /* 普通效果文本按原文保留。 */ }
    return { 说明: input };
  }
  if (Array.isArray(input)) return Object.fromEntries(input.map((value, index) => [
    '效果' + (index + 1), normalizeAssetText(value, ''),
  ]));
  if (typeof input !== 'object') return { 说明: String(input) };
  return Object.fromEntries(Object.entries(input).map(([key, value]) => [key, normalizeAssetText(value, '')]));
}

// 旧设施曾将境界、品质写在“概况”中；只补元数据，保留原效果与产出。
const normalizeFacilityMetadata = (value) => {
  const effects = value.效果 ?? value.效用 ?? value.功能;
  const summary =
    typeof effects === 'string'
      ? effects
      : effects && typeof effects === 'object' && !Array.isArray(effects)
        ? String(effects.概况 ?? '')
        : '';
  const realm =
    normalizeAssetText(value.境界 ?? value.设施境界, '').trim() ||
    summary.match(/境界\s*[:：=]\s*([^\s，,；;|/／]+)/)?.[1] ||
    summary.match(/(?:凡人|炼气|练气|筑基|金丹|结丹|元婴|化神|返虚|合体|大乘|渡劫)(?:初期|前期|中期|后期|圆满|巅峰|期)?/)?.[0] ||
    '未定';
  const quality =
    String(value.品质 ?? value.品阶 ?? '').trim().match(/^([凡黄玄地天])(?:品|阶|级)?$/)?.[1] ||
    summary.match(/品质\s*[:：=]\s*([凡黄玄地天])(?:品|阶)?/)?.[1] ||
    summary.match(/([凡黄玄地天])(?:品|阶)/)?.[1] ||
    '凡';
  return { 境界: realm, 品质: quality };
};

function normalizeAssetFacility(input) {
  if (typeof input === "string") return { ...normalizeFacilityMetadata({ 效果: input }), 效果: input };
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  return {
    ...normalizeFacilityMetadata(input),
    效果: input.效果 ?? input.效用 ?? input.功能,
    每月产出: input.每月产出 ?? input.月产出 ?? input.产出,
    上次收取日期: input.上次收取日期 ?? input.上次收取 ?? input.收取日期,
  };
}

function normalizeFixedAsset(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  return {
    类型: input.类型 ?? input.分类 ?? input.资产类型,
    名气: input.名气 ?? input.声望,
    人员规模: input.人员规模 ?? input.人数 ?? input.规模,
    所在地: input.所在地 ?? input.地址 ?? input.位置,
    现状: input.现状 ?? input.状态 ?? input.当前状态,
    设施: normalizeNamedRecord(input.设施 ?? input.建筑 ?? input.功能区, "新设施"),
    // “所属人物”为旧版正式字段：只在读入时兼容，解析后统一迁移为“分配人物”。
    分配人物: input.分配人物 ?? input.所属人物 ?? input.工作人员 ?? input.工作者 ?? input.人员 ?? input.归属人物 ?? input.成员,
  };
}

const AssetLocationSchema = z.preprocess(
  normalizeAssetLocation,
  z.object({
    世界: z.preprocess(normalizeAssetWorld, z.enum(["凡界", "灵界", "仙界", "冥界", "地球"])),
    地域: z.preprocess((input) => normalizeLooseString(input, "中原"), z.string()),
    具体地点: z.preprocess((input) => normalizeLooseString(input, "荒野"), z.string()),
  }),
).prefault({ 世界: "凡界", 地域: "中原", 具体地点: "荒野" });

const AssetTimeSchema = z.preprocess(normalizeAssetTime, TimeSchema.nullable()).prefault(null);

const AssetFacilitySchema = z.preprocess(
  normalizeAssetFacility,
  z.object({
    境界: z.preprocess((input) => normalizeLooseString(input, "未定"), z.string()).prefault("未定"),
    品质: QualityEnum.prefault("凡"),
    效果: z.preprocess(normalizeAssetEffects, z.record(z.string(), z.string())).prefault({}),
    每月产出: z.preprocess(value => normalizeAssetText(value), z.string()).prefault("无"),
    上次收取日期: z.preprocess(value => normalizeAssetTime(value) ?? {}, TimeSchema).prefault({}),
  }),
);
const FixedAssetSchema = z.preprocess(
  normalizeFixedAsset,
  z.object({
    类型: z.preprocess(normalizeAssetType, z.enum(["宗门", "店铺", "洞府"])).prefault("洞府"),
    名气: z.preprocess(normalizeNonNegativeInteger, z.number().int().min(0)).prefault(0),
    人员规模: z.preprocess(normalizeNonNegativeInteger, z.number().int().min(0)).prefault(0),
    所在地: AssetLocationSchema,
    现状: z.preprocess((input) => normalizeLooseString(input, "正常"), z.string()).prefault("正常"),
    设施: z.preprocess((input) => normalizeNamedRecord(input, "新设施"), z.record(z.string(), AssetFacilitySchema)).prefault({}),
    分配人物: StringArraySchema,
  }),
);
const FixedAssetsSchema = z.preprocess(
  (input) => normalizeNamedRecord(input, "新资产"),
  z.record(z.string(), FixedAssetSchema),
).prefault({});

// ===== 任务 Schema =====
// 历练按名称保存委托和剧情。
const TaskSchema = z.object({
  状态: z.enum(['进行中', '待结算', '待平息', '待抉择']).prefault('进行中'),
  委托方: z.preprocess((input) => normalizeLooseString(input, "未知"), z.string()).prefault("未知"),
  难度: z.preprocess((input) => normalizeLooseString(input, "未定"), z.string()).prefault("未定"),
  目标: z.preprocess((input) => normalizeLooseString(input, ""), z.string()).prefault(""),
  进展: z.preprocess((input) => normalizeLooseString(input, ""), z.string()).prefault(""),
  奖励: z.preprocess((input) => normalizeLooseString(input, "无"), z.string()).prefault("无"),
  交付: z.preprocess((input) => normalizeLooseString(input, "无"), z.string()).prefault("无"),
  截止时间: AssetTimeSchema,
  类别: z.enum(['委托', '剧情']).prefault('委托'),
  紧迫: z.preprocess(input => normalizeLooseString(input, ''), z.string()).optional(),
  牵涉: z.preprocess(input => normalizeLooseString(input, ''), z.string()).optional(),
  焦点: z.preprocess(input => normalizeLooseString(input, ''), z.string()).optional(),
  阶段: z.preprocess(input => normalizeLooseString(input, ''), z.string()).optional(),
  分支: z.preprocess(input => normalizeLooseString(input, ''), z.string()).optional(),
  推进线索: z.preprocess(input => normalizeLooseString(input, ''), z.string()).optional(),
  当前节点: z.preprocess(input => normalizeLooseString(input, ''), z.string()).optional(),
  幕次: z.preprocess(input => normalizeLooseString(input, ''), z.string()).optional(),
  局势: z.preprocess(input => normalizeLooseString(input, ''), z.string()).optional(),
  契机: z.preprocess(input => normalizeLooseString(input, ''), z.string()).optional(),
  本幕进行中: z.boolean().optional(),
  触发时间: AssetTimeSchema.optional(),
});
const TasksSchema = z.record(z.string(), TaskSchema).prefault({});

// ===== 剧情事件 Schema =====
// 事件字段早已存在于初始变量与更新规则中；此前漏注册到主 Schema，导致合法事件命令
// 会被路径白名单或 Zod 校验误判为未知字段。
const EventSchema = z
  .object({
    开启: z.preprocess(normalizeBoolean, z.boolean().prefault(false)),
    标题: z.string().prefault(""),
    阶段: z.string().prefault(""),
    聚焦模式: z.enum(['自动', '手动', '暂停']).catch('自动').prefault('自动'),
      聚焦任务: z.string().nullable().prefault(null),
    已完成任务: StringArraySchema,
    已完成事件: StringArraySchema,
    已发现剧情: StringArraySchema,
    进度: z.record(z.string(), z.unknown()).optional(),
  })
  .prefault({ 开启: false, 标题: "", 阶段: "", 已完成事件: [], 已发现剧情: [] });

// ===== 传闻 Schema =====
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
const RumorEntrySchema = z.object({
  类别: z.preprocess(v=>normalizeLooseString(v, '待分类'), z.string()).prefault('待分类'),
  内容: z.preprocess(v=>normalizeLooseString(v, '暂无详情'), z.string()).prefault('暂无详情'),
  难度: z.preprocess(v=>Array.isArray(v) ? v.map(x=>normalizeLooseString(x,'待查')).join('—') : normalizeLooseString(v,'待查'), z.string()).prefault('待查'),
});

// ===== 主 Schema (扁平化:基本信息/修炼功法/储物空间 三大类拆掉) =====
export const Schema = z.preprocess(input => normalizeCalendarState(normalizeTasks(input)), z.looseObject({
  // —— 原 基本信息.* ——
  姓名: z.string().prefault("User"),
  寿元: LifespanSchema,
  种族: z.string().prefault("人族"),
  身份: StringArraySchema, // 散修 / 宗门+地位,可多个(与 NPC 身份 一致)
  灵根: SpiritualRootSchema,
  体质: PhysiqueSchema,
  // 性器(外部脚本按五行随机填充, AI只读不更新; key=口腔/屄穴/肛门/乳房, value=描述)
  性器: z.record(z.string(), z.string()).prefault({}),
  修炼进度: CultivationProgressSchema,
  技艺: SkillSchema,
  资源池: ResourcePoolSchema,
  固定资产: FixedAssetsSchema,
  历练: TasksSchema,
  地点: LocationSchema,
  时间: TimeSchema,
  状态效果: z.record(z.string(), StatusEffectSchema).prefault({}),
  事件: EventSchema,

  // —— 原 修炼功法.功法 ——
  功法: z.record(z.string(), CultivationArtSchema).prefault({}),

  // —— 原 储物空间.* ——
  ...StorageFields,

  // —— 不变 ——
  关系列表: z.record(z.string(), RelationEntrySchema).prefault({}),

  // 旧数组无损迁移；时间点由 MVU 核验补空，世界推进完成后由 AI 更新。
  传闻: z.preprocess(
    value => Array.isArray(value) ? { 条目: value } : value == null ? {} : value,
    z.object({
      上次世界推进时间点: z.preprocess(value => _.isEmpty(value) ? null : value, TimeSchema.nullable()).prefault(null),
      条目: z.preprocess(migrateRumorEntries, z.record(z.string(), RumorEntrySchema)).prefault({}),
    }).prefault({}),
  ),
}));

// ============================================================
// JSONPatch 预处理器
//   在 mvu_zod 的 mag_command_parsed_for_zod 处理器之前执行,
//   对 AI 输出的 JSONPatch 中的 value 进行清洗,以提升对脏数据的容错:
//     1. 丢弃 schema 之外的多余字段(如 NPC.背景故事 / 体质.描述)
//     2. 好感度 中文映射(高:10/中:5/低:0/仇视:-10/友善:5, 其他:0)
//     3. 缺 类型 字段的 关系列表 条目默认补 '人物'
//     4. 按命令路径补齐旧存档中缺失的合法父容器
//     5. 丢弃目标本就不存在的 remove，避免一条坏命令拖累同批正确更新
//   依赖 eventOn 的"先注册先执行"特性: 本模块在 registerMvuSchema 之前注册.
// ============================================================

// 各 schema 允许字段白名单 — 与 Zod 定义保持同步
const NPC_FIELDS = new Set([
  "类型", "在场", "种族", "身份",
  "修炼进度", "寿元", "灵根", "体质",
  "技艺", "资源池", "状态效果", "功法",
  "灵石", "物品", "装备", "傀儡", "灵兽",
  "性格", "外貌", "着装", "道侣", "好感度", "关系",
  "细节可见", "性器",
]);
const PHYSIQUE_FIELDS = new Set(["名称", "效果", "悟性", "根骨", "气感", "元阴", "元阳"]);
const SPIRITUAL_ROOT_FIELDS = new Set(["名称", "五行", "品阶"]);
const LIFESPAN_FIELDS = new Set(["生日", "冥族停龄", "年龄", "寿命", "外观年龄"]);
const CULTIVATION_PROGRESS_FIELDS = new Set(["境界", "上次突破时间点", "当前进度", "进度上限", "天谴", "丹毒"]);
const STATUS_EFFECT_FIELDS = new Set(["类型", "效果", "层数", "剩余时间", "来源"]);
const CULTIVATION_ART_FIELDS = new Set([
  "使用中", "品质", "境界", "五行", "类型", "消耗", "标签", "效果", "描述",
]);
const ITEM_FIELDS = new Set([
  "品质", "境界", "类型", "消耗", "五行", "标签", "数量", "效果", "描述",
]);
const EQUIPMENT_FIELDS = new Set([
  "品质", "境界", "类型", "消耗", "五行", "标签", "效果", "描述", "位置",
]);
const FIXED_ASSET_FIELDS = new Set(["类型", "名气", "人员规模", "所在地", "现状", "设施", "分配人物"]);
const ASSET_FACILITY_FIELDS = new Set(["境界", "品质", "效果", "每月产出", "上次收取日期"]);
const COMBAT_UNIT_FIELDS = new Set([
  "使用中", "品质", "境界", "五行", "标签", "描述", "资源池", "防御力", "技能",
]);
const COMBAT_SKILL_FIELDS = new Set(["攻击力", "消耗", "效果"]);
const WILD_RELATION_FIELDS = new Set([
  "类型", "在场", "品质", "境界", "五行", "标签", "描述",
  "资源池", "防御力", "技能", "状态效果", "好感度",
]);

// 好感度 中文 → 数字 映射
const FAVOR_TEXT_MAP = { 高: 10, 中: 5, 低: 0, 仇视: -10, 友善: 5 };

function pickFields(obj, allowed) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return obj;
  const out = {};
  for (const k of Object.keys(obj)) {
    if (allowed.has(k)) out[k] = obj[k];
  }
  return out;
}

function coerceFavor(v) {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    if (v in FAVOR_TEXT_MAP) return FAVOR_TEXT_MAP[v];
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function sanitizeChildRecord(map, fieldset) {
  if (!map || typeof map !== "object" || Array.isArray(map)) return map;
  for (const key of Object.keys(map)) {
    if (map[key] && typeof map[key] === "object") {
      map[key] = pickFields(map[key], fieldset);
    }
  }
  return map;
}

function sanitizeFixedAsset(asset) {
  if (!asset || typeof asset !== "object" || Array.isArray(asset)) return asset;
  const cleaned = pickFields(normalizeFixedAsset(asset), FIXED_ASSET_FIELDS);
  if (cleaned.设施 && typeof cleaned.设施 === "object") {
    for (const key of Object.keys(cleaned.设施)) {
      cleaned.设施[key] = pickFields(normalizeAssetFacility(cleaned.设施[key]), ASSET_FACILITY_FIELDS);
    }
  }
  if ("分配人物" in cleaned) cleaned.分配人物 = normalizeStringArray(cleaned.分配人物);
  return cleaned;
}

// 清洗 "关系列表/人物" 条目(原地修改并返回);
// 与 RelationEntrySchema 的 preprocess 共享同一份字段规则,作为入站清洗主入口
function sanitizeNpcEntry(input) {
  if (!input || typeof input !== "object") return input;
  // 1. 缺类型 → 默认 人物
  if (!input.类型) input.类型 = "人物";
  if (input.类型 !== "人物") return sanitizeWildEntry(input);

  // 兼容旧脚本曾使用的“关系类型”；标准字段统一为“关系”。
  if (!("关系" in input) && "关系类型" in input) input.关系 = input.关系类型;

  // 2. 顶层字段白名单过滤
  let npc = pickFields(input, NPC_FIELDS);

  // 3. 子对象内部清洗(逐字段处理)
  if (npc.体质) npc.体质 = pickFields(npc.体质, PHYSIQUE_FIELDS);
  if (npc.灵根) npc.灵根 = pickFields(npc.灵根, SPIRITUAL_ROOT_FIELDS);
  if (npc.寿元) npc.寿元 = pickFields(npc.寿元, LIFESPAN_FIELDS);
  if (npc.修炼进度) npc.修炼进度 = pickFields(npc.修炼进度, CULTIVATION_PROGRESS_FIELDS);

  // 4. record 类字段: 每条记录都清洗
  sanitizeChildRecord(npc.状态效果, STATUS_EFFECT_FIELDS);
  sanitizeChildRecord(npc.功法, CULTIVATION_ART_FIELDS);
  sanitizeChildRecord(npc.物品, ITEM_FIELDS);
  sanitizeChildRecord(npc.装备, EQUIPMENT_FIELDS);
  // 傀儡/灵兽 是 CombatUnitSchema,内部 技能 是 CombatSkillSchema
  for (const slot of ["傀儡", "灵兽"]) {
    if (npc[slot] && typeof npc[slot] === "object") {
      for (const uname of Object.keys(npc[slot])) {
        const u = npc[slot][uname];
        if (u && typeof u === "object") {
          npc[slot][uname] = pickFields(u, COMBAT_UNIT_FIELDS);
          sanitizeChildRecord(npc[slot][uname].技能, COMBAT_SKILL_FIELDS);
        }
      }
    }
  }

  // 5. 好感度 中文/异常值 兜底
  if ("好感度" in npc) npc.好感度 = coerceFavor(npc.好感度);

  // 6. 元阴/元阳(已并入 体质)三态规整: null ≡ "该性征不存在"。
  //    无论 AI 写入何种格式(如只给 体质.元阴:true),都补齐为两字段、各取 true|false|null,
  //    供据 (元阴,元阳) 值组合判定性别: 单边成立=男/女, 其余=其他。
  if (npc.体质 && typeof npc.体质 === "object") {
    npc.体质.元阴 = npc.体质.元阴 === true || npc.体质.元阴 === false ? npc.体质.元阴 : null;
    npc.体质.元阳 = npc.体质.元阳 === true || npc.体质.元阳 === false ? npc.体质.元阳 : null;
  }

  return npc;
}

// 清洗 "关系列表/傀儡|灵兽"(无主战斗单位)
function sanitizeWildEntry(input) {
  if (!input || typeof input !== "object") return input;
  const wild = pickFields(input, WILD_RELATION_FIELDS);
  sanitizeChildRecord(wild.技能, COMBAT_SKILL_FIELDS);
  sanitizeChildRecord(wild.状态效果, STATUS_EFFECT_FIELDS);
  if ("好感度" in wild) wild.好感度 = coerceFavor(wild.好感度);
  return wild;
}

// 看起来像不像 关系列表 条目(类型='人物' 或 缺 类型 但有 NPC 特征字段)
function looksLikeRelationEntry(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return false;
  if (obj.类型 === "人物" || obj.类型 === "傀儡" || obj.类型 === "灵兽") return true;
  if (!obj.类型) {
    return "种族" in obj || "身份" in obj || "修炼进度" in obj || "寿元" in obj;
  }
  return false;
}

// 递归扫描 value, 凡是 关系列表 条目形状的对象都清洗一遍
function deepSanitize(value) {
  if (looksLikeRelationEntry(value)) return sanitizeNpcEntry(value);
  if (Array.isArray(value)) return value.map(deepSanitize);
  if (value && typeof value === "object") {
    for (const k of Object.keys(value)) value[k] = deepSanitize(value[k]);
    return value;
  }
  return value;
}

// 把 标签 字符串中误写的最外层 [..] 剥掉
//   ["[炼制难度: 18]"]  →  ["炼制难度:18"]
//   ["攻击力:2500"]     →  不变
// 同时去掉冒号两侧多余空白
function normalizeTagString(s) {
  if (typeof s !== "string") return s;
  let t = s.trim();
  // 可能 AI 套了多层 [[...]] , 用 while 全部剥掉
  while (t.length >= 2 && t.startsWith("[") && t.endsWith("]")) {
    t = t.slice(1, -1).trim();
  }
  // 折叠 "label : value" 内冒号两侧空白
  t = t.replace(/^([^:：]+?)\s*[:：]\s*(.+)$/, "$1:$2");
  return t;
}

function normalizeTagsArray(arr) {
  if (!Array.isArray(arr)) return arr;
  return arr.map(normalizeTagString).filter((s) => typeof s === "string" && s);
}

// 递归扫描整棵 value 树, 凡发现 标签 字段是数组就规范化里面的字符串
function normalizeTagsDeep(value) {
  if (Array.isArray(value)) {
    for (const item of value) normalizeTagsDeep(item);
    return;
  }
  if (value && typeof value === "object") {
    if (Array.isArray(value.标签)) value.标签 = normalizeTagsArray(value.标签);
    for (const k of Object.keys(value)) {
      if (k !== "标签") normalizeTagsDeep(value[k]);
    }
  }
}

// 复用 mvu_zod 内部的字符串→值解析逻辑(JSON / Function / YAML 多级回退)
function tryParseValue(t) {
  if (typeof t !== "string") return t;
  const e = t.trim();
  if (e === "true") return true;
  if (e === "false") return false;
  if (e === "null") return null;
  if (e === "undefined") return undefined;
  try { return JSON.parse(e); } catch (_) {}
  if ((e.startsWith("{") && e.endsWith("}")) || (e.startsWith("[") && e.endsWith("]"))) {
    try {
      const r = new Function(`return ${e};`)();
      if (typeof r === "object" && r !== null) return r;
    } catch (_) {}
  }
  try { return YAML.parse(e); } catch (_) {}
  return t;
}

// ===== 路径修正 =====
// 处理两类 AI 路径错误:
//   A. 任意未知前缀: "/X/Y/Z" 中 X 不是合法顶级键, 但 Y 是 → 截断到 Y
//      涵盖 stat_data / status_current_variable(s) / 状态_当前变量 / mvu_data / 任何 AI 杜撰前缀
//   B. 错误嵌套: "/状态效果/时间/年" → "/时间/年"
//      利用 "全 schema 唯一出现位置" 的键作为锚点, 在路径中段发现即截断

// 全部合法顶级键 (与 Schema z.object 内字段名一致); 任一段命中即认为是真正的根入口
const ALL_TOP_LEVEL_KEYS = new Set([
  "姓名", "寿元", "种族", "身份", "灵根", "体质", "修炼进度",
  "性器", "技艺", "资源池", "固定资产", "历练", "地点", "时间", "状态效果", "功法",
  "灵石", "物品", "装备", "傀儡", "灵兽",
  "关系列表", "事件", "传闻",
]);

// 这些键在 schema 中只在顶级出现, NPC 子结构、record 内都不含;
// 出现在路径中段必然是错误嵌套 (例 /状态效果/时间/年).
const TOP_LEVEL_ONLY_KEYS = new Set(["姓名", "固定资产", "历练", "地点", "时间", "事件", "传闻"]);
const TOP_LEVEL_KEY_ALIASES = { 任务: "历练", 资产: "固定资产", 不动产: "固定资产", 产业: "固定资产" };
const FIXED_ASSET_KEY_ALIASES = {
  分类: "类型", 资产类型: "类型",
  声望: "名气",
  人数: "人员规模", 规模: "人员规模",
  地址: "所在地", 位置: "所在地",
  状态: "现状", 当前状态: "现状",
  建筑: "设施", 功能区: "设施",
  所属人物: "分配人物", 工作人员: "分配人物", 工作者: "分配人物",
  人员: "分配人物", 归属人物: "分配人物", 成员: "分配人物",
};
const ASSET_FACILITY_KEY_ALIASES = {
  设施境界: "境界", 品阶: "品质",
  效用: "效果", 功能: "效果",
  月产出: "每月产出", 产出: "每月产出",
  上次收取: "上次收取日期", 收取日期: "上次收取日期",
};
const ASSET_LOCATION_KEY_ALIASES = {
  界域: "世界", 位面: "世界",
  区域: "地域", 州域: "地域",
  地点: "具体地点", 地址: "具体地点", 位置: "具体地点",
};

// 这些字段在合法存档中必为容器。旧存档、初始化被截断或其他脚本误删字段时，
// MVU 会因为父级不存在而拒绝本来可以理解的 insert。这里只恢复 Schema 明确定义的
// 固定容器，不会创建 AI 杜撰的顶级字段。
const TOP_LEVEL_CONTAINER_DEFAULTS = {
  寿元: { 年龄: 0, 寿命: 100, 外观年龄: 18 },
  身份: [],
  灵根: { 名称: "未检测", 五行: ["未知"], 品阶: "未检测" },
  体质: { 名称: "凡体", 悟性: 0, 根骨: 0, 气感: 0, 元阴: null, 元阳: null },
  性器: {},
  修炼进度: { 境界: "凡人", 当前进度: 0, 进度上限: 100, 天谴: 0, 丹毒: 0 },
  技艺: {
    生产类: { 炼器: 0, 驯兽: 0, 培育: 0, 医术: 0, 炼丹: 0, 制符: 0 },
    战斗类: { 御物: 0, 咒法: 0, 幻术: 0, 阵法: 0, 神识: 0, 炼体: 0 },
  },
  资源池: {
    气血: { 现值: 100, 上限: 100 },
    灵气: { 现值: 100, 上限: 100 },
    遁速: 10,
  },
  固定资产: {},
  历练: {},
  地点: { 世界: "凡界", 地域: "中原", 具体地点: "荒野" },
  时间: { 年: 1, 月: 1, 日: 1, 时辰: "午时" },
  状态效果: {},
  事件: { 开启: false, 标题: "", 阶段: "", 已完成事件: [], 已发现剧情: [] },
  功法: {},
  物品: {},
  装备: {},
  傀儡: {},
  灵兽: {},
  关系列表: {},
  传闻: { 上次世界推进时间点: null, 条目: {} },
};

const TOP_LEVEL_SCALAR_DEFAULTS = {
  姓名: "User",
  种族: "人族",
  灵石: 0,
};

function isPlainRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function cloneDefault(value) {
  return _.cloneDeep(value);
}

// 只补缺失键，不覆盖玩家存档里已有的合法值。safeParse 成功时，它给出的 data
// 同时包含 NPC、物品、装备等深层 prefault，能修复比顶层更深的残缺旧存档。
function fillMissingDefaults(target, defaults) {
  if (!isPlainRecord(target) || !isPlainRecord(defaults)) return;
  for (const [key, defaultValue] of Object.entries(defaults)) {
    if (target[key] === undefined || target[key] === null) {
      target[key] = cloneDefault(defaultValue);
    } else if (isPlainRecord(target[key]) && isPlainRecord(defaultValue)) {
      fillMissingDefaults(target[key], defaultValue);
    }
  }
}

function repairMissingSchemaContainers(variables) {
  const statData = variables?.stat_data;
  if (!isPlainRecord(statData)) return;
  const migrated = normalizeCalendarState(normalizeTasks(statData));
  statData.历练 = migrated.历练;
  statData.事件 = migrated.事件;
  delete statData.任务;
  // 在增量命令执行前落地旧资产字段迁移，使新路径可以直接更新旧存档。
  const assets = FixedAssetsSchema.safeParse(normalizeCalendarState(statData).固定资产);
  if (assets.success) statData.固定资产 = assets.data;
  if (Array.isArray(statData.传闻)) {
    statData.传闻 = { 上次世界推进时间点: null, 条目: statData.传闻 };
  }
  if (statData.传闻 && typeof statData.传闻 === "object") {
    statData.传闻.条目 = migrateRumorEntries(statData.传闻.条目);
  }


  for (const [key, defaultValue] of Object.entries(TOP_LEVEL_SCALAR_DEFAULTS)) {
    if (statData[key] === undefined || statData[key] === null || statData[key] === "") {
      statData[key] = defaultValue;
      console.warn(`[JSONPatch preprocessor] 恢复缺失的变量字段: ${key}`);
    }
  }

  // 无论整份存档是否能通过校验，都先保证固定顶级容器存在且类型正确。
  for (const [key, defaultValue] of Object.entries(TOP_LEVEL_CONTAINER_DEFAULTS)) {
    const current = statData[key];
    const expectedArray = Array.isArray(defaultValue);
    const hasRightShape = expectedArray ? Array.isArray(current) : isPlainRecord(current);
    if (current === undefined || current === null || current === "" || current === "无" || current === "暂无") {
      statData[key] = cloneDefault(defaultValue);
      console.warn(`[JSONPatch preprocessor] 恢复缺失或损坏的变量容器: ${key}`);
    } else if (!hasRightShape) {
      // 不擅自覆盖非空的异型旧数据；它可能仍对其他脚本有意义。
      console.warn(`[JSONPatch preprocessor] 变量容器类型异常，已保留原值: ${key}`);
    } else if (!expectedArray) {
      fillMissingDefaults(current, defaultValue);
    }
  }

  // 若其余现有值也都可被 Schema 解读，则进一步补齐每个已有记录的深层默认字段。
  // 使用“只补缺失”的合并方式，避免 Zod strip 行为删除任何旧版或外部脚本字段。
  try {
    const parsed = Schema.safeParse(statData);
    if (parsed.success) fillMissingDefaults(statData, parsed.data);
  } catch (error) {
    console.warn("[JSONPatch preprocessor] 深层默认值恢复失败，已保留顶级容错", error);
  }
}

function decodeJsonPointerSegment(segment) {
  return segment.replace(/~1/g, "/").replace(/~0/g, "~");
}

function splitPath(rawPath) {
  if (typeof rawPath !== "string" || !rawPath) return [];
  if (rawPath.trimStart().startsWith('/')) return rawPath.trimStart().slice(1).split('/').map(decodeJsonPointerSegment);
  const stripped = rawPath.replace(/^[\\"'` ]+|[\\"'` ]+$/g, "");
  if (stripped.startsWith("/")) {
    return stripped.split("/").filter(Boolean).map(decodeJsonPointerSegment);
  }
  // 非 Pointer 路径已经解码过；再次解码会把标题中的字面 ~1 误改成斜杠。
  return _.toPath(stripped).filter(Boolean);
}

function joinPath(segments) {
  return segments
    .map((segment, index) => {
      const text = String(segment);
      // 含点、斜杠或引号的动态名称必须保留为一个 key，不能被 lodash 再拆开。
      if (!/[.\\/\[\]'\"]/.test(text)) return index === 0 ? text : `.${text}`;
      return `[${JSON.stringify(text)}]`;
    })
    .join("");
}

function fixPath(rawPath) {
  if (typeof rawPath !== "string" || !rawPath) return rawPath;
  // 支持 JSON Pointer、lodash 点路径和方括号路径。
  const segments = splitPath(rawPath);
  if (segments.length === 0) return rawPath;

  // 先把 AI 常用的资产字段别名改为正式 schema 路径，再进行顶级键识别与截断。
  const likelyRootIndex = segments.findIndex((segment) => ALL_TOP_LEVEL_KEYS.has(segment) || TOP_LEVEL_KEY_ALIASES[segment]);
  if (likelyRootIndex >= 0) {
    if (segments[likelyRootIndex] === '任务') {
      if (segments[likelyRootIndex + 1] === '条目') segments.splice(likelyRootIndex + 1, 1);
      else if (['已完成任务', '聚焦任务'].includes(segments[likelyRootIndex + 1])) segments[likelyRootIndex] = '事件';
    }
    segments[likelyRootIndex] = TOP_LEVEL_KEY_ALIASES[segments[likelyRootIndex]] ?? segments[likelyRootIndex];
  }
  const assetRootIndex = segments.indexOf("固定资产");
  if (assetRootIndex >= 0 && assetRootIndex === likelyRootIndex && segments.length > assetRootIndex + 2) {
    const fieldIndex = assetRootIndex + 2;
    segments[fieldIndex] = FIXED_ASSET_KEY_ALIASES[segments[fieldIndex]] ?? segments[fieldIndex];
    if (segments[fieldIndex] === "所在地" && segments.length > fieldIndex + 1) {
      segments[fieldIndex + 1] = ASSET_LOCATION_KEY_ALIASES[segments[fieldIndex + 1]] ?? segments[fieldIndex + 1];
    }
    if (segments[fieldIndex] === "设施" && segments.length > fieldIndex + 2) {
      segments[fieldIndex + 2] = ASSET_FACILITY_KEY_ALIASES[segments[fieldIndex + 2]] ?? segments[fieldIndex + 2];
    }
  }

  const original = joinPath(segments);

  // A. 扫描首个合法顶级键, 截断之前的所有 segment (无论前缀长什么样)
  //    若 segments[0] 已是顶级键, firstTopIdx === 0, 不会截断
  //    若没有任何顶级键命中, 保持原样让下游报错(避免静默错改路径)
  const firstTopIdx = segments.findIndex((s) => ALL_TOP_LEVEL_KEYS.has(s));
  if (firstTopIdx > 0) {
    segments.splice(0, firstTopIdx);
  }

  // B. 扫描中段是否有 top-level-only 键 (错误嵌套), 有则从该段截断
  for (let i = 1; i < segments.length; i++) {
    if (segments[0] === '传闻' && segments[1] === '条目') break;
    if (segments[0] === '历练' || segments[0] === '事件') break;
    if (TOP_LEVEL_ONLY_KEYS.has(segments[i])) {
      segments.splice(0, i);
      break;
    }
  }

  const fixed = joinPath(segments);
  if (fixed !== original || fixed !== rawPath) {
    console.warn(`[JSONPatch preprocessor] 规范路径: "${rawPath}" → "${fixed}"`);
  }
  return fixed;
}

// 取(修正后)路径的根段, 用于判断是否指向合法顶级词条
function pathRootKey(rawPath) {
  const segments = splitPath(rawPath);
  return segments[0] || "";
}

// MagVarUpdate 在触发命令钩子前会把 JSON Pointer 粗略转成点路径，导致动态 key
// 中原本合法的点、斜杠或方括号失去边界。利用 full_match 中的原始 JSON 还原它。
function restoreOriginalJsonPatchPath(command) {
  if (command?.reason !== "json_patch" || typeof command.full_match !== "string") return;
  let patch;
  try {
    patch = JSON.parse(command.full_match);
  } catch (_) {
    return;
  }

  const wholeEntry = patch.value && typeof patch.value === 'object' && ['类别','内容','难度'].some(key=>Object.hasOwn(patch.value,key));
  const targetSegments = splitPath(repairRumorPointer(patch.path ?? patch.to, wholeEntry));
  if (targetSegments.length === 0) return;
  if (command.type === "insert") {
    command.args[0] = joinPath(targetSegments.slice(0, -1));
    command.args[1] = JSON.stringify(targetSegments.at(-1));
  } else if (command.type === "move") {
    command.args[0] = joinPath(splitPath(repairRumorPointer(patch.from)));
    command.args[1] = joinPath(targetSegments);
  } else {
    command.args[0] = joinPath(targetSegments);
  }
}

// 传闻字典只允许三种末级字段。补救 AI 未转义的标题斜杠，原文不改名。
function repairRumorPointer(path, wholeEntry = false) {
  if (typeof path !== 'string' || !path.startsWith('/')) return path;
  const parts = path.slice(1).split('/');
  if (parts[0] !== '传闻' || parts[1] !== '条目' || parts.length <= 3) return path;
  const field = !wholeEntry && ['类别','内容','难度'].includes(parts.at(-1)) ? parts.pop() : null;
  const title = parts.slice(2).map(decodeJsonPointerSegment).join('/');
  return '/传闻/条目/' + title.replace(/~/g,'~0').replace(/\//g,'~1') + (field ? '/' + field : '');
}

function normalizeTimeCommand(command, variables) {
  if (!['set','insert'].includes(command.type)) return true;
  const parts = splitPath(command.args[0]);
  if (command.type === 'insert') parts.push(String(tryParseValue(command.args[1])));
  const index = command.args.length - 1;
  let value = tryParseValue(command.args[index]);
  const isTime = path => path.join('.') === '时间' || path.join('.') === '传闻.上次世界推进时间点'
    || (path[0] === '固定资产' && path.length === 5 && path[2] === '设施' && path[4] === '上次收取日期');
  if (isTime(parts) && typeof value === 'string' && Object.keys(calendarParts(value)).length) {
    value = calendarParts(value);
    command.args[index] = value;
  }
  if (isTime(parts.slice(0,-1)) && ['年','月','日','时辰'].includes(parts.at(-1))) {
    const field = parts.at(-1);
    const parsed = field === '时辰' ? normalizeTimePeriod(value) : field === '年' ? cultivationYear(value, variables?.stat_data?.地点?.世界) : parseCalendarNumber(value);
    if (parsed === undefined || (typeof parsed === 'number' && (!Number.isFinite(parsed) || parsed < 1))) {
      console.warn('[JSONPatch preprocessor] 无法识别时间，保留原值:', parts, value);
      return false;
    }
    command.args[index] = field === '时辰' ? JSON.stringify(parsed) : parsed;
  } else if (isTime(parts) && (!value || typeof value !== 'object' || Array.isArray(value))) {
    if (value === null && parts.join('.') === '传闻.上次世界推进时间点') return true;
    console.warn('[JSONPatch preprocessor] 无法识别时间对象，保留原值:', parts, value);
    return false;
  } else if (value && typeof value === 'object') {
    // 完整时间对象或批量替换根对象也采用旧值兜底，避免错误年份重置到 1。
    const visit = (node, path) => {
      if (!node || typeof node !== 'object') return;
      if (isTime(path)) {
        const old = _.get(variables?.stat_data, path)
          ?? (path[0] === '固定资产' ? variables?.stat_data?.时间 : undefined) ?? {};
        for (const field of ['年','月','日','时辰']) {
          const parsed = field === '时辰' ? normalizeTimePeriod(node[field]) : field === '年' ? cultivationYear(node[field], value.地点?.世界 ?? variables?.stat_data?.地点?.世界) : parseCalendarNumber(node[field]);
          if (node[field] !== undefined && (parsed === undefined || (typeof parsed === 'number' && (!Number.isFinite(parsed) || parsed < 1))))
            console.warn('[JSONPatch preprocessor] 时间对象字段无法识别，使用旧值:', [...path,field], node[field]);
          node[field] = parsed === undefined || (typeof parsed === 'number' && (!Number.isFinite(parsed) || parsed < 1))
            ? (old[field] ?? (field === '时辰' ? '午时' : 1)) : parsed;
        }
      } else for (const [key, child] of Object.entries(node)) visit(child, [...path,key]);
    };
    visit(value, parts);
    command.args[index] = value;
  }
  return true;
}

function commandCreatesPath(command, targetPath) {
  if (!command || !Array.isArray(command.args)) return false;
  if (command.type === "set") {
    const setPath = fixPath(command.args[0]);
    return setPath === targetPath || targetPath.startsWith(`${setPath}.`);
  }
  if (command.type === "insert" && command.args.length >= 3) {
    const parent = fixPath(command.args[0]);
    const key = tryParseValue(command.args[1]);
    const insertedPath = joinPath([...splitPath(parent), String(key)]);
    return insertedPath === targetPath || targetPath.startsWith(`${insertedPath}.`);
  }
  return false;
}

function dropHarmlessMissingDeletes(variables, commands) {
  const statData = variables?.stat_data;
  if (!isPlainRecord(statData)) return;
  for (let index = commands.length - 1; index >= 0; index--) {
    const command = commands[index];
    if (command?.type !== "delete" || !Array.isArray(command.args)) continue;
    const targetPath = fixPath(command.args.map((arg) => tryParseValue(arg)).join("."));
    if (_.has(statData, targetPath)) continue;
    const isCreatedEarlier = commands.slice(0, index).some((earlier) => commandCreatesPath(earlier, targetPath));
    if (!isCreatedEarlier) {
      console.warn(`[JSONPatch preprocessor] 忽略目标已不存在的删除: ${targetPath}`);
      commands.splice(index, 1);
    }
  }
}

// mag_command_parsed_for_zod 钩子: 在 mvu_zod 处理器之前清洗每个 command 的 args
function jsonPatchPreprocessor(_variables, commands) {
  if (!Array.isArray(commands)) return;
  repairMissingSchemaContainers(_variables);
  // 倒序遍历: 便于在原数组上 splice 掉无效命令而不打乱后续索引
  for (let ci = commands.length - 1; ci >= 0; ci--) {
    const cmd = commands[ci];
    if (!cmd || !Array.isArray(cmd.args)) continue;
    restoreOriginalJsonPatchPath(cmd);
    // 1. 先修正路径(args[0] 是 path, 对 move 命令 args[1] 也是 path)
    if (cmd.args.length > 0) cmd.args[0] = fixPath(cmd.args[0]);
    if (cmd.type === "move" && cmd.args.length > 1) cmd.args[1] = fixPath(cmd.args[1]);
    const targets = [splitPath(cmd.args[0])];
    if (cmd.type === 'insert') targets[0].push(String(tryParseValue(cmd.args[1])));
    if (cmd.type === 'move') targets.push(splitPath(cmd.args[1]));
    if (targets.some(parts=>parts.some(p=>['__proto__','prototype','constructor'].includes(p)))) {
      console.warn('[JSONPatch preprocessor] 忽略危险原型路径:', cmd.args[0]);
      commands.splice(ci,1); continue;
    }
    if (cmd.type === 'delete' && targets[0][0] === '固定资产'
      && targets[0][2] === '设施' && targets[0][4] === '上次收取日期') {
      commands.splice(ci, 1); continue;
    }
    if (!normalizeTimeCommand(cmd, _variables)) { commands.splice(ci,1); continue; }
    // 1.5 容错: 修正后路径根段仍不属于当前 schema 的合法顶级词条 → 指向不存在的字段。
    //     整批 JSONPatch 是原子应用的,留着它会令同批的正确命令(如新增 NPC)一并失败,
    //     故在此丢弃,使其余命令照常生效。判定以 ALL_TOP_LEVEL_KEYS 为准 —— 日后新增
    //     顶级字段时,同步把它加进该集合与 Schema 即可被正常接受。
    const rootKey = pathRootKey(cmd.args[0]);
    if (rootKey && !ALL_TOP_LEVEL_KEYS.has(rootKey)) {
      console.warn(`[JSONPatch preprocessor] 丢弃指向无效词条的命令: ${cmd.type} ${cmd.args[0]}`);
      commands.splice(ci, 1);
      continue;
    }
    // 2. 再清洗 value (递归扫描对象, 命中 NPC 形状就过 schema 字段白名单)
    for (let i = 0; i < cmd.args.length; i++) {
      const parsed = tryParseValue(cmd.args[i]);
      if (parsed && typeof parsed === "object") {
        // mvu_zod 的 c() 对非字符串直接返回,可以放心写回对象
        const cleaned = deepSanitize(parsed);
        // 3. 标签数组规范化 ([炼制难度:18] → 炼制难度:18)
        normalizeTagsDeep(cleaned);
        cmd.args[i] = cleaned;
      }
    }
    const segments = splitPath(cmd.args[0]);
    // insert 的第二个参数是动态 key，不是 value；资产/设施由数组误写为 record 时，
    // 允许对象中的 名称/资产名/设施名 作为 key，缺失时再使用稳定占位名。
    if (cmd.type === "insert" && segments[0] === "固定资产" && cmd.args.length >= 3) {
      const rawKey = tryParseValue(cmd.args[1]);
      const rawValue = tryParseValue(cmd.args.at(-1));
      if ((rawKey === undefined || rawKey === null || typeof rawKey === "object" || String(rawKey).trim() === "")
        && rawValue && typeof rawValue === "object") {
        const fallback = segments[2] === "设施" ? "新设施" : "新资产";
        cmd.args[1] = String(rawValue.名称 ?? rawValue.设施名 ?? rawValue.资产名 ?? fallback).trim() || fallback;
      }
    }
    // 固定资产以“完整资产对象”新增；单独按路径处理，避免与 NPC 的递归识别混淆。
    if (segments[0] === "固定资产" && cmd.args.length >= 2) {
      const valueIndex = cmd.args.length - 1;
      const value = tryParseValue(cmd.args[valueIndex]);
      const pointsToAsset = segments.length === 2 || (cmd.type === "insert" && segments.length === 1);
      const pointsToFacility = segments[2] === "设施"
        && ((cmd.type === "insert" && segments.length === 3) || (cmd.type !== "insert" && segments.length === 4));
      if (value && typeof value === "object") {
        if (pointsToAsset) cmd.args[valueIndex] = sanitizeFixedAsset(value);
        else if (pointsToFacility) cmd.args[valueIndex] = pickFields(normalizeAssetFacility(value), ASSET_FACILITY_FIELDS);
      }
    }
  }
  for (const cmd of commands) {
    if (!['set', 'insert'].includes(cmd.type)) continue;
    const parts = splitPath(cmd.args[0]);
    if (cmd.type === 'insert') parts.push(String(tryParseValue(cmd.args[1])));
    if (parts[0] !== '固定资产') continue;
    const index = cmd.args.length - 1;
    const value = tryParseValue(cmd.args[index]);
    const visit = (node, path) => {
      if (!node || typeof node !== 'object') return;
      if (path.length === 4 && path[2] === '设施') {
        const date = calendarParts(node.上次收取日期);
        if (!Number.isFinite(cultivationYear(date.年 ?? date.year))) {
          const previous = _.get(_variables.stat_data, [...path, '上次收取日期']);
          if (previous) node.上次收取日期 = _.cloneDeep(previous);
        }
      } else for (const [key, child] of Object.entries(node)) visit(child, [...path, key]);
    };
    visit(value, parts);
    cmd.args[index] = value;
  }
  dropHarmlessMissingDeletes(_variables, commands);
}

// ===== 一次性事件自动记账（确定性兜底，不依赖 AI 记忆）=====
const TRIGGERED_EVENT_VAR = "本轮触发日常";
const PLOT_HINT_VAR = "本轮剧情引子";

function normalizeEventName(name) {
  return String(name ?? "").trim().replace(/[·・.\s/\\~]/g, "");
}

function getCompletedEventAliasSet(name) {
  const target = normalizeEventName(name);
  const set = new Set(target ? [target] : []);
  if (typeof PLOT_COMPLETED_ALIASES === "object" && PLOT_COMPLETED_ALIASES) {
    for (const [canonical, aliases] of Object.entries(PLOT_COMPLETED_ALIASES)) {
      const group = [canonical, ...(Array.isArray(aliases) ? aliases : [])].map(normalizeEventName).filter(Boolean);
      if (group.includes(target)) group.forEach((n) => set.add(n));
    }
  }
  return set;
}

function hasCompletedEvent(completedList, name) {
  const targets = getCompletedEventAliasSet(name);
  if (!targets.size || !Array.isArray(completedList)) return false;
  return completedList.some((item) => targets.has(normalizeEventName(item)));
}

function mergeCompletedEvents(...lists) {
  const seen = new Set();
  const result = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const text = String(raw ?? "").trim();
      const norm = normalizeEventName(text);
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      result.push(text);
    }
  }
  return result;
}

function getChatMetaVars() {
  try {
    const host = window.parent && window.parent !== window ? window.parent : window;
    const ctx = host?.SillyTavern?.getContext?.() || window?.SillyTavern?.getContext?.();
    return ctx?.chatMetadata?.variables || null;
  } catch (_) {
    return null;
  }
}

// MVU 对同一更新对象依次触发 STARTED/ENDED；切聊天后到达的旧回调只能处理旧档自身数据。
let dailyChatEpoch = 0;
const dailyUpdateEpochs = new WeakMap();
function trackDailyUpdate(variables) {
  if (variables && typeof variables === 'object') dailyUpdateEpochs.set(variables, dailyChatEpoch);
}

function clearTriggeredDailyEvent() {
  dailyChatEpoch++;
  const vars = getChatMetaVars();
  if (vars && Object.hasOwn(vars, TRIGGERED_EVENT_VAR)) delete vars[TRIGGERED_EVENT_VAR];
  if (vars && Object.hasOwn(vars, PLOT_HINT_VAR)) delete vars[PLOT_HINT_VAR];
}

function consumeTriggeredDailyEvent() {
  const vars = getChatMetaVars();
  if (!vars || !vars[TRIGGERED_EVENT_VAR]) return null;
  const raw = vars[TRIGGERED_EVENT_VAR];
  delete vars[TRIGGERED_EVENT_VAR];
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (parsed && typeof parsed === "object" && parsed.名称) return parsed;
  } catch (_) {
    /* 忽略异常格式 */
  }
  return null;
}

function autoBookkeepOneTimeEvents(event, oldEvent, allowSignal) {
  if (!event || typeof event !== "object") return;
  // 1. 已完成事件单调递增，AI 不得覆盖或清空历史记录。
  event.已完成事件 = mergeCompletedEvents(oldEvent?.已完成事件, event.已完成事件);

  // 2. 消费本轮世界书 EJS 写入的触发信号，由代码确定性推进两轮小事件或锁死一次性事件。
  const triggered = allowSignal ? consumeTriggeredDailyEvent() : null;
  if (triggered && triggered.名称) {
    const collection = String(triggered.集合 || "").trim();
    const name = String(triggered.名称 || "").trim();
    const stage = String(triggered.阶段 || "").trim();
    const previous = oldEvent?.进度?.[collection]?.名称;
    const matchesName = value => normalizeEventName(value) === normalizeEventName(name);
    if (stage === "start") {
      if ((!previous || matchesName(previous)) && !hasCompletedEvent(event.已完成事件, name) && collection) {
        if (!isPlainRecord(event.进度)) event.进度 = {};
        event.进度[collection] = { 名称: name, 状态: "待回应" };
        console.info(`[事件自动记账] 登记两轮小事件待回应: ${collection} -> ${name}`);
      }
    } else if ((stage === "end" && matchesName(previous ?? event.进度?.[collection]?.名称)) || stage === "once") {
      if (!hasCompletedEvent(event.已完成事件, name)) {
        event.已完成事件.push(name);
      }
      if (collection && isPlainRecord(event.进度) && Object.hasOwn(event.进度, collection)) {
        delete event.进度[collection];
      }
      console.info(`[事件自动记账] 永久锁定一次性事件: ${name} (${stage})`);
    }
  }

  // 3. 自愈清理：任何已在 已完成事件 中的事件，不得残留在 事件.进度 中，防止卡死在 END 节点。
  if (isPlainRecord(event.进度)) {
    for (const [key, entry] of Object.entries(event.进度)) {
      const pendingName = isPlainRecord(entry) ? entry.名称 : null;
      if (pendingName && hasCompletedEvent(event.已完成事件, pendingName)) {
        delete event.进度[key];
      }
    }
  }
}

// 同步模型明确写出的合法阶段，事件指针与每线快照互为镜像；不判定节点、不发奖。
const FOCUSED_PLOT_PHASES = {
  "尘世一隅红尘辞别": [
    "第一幕"
  ],
  "尘世一隅·红尘辞别": [
    "第一幕"
  ],
  "续根机缘断骨重生": [
    "第一幕"
  ],
  "续根机缘·断骨重生": [
    "第一幕"
  ],
  "劫后余途暗夜密信": [
    "第一幕"
  ],
  "劫后余途·暗夜密信": [
    "第一幕"
  ],
  "萍水仙缘客店残图": [
    "第一幕"
  ],
  "萍水仙缘·客店残图": [
    "第一幕"
  ],
  "问道之始别院试环": [
    "第一幕"
  ],
  "问道之始·别院试环": [
    "第一幕"
  ],
  "血池魔剑煞中初醒": [
    "第一幕",
    "第二幕",
    "第三幕"
  ],
  "血池魔剑·煞中初醒": [
    "第一幕",
    "第二幕",
    "第三幕"
  ],
  "血池魔剑·剑魔出山": [
    "第一幕",
    "第二幕",
    "第三幕"
  ],
  "洞府遗珍滴血认主": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "洞府遗珍·滴血认主": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "洞府遗珍·传道圣器": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "洞府遗珍·绝世遁宝": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "精血养灵法宝初醒": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "精血养灵·法宝初醒": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "法宝初醒·化形灵尊": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "法宝初醒·绝世凶宝": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "日月凝灵守兽相候": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "日月凝灵·守兽相候": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "日月凝灵·幽谷仙侣": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "日月凝灵·大千游仙": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "灵山初醒仙子诱宠": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "灵山初醒·仙子诱宠": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "仙子诱宠·护山瑞兽": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "仙子诱宠·独行大妖": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "五毒教梦茧": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕",
    "第五幕"
  ],
  "梦茧": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕",
    "第五幕"
  ],
  "五毒圣女幽月情缘": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "五毒教圣女": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "五毒圣女·幽月情缘": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "万毒祖窟噬心蛊鸣": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕",
    "第五幕"
  ],
  "万毒祖窟·噬心蛊鸣": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕",
    "第五幕"
  ],
  "桃源一梦换浮生": [
    "第一幕"
  ],
  "朝祖荣光藏噬魂": [
    "第一幕",
    "第二幕"
  ],
  "沉郢九歌抢残简": [
    "第一幕",
    "第二幕"
  ],
  "猩红血莲断残劫": [
    "第一幕"
  ],
  "幽冥永恒探九幽": [
    "第一幕",
    "第二幕"
  ],
  "龙潜凤栖定妖盟": [
    "第一幕",
    "第二幕"
  ],
  "百草幽潭破畸变": [
    "第一幕"
  ],
  "女娲止水镇鸿蒙": [
    "第一幕"
  ],
  "湖心冰棺劫前遗民": [
    "第一幕"
  ],
  "湖心冰棺·劫前遗民": [
    "第一幕"
  ],
  "双鱼佩引月下重逢": [
    "第一幕",
    "第二幕",
    "第三幕"
  ],
  "双鱼佩引·月下重逢": [
    "第一幕",
    "第二幕",
    "第三幕"
  ],
  "试药谷尝百草": [
    "第一幕"
  ],
  "试药谷·尝百草": [
    "第一幕"
  ],
  "百艳录风流入宗": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "百艳录·风流入宗": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "百艳录·万花朝宗": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "百艳录·噬阴魔主": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "医心问诊慕怜心": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "医心问诊·慕怜心": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "医心问诊·素女道首": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "医心问诊·无情法尊": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "古府秘塞众目成欢": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "古府秘塞·众目成欢": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "古府秘塞·合欢圣器": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "古府秘塞·暗影操盘": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "双头龙阴华生灵": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "双头龙·阴华生灵": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "双头龙·极乐圣宝": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "双头龙·红颜道侣": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "天衍榜下藏暗局": [
    "第一幕",
    "第二幕"
  ],
  "龙筋镇魔问贪心": [
    "第一幕",
    "第二幕"
  ],
  "太初梦海照真我": [
    "第一幕"
  ],
  "古炉丹香争绝丹": [
    "第一幕"
  ],
  "蓬莱三岛问仙路": [
    "第一幕",
    "第二幕"
  ],
  "日浴金渊护扶桑": [
    "第一幕",
    "第二幕"
  ],
  "碧落镇水定古堰": [
    "第一幕"
  ],
  "孢光丹隐寻古方": [
    "第一幕"
  ],
  "陨星换心女娲遗石": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "陨星换心·女娲遗石": [
    "第一幕",
    "第二幕",
    "第三幕",
    "第四幕"
  ],
  "遗镜归宗溯光寻亲": [
    "第一幕"
  ],
  "遗镜归宗·溯光寻亲": [
    "第一幕"
  ],
  "北辰问学济民生": [
    "第一幕",
    "第二幕",
    "第三幕"
  ],
  "镇魔错名寻真凶": [
    "第一幕"
  ],
  "试玉照心知所止": [
    "第一幕"
  ],
  "七曜古历辨真星": [
    "第一幕",
    "第二幕"
  ],
  "问道林下辩古阵": [
    "第一幕",
    "第二幕"
  ],
  "窥天残台断星蚀": [
    "第一幕",
    "第二幕"
  ],
  "大禹故渎定皇脉": [
    "第一幕",
    "第二幕"
  ],
  "沉雾百花解痴心": [
    "第一幕"
  ],
  "烬阳辨丹问真价": [
    "第一幕"
  ],
  "极光辨影寻同归": [
    "第一幕",
    "第二幕"
  ],
  "归墟刀痕止步录": [
    "第一幕",
    "第二幕"
  ],
  "星陨旧契照库门": [
    "第一幕"
  ],
  "聆风锦绣辩商契": [
    "第一幕",
    "第二幕"
  ],
  "千骨血池断密祭": [
    "第一幕",
    "第二幕"
  ],
  "玄龟海宫溯鲲渊": [
    "第一幕",
    "第二幕"
  ],
  "蜃楼盐泽寻古商": [
    "第一幕"
  ],
  "天玄问剑照初心": [
    "第一幕",
    "第二幕",
    "第三幕"
  ],
  "葬剑残歌问旧锋": [
    "第一幕",
    "第二幕"
  ],
  "承天剑台照锋芒": [
    "第一幕"
  ],
  "沙陵铜令换班客": [
    "第一幕"
  ],
  "玉女寒麓解心霜": [
    "第一幕",
    "第二幕"
  ],
  "圣火沉日溯古殿": [
    "第一幕",
    "第二幕"
  ],
  "青鸟玉山问神柱": [
    "第一幕",
    "第二幕"
  ],
  "菩提舍利镇蜃楼": [
    "第一幕"
  ],
  "璇玑百炉问天工": [
    "第一幕",
    "第二幕"
  ],
  "无字神殿问古纹": [
    "第一幕",
    "第二幕"
  ],
  "留梦画舫交易记": [
    "第一幕"
  ],
  "无主机藏试愿录": [
    "第一幕"
  ],
  "青岚回春辨疫脉": [
    "第一幕",
    "第二幕"
  ],
  "倒悬星宫校残图": [
    "第一幕",
    "第二幕"
  ],
  "失名祖殿问旧谱": [
    "第一幕"
  ],
  "长风牧道护旧渠": [
    "第一幕"
  ],
  "白垣七柱辩真誓": [
    "第一幕",
    "第二幕"
  ],
  "柱根回廊探誓源": [
    "第一幕",
    "第二幕"
  ],
  "百梦诊宫解同梦": [
    "第一幕"
  ],
  "自名铸城定器魂": [
    "第一幕"
  ],
  "银盾海门镇风涛": [
    "第一幕",
    "第二幕"
  ],
  "九艺百阶辨真声": [
    "第一幕"
  ],
  "融雪空庭定水契": [
    "第一幕",
    "第二幕"
  ],
  "无主誓庭立新衡": [
    "第一幕"
  ],
  "澄珠清流护珊庭": [
    "第一幕",
    "第二幕"
  ],
  "珠匣潮藏辨旧契": [
    "第一幕"
  ],
  "黑玻璃旧炉心镇火": [
    "第一幕"
  ],
  "无源生海庭溯源": [
    "第一幕",
    "第二幕"
  ],
  "照渊幽灯辩古史": [
    "第一幕",
    "第二幕"
  ],
  "青绡寒灯护暖渠": [
    "第一幕",
    "第二幕"
  ],
  "层纹始生护古床": [
    "第一幕",
    "第二幕"
  ],
  "垂天双阙定海约": [
    "第一幕"
  ],
  "百卉古圃护新种": [
    "第一幕",
    "第二幕"
  ],
  "雾汀失渡寻旧灯": [
    "第一幕"
  ],
  "留春旧苑解花执": [
    "第一幕",
    "第二幕"
  ],
  "千候回廊定霜候": [
    "第一幕",
    "第二幕"
  ],
  "衡岳璧泉定地脉": [
    "第一幕",
    "第二幕"
  ],
  "绛霞地火护新窑": [
    "第一幕",
    "第二幕"
  ],
  "织雨藏楼寻旧帛": [
    "第一幕"
  ],
  "眠根药窟采古方": [
    "第一幕"
  ],
  "九曲青萝辨归处": [
    "第一幕",
    "第二幕"
  ],
  "千声画窟寻羽音": [
    "第一幕"
  ],
  "百脉回声窟证血脉": [
    "第一幕",
    "第二幕"
  ],
  "双界潮闸镇临虚": [
    "第一幕",
    "第二幕"
  ],
  "经纬千结护灵蚕": [
    "第一幕",
    "第二幕"
  ],
  "伏蜇赤砾定药路": [
    "第一幕",
    "第二幕"
  ],
  "回澜镜汀平水契": [
    "第一幕"
  ],
  "万行古道议共路": [
    "第一幕",
    "第二幕"
  ],
  "观岳察脉守承川": [
    "第一幕",
    "第二幕"
  ],
  "断契石廊续古盟": [
    "第一幕"
  ],
  "退潮盐宫探旧滩": [
    "第一幕"
  ],
  "叠岳遗枢镇古脉": [
    "第一幕",
    "第二幕"
  ],
  "承川旧衡定古堰": [
    "第一幕",
    "第二幕"
  ],
  "养火万程护陶路": [
    "第一幕"
  ],
  "遗火孤庐寻旧城": [
    "第一幕",
    "第二幕"
  ],
  "藏息医舍辨残侵": [
    "第一幕",
    "第二幕"
  ],
  "借面行馆辨真求援": [
    "第一幕"
  ],
  "末航星环溯劫痕": [
    "第一幕",
    "第二幕"
  ],
  "逆雨缄声溯古学": [
    "第一幕",
    "第二幕"
  ],
  "噬影残垣护灰穗": [
    "第一幕"
  ],
  "虚海飞舟护星航": [
    "第一幕"
  ],
  "飞升初落寻旧籍": [
    "第一幕"
  ],
  "万族奇市辨残宝": [
    "第一幕",
    "第二幕"
  ],
  "古驿界碑溯遗盟": [
    "第一幕",
    "第二幕"
  ],
  "星野失途护商队": [
    "第一幕"
  ],
  "京华阵理辨真源": [
    "第一幕",
    "第二幕"
  ],
  "居庸叠关镇风令": [
    "第一幕",
    "第二幕"
  ],
  "龙门回澜定水脉": [
    "第一幕",
    "第二幕"
  ],
  "中岳星台校星盘": [
    "第一幕",
    "第二幕"
  ],
  "罗马圣钥辩水契": [
    "第一幕",
    "第二幕"
  ],
  "百泉水庭平回流": [
    "第一幕"
  ],
  "奥斯蒂亚探蓄灵": [
    "第一幕",
    "第二幕"
  ],
  "圣米歇尔镇潮钟": [
    "第一幕",
    "第二幕"
  ],
  "波士顿永约暗契案": [
    "第一幕",
    "第二幕"
  ],
  "沃伦堡破叠声门": [
    "第一幕",
    "第二幕"
  ],
  "德比码头破雾仓": [
    "第一幕",
    "第二幕"
  ],
  "巨石逆日辩旧契": [
    "第一幕",
    "第二幕"
  ],
  "高千穗倒岩护水源": [
    "第一幕",
    "第二幕"
  ],
  "京都古祭铁道异频": [
    "第一幕"
  ],
  "拉多加沉钟救寒潮": [
    "第一幕",
    "第二幕"
  ],
  "圣彼得堡双阵谜讯": [
    "第一幕"
  ],
  "凯撒利亚古拱辩经": [
    "第一幕",
    "第二幕"
  ],
  "耶路撒冷微刻错字案": [
    "第一幕"
  ],
  "萨卡拉星井护绿洲": [
    "第一幕",
    "第二幕"
  ],
  "开罗净水制石争电": [
    "第一幕"
  ],
  "曼杜月池定声律": [
    "第一幕",
    "第二幕"
  ],
  "维达回鼓护古林": [
    "第一幕",
    "第二幕"
  ],
  "公海裂隙截异舟": [
    "第一幕"
  ],
  "公海通道初渡凡界": [
    "第一幕",
    "第二幕"
  ],
  "恒河岸畔辩学额": [
    "第一幕",
    "第二幕"
  ],
  "明觉声律护药圃": [
    "第一幕"
  ],
  "科托努港争电矿": [
    "第一幕",
    "第二幕"
  ],
  "几内亚湾护古药": [
    "第一幕",
    "第二幕"
  ],
  "京都奉纳辩古契": [
    "第一幕",
    "第二幕"
  ],
  "涅瓦寒港护冰船": [
    "第一幕",
    "第二幕"
  ],
  "古水道中辨圣约": [
    "第一幕",
    "第二幕"
  ],
  "绿洲车队护沙井": [
    "第一幕",
    "第二幕"
  ],
  "修科新程护青苗": [
    "第一幕",
    "第二幕"
  ],
  "华修讲席问真经": [
    "第一幕",
    "第二幕"
  ],
  "圣钥古卷护真传": [
    "第一幕",
    "第二幕"
  ],
  "罗马医理平异症": [
    "第一幕",
    "第二幕"
  ],
  "永约听证决余波": [
    "第一幕",
    "第二幕"
  ],
  "伦敦雾馆辩保单": [
    "第一幕",
    "第二幕"
  ],
  "公海联防截暗艇": [
    "第一幕",
    "第二幕"
  ],
  "灵根初测遇骗局": [
    "第一幕"
  ],
  "电价峰谷制石争": [
    "第一幕"
  ],
  "跨校联考验实功": [
    "第一幕"
  ],
  "二手市场辨真器": [
    "第一幕"
  ],
  "异界流物现黑市": [
    "第一幕"
  ],
  "黄泉驿路护新灯": [
    "第一幕",
    "第二幕"
  ],
  "失灯岔路校旧碑": [
    "第一幕"
  ],
  "旧灶粮窖抢老种": [
    "第一幕"
  ],
  "候乡残亭辨旧音": [
    "第一幕"
  ],
  "玄津判册定清浊": [
    "第一幕",
    "第二幕"
  ],
  "回响书院重开钟": [
    "第一幕"
  ],
  "墨渠暗坊寻旧契": [
    "第一幕"
  ],
  "阴狱炉层溯黑魂": [
    "第一幕",
    "第二幕"
  ],
  "忘川灯渡定水约": [
    "第一幕",
    "第二幕"
  ],
  "雾苇织窟试新染": [
    "第一幕"
  ],
  "九汊旧闸决分流": [
    "第一幕",
    "第二幕"
  ],
  "千桩沉坞起旧骨": [
    "第一幕"
  ],
  "百骸续灯护南岸": [
    "第一幕",
    "第二幕"
  ],
  "静泉药园查孢害": [
    "第一幕"
  ],
  "旧铜炉腹验古砧": [
    "第一幕"
  ],
  "回音矿廊截暗运": [
    "第一幕",
    "第二幕"
  ],
  "归尘照隙辨真渡": [
    "第一幕",
    "第二幕"
  ],
  "无声谷驿井修古泉": [
    "第一幕"
  ],
  "沉灯旧城断暗栈": [
    "第一幕"
  ],
  "断照镜窟辨伪讯": [
    "第一幕",
    "第二幕"
  ],
  "旧铜衡下辩冤案": [
    "第一幕",
    "第二幕"
  ],
  "轮回井畔解执汤": [
    "第一幕",
    "第二幕"
  ],
  "炼魂炉火验煞源": [
    "第一幕"
  ],
  "鬼门新亡护初程": [
    "第一幕",
    "第二幕"
  ],
  "澄川尺水定潮患": [
    "第一幕",
    "第二幕"
  ],
  "百骸成器祭古炉": [
    "第一幕",
    "第二幕"
  ],
  "百坊修形辨假骨": [
    "第一幕"
  ],
  "祭钱错递寻旧乡": [
    "第一幕"
  ],
  "续灯护魂平药乱": [
    "第一幕",
    "第二幕"
  ],
  "分芽会畔定苔盟": [
    "第一幕"
  ],
  "寄身渡台断暗贩": [
    "第一幕",
    "第二幕"
  ],
  "冷焰砂原寻寄灯": [
    "第一幕"
  ],
  "阳世错祭惹魂争": [
    "第一幕"
  ],
  "残魂托信寻故亲": [
    "第一幕"
  ],
  "雾夜鬼市辨魂器": [
    "第一幕",
    "第二幕"
  ],
  "失形游魂求补骨": [
    "第一幕",
    "第二幕"
  ],
  "幽冥裂隙现阳音": [
    "第一幕",
    "第二幕"
  ]
};
const PLOT_COMPLETED_ALIASES = {
  "尘世一隅红尘辞别": [
    "尘世一隅·红尘辞别"
  ],
  "续根机缘断骨重生": [
    "续根机缘·断骨重生"
  ],
  "劫后余途暗夜密信": [
    "劫后余途·暗夜密信"
  ],
  "萍水仙缘客店残图": [
    "萍水仙缘·客店残图"
  ],
  "问道之始别院试环": [
    "问道之始·别院试环"
  ],
  "血池魔剑煞中初醒": [
    "血池魔剑·煞中初醒",
    "血池魔剑·剑魔出山"
  ],
  "洞府遗珍滴血认主": [
    "洞府遗珍·滴血认主",
    "洞府遗珍·传道圣器",
    "洞府遗珍·绝世遁宝"
  ],
  "精血养灵法宝初醒": [
    "精血养灵·法宝初醒",
    "法宝初醒·化形灵尊",
    "法宝初醒·绝世凶宝"
  ],
  "日月凝灵守兽相候": [
    "日月凝灵·守兽相候",
    "日月凝灵·幽谷仙侣",
    "日月凝灵·大千游仙"
  ],
  "灵山初醒仙子诱宠": [
    "灵山初醒·仙子诱宠",
    "仙子诱宠·护山瑞兽",
    "仙子诱宠·独行大妖"
  ],
  "五毒教梦茧": [
    "梦茧"
  ],
  "五毒圣女幽月情缘": [
    "五毒教圣女",
    "五毒圣女·幽月情缘"
  ],
  "万毒祖窟噬心蛊鸣": [
    "万毒祖窟·噬心蛊鸣"
  ],
  "湖心冰棺劫前遗民": [
    "湖心冰棺·劫前遗民"
  ],
  "双鱼佩引月下重逢": [
    "双鱼佩引·月下重逢"
  ],
  "试药谷尝百草": [
    "试药谷·尝百草"
  ],
  "百艳录风流入宗": [
    "百艳录·风流入宗",
    "百艳录·万花朝宗",
    "百艳录·噬阴魔主"
  ],
  "医心问诊慕怜心": [
    "医心问诊·慕怜心",
    "医心问诊·素女道首",
    "医心问诊·无情法尊"
  ],
  "古府秘塞众目成欢": [
    "古府秘塞·众目成欢",
    "古府秘塞·合欢圣器",
    "古府秘塞·暗影操盘"
  ],
  "双头龙阴华生灵": [
    "双头龙·阴华生灵",
    "双头龙·极乐圣宝",
    "双头龙·红颜道侣"
  ],
  "陨星换心女娲遗石": [
    "陨星换心·女娲遗石"
  ],
  "遗镜归宗溯光寻亲": [
    "遗镜归宗·溯光寻亲"
  ]
};
// 由前端 scratchpad/build_plot_index.mjs 按注册表同步。
const DISCOVERABLE_PLOTS = new Set([
  "五毒教梦茧",
  "五毒圣女幽月情缘",
  "桃源一梦换浮生",
  "朝祖荣光藏噬魂",
  "沉郢九歌抢残简",
  "猩红血莲断残劫",
  "幽冥永恒探九幽",
  "龙潜凤栖定妖盟",
  "百草幽潭破畸变",
  "女娲止水镇鸿蒙",
  "天衍榜下藏暗局",
  "龙筋镇魔问贪心",
  "太初梦海照真我",
  "古炉丹香争绝丹",
  "蓬莱三岛问仙路",
  "日浴金渊护扶桑",
  "碧落镇水定古堰",
  "孢光丹隐寻古方",
  "北辰问学济民生",
  "镇魔错名寻真凶",
  "试玉照心知所止",
  "七曜古历辨真星",
  "问道林下辩古阵",
  "窥天残台断星蚀",
  "大禹故渎定皇脉",
  "沉雾百花解痴心",
  "烬阳辨丹问真价",
  "极光辨影寻同归",
  "归墟刀痕止步录",
  "星陨旧契照库门",
  "聆风锦绣辩商契",
  "千骨血池断密祭",
  "玄龟海宫溯鲲渊",
  "蜃楼盐泽寻古商",
  "天玄问剑照初心",
  "葬剑残歌问旧锋",
  "承天剑台照锋芒",
  "沙陵铜令换班客",
  "玉女寒麓解心霜",
  "圣火沉日溯古殿",
  "青鸟玉山问神柱",
  "菩提舍利镇蜃楼",
  "璇玑百炉问天工",
  "无字神殿问古纹",
  "留梦画舫交易记",
  "无主机藏试愿录",
  "青岚回春辨疫脉",
  "倒悬星宫校残图",
  "失名祖殿问旧谱",
  "长风牧道护旧渠",
  "白垣七柱辩真誓",
  "柱根回廊探誓源",
  "百梦诊宫解同梦",
  "自名铸城定器魂",
  "银盾海门镇风涛",
  "九艺百阶辨真声",
  "融雪空庭定水契",
  "无主誓庭立新衡",
  "澄珠清流护珊庭",
  "珠匣潮藏辨旧契",
  "黑玻璃旧炉心镇火",
  "无源生海庭溯源",
  "照渊幽灯辩古史",
  "青绡寒灯护暖渠",
  "层纹始生护古床",
  "垂天双阙定海约",
  "百卉古圃护新种",
  "雾汀失渡寻旧灯",
  "留春旧苑解花执",
  "千候回廊定霜候",
  "衡岳璧泉定地脉",
  "绛霞地火护新窑",
  "织雨藏楼寻旧帛",
  "眠根药窟采古方",
  "九曲青萝辨归处",
  "千声画窟寻羽音",
  "百脉回声窟证血脉",
  "双界潮闸镇临虚",
  "经纬千结护灵蚕",
  "伏蜇赤砾定药路",
  "回澜镜汀平水契",
  "万行古道议共路",
  "观岳察脉守承川",
  "断契石廊续古盟",
  "退潮盐宫探旧滩",
  "叠岳遗枢镇古脉",
  "承川旧衡定古堰",
  "养火万程护陶路",
  "遗火孤庐寻旧城",
  "藏息医舍辨残侵",
  "借面行馆辨真求援",
  "末航星环溯劫痕",
  "逆雨缄声溯古学",
  "噬影残垣护灰穗",
  "虚海飞舟护星航",
  "飞升初落寻旧籍",
  "万族奇市辨残宝",
  "古驿界碑溯遗盟",
  "星野失途护商队",
  "京华阵理辨真源",
  "居庸叠关镇风令",
  "龙门回澜定水脉",
  "中岳星台校星盘",
  "罗马圣钥辩水契",
  "百泉水庭平回流",
  "奥斯蒂亚探蓄灵",
  "圣米歇尔镇潮钟",
  "波士顿永约暗契案",
  "沃伦堡破叠声门",
  "德比码头破雾仓",
  "巨石逆日辩旧契",
  "高千穗倒岩护水源",
  "京都古祭铁道异频",
  "拉多加沉钟救寒潮",
  "圣彼得堡双阵谜讯",
  "凯撒利亚古拱辩经",
  "耶路撒冷微刻错字案",
  "萨卡拉星井护绿洲",
  "开罗净水制石争电",
  "曼杜月池定声律",
  "维达回鼓护古林",
  "公海裂隙截异舟",
  "公海通道初渡凡界",
  "恒河岸畔辩学额",
  "明觉声律护药圃",
  "科托努港争电矿",
  "几内亚湾护古药",
  "京都奉纳辩古契",
  "涅瓦寒港护冰船",
  "古水道中辨圣约",
  "绿洲车队护沙井",
  "修科新程护青苗",
  "华修讲席问真经",
  "圣钥古卷护真传",
  "罗马医理平异症",
  "永约听证决余波",
  "伦敦雾馆辩保单",
  "公海联防截暗艇",
  "灵根初测遇骗局",
  "电价峰谷制石争",
  "跨校联考验实功",
  "二手市场辨真器",
  "异界流物现黑市",
  "黄泉驿路护新灯",
  "失灯岔路校旧碑",
  "旧灶粮窖抢老种",
  "候乡残亭辨旧音",
  "玄津判册定清浊",
  "回响书院重开钟",
  "墨渠暗坊寻旧契",
  "阴狱炉层溯黑魂",
  "忘川灯渡定水约",
  "雾苇织窟试新染",
  "九汊旧闸决分流",
  "千桩沉坞起旧骨",
  "百骸续灯护南岸",
  "静泉药园查孢害",
  "旧铜炉腹验古砧",
  "回音矿廊截暗运",
  "归尘照隙辨真渡",
  "无声谷驿井修古泉",
  "沉灯旧城断暗栈",
  "断照镜窟辨伪讯",
  "旧铜衡下辩冤案",
  "轮回井畔解执汤",
  "炼魂炉火验煞源",
  "鬼门新亡护初程",
  "澄川尺水定潮患",
  "百骸成器祭古炉",
  "百坊修形辨假骨",
  "祭钱错递寻旧乡",
  "续灯护魂平药乱",
  "分芽会畔定苔盟",
  "寄身渡台断暗贩",
  "冷焰砂原寻寄灯",
  "阳世错祭惹魂争",
  "残魂托信寻故亲",
  "雾夜鬼市辨魂器",
  "失形游魂求补骨",
  "幽冥裂隙现阳音"
]);

// 引子只提供可发现范围，记录须由正文对应的变量更新确认。发现不创建历练。
function syncDiscoveredPlots(data, old, hint) {
  const event = data.事件;
  const discovered = new Set(Array.isArray(old?.事件?.已发现剧情) ? old.事件.已发现剧情 : []);
  if (DISCOVERABLE_PLOTS.has(hint) && Array.isArray(event.已发现剧情) && event.已发现剧情.includes(hint)) {
    discovered.add(hint);
  }
  // 已开幕的剧情由历练本身标识，不再占用待开幕列表。
  event.已发现剧情 = [...discovered].filter(name => DISCOVERABLE_PLOTS.has(name)
    && data.历练[name]?.类别 !== '剧情' && !hasCompletedEvent(event.已完成事件, name));
}

function syncFocusedPlotIndex(variables, previousVariables) {
  const data = variables?.stat_data, old = previousVariables?.stat_data;
  const event = data?.事件;
  if (!event) return;
  if (!isPlainRecord(data.历练)) data.历练 = {};
  const standalone = ['梦茧', '残简之秘'];
  // 独立阶段机的指针保存在事件本身；暂停后仍需能从原节点恢复。
  if (old?.事件?.聚焦模式 === '暂停' && old.事件.标题 === '梦茧') {
    const saved = old.事件.进度 || {};
    const progress = isPlainRecord(event.进度) ? event.进度 : {};
    for (const key of ['蛇', '蜈', '蝎', '蟾', '蛛', '夺舍解法', '丹药解法']) {
      if (Object.hasOwn(saved, key)) progress[key] = _.cloneDeep(saved[key]);
      else delete progress[key];
    }
    event.进度 = progress;
  }
  // User selection owns the mode; model updates never unlock pause.
  if (old?.事件?.聚焦模式) event.聚焦模式 = old.事件.聚焦模式;
  // 先执行一次性事件自动记账（暂停模式不影响独立小事件的自动记账与锁死）。
  const startedEpoch = dailyUpdateEpochs.get(variables);
  const sameChat = startedEpoch === undefined || startedEpoch === dailyChatEpoch;
  autoBookkeepOneTimeEvents(event, old?.事件, sameChat);
  const vars = sameChat ? getChatMetaVars() : null;
  const hint = vars?.[PLOT_HINT_VAR];
  if (vars) delete vars[PLOT_HINT_VAR];
  if (event.聚焦模式 === "暂停") {
    for (const name of Object.keys(FOCUSED_PLOT_PHASES)) {
      if (old?.历练?.[name]?.类别 === "剧情") data.历练[name] = _.cloneDeep(old.历练[name]);
      else if (data.历练?.[name]?.类别 === "剧情") delete data.历练[name];
    }
    // Pause freezes registered long plots only. Daily completion must still be saved.
    const completed = event.已完成事件 || [];
    event.已完成事件 = mergeCompletedEvents(
      old?.事件?.已完成事件,
      completed.filter(name => !Object.hasOwn(FOCUSED_PLOT_PHASES, name)
        && !standalone.includes(name) && !hasCompletedEvent(Object.keys(PLOT_COMPLETED_ALIASES), name)),
    );
    syncDiscoveredPlots(data, old, null);
    if (standalone.includes(old?.事件?.标题)) {
      Object.assign(event, { 标题: old.事件.标题, 阶段: old.事件.阶段, 开启: old.事件.开启 });
    } else Object.assign(event, { 标题: "", 阶段: "", 开启: false });
    return;
  }
  const selected = old?.事件?.标题;
  const manual = event.聚焦模式 === '手动';
  const locked = selected && (manual || old?.历练?.[selected]?.本幕进行中 === true);
  // 普通线只有上轮已发现并选中，才可首次建历练。引子不能在同轮开幕或归档。
  const protectedNames = Object.keys(FOCUSED_PLOT_PHASES).filter(name => {
    if (locked && name !== selected) return true;
    return DISCOVERABLE_PLOTS.has(name) && !old?.历练?.[name]
      && (name !== selected || !old?.事件?.已发现剧情?.includes(name));
  });
  if (protectedNames.length) {
    const protectedKeys = new Set(protectedNames.map(normalizeEventName));
    for (const [canonical, aliases] of Object.entries(PLOT_COMPLETED_ALIASES)) {
      if (protectedKeys.has(normalizeEventName(canonical))) {
        for (const alias of aliases) protectedKeys.add(normalizeEventName(alias));
      }
    }
    if (selected && !protectedNames.includes(selected)) {
      for (const key of getCompletedEventAliasSet(selected)) protectedKeys.delete(key);
    }
    event.已完成事件 = mergeCompletedEvents(old?.事件?.已完成事件,
      event.已完成事件.filter(name => !protectedKeys.has(normalizeEventName(name))));
    for (const name of protectedNames) {
      if (old?.历练?.[name]?.类别 === '剧情') data.历练[name] = _.cloneDeep(old.历练[name]);
      else if (data.历练[name]?.类别 === '剧情') delete data.历练[name];
    }
  }
  for (const [name, allowed] of Object.entries(FOCUSED_PLOT_PHASES)) {
    const task = data.历练?.[name];
    if (task?.类别 !== "剧情") continue;
    if (!task.阶段 && allowed.includes(task.幕次)) task.阶段 = task.幕次;
    // 已完成的长线严禁再次出现在历练中，确保全线严格一次性。
    if (hasCompletedEvent(event.已完成事件, name)) {
      delete data.历练[name];
      continue;
    }
    const previous = old?.历练?.[name];
    const from = allowed.indexOf(previous?.阶段 || previous?.幕次);
    const to = allowed.indexOf(task.阶段);
    const legalStep = !previous ? to === 0 : to === from ||
      (previous.本幕进行中 !== true && task.本幕进行中 === true && to === from + 1);
    if (!allowed.includes(task.阶段) || !legalStep) {
      console.warn('[剧情幕次] 拒绝未知或越级幕次：' + name + '/' + task.阶段);
      if (old?.历练?.[name]) data.历练[name] = _.cloneDeep(old.历练[name]);
      else delete data.历练[name];
    }
  }
  syncDiscoveredPlots(data, old, hint);
  if (locked && !standalone.includes(selected)) {
    event.标题 = selected;
  }
  if (event.标题 && hasCompletedEvent(event.已完成事件, event.标题)) {
    Object.assign(event, { 标题: '', 阶段: '', 开启: false });
    if (manual) event.聚焦模式 = '自动';
  }
  if (standalone.includes(event.标题)) return;
  // 手动选择或自由模式下明确追索已发现的引子，下一轮仍由调度器核验首幕门限。
  if (event.已发现剧情.includes(event.标题) && old?.事件?.已发现剧情?.includes(event.标题)) {
    event.阶段 = ''; event.开启 = false; return;
  }
  const current = data.历练?.[event.标题];
  if (current?.类别 === '剧情' && current.本幕进行中 === true && !hasCompletedEvent(event.已完成事件, event.标题)) {
    event.阶段 = current.阶段; event.开启 = true; return;
  }
  // The model has explicitly ended or archived the chapter. Do not infer completion from prose or keywords.
  const manualWaiting = event.聚焦模式 === '手动' && current?.类别 === '剧情'
    && old?.历练?.[event.标题]?.本幕进行中 !== true && !hasCompletedEvent(event.已完成事件, event.标题);
  if (manualWaiting) { event.阶段 = current.阶段; event.开启 = false; return; }
  const endedFocused = Boolean(event.标题 && FOCUSED_PLOT_PHASES[event.标题]);
  if (endedFocused) {
    Object.assign(event, { 标题: '', 阶段: '', 开启: false });
    if (event.聚焦模式 === '手动') event.聚焦模式 = '自动';
  }
  if (event.聚焦模式 !== '自动') return;
  const active = Object.keys(FOCUSED_PLOT_PHASES).find(name => {
    const task = data.历练?.[name];
    return task?.类别 === '剧情' && task.本幕进行中 === true && !hasCompletedEvent(event.已完成事件, name);
  });
  if (active) Object.assign(event, { 标题: active, 阶段: data.历练[active].阶段, 开启: true });
  else if (!event.标题 || Object.hasOwn(FOCUSED_PLOT_PHASES, event.标题))
    Object.assign(event, { 标题: '', 阶段: '', 开启: false });
}

$(() => {
  // 先注册预处理器,确保在 mvu_zod 的同名事件处理器之前执行
  eventOn("mag_command_parsed_for_zod", jsonPatchPreprocessor);
  registerMvuSchema(Schema);
  eventOn("mag_variable_update_started", trackDailyUpdate);
  eventOn("mag_variable_update_ended", syncFocusedPlotIndex);
  if (typeof tavern_events === "object" && tavern_events?.CHAT_CHANGED) {
    eventOn(tavern_events.CHAT_CHANGED, clearTriggeredDailyEvent);
  }
});
