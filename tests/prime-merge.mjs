import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MESSAGE_MARKERS as m, processDestinedMessages, compactFinalizedMessages } from '../预设/本格修仙/脚本/消息后处理.js';

const read = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');
const preset = JSON.parse(read('../预设/本格修仙/本格修仙-test.json'));
const upstream = JSON.parse(read('../参考角色卡与预设/Prime-2.4.2.json'));
const entries = new Map(preset.prompts.map(p => [p.identifier, p]));
const enabled = new Set(preset.prompt_order[0].order.filter(p => p.enabled).map(p => entries.get(p.identifier)?.name));
assert.equal(entries.size, preset.prompts.length);
for (const item of preset.prompt_order[0].order) assert.ok(entries.has(item.identifier));
for (const [key, value] of Object.entries(upstream)) {
  if (!['prompts', 'prompt_order', 'extensions'].includes(key)) assert.deepEqual(preset[key], value, key);
}
for (const item of upstream.prompts.filter(p => p.name.startsWith('🔌') || p.name.startsWith('🧠'))) {
  assert.equal(entries.get(item.identifier)?.name, item.name);
}
assert.ok(enabled.has('🧭变量额外API(二选一)') && !enabled.has('🧭变量主API(二选一)'));
assert.ok(enabled.has('🎯 行动选项') && enabled.has('📋 回复摘要'));
const scripts = preset.extensions.tavern_helper.scripts;
assert.equal(scripts.filter(s => s.id === '3a01f9c2-f6e8-4754-ad75-347741051662' && s.enabled).length, 1);
assert.ok(!read('../本格修仙.yaml').match(/^      - 名称: 【本格修仙】(?:Unicode转码|总结)$/m));
const body = preset.prompts.find(p => p.name === '📚 最终输出格式').content.split('\n{{else}}\n').at(-1);
assert.match(body, /<recorder_body>\s*<now_plot>\s*<gametxt>\s*<tp>[\s\S]*?<\/gametxt>\s*{{getvar::摘要}}{{getvar::选项}}\s*<\/now_plot>\s*<\/recorder_body>\s*<recorder_after_format>/);
assert.equal(body.match(/<now_plot>/g).length, 1);

const msg = (role, content) => ({ role, content });
const image = { type: 'image_url', image_url: {url: 'data:image/png;base64,eA=='} };
const records = [
  msg('system', m.bodyStart + '\n<VOID_output_contract>\n<|命定_参考区|>\n<|命定_记忆区|>\n<historical_record>\n' + m.historyStart),
  msg('system', m.depth900), msg('assistant','blockReason: PROHIBITED_CONTENT'),
  msg('system', m.depth2),
  {...msg('user',[{type:'text',text:'我进山门'},image]),is_user:true}, msg('user','深度零注入'),
  msg('system',m.historyEnd+'\n</historical_record>\n<writing_guidance>\n<|命定_运行规则区|>\n<VOID_output_assembler>\n'+m.bodyEnd),
];
const messages = processDestinedMessages(records);
const parts = messages.flatMap(v => Array.isArray(v.content) ? v.content : [{type:'text',text:v.content}]);
const text = parts.filter(v => v.type === 'text').map(v => v.text).join('');
assert.match(text, /<Participant_input>\s*我进山门\s*<\/Participant_input>/);
assert.ok(!text.includes('PROHIBITED_CONTENT') && text.includes('深度零注入'));
assert.deepEqual(parts.filter(v => v.type === 'image_url'), [image]);
assert.equal(processDestinedMessages([msg('user','人物细化或后台总结')]), null);
const history = '<historical_record>\n甲\n\n\n乙\n</historical_record>';
const cleaned = compactFinalizedMessages([msg('user','<VOID_output_contract>\n<writing_guidance>\n'+history+'\n<VOID_output_assembler>\n\n\n结束')])[0].content;
assert.ok(cleaned.includes(history) && !cleaned.includes('assembler>\n\n\n'));
console.log('通过：Prime 标识和设置、本格输出、变量模式、助手注册、玩家附图、历史过滤与空行。');

