"""Read-only plot-plan checks. Structural success is not narrative acceptance."""
import argparse
import csv
import io
import re
from collections import defaultdict
from pathlib import Path

REQUIRED = ['剧情编号', '剧情名称', '事件规模', '地区', '关联宗门或势力', '关联人物',
            '幕编号', '幕名称', '节点编号', '节点类型', '进入条件', '节点内容',
            '玩家决定与停笔点', '完成或退出标志', '分支与后续节点', '奖励及后果', '扩写约束']
SHARED = ['剧情名称', '事件规模', '世界书路径', '地区', '关联宗门或势力', '关联人物',
          '剧情入口类型', '关联开局ID', '剧情批注']
CONTENT = ['进入条件', '节点内容', '玩家决定与停笔点', '完成或退出标志',
           '分支与后续节点', '奖励及后果', '扩写约束']
# Used by this project's existing CSVs. Non-ASCII IDs require manual reference review.
ID_PATTERN = re.compile(r'(?<![A-Za-z0-9_-])[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+(?![A-Za-z0-9_-])')


def check(path):
    errors, warnings = [], []
    try:
        raw = list(csv.reader(io.StringIO(Path(path).read_text(encoding='utf-8-sig')), strict=True))
    except (OSError, UnicodeError, csv.Error) as exc:
        return [str(exc)], [], 0
    if not raw:
        return ['CSV 为空'], [], 0
    headers = raw[0]
    if any(not h.strip() for h in headers) or len(set(headers)) != len(headers):
        errors.append('表头为空或重复')
    missing = [k for k in REQUIRED if k not in headers]
    if missing:
        errors.append('缺少字段：' + '、'.join(missing))
    for number, cells in enumerate(raw[1:], 2):
        if len(cells) != len(headers):
            errors.append(f'第 {number} 条 CSV 记录列数不一致（记录可跨物理行）')
    if errors:
        return errors, warnings, 0
    rows = [dict(zip(headers, cells)) for cells in raw[1:]]
    if not rows:
        errors.append('CSV 没有节点')
    stories = defaultdict(list)
    for number, row in enumerate(rows, 2):
        sid, nid = row['剧情编号'].strip(), row['节点编号'].strip()
        tag = f'{sid or "未编号剧情"}/{nid or "未编号节点"}（记录 {number}）'
        for key in ['剧情编号', '剧情名称', '节点编号', '节点类型', *CONTENT]:
            if not row[key].strip():
                errors.append(f'{tag}：未填写「{key}」；无奖励也应明确说明')
        if row['节点类型'] not in ('开始', '中间', '分支', '结束'):
            errors.append(f'{tag}：节点类型无效')
        if row['事件规模'] == '大型长线' and not row['幕编号'].strip():
            errors.append(f'{tag}：大型长线未填写幕编号')
        if nid and not ID_PATTERN.fullmatch(nid):
            warnings.append(f'{tag}：引用扫描未覆盖此编号格式，须人工核对所有跳转')
        stories[sid].append(row)
    for key in ['剧情集编号', '剧情集名称', '剧情集说明', '剧情集批注']:
        if key in headers and len({r[key] for r in rows}) > 1:
            errors.append(f'剧情集「{key}」不一致')
    for sid, group in stories.items():
        small = group[0]['事件规模'] in ('小事件集合', '小事件')
        target = group[0].get('世界书路径', '')
        if not re.fullmatch(r'世界书/.+\.txt', target) or '\\' in target or any(p in ('.', '..') for p in target.split('/')):
            errors.append(f'{sid}：缺少或不合法的世界书路径，须为工程内 世界书/.../*.txt')
        ids = {r['节点编号'] for r in group}
        if len(ids) != len(group):
            errors.append(f'{sid}：节点编号重复')
        for key in SHARED:
            if key in headers and len({r[key] for r in group}) > 1:
                errors.append(f'{sid}：共享字段「{key}」不一致')
        acts = defaultdict(list)
        for row in group:
            acts[row.get('小事件编号', '') if small else row['幕编号']].append(row)
            if small and (row['幕编号'] or row['幕名称']):
                errors.append(f'{sid}：小事件不使用幕字段')
            nid = row['节点编号']
            references = set(ID_PATTERN.findall(row['分支与后续节点']))
            for target in sorted(references - ids):
                errors.append(f'{sid}/{nid}：后续引用不存在或跨剧情：{target}')
            targets = references & ids - {nid}
            if row['节点类型'] == '分支' and len(targets) < 2:
                warnings.append(f'{sid}/{nid}：未表达至少两个不同的下游节点；核对是否把一般做法或暂停误作分支')
        for aid, act in acts.items():
            if small and (not aid or not act[0].get('小事件名称')):
                errors.append(f'{sid}：小事件缺少编号或名称')
            if small and (len(act) != 2 or sorted(r['节点类型'] for r in act) != sorted(['开始', '结束'])):
                errors.append(f'{sid}/{aid}：小事件必须恰好一个开始、一个结束节点')
            if small and not act[0].get('触发地点', '').strip():
                errors.append(f'{sid}/{aid}：未填写小事件触发地点')
            for key in (['小事件名称', '触发地点', '身份门限', '境界门限', '小事件批注'] if small else ['幕名称', '幕批注']):
                if key in headers and len({r[key] for r in act}) > 1:
                    errors.append(f'{sid}/{aid or "未分幕"}：「{key}」不一致')
        if not any(r['节点类型'] == '结束' for r in group):
            warnings.append(f'{sid}：尚无结束节点，须标明未完成设计或补足真正的全线收束')
    return errors, warnings, len(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('csv_file', type=Path)
    parser.add_argument('--strict', action='store_true', help='有人工核对提示时也返回非零退出码')
    args = parser.parse_args()
    errors, warnings, count = check(args.csv_file)
    for item in errors:
        print('ERROR:', item)
    for item in warnings:
        print('REVIEW:', item)
    print(f'{count} nodes; {len(errors)} errors; {len(warnings)} review items.')
    print('结构检查不证明分支后果、叙事合理性、奖励时点或实机效果；仍须按 skill 人工逐路验收。')
    return 1 if errors or (args.strict and warnings) else 0


if __name__ == '__main__':
    raise SystemExit(main())
