import test from 'node:test';
import assert from 'node:assert/strict';
import {flip, flipped, flippedSheet} from '../extensions/parasite@local/flip.js';

const luminance = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);

test('greys turn over', () => {
    assert.equal(flipped('#000000'), '#ffffff');
    assert.equal(flipped('#fff'), '#000000');
    assert.equal(flipped('#141416'), '#ebebed');
});
test('what could be read on black can be read on white, in its own hue', () => {
    for (const hex of ['#8fd8f2', '#60a5fa', '#facc15', '#4ade80', '#f87171', '#fbbf24', '#a1a1aa', '#ffb76c', '#a693ff', '#f28fb5', '#c5e17a'])
        assert.ok(contrast(flipped(hex), '#ffffff') >= 4.3, `${hex} ${flipped(hex)} ${contrast(flipped(hex), '#ffffff').toFixed(1)}`);
    const [r, g, b] = flip([1, 0.4, 0.4]);
    assert.ok(r > g && Math.abs(g - b) < 0.01, 'red stays red');
});
test('a dark tint becomes a pale one', () => {
    assert.ok(luminance(flipped('#3a2e0b')) > 0.55);
    assert.ok(luminance(flipped('#0e3a5c')) > 0.45);
});
test('every way to write a colour, and nothing else', () => {
    assert.equal(flipped('rgba(255, 255, 255, 0.45)'), 'rgba(0, 0, 0, 0.45)');
    assert.equal(flipped('color: white; white-space: nowrap; background: black;'), 'color: #000000; white-space: nowrap; background: #ffffff;');
    assert.equal(flipped('#gooCat #1234'), '#gooCat #1234');
    assert.equal(flipped('background-image: url("file:///a/black/#ffffff.png"); color: #fff'), 'background-image: url("file:///a/black/#ffffff.png"); color: #000000');
    assert.equal(flipped('transparent'), 'transparent');
});
test('a shadow stays a shadow, a hairline is drawn in the other ink', () => {
    assert.equal(flipped('box-shadow: 0 6px 24px rgba(0,0,0,0.45); color: #000'), 'box-shadow: 0 6px 24px rgba(0,0,0,0.45); color: #ffffff');
    assert.equal(flipped('box-shadow: inset 0 0 0 1px rgba(255,255,255,0.1);'), 'box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.1);');
});
test('a sheet: selectors are left alone, and so is a rule marked for both', () => {
    assert.equal(flippedSheet('/* white on black */\n#fff.black { color: #fff; }\n/* both tones */\n.note { background-color: #fff; }\n.b { color: #fff; }'),
        '/* white on black */\n#fff.black { color: #000000; }\n/* both tones */\n.note { background-color: #fff; }\n.b { color: #000000; }');
    assert.equal(flippedSheet('#panel .x,\n#panel .y { color: #fff; }\n.b { color: #fff; }'), '#panel .x,\n#panel .y { color: #fff; }\n.b { color: #000000; }');
});
