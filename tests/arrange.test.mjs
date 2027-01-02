import assert from 'node:assert/strict';
import test from 'node:test';
import {PLANS, arrange, calmest} from '../extensions/deskwidgets@local/host/arrange.js';
import {sizeOf} from '../extensions/deskwidgets@local/host/sizes.js';
import {iconCells} from '../extensions/deskwidgets@local/positions.js';

const KINDS = [['clock', 'medium'], ['music', 'medium'], ['today', 'large'], ['bed', 'small'], ['calendar', 'medium'], ['weather', 'large'],
    ['github', 'small'], ['focus', 'small'], ['wifi', 'small'], ['updates', 'medium'], ['bowl', 'small'], ['sill', 'small'], ['system', 'large'],
    ['sticky', 'medium'], ['sticky', 'small'], ['box', 'small'], ['post', 'small'], ['yarn', 'medium'], ['clock', 'small'], ['calendar', 'large']];
const some = n => KINDS.slice(0, n).map(([type, size], i) => ({id: `${type}${i}`, type, ...sizeOf(type, size)}));
const SCREENS = [[1366, 768], [1920, 1080], [1920, 1200], [2560, 1440], [3440, 1440], [3840, 1080]];
const over = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('nothing overlaps or leaves the screen, whatever the screen and the pods', () => {
    let tried = 0;
    for (const [w, h] of SCREENS) {
        for (const pods of [{left: 80, right: 0}, {left: 0, right: 80}, {left: 0, right: 0}]) {
            for (const icons of [[], iconCells(w, h - 80, 7, 'standard', 'bottom-right'), iconCells(w, h - 80, 3, 'large', 'top-left')]) {
                const area = {width: w, height: h - 80, ...pods, icons};
                for (const [plan] of PLANS) {
                    for (const n of [1, 2, 3, 5, 8, 13, 20]) {
                        const items = some(n), {places, left} = arrange(plan, items, area, 'center');
                        const put = items.filter(i => places[i.id]).map(i => ({...i, ...places[i.id]})), says = `${plan} ${n} on ${w}x${h} ${JSON.stringify(pods)} ${icons.length} icons`;
                        assert.equal(put.length + left.length, n, says);
                        for (const [i, a] of put.entries()) {
                            assert.ok(a.x >= pods.left && a.y >= 0 && a.x + a.width <= w - pods.right && a.y + a.height <= area.height, says);
                            assert.ok(!put.slice(i + 1).some(b => over(a, b)) && !icons.some(b => over(a, b)), says);
                        }
                        tried++;
                    }
                }
            }
        }
    }
    assert.equal(tried, SCREENS.length * 3 * 3 * PLANS.length * 7);
});

test('what there is room for is placed', () => {
    const area = {width: 1920, height: 1120, left: 80, right: 0, icons: []};
    for (const [plan] of PLANS)
        assert.deepEqual(arrange(plan, some(7), area, 'left').left, [], plan);
    assert.ok(arrange('shelf', some(20), {...area, width: 1366, height: 690}, 'left').left.length > 0);
});

test('each plan goes where its name says', () => {
    const area = {width: 1920, height: 1120, left: 80, right: 0, icons: []}, items = some(4);
    const all = plan => items.map(i => ({...i, ...arrange(plan, items, area, 'right').places[i.id]}));
    assert.ok(all('shelf').every(i => i.y > 560), 'along the bottom');
    assert.ok(all('left').every(i => i.x + i.width < 960));
    assert.ok(all('right').every(i => i.x > 960));
    const [clock, ...rest] = all('big');
    assert.ok(clock.y < 200 && clock.x > 960 && rest.every(i => i.y > 560), 'the clock in the calm third, the rest below');
});

test('cards of any size of their own fit too', () => {
    const items = [{id: 'a', type: 'x', width: 208, height: 351}, {id: 'b', type: 'x', width: 430, height: 90}, {id: 'c', type: 'x', width: 5000, height: 90}];
    const {places, left} = arrange('right', items, {width: 1920, height: 1000, left: 0, right: 0, icons: []}, 'left');
    assert.ok(places.a && places.b && left[0] === 'c');
});

test('the calmest third of a picture', () => {
    const width = 30, height = 20, picture = quiet => ({width, height, channels: 3, rowstride: 96,
        pixels: Uint8Array.from({length: 96 * height}, (_, i) => (i % 96 / 3 | 0) / 10 >= quiet && (i % 96 / 3 | 0) / 10 < quiet + 1 ? 90 : i * 7919 % 251)});
    assert.deepEqual([0, 1, 2].map(i => calmest(picture(i))), ['left', 'center', 'right']);
});
