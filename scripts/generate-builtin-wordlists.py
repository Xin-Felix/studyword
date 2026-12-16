#!/usr/bin/env python3
"""从 ECDICT（skywind3000/ECDICT，MIT 许可证）的 word/tag 两列生成内置词表，供“词库”页的
“词书市场”一键导入。只取单词本身和考试标签，不带 ECDICT 的中文释义、音标、例句——那些是
ECDICT 自己的数据，用户导入后这些词照样走应用现有的在线查词（有道），不随应用分发 ECDICT 的内容。

用法：
  1. 下载 ecdict.csv（这一步联网，文件约 66 MB，不提交进仓库）：
       curl -sS -L -o /tmp/ecdict.csv https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv
  2. 生成（离线，读本机的 csv）：
       python3 scripts/generate-builtin-wordlists.py /tmp/ecdict.csv
     会覆盖写 src/main/local/builtin-wordlists.json。生成后检查一下 diff，再提交。

ECDICT 的考试标签里还有 zk（中考）、gk（高考），这里没收：目前只做“考试/留学”这两类，
真要加中学的词表再启用。要加别的来源（比如编程、职场词汇）得先确认许可证，这个脚本不管那些。
"""
import csv
import json
import re
import sys
from pathlib import Path

csv.field_size_limit(10**9)

# id、显示名、简介、分类（market/ui 里的筛选用）、ECDICT 里的 tag 值
CATALOG = [
    ('cet4', '大学英语四级', '四级核心词汇，大学英语四级考试大纲范围', 'exam', 'cet4'),
    ('cet6', '大学英语六级', '六级核心词汇，大学英语六级考试大纲范围', 'exam', 'cet6'),
    ('kaoyan', '考研英语', '全国硕士研究生入学考试英语科目核心词汇', 'exam', 'ky'),
    ('toefl', '托福（TOEFL）', 'TOEFL 考试核心词汇', 'abroad', 'toefl'),
    ('ielts', '雅思（IELTS）', 'IELTS 考试核心词汇', 'abroad', 'ielts'),
    ('gre', 'GRE', 'GRE 考试核心词汇', 'abroad', 'gre'),
]
# 只收纯小写字母的单个词：跳过带空格、撇号、连字符的词组，图省事也更保险
# （这些符号 shared/wordlist.ts 的 isValidWord 本来就认，但先从最简单的集合开始）
WORD = re.compile(r'^[a-z]+$')


def extract(csv_path: Path) -> dict[str, list[str]]:
    by_tag: dict[str, set[str]] = {tag: set() for _, _, _, _, tag in CATALOG}
    with csv_path.open(encoding='utf-8', newline='') as f:
        for row in csv.DictReader(f):
            word = (row.get('word') or '').strip().lower()
            if not WORD.match(word):
                continue
            tags = (row.get('tag') or '').split()
            for tag in tags:
                if tag in by_tag:
                    by_tag[tag].add(word)
    return {tag: sorted(words) for tag, words in by_tag.items()}


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit('用法：python3 scripts/generate-builtin-wordlists.py <ecdict.csv 的路径>')
    csv_path = Path(sys.argv[1])
    if not csv_path.is_file():
        sys.exit(f'找不到文件：{csv_path}')
    by_tag = extract(csv_path)
    out = []
    for id_, name, desc, category, tag in CATALOG:
        words = by_tag.get(tag, [])
        if not words:
            sys.exit(f'标签 {tag}（{name}）一个词都没取到，csv 格式是不是变了？')
        out.append({'id': id_, 'name': name, 'desc': desc, 'category': category, 'words': words})
        print(f'{id_:8s} {name:12s} {len(words):5d} 词')
    out_path = Path(__file__).resolve().parent.parent / 'src' / 'main' / 'local' / 'builtin-wordlists.json'
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    size_kb = out_path.stat().st_size / 1024
    print(f'写入 {out_path}（{size_kb:.0f} KB）')


if __name__ == '__main__':
    main()
