// The page for trying the cat. Nothing of this goes into GNOME Shell.
import {MOVES} from '../../extensions/goocat@local/cat/moves.js';
import {LOOKS, shapes, yarn, bones} from '../../extensions/goocat@local/cat/draw.js';
import {Cat} from '../../extensions/goocat@local/cat/brain.js';
import {paint} from './paint-canvas.js';

const $ = id => document.getElementById(id);
const store = {get look() { try { return localStorage.gooCat; } catch { return null; } }, set look(v) { try { localStorage.gooCat = v; } catch { /* private window */ } }};
let look = LOOKS[store.look] ? store.look : 'ink', scale = 1.8;

function button(parent, label, click, pressed) {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => { click(b); refresh(); };
    b.isOn = pressed;
    parent.append(b);
    return b;
}
const refresh = () => document.querySelectorAll('button').forEach(b => b.isOn && b.setAttribute('aria-pressed', b.isOn()));

function fit(canvas, tall) {
    const dpr = devicePixelRatio || 1, w = canvas.clientWidth, h = tall ?? canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
        if (tall)
            canvas.style.height = tall + 'px';
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return [ctx, w, h];
}
function draw(ctx, list, x, y, s) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s); paint(ctx, list); ctx.restore();
}

// ── playground
const play = $('play'), cat = new Cat(innerWidth / 2, innerHeight / 2, scale);
const ball = {x: innerWidth * 0.72, y: innerHeight * 0.62, angle: 0};
const file = {x: innerWidth * 0.86, y: innerHeight * 0.36, angle: 0};
globalThis.gooCat = {cat, ball, file};

for (const id in LOOKS)
    button($('top'), LOOKS[id].label, () => { store.look = look = id; rows(); }, () => look === id);
for (const [label, s] of [['Small', 1.2], ['Medium', 1.8], ['Large', 3]])
    button($('top'), label, () => (cat.scale = scale = s), () => scale === s);
button($('top'), 'Light background', () => document.documentElement.classList.toggle('light'), () => document.documentElement.classList.contains('light'));
for (const id in MOVES) {
    if (!['walk', 'run', 'drag'].includes(id))
        button($('moves'), MOVES[id].label, () => cat.play(id, ['load', 'sit', 'sleep', 'lie', 'puddle', 'melt'].includes(id)));
}

const onStage = e => !e.target.closest('button');
const now = () => performance.now() / 1000;
play.addEventListener('pointermove', e => {
    if (!onStage(e))
        return;
    const r = play.getBoundingClientRect();
    cat.point(e.clientX - r.left, e.clientY - r.top, now());
    if (!cat.pulling && cat.kept && Math.hypot(cat.tx - cat.x, cat.ty - cat.y) > 170 * scale / 1.8)
        cat.play(cat.move === 'puddle' || cat.move === 'melt' ? 'pour' : cat.move === 'sleep' || cat.move === 'lie' ? 'wake' : 'idle');
});
play.addEventListener('pointerdown', e => {
    if (!onStage(e))
        return;
    const r = play.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    cat.press(['left', 'middle', 'right'][e.button] ?? 'left');
    if (e.button === 1)
        e.preventDefault();
    if (e.button === 0 && Math.hypot(x - ball.x, y - ball.y + 7 * scale) < 13 * scale)
        cat.pull(ball);
    else if (e.button === 0 && Math.abs(x - file.x) < 14 * scale && Math.abs(y - file.y + 12 * scale) < 18 * scale)
        cat.pull(file, 27);
});
addEventListener('pointerup', () => cat.release());
addEventListener('pointercancel', () => cat.release());
play.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => ['m', 'M', 'AudioVolumeUp', 'AudioVolumeDown'].includes(e.key) && !e.repeat && cat.play('meow'));
play.addEventListener('wheel', () => cat.scroll(), {passive: true});

function paper(ctx) {
    ctx.save(); ctx.translate(file.x, file.y); ctx.scale(scale, scale);
    ctx.fillStyle = '#0003'; ctx.beginPath(); ctx.ellipse(0, 0, 11, 3, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#f4f4f6'; ctx.beginPath(); ctx.moveTo(-9, -24); ctx.lineTo(4, -24); ctx.lineTo(9, -19); ctx.lineTo(9, 0); ctx.lineTo(-9, 0); ctx.fill();
    ctx.fillStyle = '#b9bdca'; ctx.beginPath(); ctx.moveTo(4, -24); ctx.lineTo(9, -19); ctx.lineTo(4, -19); ctx.fill();
    for (const [y, long] of [[-15, 12], [-11, 12], [-7, 7]]) ctx.fillRect(-6, y, long, 1.2);
    ctx.fillStyle = getComputedStyle(document.body).color; ctx.font = '600 6.5px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('goo.txt', 0, 9);
    ctx.restore();
}

function stage(dt) {
    cat.tick(dt);
    const [ctx, w, h] = fit($('stage')), L = LOOKS[look];
    const toy = () => {
        if (cat.pulling && cat.yarn === ball) {
            const m = bones(cat.pose(), L), [mx, my] = m.screen(m.skull([0, -L.head * 0.4, L.head * 0.95]));
            const [x1, y1, x2, y2] = [cat.x + mx * scale, cat.y + my * scale, ball.x, ball.y - 10 * scale];
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo((x1 + x2) / 2, Math.max(y1, y2) + 10 * scale, x2, y2);
            ctx.strokeStyle = '#8fd8f2'; ctx.lineWidth = scale; ctx.lineCap = 'round'; ctx.stroke();
        }
        draw(ctx, yarn(ball.angle), ball.x, ball.y, scale);
    };
    ball.x = Math.max(20, Math.min(w - 20, ball.x)); ball.y = Math.max(60, Math.min(h - 70, ball.y));
    file.x = Math.max(30, Math.min(w - 30, file.x)); file.y = Math.max(90, Math.min(h - 90, file.y));
    const things = [[ball.y, toy], [file.y, () => paper(ctx)], [cat.y, () => draw(ctx, shapes(cat.pose(), L), cat.x, cat.y, scale)]];
    things.sort((a, b) => a[0] - b[0]).forEach(([, show]) => show());
}

// ── every move
let shown = 'walk', t = 0, speed = 1, yaw = -50, running = true, skeleton = false;
for (const id in MOVES)
    button($('names'), MOVES[id].label, () => { shown = id; t = 0; running = true; }, () => shown === id);
for (const [arrow, deg, name] of [['↖', -135, 'up left'], ['↑', 180, 'up'], ['↗', 135, 'up right'], ['←', -90, 'left'], ['·', -50, 'default'], ['→', 90, 'right'], ['↙', -45, 'down left'], ['↓', 0, 'down'], ['↘', 45, 'down right']])
    button($('facing'), arrow, () => { yaw = deg; rows(); }, () => yaw === deg).ariaLabel = 'Facing ' + name;
button($('speeds'), 'Pause', () => (running = !running), () => !running);
for (const s of [0.25, 0.5, 1])
    button($('speeds'), s + 'x', () => (speed = s), () => speed === s);
button($('speeds'), 'Show bones', () => (skeleton = !skeleton), () => skeleton);
$('scrub').oninput = e => { t = Number(e.target.value); running = false; refresh(); };

function player(dt) {
    const m = MOVES[shown];
    if (running) {
        t += dt * speed / m.seconds;
        if (t > (m.loop ? 1 : 1.25))
            t = 0;
        $('scrub').value = Math.min(t, 1);
    }
    const p = m.at(Math.min(t, 1)), [ctx, w, h] = fit($('big')), s = w / 100, x = w / 2, y = h * 0.76;
    p.yaw += yaw * Math.PI / 180;
    ctx.globalAlpha = skeleton ? 0.45 : 1;
    draw(ctx, shapes(p, LOOKS[look]), x, y, s);
    if (skeleton) {
        ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.lineWidth = 0.5;
        for (const [name, list] of Object.entries(bones(p, LOOKS[look]).groups)) {
            ctx.strokeStyle = ctx.fillStyle = {body: '#ffd36b', head: '#8fd8f2', tail: '#f28fb5', fl: '#9be28a', fr: '#9be28a'}[name];
            for (const [a, b, r, c, d, e] of list) {
                for (const [u, v, q] of [[a, b, r], [c, d, e]]) { ctx.beginPath(); ctx.arc(u, v, q, 0, 7); ctx.stroke(); }
                ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke();
            }
        }
        ctx.restore();
    }
    $('frame').textContent = `${m.label}, ${m.seconds} s, ${Math.round(Math.min(t, 1) * 100)}%`;
}

const strips = {};
for (const id in MOVES) {
    const b = button($('rows'), MOVES[id].label, () => { shown = id; t = 0; running = true; $('player').scrollIntoView({behavior: 'smooth', block: 'center'}); });
    b.className = 'row';
    const info = document.createElement('span'); info.textContent = `${MOVES[id].seconds} s`;
    strips[id] = document.createElement('canvas');
    b.append(info, strips[id]);
}
function rows() {
    for (const id in strips) {
        const [ctx, w] = fit(strips[id], 110), n = Math.max(5, Math.min(14, Math.floor(w / 84)));
        for (let i = 0; i < n; i++) {
            const p = MOVES[id].at(i / (MOVES[id].loop ? n : n - 1));
            p.yaw += yaw * Math.PI / 180;
            draw(ctx, shapes(p, LOOKS[look]), (i + 0.5) * w / n, 92, 1.25);
        }
    }
}

const visible = {};
const watch = new IntersectionObserver(list => list.forEach(e => (visible[e.target.id] = e.isIntersecting)));
watch.observe($('stage')); watch.observe($('big'));
let last = performance.now();
requestAnimationFrame(function frame(at) {
    const dt = Math.min(0.1, (at - last) / 1000);
    last = at;
    if (visible.stage) stage(dt);
    if (visible.big) player(dt);
    requestAnimationFrame(frame);
});
addEventListener('resize', rows);
rows();
refresh();
