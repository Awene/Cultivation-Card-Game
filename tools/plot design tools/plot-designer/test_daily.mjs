// Offline template fixtures. These verify loading and prompt contracts, not model behavior.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const root=new URL('../../../',import.meta.url);
const source=fs.readFileSync(new URL('世界书/事件/五毒教/五毒教日常.txt',root),'utf8');
// The source uses plain EJS code blocks only; no escaped interpolation is emulated here.
function compile(template){
 let code='let out="";\n',last=0;
 for(const m of template.matchAll(/<%[_-]?([\s\S]*?)[_-]?%>/g)){
  code+='out+='+JSON.stringify(template.slice(last,m.index))+';\n'+m[1]+'\n';last=m.index+m[0].length;
 }
 return new Function('getMessageVar',code+'out+='+JSON.stringify(template.slice(last))+';return out;');
}
const renderTemplate=compile(source),renderDouble=compile(source+source);
const names=['五毒教入宗介绍','五毒分部','毒膳堂','蟾佩刮金','五部演武预告','断供'];
const places=['洞府','法坛','膳堂','账房','洞府','神木殿'];
const state=(i,mode='自动')=>({stat_data:{
 身份:[i===4?'五毒教天蜈部弟子':'五毒教外门弟子'],
 地点:{世界:'凡界',地域:'南疆五毒教',具体地点:places[i]},
 修炼进度:{境界:(i===1||i===4)?'筑基初期':i===5?'金丹初期':'炼气初期'},
 资源池:{气血:{现值:100}},
 事件:{聚焦模式:mode,标题:'万毒祖窟·噬心蛊鸣',阶段:'第二幕',开启:true,已完成事件:names.slice(0,i),进度:{}},
 历练:{'万毒祖窟·噬心蛊鸣':{阶段:'第二幕',本幕进行中:true}},
}});
const getter=data=>(path,options)=>path.split('.').reduce((x,k)=>x?.[k],data)??options?.defaults;
let fixtures=0;
for(let i=0;i<names.length;i++)for(const mode of ['自动','手动','暂停']){
 const data=state(i,mode),before=JSON.stringify(data),start=renderTemplate(getter(data));
 assert.equal((start.match(/<event>/g)||[]).length,1);
 assert(start.includes('[日常互动：'+names[i]+']'));assert(start.includes('节点类型: 开始'));
 assert(!start.includes('节点类型: 结束'));assert(!start.includes('<item_info>'));
 assert.equal(renderTemplate(getter(data)),start,'regeneration must not advance a read-only template');
 assert.equal(JSON.stringify(data),before,'rendering must not write state');
 data.stat_data.事件.进度.五毒教日常={名称:names[i],状态:'待回应'};
 data.stat_data.地点={世界:'凡界',地域:'中州',具体地点:'客栈'};data.stat_data.身份=['散修'];
 const end=renderTemplate(getter(data));
 assert.equal((end.match(/<event>/g)||[]).length,1);assert(end.includes('节点类型: 结束'));
 assert(!end.includes('节点类型: 开始'));assert(end.includes('第二次助手回复'));assert(end.includes('仅移除事件.进度.五毒教日常'));
 // Simulate only the documented bookkeeping result; this does not test an AI-generated Patch.
 delete data.stat_data.事件.进度.五毒教日常;data.stat_data.事件.已完成事件.push(names[i]);
 data.stat_data.地点={世界:'凡界',地域:'南疆五毒教',具体地点:places[i]};
 data.stat_data.身份=[i===4?'五毒教天蜈部弟子':'五毒教外门弟子'];
 assert(!renderTemplate(getter(data)).includes('[日常互动：'+names[i]+']'));
 assert.equal(data.stat_data.事件.标题,'万毒祖窟·噬心蛊鸣');
 assert(data.stat_data.历练['万毒祖窟·噬心蛊鸣'].本幕进行中);
 fixtures++;
}
assert.equal(renderTemplate(getter({stat_data:{身份:['散修'],地点:{具体地点:'荒野'}}})).trim(),'');
assert.equal((renderDouble(getter(state(0))).match(/<event>/g)||[]).length,2,'isolated scopes compile when concatenated');
const rules=fs.readFileSync(new URL('世界书/事件/[公共]开局剧情调度.ejs',root),'utf8');
assert(rules.includes('同轮最多一条长线与一个小事件'));
assert(rules.includes('日常不输出 <task_info>，长线开幕照常显示剧情面板'));
assert(!rules.includes('日常与长线本轮择一'));
console.log(`PASS: ${fixtures} start/end/archive fixtures across 6 events and 3 focus modes; pending after relocation, no restart, read-only regeneration, independent state and scoped panel contracts.`);

// Restore identity and realm qualification, keep health/previous-story/focus relaxed.
for(let i=0;i<names.length;i++)for(const mode of ['自动','手动','暂停']) {
 const d=state(i,mode);d.stat_data.资源池.气血.现值=1;
 assert(renderTemplate(getter(d)).includes('[日常互动：'+names[i]+']'));
 d.stat_data.身份=['散修'];
 assert(!renderTemplate(getter(d)).includes('[日常互动：'+names[i]+']'),'identity gate required');
 d.stat_data.身份=state(i).stat_data.身份;d.stat_data.修炼进度.境界='凡人';
 assert(!renderTemplate(getter(d)).includes('[日常互动：'+names[i]+']'),'realm gate required');
 d.stat_data.事件.进度.五毒教日常={名称:names[i],状态:'待回应'};
 d.stat_data.地点={世界:'凡界',地域:'中州',具体地点:'客栈'};
 assert(renderTemplate(getter(d)).includes('节点类型: 结束'),'ending ignores changed opening qualifications');
}
console.log('PASS: identity and realm restored; health and focus remain relaxed; pending endings survive relocation and qualification changes.');
const firstVisit = renderTemplate(getter(state(0)));
assert(firstVisit.includes('等待玩家主动回应') && firstVisit.includes('不提前发放洞府钥匙'));

