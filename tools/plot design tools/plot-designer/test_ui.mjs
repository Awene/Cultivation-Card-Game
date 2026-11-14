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
let saved,exported,bindCount=0;
globalThis.fetch=async(url,options)=>{
 if(url==='/api/status')return {ok:true,json:async()=>({exportProtocol:'overwrite-csv-v1'})};
 if(url==='/api/bind-export'){bindCount++;return {ok:true,json:async()=>({path:'D:/test/original.csv',token:'test-token'})};}
 if(url==='/api/export'){assert.equal(options.headers['X-Export-Token'],'test-token');exported=options.body;return {ok:true};}
 if(options?.method==='POST'){saved=options.body;return {ok:true};}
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
assert.equal(new Set(parsed.rows.map(r=>r['剧情编号'])).size,2);
assert(parsed.rows.every(r=>r['剧情集名称']==='凡界故事集'&&r['剧情集批注']==='整包检查'));
assert.deepEqual(parsed.rows.filter(r=>r['剧情编号']==='FJ-WDZK').map(r=>[r['节点编号'],r['剧情批注']||'']),parseCSV(csv).rows.filter(r=>r['剧情编号']==='FJ-WDZK').map(r=>[r['节点编号'],r['剧情批注']||'']));
assert.equal(parsed.rows.at(-1)['剧情批注'],'仅第二条剧情');
await $('#export').onclick();assert.deepEqual(parseCSV(exported),parsed);assert.equal(bindCount,1);
await $('#export').onclick();assert.equal(bindCount,1);
$('#file').files=[{name:'another.csv',text:async()=>csv}];await $('#file').onchange();
await $('#export').onclick();assert.equal(bindCount,2);
console.log('PASS: legacy import, collection editing, add/edit second story, four-level notes, collapse/expand/search restore, all-story save/export.');
