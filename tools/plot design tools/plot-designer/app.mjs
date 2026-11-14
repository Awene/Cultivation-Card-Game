import {BASE,EXTRA,BUNDLE,STORY,ACT,parseCSV,stringifyCSV,issues} from './core.mjs';
const $=s=>document.querySelector(s), el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
let rows=[],headers=[...BASE,...EXTRA],selection=null,filename='剧情设计.csv',dirty=false,timer,exportBinding=null,exporting=false;
const opened=new Set(['bundle']);
const storyKey=s=>'story:'+s;
const actKey=(s,a)=>'act:'+JSON.stringify([s,a]);
const uid=()=>crypto.randomUUID();
function toast(s){$('#toast').textContent=s;$('#toast').style.display='block';clearTimeout(timer);timer=setTimeout(()=>$('#toast').style.display='none',4000);}
function mark(){dirty=true;$('#status').textContent='有未保存到文件的修改 · 浏览器草稿已暂存';try{localStorage.setItem('plot-designer-draft-v1',JSON.stringify({rows,headers,filename,time:Date.now()}));}catch{$('#status').textContent='草稿存储不可用，请及时保存或导出';}}
const storyRows=s=>rows.filter(r=>r['剧情编号']===s);
const actRows=(s,a)=>storyRows(s).filter(r=>(r['幕编号']||'')===a);
const current=()=>selection?.type==='bundle'?rows[0]:rows.find(r=>r._uid===selection?.uid);
function selectedRows(){const r=current();if(!r)return [];return selection.type==='bundle'?rows:selection.type==='story'?storyRows(r['剧情编号']):selection.type==='act'?actRows(r['剧情编号'],r['幕编号']||''):[r];}
function choose(type,r){selection={type,uid:r?._uid};if(r&&type!=='bundle'){opened.add('bundle');opened.add(storyKey(r['剧情编号']));if(type==='node'||type==='act')opened.add(actKey(r['剧情编号'],r['幕编号']||''));}render();}
function load(text,name){const parsed=parseCSV(text);rows=parsed.rows.map(r=>({...r,_uid:uid()}));headers=[...parsed.headers,...[...BASE,...EXTRA].filter(h=>!parsed.headers.includes(h))];filename=name;exportBinding=null;$('#exportPath').textContent='尚未绑定原 CSV；首次导出时选择';for(const [k,v] of [['剧情集编号','COLLECTION-1'],['剧情集名称',name.replace(/\.csv$/i,'')]])if(rows.every(r=>!r[k]))rows.forEach(r=>r[k]=v);opened.clear();opened.add('bundle');selection={type:'bundle',uid:rows[0]?._uid};dirty=false;render();$('#status').textContent='已载入 · '+rows.length+' 个节点';}
function ask(message, input=false, act=false){
 const dialog=$('#editDialog'),form=$('#dialogForm'),value=$('#dialogValue'),name=$('#dialogActName');
 $('#dialogTitle').textContent=message;$('#dialogInputLabel').textContent=act?'幕次':'名称或编号';$('#dialogInputLabel').hidden=!input;value.hidden=!input;value.required=input;value.value='';value.placeholder=act?'例如：第二幕':'';
 $('#dialogActNameLabel').hidden=!act;name.hidden=!act;name.required=act;name.value='';
 return new Promise(resolve=>{let result=null;form.onsubmit=e=>{e.preventDefault();if(input&&!value.value.trim()){value.focus();return;}if(act&&!name.value.trim()){name.focus();return;}result=act?{id:value.value.trim(),name:name.value.trim()}:input?value.value.trim():true;dialog.close();};$('#dialogCancel').onclick=()=>dialog.close();dialog.onclose=()=>{form.onsubmit=null;dialog.onclose=null;resolve(result);};dialog.showModal();if(input)value.focus();});
}
async function canReplace(){return !dirty||await ask('当前修改尚未保存到工作文件。确定替换当前内容？建议先保存或导出 CSV。');}
function treeLine(box,type,r,label,key,hasChildren,selected){
 const line=el('div','tree-line '+type);if(selected)line.classList.add('active');
 if(hasChildren){const toggle=el('button','toggle',opened.has(key)?'▾':'▸');toggle.type='button';toggle.setAttribute('aria-label',(opened.has(key)?'收起':'展开')+label);toggle.setAttribute('aria-expanded',String(opened.has(key)));toggle.onclick=()=>{opened.has(key)?opened.delete(key):opened.add(key);renderTree();};line.append(toggle);}else line.append(el('span','tree-spacer'));
 const button=el('button','tree-label',label);button.type='button';button.onclick=()=>choose(type,r);line.append(button);box.append(line);
}
function renderTree(){
 const box=$('#tree');box.replaceChildren();const q=$('#search').value.trim().toLowerCase();
 treeLine(box,'bundle',rows[0],(rows[0]?.['剧情集名称']||'当前剧情集')+' · '+new Set(rows.map(r=>r['剧情编号'])).size+' 条剧情','bundle',true,selection?.type==='bundle');
 if(!q&&!opened.has('bundle'))return;
 for(const sid of new Set(rows.map(r=>r['剧情编号']))){
  const group=storyRows(sid),matches=group.filter(r=>!q||Object.entries(r).some(([k,v])=>k!=='_uid'&&String(v).toLowerCase().includes(q)));if(!matches.length)continue;
  const first=group[0],sk=storyKey(sid);
  treeLine(box,'story',first,(first['剧情名称']||'未命名剧情')+' · '+group.length+' 节点',sk,true,selection?.type==='story'&&current()?.['剧情编号']===sid);
  if(!q&&!opened.has(sk))continue;
  for(const aid of new Set(matches.map(r=>r['幕编号']||''))){const a=actRows(sid,aid)[0],ak=actKey(sid,aid);
   treeLine(box,'act',a,`${aid||'未分幕'} · ${a['幕名称']||'节点集合'}`,ak,true,selection?.type==='act'&&current()?.['剧情编号']===sid&&(current()?.['幕编号']||'')===aid);
   if(!q&&!opened.has(ak))continue;
   for(const r of matches.filter(r=>(r['幕编号']||'')===aid))treeLine(box,'node',r,`${r['节点编号']||'未编号'} · ${r['节点类型']||'未分类'}${r['节点批注']?' ◦':''}`,null,false,selection?.type==='node'&&selection.uid===r._uid);
  }
 }
}
function action(text,fn,cls){const b=el('button',cls,text);b.type='button';b.onclick=fn;$('#rowactions').append(b);}
function update(k,v){const group=selectedRows();group.forEach(r=>r[k]=v);mark();renderTree();const r=current(),type=selection.type;$('#title').textContent=type==='bundle'?r['剧情集名称']||'未命名剧情集':type==='story'?r['剧情名称']||'未命名剧情':type==='act'?r['幕名称']||'未分幕':r['节点编号']||'未编号节点';renderWarnings();}
function renderWarnings(){const list=issues(rows);$('#warnings').replaceChildren();if(list.length){const w=el('div','warn','需要核对（仍可保存，防止丢失工作）：\n'+list.slice(0,12).join('\n')+(list.length>12?'\n……共 '+list.length+' 项':''));$('#warnings').append(w);}}
const hints={'剧情编号':'同一剧情的所有节点共用此编号。修改仅统一本剧情，不自动改写其他单元格中的文字引用。','幕编号':'无分幕的小事件可留空。幕内允许多轮交互，不把每次问询变成新幕。','节点编号':'供作者连接节点。改名后请同时核对其他节点的后续引用。','分支与后续节点':'每条路线独占一行，例如：选择压制 → WDZK-06；未决定 → 留在本节点。','剧情入口类型':'选择专属开局时，还需在剧情计划中核对初始化、首幕呈现与交接。'};
function field(k,container,large=false){const wrap=el('div','field'+(large?' wide':'')),label=el('label','',k),id='f-'+headers.indexOf(k);label.htmlFor=id;wrap.append(label);const opts=k==='节点类型'?['开始','中间','分支','结束']:k==='事件规模'?['小事件','大型长线']:k==='剧情入口类型'?['','普通触发','专属开局','开局或普通触发']:null;const r=current(),group=selectedRows(),value=r[k]||'';let input;if(opts){input=el('select');for(const v of new Set([...opts,value])){const o=el('option','',v||'尚未设置');o.value=v;input.append(o);}input.value=value;}else {input=el(large?'textarea':'input');input.value=value;if(large)input.rows=['节点内容','分支与后续节点'].includes(k)?6:4;}input.id=id;input.name=k;input.addEventListener('input',()=>update(k,input.value));wrap.append(input);if(group.some(x=>(x[k]||'')!==value)){wrap.append(el('p','hint','此字段在组内有不同值；此处显示首条记录，编辑后才统一。'));}if(hints[k])wrap.append(el('p','hint',hints[k]));container.append(wrap);}
function section(title){const s=el('section','section');s.append(el('h2','',title));const fields=el('div','fields');s.append(fields);$('#form').append(s);return fields;}
function render(){renderTree();$('#filename').textContent=filename+' · '+new Set(rows.map(r=>r['剧情编号'])).size+' 条剧情 / '+rows.length+' 个节点';$('#form').replaceChildren();$('#rowactions').replaceChildren();$('#overview').replaceChildren();renderWarnings();const r=current();$('#empty').hidden=!!r;$('#note').disabled=!r;if(!r){$('#title').textContent='从一个故事开始';$('#breadcrumb').textContent='剧情工坊';$('#note').value='';return;}
 const type=selection.type;$('#breadcrumb').textContent=[r['剧情集名称'],type!=='bundle'?r['剧情名称']:null,!['story','bundle'].includes(type)?(r['幕名称']||'未分幕'):null,type==='node'?r['节点编号']:null].filter(Boolean).join(' / ');$('#eyebrow').textContent={bundle:'多线总览 · COLLECTION',story:'故事总览 · STORY',act:'幕次设计 · CHAPTER',node:'节点设计 · NODE'}[type];$('#title').textContent=type==='bundle'?r['剧情集名称']||'未命名剧情集':type==='story'?r['剧情名称']||'未命名剧情':type==='act'?r['幕名称']||'未分幕':r['节点编号']||'未编号节点';
 if(type==='bundle'){action('＋ 新增剧情',addStory);action('导出并覆盖原 CSV',exportBundle);const f=section('剧情集信息');BUNDLE.filter(k=>k!=='剧情集批注').forEach(k=>field(k,f,k==='剧情集说明'));cards([...new Set(rows.map(r=>r['剧情编号']))].map(id=>{const list=storyRows(id),first=list[0];return {r:first,type:'story',label:first['事件规模']||'剧情',title:first['剧情名称']||id,desc:new Set(list.map(r=>r['幕编号']||'')).size+' 幕 · '+list.length+' 节点'+(first['剧情批注']?' · 有作者批注':'')};}));}
 else if(type==='story'){action('＋ 新增幕',addAct);const f=section('剧情基本信息');STORY.forEach(k=>field(k,f,['关联人物','关联宗门或势力'].includes(k)));cards([...new Set(storyRows(r['剧情编号']).map(x=>x['幕编号']||''))].map(a=>({r:actRows(r['剧情编号'],a)[0],type:'act',label:a||'未分幕',title:actRows(r['剧情编号'],a)[0]['幕名称']||'节点集合',desc:actRows(r['剧情编号'],a).length+' 个节点'})));}
 else if(type==='act'){action('＋ 新增节点',addNode);const f=section('幕次信息');ACT.forEach(k=>field(k,f));$('#form').append(el('p','hint','幕的进入与退出条件可在各节点中编写；这里不会自动改变节点内容。'));cards(selectedRows().map(x=>({r:x,type:'node',label:x['节点类型'],title:x['节点编号'],desc:(x['节点内容']||'尚未填写节点内容').slice(0,100)})));}
 else{action('↑ 上移',()=>move(-1));action('↓ 下移',()=>move(1));action('复制节点',duplicate);const f=section('节点身份');['节点编号','节点类型'].forEach(k=>field(k,f));const g=section('情境与推进');['进入条件','节点内容','玩家决定与停笔点','完成或退出标志','分支与后续节点','奖励及后果','扩写约束'].forEach(k=>field(k,g,true));const unknown=headers.filter(k=>![...BASE,...EXTRA].includes(k));if(unknown.length){const u=section('导入文件的其他字段');unknown.forEach(k=>field(k,u,true));}}
 if(type!=='bundle')action({story:'删除剧情',act:'删除本幕',node:'删除节点'}[type],remove,'danger');const noteKey={bundle:'剧情集批注',story:'剧情批注',act:'幕批注',node:'节点批注'}[type];$('#noteLabel').textContent={bundle:'整份剧情集的意见',story:'整条剧情的意见',act:'当前幕的意见',node:'当前节点的意见'}[type];$('#note').value=r[noteKey]||'';$('#note').classList.toggle('hasnote',!!r[noteKey]);$('#note').oninput=()=>{update(noteKey,$('#note').value);$('#note').classList.toggle('hasnote',!!$('#note').value);};}
function cards(items){const grid=el('div','cards');for(const x of items){const b=el('button','card');b.type='button';b.append(el('span','badge',x.label),el('strong','',x.title),el('p','',x.desc));b.onclick=()=>choose(x.type,x.r);grid.append(b);}$('#overview').append(grid);}
function emptyRow(){return Object.fromEntries(headers.map(h=>[h,'']));}
function nextID(prefix){let n=1;while(rows.some(r=>r['节点编号']===prefix+n))n++;return prefix+n;}
async function addStory(){const name=await ask('新剧情名称',true);if(!name?.trim())return;let n=1;while(rows.some(r=>r['剧情编号']==='FJ-'+n))n++;const r={...emptyRow(),_uid:uid(),'剧情编号':'FJ-'+n,'剧情名称':name.trim(),'事件规模':'大型长线','剧情入口类型':'普通触发','幕编号':'第一幕','幕名称':'未命名幕','节点编号':nextID('NODE-'),'节点类型':'开始'};for(const k of BUNDLE)r[k]=rows[0]?.[k]||'';if(!r['剧情集编号'])r['剧情集编号']='COLLECTION-1';if(!r['剧情集名称'])r['剧情集名称']='未命名剧情集';rows.push(r);mark();choose('story',r);}
async function addAct(){const r=current(),act=await ask('新增幕',true,true);if(!act)return;if(actRows(r['剧情编号'],act.id).length)return toast('该幕编号已存在');const row={...emptyRow(),_uid:uid()};for(const k of [...BUNDLE,...STORY,'剧情批注'])row[k]=r[k]||'';Object.assign(row,{'幕编号':act.id,'幕名称':act.name,'节点编号':nextID('NODE-'),'节点类型':'开始'});rows.push(row);mark();choose('act',row);}
function addNode(){const r=current(),row={...emptyRow(),_uid:uid()};for(const k of [...BUNDLE,...STORY,...ACT,'剧情批注','幕批注'])row[k]=r[k]||'';row['节点编号']=nextID('NODE-');row['节点类型']='中间';const last=selectedRows().at(-1);rows.splice(rows.indexOf(last)+1,0,row);mark();choose('node',row);}
function duplicate(){const r=current(),row={...r,_uid:uid(),'节点编号':nextID(r['节点编号']+'-副本-')};rows.splice(rows.indexOf(r)+1,0,row);mark();choose('node',row);}
function move(d){const r=current(),g=actRows(r['剧情编号'],r['幕编号']||''),i=g.indexOf(r),other=g[i+d];if(!other)return toast('已到本幕边界');const a=rows.indexOf(r),b=rows.indexOf(other);[rows[a],rows[b]]=[rows[b],rows[a]];mark();render();}
async function remove(){const group=selectedRows();if(!await ask(`确定删除选中的 ${group.length} 个节点？建议先保存或导出备份。`))return;const ids=new Set(group.map(r=>r._uid));rows=rows.filter(r=>!ids.has(r._uid));selection=rows[0]?{type:'story',uid:rows[0]._uid}:null;mark();render();}
$('#search').oninput=renderTree;$('#addStory').onclick=addStory;$('#form').onsubmit=e=>e.preventDefault();$('#import').onclick=()=>$('#file').click();$('#file').onchange=async()=>{const f=$('#file').files[0];if(!f)return;try{if(await canReplace()){load(await f.text(),f.name);mark();toast('已导入，未覆盖原 CSV');}}catch(e){toast(e.message);}finally{$('#file').value='';}};
async function exportBundle(){
 if(!rows.length)return toast('请先添加一条剧情');if(exporting)return;exporting=true;
 try{
  const status=await fetch('/api/status');if(!status.ok||(await status.json()).exportProtocol!=='overwrite-csv-v1')throw Error('本地服务仍是旧版本。请关闭剧情设计器启动窗口，重新运行启动剧情设计器.cmd；仅刷新页面不会更新服务');
  if(!exportBinding){toast('请选择要覆盖的原 CSV，文件选择窗口会在桌面打开');const res=await fetch('/api/bind-export',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(!res.ok)throw Error(await res.text());const binding=await res.json();if(binding.cancelled)return;exportBinding=binding;$('#exportPath').textContent='导出覆盖：'+binding.path;}
  const data=stringifyCSV(headers,rows);
  const saved=await fetch('/api/save',{method:'POST',headers:{'Content-Type':'text/csv;charset=utf-8'},body:data});if(!saved.ok)throw Error(await saved.text());
  const res=await fetch('/api/export',{method:'POST',headers:{'Content-Type':'text/csv;charset=utf-8','X-Export-Token':exportBinding.token},body:data});if(!res.ok){if(res.status===409){exportBinding=null;$('#exportPath').textContent='原文件绑定需重新确认';}throw Error(await res.text());}
  if(data===stringifyCSV(headers,rows)){dirty=false;localStorage.removeItem('plot-designer-draft-v1');$('#status').textContent='已覆盖原 CSV，并保存工作文件 · '+new Date().toLocaleTimeString();}
  toast('已覆盖：'+exportBinding.path+'（上一版保留为 .bak.csv）');
 }catch(e){toast('导出失败：'+e.message);}finally{exporting=false;}
}
$('#export').onclick=exportBundle;
$('#collapseAll').onclick=()=>{opened.clear();opened.add('bundle');renderTree();};
$('#expandAll').onclick=()=>{opened.add('bundle');for(const r of rows){opened.add(storyKey(r['剧情编号']));opened.add(actKey(r['剧情编号'],r['幕编号']||''));}renderTree();};
$('#save').onclick=async()=>{try{const res=await fetch('/api/save',{method:'POST',headers:{'Content-Type':'text/csv;charset=utf-8'},body:stringifyCSV(headers,rows)});if(!res.ok)throw Error(await res.text());dirty=false;localStorage.removeItem('plot-designer-draft-v1');$('#status').textContent='已保存到工作文件 · '+new Date().toLocaleTimeString();toast('工作文件已保存，AI 可以读取批注');}catch(e){toast('保存失败：'+e.message+'。可先导出 CSV。');}};
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
async function init(){try{const draft=localStorage.getItem('plot-designer-draft-v1');if(draft&&await ask('发现浏览器中未保存的草稿，是否恢复？取消则载入磁盘工作文件。')){const d=JSON.parse(draft);load(stringifyCSV(d.headers,d.rows),d.filename);mark();return;}const res=await fetch('/api/work');if(!res.ok)throw Error(await res.text());const data=await res.json();load(data.csv,data.name);}catch(e){render();toast('载入失败：'+e.message+'；可以手动导入 CSV。');}}init();
