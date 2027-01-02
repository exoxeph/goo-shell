"""A class and the one it is built on that keep different things under one name: each then spoils the other's.
usage: python3 tools/tidy/clash.py"""
import re
import sys
from pathlib import Path

# set by both on purpose, and the same thing in both
SHARED = {'_frozen', 'DeskCat.figure', 'Fan.lines', 'Fan.seed', 'Grown.lines', 'Grown.seed'}
ROOT = Path(__file__).resolve().parents[2]
CLASS = re.compile(r'^(?:export )?(?:default )?class (\w+)(?: extends ([\w.]+))?[^\n]*\{\n(.*?)^\}', re.S | re.M)


def names(body):
    """What it keeps, and what it can do."""
    kept = set(re.findall(r'\bthis\.(\w+) *(?:=(?!=)|\?\?=|\|\|=)', body))
    return kept, set(re.findall(r'^    (?:static |async |get |set )*(\w+)\([^\n]*\{$', body, re.M))


bad = 0
for addon in sorted([*(ROOT / 'extensions').glob('*@*'), *(ROOT / 'greeter').glob('*@*')]):
    classes = {}
    for path in sorted(addon.rglob('*.js')):
        for name, parent, body in CLASS.findall(path.read_text()):
            classes.setdefault(name, []).append((path, parent, *names(body)))
    for name, found in classes.items():
        for path, parent, kept, does in found:
            seen = {name}
            while parent in classes and parent not in seen:
                seen.add(parent)
                options = classes[parent]
                if len(options) > 1:        # the one its file imports or has
                    options = [each for each in options if each[0] == path] or options
                _, above, base_kept, base_does = options[0]
                for word in sorted(kept & (base_kept | base_does) | does & base_kept):
                    if {word, f'{name}.{word}'} & SHARED:
                        continue
                    print(f'{path.relative_to(ROOT)}: {name} and {parent} both have {word}')
                    bad += 1
                parent = above
print(f'{bad} to look at')
sys.exit(bool(bad))
