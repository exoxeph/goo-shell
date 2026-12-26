#!/usr/bin/env python3
"""Names nothing uses any more: imports, exports, methods, fields, styles, settings and files.
Run: python3 tools/tidy/dead.py [--exports]     (--exports: also what is exported but only used in its own file)
It matches words, not meaning: look at each before cutting."""
import collections, os, re, subprocess, sys

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
listed = subprocess.check_output(['git', 'ls-files', '--cached', '--others', '--exclude-standard'], text=True).split('\n')
files = [f for f in listed if f and os.path.isfile(f)]
texts = {f: open(f, encoding='utf8').read() for f in files
         if re.search(r'\.(js|mjs|gjs|sh|py|json|css|xml|html|md|txt|toml|ini)$', f) and not re.search(r'vendor|\.min\.|fixtures', f)}
code = {f: t for f, t in texts.items() if not f.endswith('.md')}
bare = {f: re.sub(r'(?m)(^|\s)//[^\n]*|(^|\s)/\*[\s\S]*?\*/', r'\1', t) for f, t in code.items() if re.search(r'\.(js|mjs|gjs)$', f)}
words = {f: collections.Counter(re.findall(r'[\w$]+', bare.get(f, t))) for f, t in code.items()}
total = sum(words.values(), collections.Counter())
product = {f: t for f, t in bare.items() if f.startswith(('extensions/', 'greeter/'))}
found = 0


def section(title, items):
    global found
    items = sorted(set(items))
    found += len(items)
    if items:
        print(f'# {title}', *items, sep='\n')


# what several add-ons hold a copy of counts once: a name used in one add-on only is not dead in the others
def exports():
    for f, t in product.items():
        for name in re.findall(r'^export\s+(?:async\s+)?(?:const|let|function\*?|class)\s+([\w$]+)', t, re.M):
            used = [g for g in bare if g != f and os.path.basename(g) != os.path.basename(f) and words[g][name]]
            if not used:
                if words[f][name] == 1 or '--exports' in sys.argv:
                    yield f'{f}: {name} ' + ('is never used' if words[f][name] == 1 else 'needs no export')
            elif words[f][name] == 1 and not any(g in product for g in used):
                yield f'{f}: {name} is only used by tests'


def members():
    known = {'constructor', 'enable', 'disable', 'if', 'for', 'while', 'switch', 'catch', 'function', 'fillPreferencesWindow'}
    for f, t in product.items():
        names = set(re.findall(r'^    (?:static |async |get |set |\*)*([\w$]+)\s*\([^)\n]*\)\s*\{', t, re.M)) | set(re.findall(r'this\.([\w$]+)\s*=[^=]', t))
        by_name = '[`_${' in t        # this[`_${part}`]: any of its _names
        yield from (f'{f}: {n}' for n in names if n not in known and not (by_name and n.startswith('_')) and not n.startswith('vfunc_') and total[n] < 2)


scripts = '\n'.join(bare.values())
# names put together at run time: `cp-pill-${tone}`, 'md-' + type, this[`_${part}`], `${kind}-symbolic.svg`
starts = {m for pair in re.findall(r'([\w-]+)\$\{|([\w-]+-)\' \+', scripts) for m in pair if len(m) > 1}
built = lambda name: any(name.startswith(m) for m in starts)
# styles of GNOME, Zorin and Isle that ours change
THEIRS = re.compile(r'isle-|screen-(recording|sharing)-|workspace-dot|clock-display|dash-label|dtp-|overview-tile|preview-|zorintaskbar|hint-text|popup-|unlock-dialog|user-icon')
shipped = '\n'.join(t for f, t in code.items() if not f.endswith('.xml') and f.startswith(('extensions/', 'tools/')))
section('imports never used', (f'{f}: {n}' for f, t in bare.items() for m in re.finditer(r'^import\s+([^;\'"]+?)\s+from', t, re.M)
                               for n in re.findall(r'([\w$]+)\s*(?=[,}]|$)', m[1]) if words[f][n] < 2))
section('exports', exports())
section('methods and fields named once', members())
section('styles no script names', (f'{f}: .{c}' for f, t in code.items() if f.endswith('.css') and f.startswith('extensions/')
                                   for c in re.findall(r'\.([a-zA-Z][\w-]+)', re.sub(r'/\*[\s\S]*?\*/|\{[^}]*\}', '', t)) if c not in scripts and not built(c) and not THEIRS.match(c)))
section('settings nothing reads', (f'{f}: {k}' for f, t in code.items() if f.endswith('.gschema.xml')
                                   for k in re.findall(r'<key name="([^"]+)"', t) if k not in shipped))
section('files nothing names', (f for f in files if f.startswith(('extensions/', 'tools/', 'tests/'))
                                    and not re.search(r'\.test\.mjs$|\.gschema\.xml$|NOTICE|icons/widgets/', f) and not any(
    os.path.basename(f) in t or os.path.splitext(os.path.basename(f))[0] in t for g, t in texts.items() if g != f)))
print(f'{found} to look at' if found else 'nothing dead')
sys.exit(bool(found))
