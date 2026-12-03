export const BASE=['剧情编号','剧情名称','事件规模','地区','关联宗门或势力','关联人物','幕编号','幕名称','节点编号','节点类型','进入条件','节点内容','玩家决定与停笔点','完成或退出标志','分支与后续节点','奖励及后果','扩写约束'];
export const BUNDLE=['剧情集编号','剧情集名称','剧情集说明','剧情集批注'];
export const EXTRA=[...BUNDLE,'剧情入口类型','关联开局ID','世界书路径','小事件编号','小事件名称','触发地点','身份门限','境界门限','小事件批注','剧情批注','幕批注','节点批注'];
export const STORY=['剧情编号','剧情名称','事件规模','世界书路径','地区','关联宗门或势力','关联人物','剧情入口类型','关联开局ID'];
export const ACT=['幕编号','幕名称'];
export const SMALL=['小事件编号','小事件名称','触发地点','身份门限','境界门限'];
export const isSmall=r=>['小事件集合','小事件'].includes(r?.['事件规模']);
export const groupFields=r=>isSmall(r)?SMALL:ACT;
export const groupID=r=>r?.[groupFields(r)[0]]||'';
export const groupName=r=>r?.[groupFields(r)[1]]||'';
export const groupNote=r=>isSmall(r)?'小事件批注':'幕批注';
export const contract=r=>isSmall(r)?'按地点、身份和境界触发 · 每件只触发一次 · 两次助手回复收束（开始 → 结束） · 不占聚焦、不显示剧情面板':'占长线聚焦 · 每幕首次显示面板 · 按真实退出条件收束';
export const smallEntryCondition=(place,identity='',realm='')=>'到达：'+place+'；身份：'+(identity||'不限')+'；境界：'+(realm||'不限')+'。本小事未完成、集合内无待回应即演出，不附加前置剧情、气血、好感或长线条件。';
export function parseCSV(text){
 text=text.replace(/^\uFEFF/,'');let rows=[],row=[],cell='',quoted=false,closed=false;
 for(let i=0;i<text.length;i++){const c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;}
  else if(c==='"'){if(cell||closed)throw Error('CSV 引号位置错误');quoted=true;}
  else if(c===','){row.push(cell);cell='';closed=false;}
  else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';closed=false;}
  else {if(closed)throw Error('CSV 闭合引号后有多余字符');cell+=c;}
 }
 if(quoted)throw Error('CSV 存在未闭合的引号');if(cell||row.length||closed){row.push(cell);rows.push(row);}
 rows=rows.filter(r=>r.some(c=>c!==''));if(!rows.length)throw Error('CSV 为空');
 const headers=rows.shift();if(headers.some(h=>!h)||new Set(headers).size!==headers.length)throw Error('表头为空或重复');
 for(const k of ['剧情编号','剧情名称','节点编号','节点类型'])if(!headers.includes(k))throw Error('缺少字段：'+k);
 return {headers,rows:rows.map((r,i)=>{if(r.length!==headers.length)throw Error(`第 ${i+2} 条记录列数不一致`);return Object.fromEntries(headers.map((h,j)=>[h,r[j]]));})};
}
export function stringifyCSV(headers,rows){const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';return '\uFEFF'+[headers,...rows.map(r=>headers.map(h=>r[h]??''))].map(r=>r.map(quote).join(',')).join('\r\n')+'\r\n';}
export function issues(rows){let out=[],ids=new Set();for(const k of BUNDLE)if(new Set(rows.map(r=>r[k]||'')).size>1)out.push(`剧情集的「${k}」不一致，请在剧情集层确认（每份 CSV 对应一个剧情集）`);for(const r of rows){if(!r['剧情编号']||!r['剧情名称']||!r['节点编号'])out.push('存在未填写的剧情编号、名称或节点编号');const id=r['剧情编号']+'\0'+r['节点编号'];if(ids.has(id))out.push('节点编号重复：'+r['节点编号']);ids.add(id);if(!['开始','中间','分支','结束'].includes(r['节点类型']))out.push('节点类型无效：'+r['节点编号']);}
 const groups=new Map();for(const r of rows){const k=r['剧情编号'];if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
 for(const [id,g] of groups){
  for(const k of [...STORY,'剧情批注'])if(new Set(g.map(r=>r[k]||'')).size>1)out.push(`${id} 的「${k}」不一致，请在剧情层统一确认`);
  const first=g[0],p=first['世界书路径']||'';
  if(!/^世界书\/.+\.txt$/.test(p)||p.includes('\\')||p.split('/').some(x=>x==='..'||x==='.'))out.push(`${id}：请填写工程内的世界书目标路径，例如 世界书/事件/凡界/南疆/五毒教/五毒教日常.txt`);
  const acts=new Map();for(const r of g){const a=groupID(r);if(!acts.has(a))acts.set(a,[]);acts.get(a).push(r);}
  for(const [a,list] of acts){
   for(const k of [...groupFields(first).slice(1),groupNote(first)])if(new Set(list.map(r=>r[k]||'')).size>1)out.push(`${id}/${a||'未编号'} 的「${k}」不一致，请在分组层统一确认`);
   if(isSmall(first)){
    if(!a||!groupName(list[0]))out.push(`${id}：小事件需填写编号与名称`);
    if(!list[0]['触发地点']?.trim())out.push(`${id}/${a}：请在小事件层填写触发地点，地点是唯一剧情门限`);
    if(new Set(list.map(r=>r['触发地点']||'')).size>1)out.push(`${id}/${a}：触发地点不一致，请在小事件层确认`);
    if(list.length!==2||list.filter(r=>r['节点类型']==='开始').length!==1||list.filter(r=>r['节点类型']==='结束').length!==1)out.push(`${id}/${a}：小事件固定一个开始、一个结束节点`);
    if(list.some(r=>r['幕编号']||r['幕名称']))out.push(`${id}/${a}：小事件不使用幕字段；切换规模不会自动删除原内容，请核对迁移`);
   }
  }
 }
 return [...new Set(out)];}
