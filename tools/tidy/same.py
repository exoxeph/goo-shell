#!/usr/bin/env python3
"""Where the same lines stand twice, longest first; what tools/copies.sh keeps equal on purpose is left out.
Run: python3 tools/tidy/same.py [lines in a row, default 6]"""
import collections, os, re, subprocess, sys

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
run = int(sys.argv[1]) if len(sys.argv) > 1 else 6
listed = subprocess.check_output(['git', 'ls-files', '--cached', '--others', '--exclude-standard', '*.js', '*.mjs', '*.gjs', '*.sh'], text=True).split('\n')
shared = open('tools/copies.sh', encoding='utf8').read().split('<<LIST\n')[1].split('\nLIST')[0]
copies = {os.path.normpath('extensions/' + f) for line in shared.split('\n') for f in line.split()[1:]}
seen = collections.defaultdict(list)
for f in listed:
    if not f or not os.path.isfile(f) or f in copies or re.search('vendor|fixtures', f):
        continue
    lines = [(i, s) for i, s in enumerate((l.strip() for l in open(f, encoding='utf8')), 1)
             if len(s) > 3 and not s.startswith(('//', '*', '/*', 'import '))]
    for at in range(len(lines) - run + 1):
        seen[tuple(s for _, s in lines[at:at + run])].append((f, at, lines[at][0]))
pairs = collections.defaultdict(list)
for places in seen.values():
    for i, (f, at, line) in enumerate(places):
        for g, bt, other in places[i + 1:]:
            pairs[f, g, bt - at].append((at, line, other))
blocks = []
for (f, g, _), hits in pairs.items():
    hits.sort()
    first = last = hits[0]
    for hit in hits[1:] + [(10 ** 9, 0, 0)]:
        if hit[0] != last[0] + 1:
            blocks.append((last[0] - first[0] + run, f'{f}:{first[1]}', f'{g}:{first[2]}'))
            first = hit
        last = hit
for size, a, b in sorted(blocks, reverse=True)[:40]:
    print(f'{size:4} lines  {a}  {b}')
print(f'{len(blocks)} places')
