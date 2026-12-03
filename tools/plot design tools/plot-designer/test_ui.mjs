// In-memory DOM harness: no browser, network, or author files are changed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseCSV} from './core.mjs';
class Element {
 constructor(tag='div'){this.tag=tag;this.children=[];this.value='';this.attrs={};this.style={};this.textContent='';const set=new Set();this.classList={add:x=>set.add(x),toggle:(x,on)=>on?set.add(x):set.delete(x),contains:x=>set.has(x)};}
 append(...items){this.children.push(...items);}
 replaceChildren(...items){this.children=items;}
 setAttribute(k,v){this.attrs[k]=v;}
 addEventListener(k,fn){this[k]=fn;}
 click(){this.onclick?.();}
 focus(){}
 showModal(){this.open=true;}
 close(){this.open=false;this.onclose?.();}
}
const ids=new Map();
globalThis.document={querySelector:s=>{if(!ids.has(s))ids.set(s,new Element());return ids.get(s);},createElement:t=>new Element(t)};
globalThis.window={addEventListener(){}};
const cache=new Map();globalThis.localStorage={getItem:k=>cache.get(k)||null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
globalThis.confirm=globalThis.prompt=()=>{throw Error('Native dialogs must not be used');};
const csv=fs.readFileSync(new URL('../../../Doc/世界书设定相关/凡界剧情.csv',import.meta.url),'utf8');
let saved,exported,bindCount=0,saveCount=0,bindReply,exportError;
globalThis.fetch=async(url,options)=>{
 if(url==='/api/status')return {ok:true,json:async()=>({exportProtocol:'overwrite-csv-v2'})};
 if(url==='/api/bind-export'){bindCount++;return {ok:true,json:async()=>bindReply??{path:'D:/test/original.csv',token:'test-token'}};}
 if(url==='/api/export'){
  assert.equal(options.headers['X-Export-Token'],'test-token');
  if(exportError)return {ok:false,status:409,text:async()=>exportError};
  exported=options.body;return {ok:true};
 }
 if(options?.method==='POST'){saveCount++;saved=options.body;return {ok:true};}
 return {ok:true,json:async()=>({name:'凡界剧情.csv',csv})};
};
await import('./app.mjs');await new Promise(r=>setImmediate(r));
const $=id=>ids.get(id);
const all=e=>[e,...e.children.flatMap(all)];
const buttons=id=>all($(id)).filter(e=>e.tag==='button');
const field=name=>all($('#form')).find(e=>e.name===name);
assert.equal($('#eyebrow').textContent,'多线总览 · COLLECTION');
assert.equal(buttons('#tree').filter(e=>e.textContent.includes('WDZK-01')).length,0);
field('剧情集名称').value='凡界故事集';field('剧情集名称').input();
$('#note').value='整包检查';$('#note').oninput();
const adding=$('#addStory').onclick();
assert.equal($('#editDialog').open,true);
$('#dialogValue').value='第二条故事';$('#dialogForm').onsubmit({preventDefault(){}});await adding;
const cancel=$('#addStory').onclick();$('#dialogCancel').onclick();await cancel;
assert.equal($('#title').textContent,'第二条故事');
assert.equal($('#title').textContent,'第二条故事');
field('剧情名称').value='第二条故事修订';field('剧情名称').input();
$('#note').value='仅第二条剧情';$('#note').oninput();
const addAct=buttons('#rowactions').find(e=>e.textContent==='＋ 新增幕');
const createAct=addAct.onclick();
assert.equal($('#dialogInputLabel').textContent,'幕次');assert.equal($('#dialogActName').hidden,false);
$('#dialogValue').value='第二幕';$('#dialogActName').value='暗潮辨毒';$('#dialogForm').onsubmit({preventDefault(){}});await createAct;
assert.equal(field('幕编号').value,'第二幕');assert.equal(field('幕名称').value,'暗潮辨毒');
buttons('#tree').find(e=>e.textContent.includes('第二条故事修订')).onclick();
const duplicateAct=buttons('#rowactions').find(e=>e.textContent==='＋ 新增幕').onclick();
$('#dialogValue').value='第二幕';$('#dialogActName').value='重复幕';$('#dialogForm').onsubmit({preventDefault(){}});await duplicateAct;
assert.equal($('#toast').textContent,'该幕编号已存在');
$('#expandAll').onclick();
assert(buttons('#tree').some(e=>e.textContent.includes('WDZK-01')));
$('#collapseAll').onclick();
assert(!buttons('#tree').some(e=>e.textContent.includes('WDZK-01')));
assert(buttons('#tree').some(e=>e.textContent.includes('第二条故事修订')));
$('#search').value='WDZK-01';$('#search').oninput();
assert(buttons('#tree').some(e=>e.textContent.includes('WDZK-01')));
$('#search').value='';$('#search').oninput();
assert(!buttons('#tree').some(e=>e.textContent.includes('WDZK-01')));
buttons('#tree').find(e=>e.textContent.includes('凡界故事集')).onclick();
assert.equal($('#note').value,'整包检查');
await $('#save').onclick();const parsed=parseCSV(saved);
assert.equal(new Set(parsed.rows.map(r=>r['剧情编号'])).size,new Set(parseCSV(csv).rows.map(r=>r['剧情编号'])).size+1);
assert(parsed.rows.every(r=>r['剧情集名称']==='凡界故事集'&&r['剧情集批注']==='整包检查'));
assert.deepEqual(parsed.rows.filter(r=>r['剧情编号']==='FJ-WDZK').map(r=>[r['节点编号'],r['剧情批注']||'']),parseCSV(csv).rows.filter(r=>r['剧情编号']==='FJ-WDZK').map(r=>[r['节点编号'],r['剧情批注']||'']));
assert.equal(parsed.rows.at(-1)['剧情批注'],'仅第二条剧情');
await $('#export').onclick();assert.deepEqual(parseCSV(exported),parsed);assert.equal(bindCount,1);
await $('#export').onclick();assert.equal(bindCount,1);
$('#file').files=[{name:'another.csv',text:async()=>csv}];await $('#file').onchange();
await $('#export').onclick();assert.equal(bindCount,2);
exportError='原文件已被其他程序修改';
await $('#export').onclick();
assert.match($('#exportPath').textContent,/导出失败：原文件已被其他程序修改.*已保存/);
exportError=null;
bindReply={cancelled:true};
const beforeCancel=saveCount;
await $('#export').onclick();
assert.equal($('#exportPath').textContent,'已取消导出，原 CSV 未覆盖');
assert.equal(saveCount,beforeCancel);
assert.equal($('#export').disabled,false);
bindReply={path:'D:/test/剧情设计.csv',token:'test-token',isWorkFile:true};
await $('#export').onclick();
assert.equal(saveCount,beforeCancel);
assert.match($('#exportPath').textContent,/^已覆盖：D:\/test\/剧情设计.csv/);
// Small collections create a complete pair and use their own grouping and notes.
const small=$('#addStory').onclick();$('#dialogValue').value='测试小事件集合';$('#dialogStoryType').value='小事件集合';$('#dialogForm').onsubmit({preventDefault(){}});await small;
assert.equal(field('事件规模').value,'小事件集合');
field('世界书路径').value='世界书/事件/凡界/南疆/五毒教/测试.txt';field('世界书路径').input();
const addShort=buttons('#rowactions').find(e=>e.textContent==='＋ 新增小事件').onclick();
assert.equal($('#dialogInputLabel').textContent,'小事件编号');
$('#dialogValue').value='TEST-2';$('#dialogActName').value='药庐问询';$('#dialogForm').onsubmit({preventDefault(){}});await addShort;
field('触发地点').value='五毒教百草坡';field('触发地点').input();
field('身份门限').value='五毒教弟子';field('身份门限').input();
field('境界门限').value='炼气期';field('境界门限').input();
assert.equal(field('小事件编号').value,'TEST-2');assert.equal(field('小事件名称').value,'药庐问询');assert(!field('幕编号'));
assert(!buttons('#rowactions').some(e=>e.textContent==='＋ 新增节点'));
$('#note').value='问询后结束不算接受';$('#note').oninput();
await $('#save').onclick();const mixed=parseCSV(saved),group=mixed.rows.filter(r=>r['剧情名称']==='测试小事件集合');
assert.equal(group.length,4);assert(group.every(r=>!r['幕编号']&&!r['幕名称']&&r['世界书路径'].endsWith('/测试.txt')));
assert.deepEqual(group.filter(r=>r['小事件编号']==='TEST-2').map(r=>r['节点类型']),['开始','结束']);
assert(group.filter(r=>r['小事件编号']==='TEST-2').every(r=>r['触发地点']==='五毒教百草坡'));
assert(group.find(r=>r['小事件编号']==='TEST-2'&&r['节点类型']==='开始')['进入条件'].includes('到达：五毒教百草坡'));
assert(group.find(r=>r['小事件编号']==='TEST-2'&&r['节点类型']==='开始')['进入条件'].includes('身份：五毒教弟子；境界：炼气期'));
assert(group.filter(r=>r['小事件编号']==='TEST-2').every(r=>r['身份门限']==='五毒教弟子'&&r['境界门限']==='炼气期'));
assert(group.filter(r=>r['小事件编号']==='TEST-2').every(r=>r['小事件批注']==='问询后结束不算接受'));
buttons('#overview').find(e=>all(e).some(x=>x.textContent===group.at(-1)['节点编号'])).onclick();
assert(!buttons('#rowactions').some(e=>['复制节点','删除节点'].includes(e.textContent)));
console.log('PASS: mixed collection import, long-line editing, short-event pairs, target paths, scoped notes, collapse/search, save/export and binding reset.');
