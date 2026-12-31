# -*- coding: utf-8 -*-
"""把随心记写进软件的 MCP 配置文件，或者拿掉。只动自己那一项，动之前留一份备份。

config.py add <配置文件> <start.sh 的位置> <软件名>
config.py remove <配置文件>
"""
import sys, os, json, shutil

NAME, OLD = 'suixinji', 'biankan-bianji'       # OLD 是改名前用的


def main():
    act, f = sys.argv[1], sys.argv[2]
    d = {}
    if os.path.exists(f) and os.path.getsize(f):
        try:
            with open(f, encoding='utf-8') as h:
                d = json.load(h)
        except ValueError:
            sys.exit('配置文件的格式读不懂，没有动它：' + f)
        if not isinstance(d, dict) or not isinstance(d.get('mcpServers', {}), dict):
            sys.exit('配置文件的格式读不懂，没有动它：' + f)
    old = json.dumps(d, sort_keys=True)
    if isinstance(d.get('mcpServers'), dict):
        d['mcpServers'].pop(OLD, None)
    if act == 'add':
        d.setdefault('mcpServers', {})[NAME] = {'command': '/bin/sh', 'args': [sys.argv[3]], 'env': {'BKBJ_HOST': sys.argv[4]}}
    elif NAME in d.get('mcpServers', {}):
        del d['mcpServers'][NAME]
    if json.dumps(d, sort_keys=True) == old:
        return
    if os.path.exists(f):
        shutil.copy2(f, f + '.随心记备份')
    os.makedirs(os.path.dirname(f), exist_ok=True)
    real = os.path.realpath(f); tmp = real + '.tmp'       # 先写好再换过去，中途断电也不会留下半个文件
    with open(tmp, 'w', encoding='utf-8') as h:
        json.dump(d, h, ensure_ascii=False, indent=2); h.write('\n')
    if os.path.exists(real):
        shutil.copymode(real, tmp)
    os.replace(tmp, real)


main()
