import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

// 使用相邻前端的依赖和角色卡实际后处理脚本，不接入酒馆。
const require = createRequire(new URL('../../tavern_helper_template-main/package.json', import.meta.url));
const metadata = {};
const ctx = vm.createContext({
  z: require('zod').z, _: require('lodash'), YAML: require('yaml'), console, $() {},
  window: { SillyTavern: { getContext: () => ({ chatMetadata: { variables: metadata } }) } },
});
const source = fs.readFileSync(new URL('../脚本/变量结构.js', import.meta.url), 'utf8');
vm.runInContext(source.replace(/^import .*;\r?\n/, '').replace('export const Schema', 'const Schema'), ctx);
const { settle, start, switchChat, schema, defaults, repair } = vm.runInContext(`({
  settle:syncFocusedPlotIndex, start:trackDailyUpdate, switchChat:clearTriggeredDailyEvent,
  schema:EventSchema, defaults:TOP_LEVEL_CONTAINER_DEFAULTS, repair:repairMissingSchemaContainers
})`, ctx);

const a = '桃源一梦换浮生', b = '沉郢九歌抢残简', c = '女娲止水镇鸿蒙';
const task = { 类别: '剧情', 阶段: '第一幕', 本幕进行中: true, 进展: '守岸' };
const base = () => ({ 历练:{}, 事件:{ 聚焦模式:'自动', 标题:'', 开启:false, 阶段:'', 已完成事件:[] } });
function run(old, hint, update) {
  const vars = { stat_data: structuredClone(old) };
  start(vars);
  metadata.本轮剧情引子 = hint;
  update(vars.stat_data.事件, vars.stat_data.历练);
  settle(vars, { stat_data: old });
  assert.equal(metadata.本轮剧情引子, undefined);
  return structuredClone(vars.stat_data);
}
assert.deepEqual([...schema.parse({}).已发现剧情], []);
const legacy = { stat_data:{...structuredClone(defaults), 姓名:'闻舟', 种族:'人族', 灵石:0, 事件:base().事件} };
repair(legacy);
assert.deepEqual([...legacy.stat_data.事件.已发现剧情], []);
const unseen = run(base(), b, () => {});
assert.deepEqual(unseen.事件.已发现剧情, []);
const found = run(unseen, b, (e, tasks) => {
  e.已发现剧情 = [b,b,c,'不存在','万毒祖窟噬心蛊鸣'];
  e.标题 = b;
  tasks[b] = { ...task };
  tasks[c] = { ...task };
  e.已完成事件.push(b);
});
assert.deepEqual(found.事件.已发现剧情, [b]);
assert.deepEqual(found.历练, {});
assert.equal(found.事件.标题, '');
assert.deepEqual(found.事件.已完成事件, []);
const target = run(found, a, e => { e.标题 = b; e.开启 = true; e.阶段 = '第三幕'; e.已发现剧情 = []; });
assert.equal(target.事件.标题, b);
assert.equal(target.事件.阶段, '');
assert.equal(target.事件.开启, false);
assert.deepEqual(target.事件.已发现剧情, [b]);
const pin = structuredClone(target);
pin.事件.聚焦模式 = '手动';
pin.历练[a] = { ...task };
const waiting = run(pin, c, (e, tasks) => {
  e.标题 = a; e.已完成事件.push(a); delete tasks[a]; e.已发现剧情.push(c);
});
assert.equal(waiting.事件.标题, b);
assert.deepEqual(waiting.事件.已发现剧情, [b,c]);
assert.deepEqual(waiting.历练[a], task);
assert.deepEqual(waiting.事件.已完成事件, []);
const opened = run(waiting, '', (e, tasks) => { tasks[b] = { ...task }; });
assert.deepEqual(opened.事件.已发现剧情, [c]);
assert.equal(opened.事件.开启, true);
assert.equal(opened.事件.标题, b);
const ended = run(opened, '', (e, tasks) => {
  tasks[b].本幕进行中 = false; e.标题 = ''; e.阶段 = ''; e.开启 = false;
});
assert.equal(ended.事件.聚焦模式, '自动');
assert.equal(ended.事件.标题, a);
assert.equal(ended.历练[b].本幕进行中, false);

const resumed = structuredClone(ended);
Object.assign(resumed.事件, {聚焦模式:'手动',标题:b,阶段:'第一幕',开启:false});
const mid = run(resumed, '', e => { e.标题 = a; });
assert.equal(mid.事件.标题, b);
assert.equal(mid.事件.开启, false);
const paused = structuredClone(opened);
paused.事件.聚焦模式 = '暂停';
metadata.本轮触发日常 = JSON.stringify({集合:'天玄剑宗日常',名称:'晨练纠腕',阶段:'start'});
const daily = run(paused, '天玄问剑照初心', (e, tasks) => {
  e.已发现剧情 = ['天玄问剑照初心']; e.聚焦模式 = '自动'; delete tasks[b];
});
assert.deepEqual(daily.事件.已发现剧情, [c]);
assert.equal(daily.事件.聚焦模式, '暂停');
assert.equal(daily.事件.进度.天玄剑宗日常.名称, '晨练纠腕');
assert.deepEqual(daily.历练, paused.历练);

const dream = base();
dream.事件.已完成事件 = ['梦茧'];
assert.deepEqual(run(dream, '五毒教梦茧', e => { e.已发现剧情 = ['五毒教梦茧']; }).事件.已发现剧情, []);
const alias = base();
alias.事件.标题 = '五毒教梦茧';
alias.历练.五毒教梦茧 = { ...task };
const archived = run(alias, a, (e, tasks) => { e.已完成事件 = ['梦茧']; delete tasks.五毒教梦茧; });
assert.deepEqual(archived.事件.已完成事件, ['梦茧']);
assert.equal(archived.事件.标题, '');

const stale = {stat_data:base()};
start(stale); switchChat();
metadata.本轮剧情引子 = c;
stale.stat_data.事件.已发现剧情 = [c];
settle(stale,{stat_data:base()});
assert.deepEqual([...stale.stat_data.事件.已发现剧情], []);
assert.equal(metadata.本轮剧情引子, c);
switchChat();
assert.equal(metadata.本轮剧情引子, undefined);
console.log('PASS: discovery schema, legacy repair, hint confirmation, manual/auto focus, chapter release, aliases, pause, daily and chat isolation');
