import assert from 'node:assert/strict';
import fs from 'node:fs';
import { renderPreset, assemblePreview, profiles } from '../备份/本格修仙预设-Prime2.4.2迁移前-20261210/模拟预设效果.mjs';
import { buildHeaderNoise } from '../备份/本格修仙预设-Prime2.4.2迁移前-20261210/脚本/头部噪声.js';

const source = fs.readFileSync(new URL('../备份/本格修仙预设-Prime2.4.2迁移前-20261210/脚本/消息分区.js', import.meta.url), 'utf8');
const { MESSAGE_MARKERS: M, MESSAGE_SLOTS: S, processCultivationMessages: process, installMessageProcessing: install } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const msg = (role, content, other = {}) => ({ role, content, ...other });
const text = content => typeof content === 'string' ? content : content.filter(part => part.type === 'text').map(part => part.text).join('');
function fixture() {
  return [
    msg('system', `头部\n${M.bodyStart}\n世界\n记忆：${S.memory}\n参考：${S.reference}\n${M.historyStart}`, { name: 'header' }),
    msg('system', '远期记忆'),
    msg('user', '远期行动'),
    msg('system', M.depth900),
    msg('system', '功法资料'),
    msg('assistant', '<gametxt><now_plot>旧剧情</now_plot></gametxt>'),
    msg('user', '上一轮行动'),
    msg('system', M.depth2),
    msg('system', '本轮路由规则'),
    msg('assistant', '上轮回复'),
    msg('user', '本轮行动'),
    msg('system', `${M.historyEnd}\n运行：${S.rules}\n输出契约\n${M.bodyEnd}\n尾部`),
  ];
}

const original = fixture(), snapshot = structuredClone(original);
const result = process(original);
assert.deepEqual(original, snapshot, '纯函数不能改动输入');
assert.deepEqual(result.map(m => m.role), ['system', 'user', 'system']);
assert.equal(result[0].name, 'header');
assert.equal(result[0].content, '头部');
assert.equal(result[2].content, '尾部');
const body = result[1].content;
for (const item of ['记忆：远期记忆', '参考：功法资料', '运行：本轮路由规则', 'Participant: 远期行动', 'Participant: 上一轮行动', 'Recorder: 上轮回复', 'Participant:<Participant_input>\n本轮行动\n</Participant_input>']) assert.ok(body.includes(item), item);
assert.ok(body.indexOf('参考：功法资料') < body.indexOf('Participant: 远期行动'));
assert.ok(body.indexOf('运行：本轮路由规则') > body.indexOf('</Participant_input>'));
assert.equal(body.match(/<Participant_input>/g)?.length, 1);
assert.ok(body.includes('<gametxt><now_plot>旧剧情</now_plot></gametxt>'), '历史格式由原生正则负责');
assert.ok(!body.includes('<|本格_'));
assert.equal(process(result), null, '已组装消息不能重复处理');

for (const content of ['总结这些消息', '生成世界书', '更新变量', '用户写的 Participant: 文本']) {
  const request = [msg('user', content)], copy = structuredClone(request);
  assert.equal(process(request), null);
  assert.deepEqual(request, copy);
}
assert.equal(process(undefined), null);

const media = fixture();
const attachment = { type: 'image_url', image_url: { url: 'data:image/png;base64,AA==', detail: 'high' } };
media[10].content = [{ type: 'text', text: '查看附件', cache_control: { type: 'ephemeral' } }, attachment];
const mediaResult = process(media)[1].content;
assert.ok(Array.isArray(mediaResult));
assert.deepEqual(mediaResult.find(p => p.type === 'image_url'), attachment);
assert.deepEqual(mediaResult.find(p => p.cache_control)?.cache_control, { type: 'ephemeral' });
assert.ok(text(mediaResult).includes('Participant:<Participant_input>\n查看附件\n</Participant_input>'));
mediaResult.find(p => p.type === 'image_url').image_url.url = 'changed';
assert.equal(attachment.image_url.url, 'data:image/png;base64,AA==');

const continuing = fixture();
const denial = 'blockReason: PROHIBITED_CONTENT\nblockReasonMessage: The prompt could not be submitted.';
for (const metadata of [true, false]) {
  const round = fixture();
  round.splice(10, 1, ...(metadata ? [msg('user', '前置注入')] : []),
    msg('user', [{ type: 'text', text: '去找师父' }, attachment], metadata ? { message_id: 0 } : {}),
    msg('user', '请附上时辰'));
  for (const tail of [[], [msg('assistant', '续写起点')]]) {
    const render = process([...round.slice(0, -1), ...tail, round.at(-1)])[1].content;
    assert.equal(text(render).match(/<Participant_input>([\s\S]*?)<\/Participant_input>/)[1].trim(), '去找师父');
    assert.deepEqual(render.find(part => part.type === 'image_url'), attachment);
  }
}
const retry = fixture();
const consecutive = fixture();
consecutive.splice(10, 0, msg('user', '上条玩家发言'));
consecutive.splice(12, 0, msg('user', '附加要求'));
assert.ok(process(consecutive, '本轮行动')[1].content.includes('<Participant_input>\n本轮行动\n'));
retry.splice(11, 0, msg('assistant', denial), msg('user', '再次出发'));
const retried = process(retry)[1].content;
assert.ok(!retried.includes('blockReason') && retried.includes('<Participant_input>\n再次出发\n'));
retry[11] = msg('assistant', '<now_plot>屏幕上写着 ' + denial + '</now_plot>');
assert.ok(process(retry)[1].content.includes('blockReasonMessage'));
retry[10] = msg('user', denial);
assert.ok(process(retry)[1].content.includes('Participant: ' + denial));
continuing.splice(11, 0, msg('assistant', '续写起点'));
assert.ok(process(continuing)[1].content.includes('</Participant_input>\n\nRecorder: 续写起点'));
const emptyHistory = [msg('system', `${M.bodyStart}${S.memory}${S.reference}${M.historyStart}${M.depth900}${M.depth2}${M.historyEnd}${S.rules}空开局${M.bodyEnd}`)];
assert.equal(process(emptyHistory)[0].content, '空开局');
const preserved = fixture();
preserved[10].content = '段一\n\n\n段二';
assert.ok(process(preserved)[1].content.includes('段一\n\n\n段二'), '不压缩玩家正文空行');

for (const merged of [false, true]) {
  const extended = fixture();
  extended.at(-1).content = extended.at(-1).content.replace(`\n${M.bodyEnd}\n尾部`, '');
  if (merged) extended.at(-1).content += `\n\n附加噪声\n${M.bodyEnd}`;
  else extended.push(msg('system', '附加噪声'), msg('system', M.bodyEnd));
  extended.push(msg('user', '模型尾部'));
  const snapshot = structuredClone(extended), output = process(extended);
  assert.deepEqual(extended, snapshot);
  assert.deepEqual(output.map(m => m.role), ['system', 'user', 'user']);
  assert.ok(output[1].content.endsWith('输出契约\n\n附加噪声'));
  assert.equal(output[2].content, '模型尾部');
  assert.equal(process(output), null);
}
const duplicateBody = [...fixture(), msg('system', `${M.bodyStart}\n噪声\n${M.bodyEnd}`)];
assert.throws(() => process(duplicateBody), /边界重复或顺序错误/, '第二组正文边界仍应被拦截');

const noiseName = '防截断噪声（预设被路由或截断使用）';
const noise = fs.readFileSync(new URL('../Doc/04-辅助工具与样例/noise_L04000_fixed.txt', import.meta.url), 'utf8').replace(/\r\n/g, '\n').trim();
for (const profile of profiles) {
  for (const enabled of [false, true]) {
    const rendered = renderPreset({ profile, toggles: { [noiseName]: enabled } });
    const raw = rendered.entries.map(entry => entry.content).join('\n');
    for (const marker of Object.values(M)) assert.equal(raw.split(marker).length - 1, 1, '无论开关都只有一组分区边界');
    const output = assemblePreview(rendered.entries);
    const all = output.map(m => text(m.content)).join('\n');
    assert.equal(output.at(-1).role, 'user', `${profile} 仍以用户消息结尾`);
    assert.equal(all.includes(noise), enabled, '原文件完整出现且只在开启时注入');
    assert.equal(all.split('【噪声段 01/60】').length - 1, enabled ? 1 : 0);
    assert.ok(!all.includes('{{random') && !all.includes('<|本格_'), '宏与分区标记无残留');
    if (enabled) {
      const noiseMessage = output.find(m => text(m.content).includes(noise));
      assert.equal(noiseMessage.role, 'user');
      assert.ok(text(noiseMessage.content).endsWith(noise), '噪声在正文提示词末尾');
      assert.ok(text(noiseMessage.content).indexOf('</output_template>') < text(noiseMessage.content).indexOf(noise));
    }
  }
}
const defaultPreset = renderPreset();
assert.equal(defaultPreset.config.提示词.find(item => item.名称 === noiseName)?.启用, false);
const names = defaultPreset.config.提示词.map(item => item.名称);
assert.equal(names.indexOf(noiseName), names.indexOf('📚 最终输出格式') + 1);
assert.equal(names.indexOf('📚 正文结束'), names.indexOf(noiseName) + 1);
assert.throws(() => assemblePreview(renderPreset({ toggles: { '📚 正文结束': false } }).entries), /缺少「正文结束」/);
const headerName = '⚙️ 头部输入噪声（Prime方式）';
assert.equal(defaultPreset.config.提示词.find(item => item.名称 === headerName)?.启用, false);
assert.equal(names.indexOf(headerName), names.indexOf('⚙️语言字数设置') + 1);
const headerSettings = { 模式: 'fixed', 段数: 10, 固定种子: 'integration-check' };
const headerText = buildHeaderNoise(headerSettings);
for (const profile of profiles) {
  for (const mode of ['main', 'extra']) {
    for (const enabled of [false, true]) {
      const rendered = renderPreset({ profile, mode, headerNoise: headerSettings,
        toggles: { [headerName]: true, [noiseName]: enabled } });
      const output = assemblePreview(rendered.entries);
      assert.equal(output[0].role, 'system');
      assert.equal(text(output[0].content), headerText, '随机头部在所有模型说明之前');
      assert.equal(output.at(-1).role, 'user');
      const all = output.map(m => text(m.content)).join('\n');
      assert.equal(all.split(headerText).length - 1, 1);
      assert.equal(all.includes(noise), enabled);
      assert.ok(!all.includes('{{') && !all.includes('<%') && !all.includes('<|本格_'), '无未展开的宏、模板或分区标记');
    }
  }
}

for (const marker of Object.values(M)) {
  const missing = fixture().map(m => ({ ...m, content: m.content.replace(marker, '') }));
  assert.throws(() => process(missing), /本格消息分区/);
  const duplicate = fixture().map(m => ({ ...m, content: m.content.replace(marker, marker + marker) }));
  assert.throws(() => process(duplicate), /边界重复或顺序错误/);
}
for (const slot of Object.values(S)) {
  for (const replacement of ['', slot + slot]) {
    const broken = fixture().map(m => ({ ...m, content: m.content.replace(slot, replacement) }));
    assert.throws(() => process(broken), /应出现一次/);
  }
}
const tool = fixture();
tool.splice(10, 0, msg('tool', '工具结果', { tool_call_id: '1' }));
assert.throws(() => process(tool), /工具消息/);

function bus() {
  const handlers = new Map();
  const off = (event, callback) => handlers.set(event, (handlers.get(event) ?? []).filter(fn => fn !== callback));
  const on = (event, callback) => handlers.set(event, [...(handlers.get(event) ?? []), callback]);
  const last = (event, callback) => { off(event, callback); on(event, callback); };
  const emit = async (event, ...args) => { for (const callback of [...(handlers.get(event) ?? [])]) await callback(...args); };
  return { on, off, last, emit, handlers };
}
const events = Object.fromEntries(['GENERATE_AFTER_DATA', 'CHAT_COMPLETION_SETTINGS_READY', 'GENERATION_AFTER_COMMANDS', 'OAI_PRESET_CHANGED_AFTER'].map(key => [key, key]));
const eventBus = bus(), notifications = [];
let active = true;
const instance = install({ ...eventBus, events, active: () => active, notify: message => notifications.push(message) });
// 即使模板扩展较晚加载，每轮仍先展开 EJS，再执行消息分区。
eventBus.on(events.CHAT_COMPLETION_SETTINGS_READY, data => {
  for (const message of data.messages) if (typeof message.content === 'string') message.content = message.content.replace('<%= 本轮规则 %>', 'EJS规则已展开');
});
const request = { messages: fixture(), type: 'normal', stop: ['已有停止词'], assistant_prefill: '连接预填充' };
request.messages[8].content = '<%= 本轮规则 %>';
await eventBus.emit(events.GENERATION_AFTER_COMMANDS);
await eventBus.emit(events.GENERATE_AFTER_DATA, { prompt: request.messages }, false);
assert.equal(request.messages.length, fixture().length, '实际请求不能在 EJS 前合并角色');
await eventBus.emit(events.CHAT_COMPLETION_SETTINGS_READY, request);
assert.equal(request.messages.length, 3);
assert.ok(request.messages[1].content.includes('运行：EJS规则已展开'));
assert.deepEqual(request.stop, ['已有停止词']);
assert.equal(request.assistant_prefill, '连接预填充');
assert.doesNotThrow(() => JSON.stringify(request));

const preview = { prompt: fixture() };
await eventBus.emit(events.GENERATE_AFTER_DATA, preview, true);
assert.equal(preview.prompt.length, 3);
const invalid = { messages: fixture().slice(0, -1) };
await eventBus.emit(events.CHAT_COMPLETION_SETTINGS_READY, invalid);
assert.equal(notifications.length, 1);
assert.throws(() => JSON.stringify(invalid), /本格消息分区/);
const auxiliary = { messages: [msg('user', '总结')] };
await eventBus.emit(events.CHAT_COMPLETION_SETTINGS_READY, auxiliary);
assert.equal(JSON.stringify(auxiliary), '{"messages":[{"role":"user","content":"总结"}]}');
active = false;
await eventBus.emit(events.OAI_PRESET_CHANGED_AFTER);
const afterSwitch = { messages: fixture() };
await eventBus.emit(events.CHAT_COMPLETION_SETTINGS_READY, afterSwitch);
assert.equal(afterSwitch.messages.length, fixture().length);
instance.dispose();
assert.equal((eventBus.handlers.get(events.GENERATE_AFTER_DATA) ?? []).length, 0);
assert.equal((eventBus.handlers.get(events.CHAT_COMPLETION_SETTINGS_READY) ?? []).length, 1, '卸载保留其他扩展监听');

console.log('消息分区回归通过：七段三槽、附加噪声与四模型开关、历史与多模态、EJS时序、辅助API透传、结构错误阻断、卸载。');
