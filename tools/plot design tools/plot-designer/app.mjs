import {BASE,EXTRA,BUNDLE,STORY,ACT,SMALL,isSmall,groupFields,groupID,groupName,groupNote,contract,smallEntryCondition,parseCSV,stringifyCSV,issues} from './core.mjs';
const $=s=>document.querySelector(s), el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
let rows=[],headers=[...BASE,...EXTRA],selection=null,filename='剧情设计.csv',dirty=false,timer,exportBinding=null,exporting=false;
const opened=new Set(['bundle']);
const NODE_NOTE_FIELDS=['进入条件','节点内容','玩家决定与停笔点','完成或退出标志','分支与后续节点','奖励及后果','扩写约束'];
const NODE_NOTE_KEYS=new Set(NODE_NOTE_FIELDS.map(k=>k+'批注'));
const WORLD_ORDER=['凡界','灵界','仙界','冥界','地球'];
const DOMAIN_ORDER=['开局剧情','南疆','东土','中原','西域','北境'];
const worldKey=w=>'world:'+w;
const domainKey=(w,d)=>'domain:'+JSON.stringify([w,d]);
const storyKey=s=>'story:'+s;
const actKey=(s,a)=>'act:'+JSON.stringify([s,a]);
const uid=()=>crypto.randomUUID();
function parseStoryScope(r){
 const raw=String(r?.['地区']||'').trim();
 const parts=raw?raw.split(/[-/／·・]+/).map(s=>s.trim()).filter(Boolean):[];
 let world=WORLD_ORDER.find(w=>parts[0]?.includes(w)||raw.includes(w));
 if(!world){
  const bname=String(r?.['剧情集名称']||'');
  world=WORLD_ORDER.find(w=>bname.includes(w))||parts[0]||'未分界';
 }
 const isOpening=String(r?.['剧情入口类型']||'').trim()==='专属开局';
 const domain=isOpening?'开局剧情':(parts.find(p=>p!==world&&!WORLD_ORDER.includes(p))||'通用');
 return {world,domain};
}
function openAllScopes(){
 for(const r of rows){
  const {world,domain}=parseStoryScope(r);
  opened.add(worldKey(world));
  opened.add(domainKey(world,domain));
 }
}
function toast(s){$('#toast').textContent=s;$('#toast').style.display='block';clearTimeout(timer);timer=setTimeout(()=>$('#toast').style.display='none',4000);}
function mark(){dirty=true;$('#status').textContent='有未保存到文件的修改 · 浏览器草稿已暂存';try{localStorage.setItem('plot-designer-draft-v1',JSON.stringify({rows,headers,filename,time:Date.now()}));}catch{$('#status').textContent='草稿存储不可用，请及时保存或导出';}}
const storyRows=s=>rows.filter(r=>r['剧情编号']===s);
const actRows=(s,a)=>storyRows(s).filter(r=>groupID(r)===a);
const current=()=>selection?.type==='bundle'?rows[0]:rows.find(r=>r._uid===selection?.uid);
function selectedRows(){const r=current();if(!r)return [];return selection.type==='bundle'?rows:selection.type==='story'?storyRows(r['剧情编号']):selection.type==='act'?actRows(r['剧情编号'],groupID(r)):[r];}
function choose(type,r){selection={type,uid:r?._uid};if(r&&type!=='bundle'){const {world,domain}=parseStoryScope(r);opened.add('bundle');opened.add(worldKey(world));opened.add(domainKey(world,domain));opened.add(storyKey(r['剧情编号']));if(type==='node'||type==='act')opened.add(actKey(r['剧情编号'],groupID(r)));}render();}
function load(text,name){const parsed=parseCSV(text);rows=parsed.rows.map(r=>({...r,_uid:uid()}));headers=[...parsed.headers,...[...BASE,...EXTRA].filter(h=>!parsed.headers.includes(h))];filename=name;exportBinding=null;$('#exportPath').textContent='尚未绑定原 CSV；首次导出时选择';for(const [k,v] of [['剧情集编号','COLLECTION-1'],['剧情集名称',name.replace(/\.csv$/i,'')]])if(rows.every(r=>!r[k]))rows.forEach(r=>r[k]=v);opened.clear();opened.add('bundle');openAllScopes();selection={type:'bundle',uid:rows[0]?._uid};dirty=false;render();$('#status').textContent='已载入 · '+rows.length+' 个节点';}
function ask(message, input=false, act=false, story=false){
 const dialog=$('#editDialog'),form=$('#dialogForm'),value=$('#dialogValue'),name=$('#dialogActName');
 $('#dialogStoryTypeLabel').hidden=!story;$('#dialogStoryType').hidden=!story;$('#dialogStoryType').value='大型长线';
 $('#dialogTitle').textContent=message;$('#dialogInputLabel').textContent=act?(isSmall(current())?'小事件编号':'幕次'):'名称或编号';$('#dialogInputLabel').hidden=!input;value.hidden=!input;value.required=input;value.value='';value.placeholder=act?(isSmall(current())?'例如：WUDU-07':'例如：第二幕'):'';
 $('#dialogActNameLabel').hidden=!act;name.hidden=!act;name.required=act;name.value='';
 return new Promise(resolve=>{let result=null;form.onsubmit=e=>{e.preventDefault();if(input&&!value.value.trim()){value.focus();return;}if(act&&!name.value.trim()){name.focus();return;}result=story?{name:value.value.trim(),scale:$('#dialogStoryType').value}:act?{id:value.value.trim(),name:name.value.trim()}:input?value.value.trim():true;dialog.close();};$('#dialogCancel').onclick=()=>dialog.close();dialog.onclose=()=>{form.onsubmit=null;dialog.onclose=null;resolve(result);};dialog.showModal();if(input)value.focus();});
}
async function canReplace(){return !dirty||await ask('当前修改尚未保存到工作文件。确定替换当前内容？建议先保存或导出 CSV。');}
function treeLine(box,type,r,label,key,hasChildren,selected){
 const line=el('div','tree-line '+type);if(selected)line.classList.add('active');
 if(hasChildren){const toggle=el('button','toggle',opened.has(key)?'▾':'▸');toggle.type='button';toggle.setAttribute('aria-label',(opened.has(key)?'收起':'展开')+label);toggle.setAttribute('aria-expanded',String(opened.has(key)));toggle.onclick=()=>{opened.has(key)?opened.delete(key):opened.add(key);renderTree();};line.append(toggle);}else line.append(el('span','tree-spacer'));
 const button=el('button','tree-label',label);button.type='button';button.onclick=()=>choose(type,r);line.append(button);box.append(line);
}
function groupLine(box,cls,label,key){
 const line=el('div','tree-line '+cls);
 const toggleFn=()=>{opened.has(key)?opened.delete(key):opened.add(key);renderTree();};
 const toggle=el('button','toggle',opened.has(key)?'▾':'▸');
 toggle.type='button';toggle.setAttribute('aria-label',(opened.has(key)?'收起':'展开')+label);toggle.setAttribute('aria-expanded',String(opened.has(key)));toggle.onclick=toggleFn;
 const button=el('button','tree-label',label);button.type='button';button.onclick=toggleFn;
 line.append(toggle,button);box.append(line);
}
function renderTree(){
 const box=$('#tree');box.replaceChildren();const q=$('#search').value.trim().toLowerCase();
 treeLine(box,'bundle',rows[0],(rows[0]?.['剧情集名称']||'当前剧情集')+' · '+new Set(rows.map(r=>r['剧情编号'])).size+' 条剧情','bundle',true,selection?.type==='bundle');
 if(!q&&!opened.has('bundle'))return;
 const worldMap=new Map();
 for(const sid of new Set(rows.map(r=>r['剧情编号']))){
  const group=storyRows(sid),matches=group.filter(r=>!q||Object.entries(r).some(([k,v])=>k!=='_uid'&&String(v).toLowerCase().includes(q)));if(!matches.length)continue;
  const first=group[0],{world,domain}=parseStoryScope(first);
  if(!worldMap.has(world))worldMap.set(world,new Map());
  const dmap=worldMap.get(world);
  if(!dmap.has(domain))dmap.set(domain,[]);
  dmap.get(domain).push({sid,group,matches,first});
 }
 const sortedWorlds=[...worldMap.keys()].sort((a,b)=>{
  const ia=WORLD_ORDER.indexOf(a),ib=WORLD_ORDER.indexOf(b);
  if(ia>=0||ib>=0)return (ia<0?99:ia)-(ib<0?99:ib);
  return a.localeCompare(b,'zh-CN');
 });
 for(const world of sortedWorlds){
  const dmap=worldMap.get(world),wk=worldKey(world);
  const wCount=[...dmap.values()].reduce((sum,arr)=>sum+arr.length,0);
  groupLine(box,'world',`${world} · ${wCount} 条`,wk);
  if(!q&&!opened.has(wk))continue;
  const sortedDomains=[...dmap.keys()].sort((a,b)=>{
   if(a==='通用')return 1;if(b==='通用')return -1;
   const ia=DOMAIN_ORDER.indexOf(a),ib=DOMAIN_ORDER.indexOf(b);
   if(ia>=0||ib>=0)return (ia<0?99:ia)-(ib<0?99:ib);
   return a.localeCompare(b,'zh-CN');
  });
  for(const domain of sortedDomains){
   const items=dmap.get(domain),dk=domainKey(world,domain);
   groupLine(box,'domain'+(domain==='开局剧情'?' opening-domain':''),`${domain} · ${items.length}`,dk);
   if(!q&&!opened.has(dk))continue;
   for(const {sid,group,matches,first} of items){
    const sk=storyKey(sid);
    treeLine(box,'story',first,(first['剧情名称']||'未命名剧情')+' · '+group.length+' 节点',sk,true,selection?.type==='story'&&current()?.['剧情编号']===sid);
    if(!q&&!opened.has(sk))continue;
    for(const aid of new Set(matches.map(groupID))){const a=actRows(sid,aid)[0],ak=actKey(sid,aid);
     treeLine(box,'act',a,`${aid||'未编号'} · ${groupName(a)||'节点集合'}`,ak,true,selection?.type==='act'&&current()?.['剧情编号']===sid&&groupID(current())===aid);
     if(!q&&!opened.has(ak))continue;
     for(const r of matches.filter(r=>groupID(r)===aid)){const hasNote=r['节点批注']||NODE_NOTE_FIELDS.some(f=>r[f+'批注']);treeLine(box,'node',r,`${r['节点编号']||'未编号'} · ${r['节点类型']||'未分类'}${hasNote?' ◦':''}`,null,false,selection?.type==='node'&&selection.uid===r._uid);}
    }
   }
  }
 }
}
function action(text,fn,cls){const b=el('button',cls,text);b.type='button';b.onclick=fn;$('#rowactions').append(b);}
function update(k,v){if(!headers.includes(k))headers.push(k);const group=selectedRows();group.forEach(r=>{r[k]=v;if(['触发地点','身份门限','境界门限'].includes(k)&&r['节点类型']==='开始')r['进入条件']=smallEntryCondition(r['触发地点']||'',r['身份门限'],r['境界门限']);});if(['地区','剧情入口类型','剧情集名称'].includes(k))openAllScopes();mark();renderTree();const r=current(),type=selection.type;$('#title').textContent=type==='bundle'?r['剧情集名称']||'未命名剧情集':type==='story'?r['剧情名称']||'未命名剧情':type==='act'?groupName(r)||'未命名分组':r['节点编号']||'未编号节点';renderWarnings();if(k==='事件规模')render();}
function renderWarnings(){const list=issues(rows);$('#warnings').replaceChildren();if(list.length){const w=el('div','warn','需要核对（仍可保存，防止丢失工作）：\n'+list.slice(0,12).join('\n')+(list.length>12?'\n……共 '+list.length+' 项':''));$('#warnings').append(w);}}
const hints={'剧情编号':'同一剧情的所有节点共用此编号。修改仅统一本剧情，不自动改写其他单元格中的文字引用。','幕编号':'长线按幕组织；小事件使用独立的小事件编号，不建立幕。','世界书路径':'相对 Cultivation-Card-Game 根目录，使用 /。扩写 AI 直接按此路径更新源码；CSV 本身不会改写世界书。','小事件编号':'同一集合内唯一；一个小事件固定开始、结束两个节点。','身份门限':'如五毒教弟子、尚未分部；不限可留空。只控制开场，不阻止已开启小事的第二次收束。','境界门限':'如炼气、炼气或筑基、金丹及以上；不限可留空。','触发地点':'与身份、境界门限共同决定开场，不额外要求前置剧情；每件只触发一次。第二次即使离场也收束。','节点编号':'供作者连接节点。改名后请同时核对其他节点的后续引用。','分支与后续节点':'每条路线独占一行，例如：选择压制 → WDZK-06；未决定 → 留在本节点。','剧情入口类型':'选择专属开局时，还需在剧情计划中核对初始化、首幕呈现与交接。'};
function field(k,container,large=false,withNote=false){const wrap=el('div','field'+(large?' wide':'')),label=el('label','',k),id='f-'+headers.indexOf(k);label.htmlFor=id;wrap.append(label);const opts=k==='节点类型'?(isSmall(current())?['开始','结束']:['开始','中间','分支','结束']):k==='事件规模'?['大型长线','小事件集合']:k==='剧情入口类型'?['','普通触发','专属开局','开局或普通触发']:null;const r=current(),group=selectedRows(),value=r[k]||'';let input;if(opts){input=el('select');for(const v of new Set([...opts,value])){const o=el('option','',v||'尚未设置');o.value=v;input.append(o);}input.value=value;}else {input=el(large?'textarea':'input');input.value=value;if(large)input.rows=['节点内容','分支与后续节点'].includes(k)?6:4;}input.id=id;input.name=k;input.addEventListener('input',()=>update(k,input.value));wrap.append(input);if(group.some(x=>(x[k]||'')!==value)){wrap.append(el('p','hint','此字段在组内有不同值；此处显示首条记录，编辑后才统一。'));}if(hints[k])wrap.append(el('p','hint',hints[k]));if(withNote){const nk=k+'批注',nv=r[nk]||'';const noteBox=el('div','field-note');const nl=el('label','field-note-label','↳ '+k+'批注');nl.htmlFor=id+'-note';const nt=el('textarea','field-note-input'+(nv?' hasnote':''));nt.id=id+'-note';nt.name=nk;nt.rows=2;nt.placeholder='针对「'+k+'」的修改意见或待办…';nt.value=nv;nt.addEventListener('input',()=>{update(nk,nt.value);nt.classList.toggle('hasnote',!!nt.value);});noteBox.append(nl,nt);wrap.append(noteBox);}container.append(wrap);}
function section(title){const s=el('section','section');s.append(el('h2','',title));const fields=el('div','fields');s.append(fields);$('#form').append(s);return fields;}
function render(){renderTree();$('#filename').textContent=filename+' · '+new Set(rows.map(r=>r['剧情编号'])).size+' 条剧情 / '+rows.length+' 个节点';$('#form').replaceChildren();$('#rowactions').replaceChildren();$('#overview').replaceChildren();renderWarnings();const r=current();$('#empty').hidden=!!r;$('#note').disabled=!r;if(!r){$('#title').textContent='从一个故事开始';$('#breadcrumb').textContent='剧情工坊';$('#note').value='';return;}
 const type=selection.type;$('#breadcrumb').textContent=[r['剧情集名称'],type!=='bundle'?r['剧情名称']:null,!['story','bundle'].includes(type)?(groupName(r)||'未命名分组'):null,type==='node'?r['节点编号']:null].filter(Boolean).join(' / ');$('#eyebrow').textContent={bundle:'多线总览 · COLLECTION',story:'故事总览 · STORY',act:isSmall(r)?'短剧情设计 · SHORT EVENT':'幕次设计 · CHAPTER',node:'节点设计 · NODE'}[type];$('#title').textContent=type==='bundle'?r['剧情集名称']||'未命名剧情集':type==='story'?r['剧情名称']||'未命名剧情':type==='act'?groupName(r)||'未命名分组':r['节点编号']||'未编号节点';
 if(type==='bundle'){action('＋ 新增剧情',addStory);action('导出并覆盖原 CSV',exportBundle);const f=section('剧情集信息');BUNDLE.filter(k=>k!=='剧情集批注').forEach(k=>field(k,f,k==='剧情集说明'));cards([...new Set(rows.map(r=>r['剧情编号']))].map(id=>{const list=storyRows(id),first=list[0];return {r:first,type:'story',label:first['事件规模']||'剧情',title:first['剧情名称']||id,desc:new Set(list.map(groupID)).size+(isSmall(first)?' 个小事件 · ':' 幕 · ')+list.length+' 节点'+(first['剧情批注']?' · 有作者批注':'')};}));}
 else if(type==='story'){action(isSmall(r)?'＋ 新增小事件':'＋ 新增幕',addAct);const f=section('剧情基本信息');STORY.forEach(k=>field(k,f,['关联人物','关联宗门或势力','世界书路径'].includes(k)));$('#form').append(el('p','hint',contract(r)+'。同轮可并行一条长线和一个小事件，各自保存、清理状态。'));cards([...new Set(storyRows(r['剧情编号']).map(groupID))].map(a=>({r:actRows(r['剧情编号'],a)[0],type:'act',label:a||'未编号',title:groupName(actRows(r['剧情编号'],a)[0])||'节点集合',desc:actRows(r['剧情编号'],a).length+' 个节点'})));}
 else if(type==='act'){if(!isSmall(r))action('＋ 新增节点',addNode);const f=section(isSmall(r)?'小事件信息':'幕次信息');groupFields(r).forEach(k=>field(k,f,k==='触发地点'));$('#form').append(el('p','hint',isSmall(r)?'地点、身份和境界满足即触发且只触发一次；不额外增加前置剧情、气血、好感或长线门槛。第一次助手回复呈现开始；第二次回应玩家并结束本次互动。询问、拒绝、暂缓均收束，但不视为接受或成功，不补发未取得的收益。只加载当前开始或结束节点。':'幕的进入与退出条件可在各节点中编写；这里不会自动改变节点内容。'));cards(selectedRows().map(x=>({r:x,type:'node',label:x['节点类型'],title:x['节点编号'],desc:(x['节点内容']||'尚未填写节点内容').slice(0,100)})));}
 else{action('↑ 上移',()=>move(-1));action('↓ 下移',()=>move(1));if(!isSmall(r))action('复制节点',duplicate);const f=section('节点身份');['节点编号','节点类型'].forEach(k=>field(k,f));const g=section('情境与推进');NODE_NOTE_FIELDS.filter(k=>!(isSmall(r)&&k==='进入条件')).forEach(k=>field(k,g,true,true));if(isSmall(r))g.append(el('p','hint','触发地点：'+(r['触发地点']||'尚未填写')+'。请在小事件层修改；开始条件由地点、身份和境界生成，结束节点不再检查地点。'));const unknown=headers.filter(k=>![...BASE,...EXTRA].includes(k)&&!NODE_NOTE_KEYS.has(k));if(unknown.length){const u=section('导入文件的其他字段');unknown.forEach(k=>field(k,u,true));}}
 if(type!=='bundle'&&!(type==='node'&&isSmall(r)))action({story:'删除剧情',act:isSmall(r)?'删除小事件':'删除本幕',node:'删除节点'}[type],remove,'danger');const noteKey={bundle:'剧情集批注',story:'剧情批注',act:groupNote(r),node:'节点批注'}[type];$('#noteLabel').textContent={bundle:'整份剧情集的意见',story:'整条剧情的意见',act:isSmall(r)?'当前小事件的意见':'当前幕的意见',node:'当前节点的意见'}[type];$('#note').value=r[noteKey]||'';$('#note').classList.toggle('hasnote',!!r[noteKey]);$('#note').oninput=()=>{update(noteKey,$('#note').value);$('#note').classList.toggle('hasnote',!!$('#note').value);};}
function cards(items){const grid=el('div','cards');for(const x of items){const b=el('button','card');b.type='button';b.append(el('span','badge',x.label),el('strong','',x.title),el('p','',x.desc));b.onclick=()=>choose(x.type,x.r);grid.append(b);}$('#overview').append(grid);}
function emptyRow(){return Object.fromEntries(headers.map(h=>[h,'']));}
function nextID(prefix){let n=1;while(rows.some(r=>r['节点编号']===prefix+n))n++;return prefix+n;}
function appendEnd(start){start['进入条件']=smallEntryCondition(start['触发地点']||'待填写地点',start['身份门限'],start['境界门限']);const end={...start,_uid:uid(),'节点编号':nextID('NODE-'),'节点类型':'结束'};end['进入条件']='本集合已有同名待回应；下一次助手回复收束，不受离场或长线影响';start['分支与后续节点']=end['节点编号'];end['分支与后续节点']='本次互动归档；不自动开启下一小事件';rows.push(end);}
async function addStory(){const choice=await ask('新增剧情或小事件集合',true,false,true);if(!choice)return;let n=1;while(rows.some(r=>r['剧情编号']==='FJ-'+n))n++;const r={...emptyRow(),_uid:uid(),'剧情编号':'FJ-'+n,'剧情名称':choice.name,'事件规模':choice.scale,'剧情入口类型':'普通触发','节点编号':nextID('NODE-'),'节点类型':'开始'};if(isSmall(r))Object.assign(r,{'小事件编号':'SHORT-1','小事件名称':'未命名小事件'});else Object.assign(r,{'幕编号':'第一幕','幕名称':'未命名幕'});for(const k of BUNDLE)r[k]=rows[0]?.[k]||'';if(!r['剧情集编号'])r['剧情集编号']='COLLECTION-1';if(!r['剧情集名称'])r['剧情集名称']='未命名剧情集';rows.push(r);if(isSmall(r))appendEnd(r);mark();choose('story',r);}
async function addAct(){const r=current(),small=isSmall(r),act=await ask(small?'新增小事件':'新增幕',true,true);if(!act)return;if(actRows(r['剧情编号'],act.id).length)return toast(small?'该小事件编号已存在':'该幕编号已存在');const row={...emptyRow(),_uid:uid()};for(const k of [...BUNDLE,...STORY,'剧情批注'])row[k]=r[k]||'';const [id,name]=groupFields(r);Object.assign(row,{[id]:act.id,[name]:act.name,'节点编号':nextID('NODE-'),'节点类型':'开始'});rows.push(row);if(small)appendEnd(row);mark();choose('act',row);}
function addNode(){const r=current(),row={...emptyRow(),_uid:uid()};for(const k of [...BUNDLE,...STORY,...groupFields(r),'剧情批注',groupNote(r)])row[k]=r[k]||'';row['节点编号']=nextID('NODE-');row['节点类型']='中间';const last=selectedRows().at(-1);rows.splice(rows.indexOf(last)+1,0,row);mark();choose('node',row);}
function duplicate(){const r=current(),row={...r,_uid:uid(),'节点编号':nextID(r['节点编号']+'-副本-')};rows.splice(rows.indexOf(r)+1,0,row);mark();choose('node',row);}
function move(d){const r=current(),g=actRows(r['剧情编号'],groupID(r)),i=g.indexOf(r),other=g[i+d];if(!other)return toast('已到当前分组边界');const a=rows.indexOf(r),b=rows.indexOf(other);[rows[a],rows[b]]=[rows[b],rows[a]];mark();render();}
async function remove(){const group=selectedRows();if(!await ask(`确定删除选中的 ${group.length} 个节点？建议先保存或导出备份。`))return;const ids=new Set(group.map(r=>r._uid));rows=rows.filter(r=>!ids.has(r._uid));selection=rows[0]?{type:'story',uid:rows[0]._uid}:null;mark();render();}
$('#search').oninput=renderTree;$('#addStory').onclick=addStory;$('#form').onsubmit=e=>e.preventDefault();$('#import').onclick=()=>$('#file').click();$('#file').onchange=async()=>{const f=$('#file').files[0];if(!f)return;try{if(await canReplace()){load(await f.text(),f.name);mark();toast('已导入，未覆盖原 CSV');}}catch(e){toast(e.message);}finally{$('#file').value='';}};
function askExportTarget(targets){
 const dialog=$('#exportDialog'),form=$('#exportDialogForm'),sel=$('#exportTargetSelect'),customWrap=$('#exportCustomWrap'),customInput=$('#exportCustomPath');
 if(!dialog||!form||!sel)return Promise.resolve(null);
 sel.replaceChildren();
 (targets||[]).forEach(t=>{
  const opt=el('option','',`${t.name} (${t.rel||t.path})`);
  opt.value=t.path;
  if(t.isDefault)opt.selected=true;
  sel.append(opt);
 });
 const customOpt=el('option','','自定义其他 CSV 路径…');
 customOpt.value='__custom__';
 sel.append(customOpt);
 customWrap.hidden=true;
 customInput.value='';
 sel.onchange=()=>{
  customWrap.hidden=sel.value!=='__custom__';
  if(!customWrap.hidden)customInput.focus();
 };
 return new Promise(resolve=>{
  let result=null;
  form.onsubmit=e=>{
   e.preventDefault();
   const chosen=sel.value==='__custom__'?customInput.value.trim():sel.value;
   if(!chosen){
    if(sel.value==='__custom__')customInput.focus();
    return;
   }
   result=chosen;
   dialog.close();
  };
  $('#exportDialogCancel').onclick=()=>dialog.close();
  dialog.onclose=()=>{
   form.onsubmit=null;dialog.onclose=null;
   resolve(result);
  };
  dialog.showModal();
 });
}

async function exportBundle(){
 if(exporting)return;
 if(!rows.length){$('#exportPath').textContent='请先添加或载入剧情，再导出';return;}
 exporting=true;
 $('#export').disabled=$('#import').disabled=true;
 const progress=$('#exportPath');
 let workSaved=false;
 progress.textContent='正在检查本地导出服务…';
 try{
  const status=await fetch('/api/status',{signal:AbortSignal.timeout(5000)}).catch(()=>{
   throw Error('无法连接本地导出服务，请检查剧情设计器启动窗口');
  });
  const protocol=status.ok?await status.json().catch(()=>null):null;
  if(protocol?.exportProtocol!=='overwrite-csv-v2')throw Error('本地服务版本不匹配，请重新运行启动剧情设计器.cmd');
  if(!exportBinding){
   let chosenPath=null;
   if(typeof window !== 'undefined' && window.location && $('#exportDialog')){
    let targets=[];
    try{
     const tRes=await fetch('/api/export-targets');
     if(tRes.ok)targets=await tRes.json();
    }catch{}
    if(!targets.length){
     targets=[
      {name:'设定源表 (推荐覆盖)',path:'Doc/世界书设定相关/凡界剧情.csv',rel:'Doc/世界书设定相关/凡界剧情.csv',isDefault:true},
      {name:'工坊工作文件',path:'data/剧情设计.csv',rel:'tools/.../data/剧情设计.csv',isWork:true}
     ];
    }
    progress.textContent='请在弹出选择框中确认要覆盖的原 CSV…';
    chosenPath=await askExportTarget(targets);
    if(!chosenPath){progress.textContent='已取消导出，原 CSV 未覆盖';return;}
   }
   progress.textContent='正在绑定目标原 CSV…';
   const bindBody=chosenPath?JSON.stringify({path:chosenPath}):'{}';
   const res=await fetch('/api/bind-export',{method:'POST',headers:{'Content-Type':'application/json'},body:bindBody});
   if(!res.ok)throw Error(await res.text());
   const binding=await res.json();
   if(binding.cancelled){progress.textContent='已取消导出，原 CSV 未覆盖';return;}
   exportBinding=binding;
  }
  const {path,token,isWorkFile}=exportBinding;
  progress.textContent='正在导出覆盖：'+path;
  const data=stringifyCSV(headers,rows);
  if(!isWorkFile){
   const saved=await fetch('/api/save',{method:'POST',headers:{'Content-Type':'text/csv;charset=utf-8'},body:data});
   if(!saved.ok)throw Error('工作文件保存失败：'+await saved.text());
   workSaved=true;
  }
  const res=await fetch('/api/export',{method:'POST',headers:{'Content-Type':'text/csv;charset=utf-8','X-Export-Token':token},body:data});
  if(!res.ok){
   if(res.status===409)exportBinding=null;
   throw Error(await res.text());
  }
  if(data===stringifyCSV(headers,rows)){
   dirty=false;
   try{localStorage.removeItem('plot-designer-draft-v1');}catch{}
   $('#status').textContent='已覆盖原 CSV，并保存工作文件 · '+new Date().toLocaleTimeString();
  }
  progress.textContent='已覆盖：'+path+'（上一版保留为 .bak.csv）';
  toast(progress.textContent);
 }catch(e){
  const target=exportBinding?' · '+exportBinding.path:'';
  progress.textContent='导出失败：'+e.message+(workSaved?' · 已保存本次导出的内容到工作文件':'')+target;
  toast(progress.textContent);
 }finally{
  exporting=false;
  $('#export').disabled=$('#import').disabled=false;
 }
}
$('#export').onclick=exportBundle;
$('#collapseAll').onclick=()=>{opened.clear();opened.add('bundle');openAllScopes();renderTree();};
$('#expandAll').onclick=()=>{opened.add('bundle');openAllScopes();for(const r of rows){opened.add(storyKey(r['剧情编号']));opened.add(actKey(r['剧情编号'],groupID(r)));}renderTree();};
$('#save').onclick=async()=>{try{const res=await fetch('/api/save',{method:'POST',headers:{'Content-Type':'text/csv;charset=utf-8'},body:stringifyCSV(headers,rows)});if(!res.ok)throw Error(await res.text());dirty=false;localStorage.removeItem('plot-designer-draft-v1');$('#status').textContent='已保存到工作文件 · '+new Date().toLocaleTimeString();toast('工作文件已保存，AI 可以读取批注');}catch(e){toast('保存失败：'+e.message+'。可先导出 CSV。');}};
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
async function init(){try{const draft=localStorage.getItem('plot-designer-draft-v1');if(draft&&await ask('发现浏览器中未保存的草稿，是否恢复？取消则载入磁盘工作文件。')){const d=JSON.parse(draft);load(stringifyCSV(d.headers,d.rows),d.filename);mark();return;}const res=await fetch('/api/work');if(!res.ok)throw Error(await res.text());const data=await res.json();load(data.csv,data.name);}catch(e){render();toast('载入失败：'+e.message+'；可以手动导入 CSV。');}}init();
