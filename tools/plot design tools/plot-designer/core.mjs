export const BASE=['剧情编号','剧情名称','事件规模','地区','关联宗门或势力','关联人物','幕编号','幕名称','节点编号','节点类型','进入条件','节点内容','玩家决定与停笔点','完成或退出标志','分支与后续节点','奖励及后果','扩写约束'];
export const BUNDLE=['剧情集编号','剧情集名称','剧情集说明','剧情集批注'];
export const EXTRA=[...BUNDLE,'剧情入口类型','关联开局ID','剧情批注','幕批注','节点批注'];
export const STORY=['剧情编号','剧情名称','事件规模','地区','关联宗门或势力','关联人物','剧情入口类型','关联开局ID'];
export const ACT=['幕编号','幕名称'];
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
 for(const [id,g] of groups){for(const k of [...STORY,'剧情批注'])if(new Set(g.map(r=>r[k]||'')).size>1)out.push(`${id} 的「${k}」不一致，请在剧情层统一确认`);const acts=new Map();for(const r of g){const a=r['幕编号']||'';if(!acts.has(a))acts.set(a,[]);acts.get(a).push(r);}for(const [a,list] of acts)for(const k of ['幕名称','幕批注'])if(new Set(list.map(r=>r[k]||'')).size>1)out.push(`${id}/${a||'未分幕'} 的「${k}」不一致，请在幕层统一确认`);}
 return [...new Set(out)];}
