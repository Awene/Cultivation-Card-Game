// 单条或批量剧情世界书 .txt 静态合规与异步 EJS 语法自检脚本
// 支持检查包含 await getwi('[公共]统一剧情调度') 的异步 EJS 模板，并对照 CSV 核验节点覆盖率与运行契约。
//
// 用法（在 Cultivation-Card-Game 工程根目录运行）：
//   node .agents/skills/cultivation-event-authoring/scripts/check_event_txt.mjs --csv "tools/plot design tools/plot-designer/data/剧情设计.csv" --plot FJ-TXJZ-WJ
//   node .agents/skills/cultivation-event-authoring/scripts/check_event_txt.mjs --csv "tools/plot design tools/plot-designer/data/剧情设计.csv" --plots FJ-TXJZ-DAILY,FJ-TXJZ-WJ
//   node .agents/skills/cultivation-event-authoring/scripts/check_event_txt.mjs --csv "tools/plot design tools/plot-designer/data/剧情设计.csv" --all-existing

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function parseArgs(argv) {
  const opts = { csv: 'tools/plot design tools/plot-designer/data/剧情设计.csv', plots: [], allExisting: false, strictPatch: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--csv') opts.csv = argv[++i];
    else if (arg === '--plot') opts.plots.push(argv[++i]);
    else if (arg === '--plots') opts.plots.push(...String(argv[++i] || '').split(',').map(s => s.trim()).filter(Boolean));
    else if (arg === '--all-existing') opts.allExisting = true;
    else if (arg === '--strict-patch') opts.strictPatch = true;
    else if (arg === '-h' || arg === '--help') {
      console.log('Usage: node check_event_txt.mjs [--csv <path>] (--plot <ID> | --plots <ID1,ID2> | --all-existing) [--strict-patch]');
      process.exit(0);
    }
  }
  return opts;
}

// RFC 4180 CSV parser supporting multiline quoted fields and UTF-8 BOM
function parseCsv(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  if (!rows.length) return [];
  const headers = rows[0];
  return rows.slice(1).filter(r => r.some(cell => cell.trim() !== '')).map(r => {
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = r[idx] ?? ''; });
    return obj;
  });
}

function checkAsyncEjsSyntax(source) {
  const tag = /<%([_=\-#]?)([\s\S]*?)([_\-]?)%>/g;
  let match;
  let code = '';
  let tagCount = 0;
  let unclosedCheck = source.replace(tag, '');
  if (unclosedCheck.includes('<%') || unclosedCheck.includes('%>')) {
    return { ok: false, error: '检测到未闭合或错配的 EJS 标签 (<% 或 %>)' };
  }
  while ((match = tag.exec(source))) {
    tagCount += 1;
    const prefix = match[1];
    const body = match[2];
    if (prefix === '#') continue;
    if (prefix === '=' || prefix === '-') {
      code += `__out += (${body});\n`;
    } else {
      code += `${body}\n`;
    }
  }
  if (tagCount === 0) {
    return { ok: false, error: '文件中未检测到任何 EJS 标签，疑似纯文本覆盖丢失了运行外壳' };
  }
  try {
    // Compile inside an AsyncFunction so top-level `await getwi(...)` validates accurately
    new AsyncFunction('__out', 'getwi', 'getMessageVar', 'setLocalVar', 'setvar', code);
    return { ok: true, tagCount };
  } catch (err) {
    return { ok: false, error: `异步 EJS 语法编译失败: ${err.message}` };
  }
}

const PUNCT_RE = /[·・.\s/\\~：:，,。！？!?（）()\[\]【】]/;

function checkSinglePlot(plot, opts) {
  const errors = [];
  const warnings = [];
  const filePath = resolve(plot.path);

  if (!plot.path) {
    errors.push('CSV 缺少「世界书路径」');
    return { errors, warnings };
  }
  if (!existsSync(filePath)) {
    errors.push(`目标世界书文件不存在: ${plot.path}`);
    return { errors, warnings };
  }

  const source = readFileSync(filePath, 'utf8');
  if (source.trim().length < 200) {
    errors.push(`世界书内容过短 (${source.trim().length} 字符)，疑似未完整扩写`);
  }

  // 1. Async EJS syntax check
  const ejsRes = checkAsyncEjsSyntax(source);
  if (!ejsRes.ok) {
    errors.push(ejsRes.error);
  }

  // 2. Forbidden legacy tags & paths
  if (/<item_info\b/i.test(source)) {
    errors.push('检测到禁止写死的 <item_info> 面板标签（应改由 [物品功法生成规则] 现场生成）');
  }
  if (/<rule\s+ref=/i.test(source)) {
    errors.push('检测到禁止硬编码的 <rule ref="..."/> 标签（由规则路由插件按自然语言自动激活）');
  }
  if (/stat_data\.境界\.大境界/.test(source)) {
    errors.push('检测到历史错误路径 stat_data.境界.大境界（正确路径为 stat_data.修炼进度.境界）');
  }
  if (/必须总计输出\s*5\s*项|覆盖常规数量限制/.test(source)) {
    errors.push('检测到历史遗留的“强制输出 5 项选项”覆盖规则（选项应遵循全局规则）');
  }
  if (/\$\{[^}]{6,}\}/.test(source)) {
    warnings.push('检测到旧式 `${...}` 伪模板正文包裹，建议改为清爽中文正文');
  }
  if (/~1/.test(source) && !/严禁.*~1|写成\s*`?~1`?/.test(source)) {
    warnings.push('正文出现 ~1 字符，请确认非 JSONPatch 误转义路径');
  }

  // 3. Pure Chinese plot name check
  if (PUNCT_RE.test(plot.name)) {
    errors.push(`CSV 剧情名称含标点或空白: "${plot.name}"`);
  }

  // 4. CSV node ID coverage
  const missingNodes = plot.nodes.filter(n => !source.includes(n.id));
  if (missingNodes.length) {
    errors.push(`缺失 ${missingNodes.length} 个 CSV 节点编号: ${missingNodes.map(n => n.id).join(', ')}`);
  }

  // 5. Scale-specific runtime shell checks
  if (plot.scale === '大型长线') {
    if (!source.includes("[公共]统一剧情调度") || !/await\s+getwi\s*\(\s*['"]\[公共\]统一剧情调度['"]\s*\)/.test(source)) {
      errors.push("大型长线缺少标准统一调度器读取: await getwi('[公共]统一剧情调度')");
    }
    if (!/本线\s*&&\s*\(\s*本线\.active\s*\|\|\s*本线\.eligible\s*\)/.test(source)) {
      errors.push('大型长线缺少静默零注入守卫: if (本线 && (本线.active || 本线.eligible))');
    }
    const nameMatch = source.match(/const\s+本事件\s*=\s*['"]([^'"]+)['"]/);
    if (!nameMatch) {
      errors.push('大型长线缺少 `const 本事件 = \'...\'` 定义');
    } else if (nameMatch[1] !== plot.name) {
      errors.push(`本事件名 "${nameMatch[1]}" 与 CSV 剧情名称 "${plot.name}" 不一致`);
    }
    if (/大事件放行/.test(source)) {
      errors.push('检测到老一代 `大事件放行` 旧外壳，须整体替换为新版 [公共]统一剧情调度 标准外壳');
    }
    if (/phase\s*===\s*['"][A-Za-z0-9_-]+['"]/.test(source)) {
      errors.push('检测到英文幕次判断（phase === 英文编号），必须统一使用中文幕次（第一幕、第二幕…）');
    }

    // Check every act in CSV exists in 幕次说明 and phase branches
    for (const act of plot.acts) {
      if (!source.includes(`"${act}"`) && !source.includes(`'${act}'`)) {
        errors.push(`缺少幕次「${act}」的说明或判断块`);
      }
      const phaseRe = new RegExp(`本线\\.phase\\s*===\\s*['"]${act}['"]`);
      if (!phaseRe.test(source)) {
        errors.push(`缺少按幕加载分支: 本线.phase === '${act}'`);
      }
    }

    // Check JSONPatch exit contract & archiving
    const hasExitPatch = source.includes(`/历练/${plot.name}/本幕进行中`);
    if (plot.acts.length > 1 && !hasExitPatch) {
      const msg = `多幕长线未写出精确幕退出路径 /历练/${plot.name}/本幕进行中`;
      if (opts.strictPatch) errors.push(msg); else warnings.push(msg);
    }
    if (!/已完成事件|归档/.test(source)) {
      errors.push('长线终幕未写明全线归档 / 已完成事件收束说明');
    }
    if (!/<task_info>/.test(source)) {
      errors.push('大型长线未包含首次开场 <task_info> 剧情面板模板');
    }
    if (!/if\s*\(\s*!本线\.active\s*\)/.test(source)) {
      warnings.push('未检测到 `if (!本线.active)` 首次开场 <task_info> 防重复弹卡守卫');
    }
  } else if (plot.scale === '小事件集合') {
    if (!source.includes('本轮触发日常') || !source.includes('setLocalVar')) {
      errors.push('小事件集合缺少一次性确定性自动记账信号: setLocalVar(\'本轮触发日常\', ...)');
    }
    if (/阶段\s*:\s*['"]once['"]/.test(source)) {
      errors.push("检测到老一代一轮即结 `阶段: 'once'`，须迁移为标准两轮收束外壳（'start'/'end'）");
    }
    if (/!无大事件|标题\s*===\s*['"]['"]/.test(source)) {
      errors.push('检测到旧版长线互斥逻辑（无大事件 / 标题 === \'\'），新版小事件集合必须与长线并行、不受长线聚焦与暂停影响');
    }
    if (!/地点\.世界/.test(source) || !/地点\.地域/.test(source)) {
      errors.push('小事件集合缺少三层漏斗界域隔离检查（stat_data.地点.世界 与 stat_data.地点.地域）');
    }
    if (!source.includes(`stat_data.事件.进度.${plot.name}`) && !source.includes(`'stat_data.事件.进度.' + 集合名`)) {
      errors.push(`小事件集合未对齐待回应进度键: stat_data.事件.进度.${plot.name}`);
    }
    if (!/规范名/.test(source) || !/已做过/.test(source)) {
      errors.push('小事件集合缺少去标点规范名判重逻辑（规范名 / 已做过）');
    }
    const idxDone = source.indexOf('已做过(名称)');
    const idxPending = source.indexOf('待回应.名称');
    if (idxDone >= 0 && idxPending >= 0 && idxDone > idxPending) {
      errors.push('小事件门禁顺序错误：必须先判 `已做过(名称)` 再判 `待回应.名称`');
    }
    const startBranchCount = (source.match(/if\s*\(\s*!待回应\.名称\s*\)/g) || []).length;
    if (startBranchCount < plot.minis.length) {
      errors.push(`两轮小事件分支不足：CSV 有 ${plot.minis.length} 件小事，但仅检测到 ${startBranchCount} 处 \`if (!待回应.名称)\` 开始/结束分流`);
    }

    // Check every mini-event from CSV has a gate block
    for (const mini of plot.minis) {
      if (PUNCT_RE.test(mini.name)) {
        errors.push(`CSV 小事件名含标点或空白: "${mini.name}"`);
      }
      const gateRe = new RegExp(`门禁放行\\s*\\(\\s*['"]${mini.name}['"]\\s*\\)`);
      if (!gateRe.test(source)) {
        errors.push(`缺少标准两轮门禁调用: 门禁放行('${mini.name}')`);
      }
    }

    // Check no stray punctuated names inside 门禁放行(...)
    const gateCalls = [...source.matchAll(/门禁放行\s*\(\s*['"]([^'"]+)['"]/g)].map(m => m[1]);
    for (const callName of gateCalls) {
      if (PUNCT_RE.test(callName)) {
        errors.push(`门禁放行使用了含标点的旧事件名: "${callName}"（须改为纯汉字无标点）`);
      }
    }
  }

  return { errors, warnings };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const csvPath = resolve(opts.csv);
  if (!existsSync(csvPath)) {
    console.error(`CSV 文件不存在: ${csvPath}`);
    process.exit(2);
  }
  const rows = parseCsv(readFileSync(csvPath, 'utf8'));
  const plotMap = new Map();
  for (const r of rows) {
    const pid = (r['剧情编号'] || '').trim();
    if (!pid) continue;
    if (!plotMap.has(pid)) {
      plotMap.set(pid, {
        id: pid,
        name: (r['剧情名称'] || '').trim(),
        scale: (r['事件规模'] || '').trim(),
        region: (r['地区'] || '').trim(),
        path: (r['世界书路径'] || '').trim(),
        acts: [],
        minis: [],
        nodes: [],
      });
    }
    const p = plotMap.get(pid);
    const act = (r['幕编号'] || '').trim();
    if (act && !p.acts.includes(act)) p.acts.push(act);
    const miniId = (r['小事件编号'] || '').trim();
    const miniName = (r['小事件名称'] || '').trim();
    if (miniName && !p.minis.some(m => m.name === miniName)) {
      p.minis.push({ id: miniId, name: miniName });
    }
    const nid = (r['节点编号'] || '').trim();
    if (nid) p.nodes.push({ id: nid, type: (r['节点类型'] || '').trim() });
  }

  let targets = [];
  if (opts.allExisting) {
    targets = [...plotMap.values()].filter(p => p.path && existsSync(resolve(p.path)));
  } else if (opts.plots.length) {
    for (const id of opts.plots) {
      if (!plotMap.has(id)) {
        console.error(`CSV 中未找到剧情编号: ${id}`);
        process.exit(2);
      }
      targets.push(plotMap.get(id));
    }
  } else {
    console.error('请通过 --plot <ID>、--plots <ID1,ID2> 或 --all-existing 指定检查目标。');
    process.exit(2);
  }

  let passCount = 0;
  let failCount = 0;
  let warnCount = 0;
  for (const plot of targets) {
    const { errors, warnings } = checkSinglePlot(plot, opts);
    warnCount += warnings.length;
    if (errors.length === 0) {
      passCount += 1;
      console.log(`PASS  ${plot.id.padEnd(16)} (${plot.scale}) ${plot.name} -> ${plot.path}${warnings.length ? ` [${warnings.length} warn]` : ''}`);
      for (const w of warnings) console.log(`      WARN: ${w}`);
    } else {
      failCount += 1;
      console.log(`FAIL  ${plot.id.padEnd(16)} (${plot.scale}) ${plot.name} -> ${plot.path}`);
      for (const e of errors) console.log(`      ERR : ${e}`);
      for (const w of warnings) console.log(`      WARN: ${w}`);
    }
  }
  console.log(`\nSummary: ${targets.length} checked, ${passCount} PASS, ${failCount} FAIL, ${warnCount} WARN`);
  process.exit(failCount ? 1 : 0);
}

main();
