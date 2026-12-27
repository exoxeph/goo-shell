// Venom's dashboard: the web over the whole screen, and a card torn out of it. No GNOME in here.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Fan, LINES, PANELS, SOLID, STRANDS, Tear, uniforms} from '../extensions/parasite@local/venom/fan.js';
import {FULL} from '../extensions/parasite@local/venom/web.js';

const reach = {origin: [960, 0], half: 932, height: 1076, neck: 100};
const make = () => new Fan({width: 1864, height: 1076, pill: 180, bar: 30});
const run = (fan, limit = 6, each = () => {}) => {
    let t = 0;          // real seconds: goo time goes 1.4 times as fast
    while (t < limit && fan.step(1.4 / 60)) {
        t += 1 / 60;
        each();
    }
    return t;
};
const sound = list => {
    for (const [name, value] of Object.entries(list))
        assert.ok([value].flat().every(Number.isFinite), `${name}: ${value}`);
};

test('opens, rests and closes, and all it tells the shaders are numbers of the right count', () => {
    const fan = make(), all = () => uniforms(fan, reach, [[36, 100, 1160, 900]], Array.from({length: 14}, (_, i) => [i * 90, 100, 80, 300]));
    fan.open();
    const opened = run(fan, 6, () => sound(all()));
    assert.ok(opened > 0.6 && opened < 0.85, `${opened}`);
    assert.equal(fan.front, FULL);
    const {ends, state, angles, panels, solid} = all();
    assert.deepEqual([ends.length, state.length, angles.length, panels.length, solid.length], [LINES * 4, LINES * 4, LINES, PANELS * 4, SOLID * 4]);
    fan.close();
    assert.ok(run(fan) < opened, 'and is sooner gone');
    assert.equal(fan.front, 0);
});

test('its lines go from one side round to the other, none past the edges', () => {
    for (let i = 0; i < 50; i++) {
        const {lines} = make();
        assert.ok(lines.every((line, k) => !k || line.angle > lines[k - 1].angle), 'in order: the rungs are between neighbours');
        assert.ok(lines.every(({to: [x, y], from: [a]}) => Math.abs(x) <= 932 && y <= 1076 && Math.abs(a) <= 90));
    }
});

test('a card tears its strands, reaches where it goes, and is done when it is let go', () => {
    const tear = new Tear(), home = [130, 300, 160, 50];
    let most = 0;
    for (let i = 0; i < 60; i++) {
        tear.set({home, now: [130 + 6 * i, 300 + i, 160, 50], slot: i > 30 ? [500, 380, 160, 50] : null});
        tear.step(1 / 60);
        sound(tear.uniforms);
        most = Math.max(most, tear.list.length);
        assert.equal(tear.uniforms.ends.length, STRANDS * 4);
    }
    assert.ok(most > 5 && most <= STRANDS);
    assert.ok(tear.hooks.every(hook => hook.cut), 'all of them have snapped');
    tear.set(null);
    assert.equal(tear.step(1 / 60), false);
});
