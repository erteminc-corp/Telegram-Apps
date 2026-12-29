"""Adds function names to a cdb call stack: symbols.py <output of nm -nC, gzipped> <stack.txt>"""
import bisect, gzip, re, sys
BASE = 0x140000000
addr, name = [], []
for line in gzip.open(sys.argv[1], "rt", errors="replace"):
    p = line.rstrip("\n").split(" ", 2)
    if len(p) == 3 and p[1] in "tTwW" and p[0].strip():
        addr.append(int(p[0], 16) - BASE); name.append(p[2])
def put(m):
    o = int(m.group(1).replace("`", ""), 16); i = bisect.bisect_right(addr, o) - 1
    return f"{m.group(0)} [{name[i][:140]}+{o - addr[i]:#x}]" if i >= 0 else m.group(0)
for line in open(sys.argv[2], errors="replace").read().splitlines()[-420:]:
    print(re.sub(r"(?:Detour|godot_windows_template_release_x86_64)(?:_exe|![\w:~<>]+)?\+0x([0-9a-f`]+)", put, line, flags=re.I))
