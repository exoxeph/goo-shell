import test from 'node:test';
import assert from 'node:assert/strict';
import {Guest} from '../extensions/goocat@local/guest.js';

const S = 2.8;
const toyAt = (x, y, over = {}) => ({x, y, r: 44, held: false, still: true, bats: [], push(vx, vy) { this.bats.push([vx, vy]); }, ...over});
function run(guest, toy, seconds, each = () => {}) {
    for (let t = 0; t < seconds; t += 1 / 60) {
        each(t);
        guest.tick(1 / 60, toy);
    }
}

test('it pours out first, then goes to the ball', () => {
    const guest = new Guest(1000, 1000, S), toy = toyAt(2200, 1000);
    assert.equal(guest.sunk, 1);
    run(guest, toy, 0.3);
    assert.equal(guest.x, 1000);
    run(guest, toy, 6);
    assert.equal(guest.sunk, 0);
    assert.ok(Math.hypot(guest.x - 2200, guest.y - 1000) < 60 * S, `${guest.x}`);
});
test('it bats the ball away from itself, a few times, and then lets it be', () => {
    const guest = new Guest(1000, 1000, S), toy = toyAt(1400, 1000);
    run(guest, toy, 25);
    assert.ok(toy.bats.length >= 2 && toy.bats.length <= 5, `${toy.bats.length}`);
    assert.ok(toy.bats[0][0] > 0);
});
test('it does not bat a ball that is in a hand', () => {
    const guest = new Guest(1000, 1000, S), toy = toyAt(1400, 1000, {held: true});
    run(guest, toy, 8);
    assert.equal(toy.bats.length, 0);
});
test('a throw makes it play again', () => {
    const guest = new Guest(1000, 1000, S), toy = toyAt(1400, 1000);
    run(guest, toy, 15);
    const had = toy.bats.length;
    guest.wake();
    run(guest, toy, 8);
    assert.ok(toy.bats.length > had);
});
test('it sits still by a ball that lies still: nothing to draw', () => {
    const guest = new Guest(1000, 1000, S), toy = toyAt(1400, 1000);
    run(guest, toy, 20);
    assert.ok(guest.still);
});
test('it melts away when told, wherever it was', () => {
    const guest = new Guest(1000, 1000, S), toy = toyAt(3000, 1000);
    run(guest, toy, 2);
    guest.leave();
    const {x} = guest;
    run(guest, toy, 3);
    assert.ok(guest.gone && guest.x === x);
});
test('its picture never jumps', () => {
    const guest = new Guest(1000, 1000, S), toy = toyAt(1500, 1300);
    let was = null, worst = 0;
    run(guest, toy, 12, t => {
        if (t > 9)
            guest.leave();
        const p = guest.pose();
        if (was) {
            for (const k of ['yaw', 'bodyx', 'bodyy', 'lie', 'melt'])
                if (Number.isFinite(p[k]) && Number.isFinite(was[k])) {
                    const d = p[k] - was[k];
                    worst = Math.max(worst, Math.abs(k === 'yaw' ? Math.atan2(Math.sin(d), Math.cos(d)) : 0));
                }
        }
        was = p;
    });
    assert.ok(worst < 0.6, `${worst}`);
});
