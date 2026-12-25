import assert from 'node:assert/strict';
import test from 'node:test';
import {clashes, COMMANDS, firstLink, githubProject, pretty, SHORTCUTS} from '../extensions/goo-shell@local/actions.js';

test('the same keys read the same however they were written', () => {
    assert.equal(pretty('<Shift><Super>n'), 'Super + Shift + N');
    assert.equal(pretty('<Super><Shift>N'), 'Super + Shift + N');
    assert.equal(pretty('<Primary><Alt>Delete'), 'Ctrl + Alt + Delete');
});

test('a key used twice is reported with who uses it', () => {
    const found = clashes([{title: 'a', keys: ['<Super>x', '<Super>x']}, {title: 'b', keys: ['<Super>X']},
        {title: 'c', keys: ['<Super>y', '']}]);
    assert.deepEqual([...found], [['Super + X', ['a', 'b']]]);
});

test('GitHub remotes, origin first, and nothing else', () => {
    const config = '[remote "fork"]\n url = https://github.com/me/fork\n[remote "origin"]\n url = git@github.com:me/real.git\n';
    assert.equal(githubProject(config), 'me/real');
    assert.equal(githubProject('[remote "origin"]\n url = https://token@github.com/me/x.git\n'), 'me/x');
    assert.equal(githubProject('[remote "origin"]\n url = https://github.com.evil.test/me/x\n'), null);
    assert.equal(githubProject('[branch "main"]\n url = https://github.com/me/x\n'), null);
});

test('links found in read text', () => {
    assert.equal(firstLink('see https://example.org/a).'), 'https://example.org/a');
    assert.equal(firstLink('at www.example.org, then'), 'https://www.example.org');
    assert.equal(firstLink('file:///etc/passwd and javascript:alert(1)'), null);
});

test('every shortcut row runs a command that exists', () => {
    const known = new Set(COMMANDS.map(c => c[0]));
    for (const [, title, , , command] of SHORTCUTS)
        assert.ok(!command || known.has(command), title);
});

const share = await import('../extensions/goo-shell@local/share.js');
const colours = await import('../extensions/goo-shell@local/colours.js');
const {plan, switches} = await import('../extensions/goo-shell@local/modes.js');

test('a hostile settings file gives up only known, checked values', () => {
    const out = share.clean(JSON.stringify({format: share.FORMAT, version: 1,
        addons: {'codepulse@local': false, 'evil@x': true, 'goo-shell@local': false, 'blobbar@local': 'yes'},
        settings: {
            'deskwidgets': {'notes-dir': '/', 'wallpaper-dirs': ['/'], 'ping-target': 'x', 'capture': ['a'], 'notify': true},
            'codepulse': {'repo-folders': ['/'], 'use-gh-cli': true, 'quiet-hours-start': '$(x)'},
            'goo-shell': {'clipboard': ['<Super>o'], 'cheatsheet': ['q']},
            'org.gnome.settings-daemon.plugins.media-keys': {'custom-keybindings': ['x']},
        },
        widgets: [{id: 'a', type: 'github', size: 'small', settings: {repository: 'x/y'}}, {id: 'b', type: 'evil', size: 'small'},
            {id: 'c', type: 'weather', size: 'huge'}],
        positions: {'a': {x: -5, y: 1e9}, '__proto__x/': {x: 1, y: 1}},
        approvals: {sample: '1'}, bar: 'rm', colour: 'url(x)', wallpaper: {type: 'sh', data: 'AA'}}));
    assert.deepEqual(out, {addons: {'codepulse@local': false},
        settings: {'goo-shell': {clipboard: ['<Super>o']}, 'deskwidgets': {notify: true}},
        widgets: [{id: 'a', type: 'github', size: 'small', settings: {}}],
        positions: {a: {x: 0, y: 20000}}, bar: null, colour: null, wallpaper: null});
    assert.throws(() => share.clean('{"format":"x"}'));
    assert.throws(() => share.clean('not json'));
});

test('loading widgets keeps what you typed into yours', () => {
    const mine = [{id: 'w', type: 'sticky', size: 'small', settings: {note: 'notes/a.md'}}];
    assert.deepEqual(share.mergeWidgets(mine, [{id: 'z', type: 'sticky', size: 'large', settings: {}}]),
        [{id: 'z', type: 'sticky', size: 'large', settings: {note: 'notes/a.md'}}]);
});

test('VS Code settings come back byte for byte, and yours are never overwritten', () => {
    for (const text of ['{\n    "editor.fontSize": 14\n}\n', '// mine\n{}', '{"a": 1,}']) {
        const added = colours.vscodeAdd(text, '#8b5cf6');
        assert.match(added, /colorCustomizations/);
        assert.equal(colours.vscodeRemove(added), text);
        assert.equal(colours.vscodeRemove(colours.vscodeAdd(added, '#000000')), text);
    }
    assert.throws(() => colours.vscodeAdd('{"workbench.colorCustomizations": {}}', '#8b5cf6'));
    assert.throws(() => colours.vscodeAdd('[1]', '#8b5cf6'));
});

test('very dark and very bright accents stay readable', () => {
    assert.notEqual(colours.readable('#000000').colour, '#000000');
    assert.notEqual(colours.readable('#ffffff').colour, '#ffffff');
    assert.equal(colours.readable('#ffee88').text, '#101010');
    assert.equal(colours.readable('#3030a0').text, '#ffffff');
});

test('the nearest Zorin colour, only on Zorin themes', () => {
    assert.equal(colours.zorinTheme('ZorinBlue-Dark', '#8b5cf6'), 'ZorinPurple-Dark');
    assert.equal(colours.zorinTheme('ZorinRed-Light', '#888888'), 'ZorinGrey-Light');
    assert.equal(colours.zorinTheme('Adwaita', '#888888'), null);
});

test('everyday switches developer parts off and developer brings them back', () => {
    assert.ok(plan('everyday').off.includes('codepulse@local'));
    assert.deepEqual(plan('everyday').hidden, ['github', 'system']);
    assert.ok(plan('developer').on.includes('codepulse@local'));
    assert.deepEqual(plan('developer').off, []);
    assert.throws(() => plan('toString'));
});

test('a mode is switched in one step: only the last write changes what runs', () => {
    const runs = ({enabled, disabled}) => enabled.filter(u => !disabled.includes(u)).sort();
    const now = {enabled: ['mine', 'a', 'b', 'c'], disabled: ['d', 'old']}, steps = switches(now, {on: ['a', 'd', 'new'], off: ['b', 'c']});
    let at = now;
    const seen = steps.map(([key, list]) => runs(at = {...at, [key]: list}));
    assert.deepEqual(seen.pop(), ['a', 'd', 'mine', 'new']);
    for (const between of seen)
        assert.deepEqual(between, runs(now));
    assert.ok(at.disabled.includes('old') && at.enabled.every((u, i) => at.enabled.indexOf(u) === i));
    assert.deepEqual(switches({enabled: ['a', 'b'], disabled: []}, {on: ['a'], off: ['b']}), [['disabled', ['b']]]);
    assert.deepEqual(switches({enabled: ['a'], disabled: ['b']}, {on: ['a'], off: ['b']}), []);
});
