// Where the page draws goo itself: the opening that the scroll turns, and Venom beside Lite.
import {Pour, pass, skyOf} from './pour.js';

const $ = selector => document.querySelector(selector), $$ = selector => [...document.querySelectorAll(selector)];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// the island's part of the desktop, as the pictures in media/goo have it
const SCENE = {width: 1100, height: 740, x: 550, box: {width: 900, height: 662, pill: 160, bar: 29}, radius: 32, screen: [960, 0, 1920, 1200]};
const LOOKS = {venom: {file: 'dark', light: 0}, 'venom-light': {file: 'light', light: 1}};

const picture = async src => {
    const image = new Image();
    image.src = src;
    await image.decode();
    return image;
};
const sky = still ? null : picture('media/wall.webp').then(skyOf);
/** The goo for that canvas; null where it cannot be drawn, and the page stays with its pictures. */
const poured = async canvas => {
    if (still) return null;
    try {
        const pour = new Pour(canvas, {...SCENE, sky: await sky});
        await dress(pour, 'venom');
        return pour;
    } catch (error) {
        console.warn('No live goo here:', error);
        return null;
    }
};
const dress = async (pour, name) => {
    const {file, light} = LOOKS[name];
    if (!pour.looks[name]) pour.wear(name, await picture(`media/goo/${file}.webp`), light);
};

// ── the hero: the scroll turns the clock of one opening, both ways
const FIRST = 0.06, LAST = 0.8, SEED = 11;      // the part of the scroll that opens it, and which web is thrown
const hero = $('.hero'), text = $('.hero-text'), end = $('.hero-end'), shade = $('.hero-shade'), sheet = $('.hero-goo');
poured(sheet).then(pour => {
    if (!pour) return hero.classList.add('hero-flat');
    let length = 0, web = pour.web(SEED), age = 0, at = 0, last = 0, turning = 0;
    for (const whole = pour.web(SEED); pass(whole, 1 / 120);) length += 1 / 120;
    const turn = now => {
        const far = clamp(-hero.getBoundingClientRect().top / (hero.offsetHeight - innerHeight)), goal = clamp((far - FIRST) / (LAST - FIRST));
        at += (goal - at) * (1 - Math.exp(-clamp((now - last) / 1000, 0, 0.05) * 18));
        last = now;
        if (Math.abs(goal - at) < 0.0005) at = goal;
        const then = at * length;
        if (then < age) [web, age] = [pour.web(SEED), 0];       // goo knows no way back but from the start
        pass(web, then - age + (at === 1 ? 0.2 : 0));        // and lies quite still at the end
        age = then;
        pour.draw(at > 0 ? web : null, 'venom', at === goal);
        const gone = clamp((far - 0.02) / 0.09);
        text.style.opacity = shade.style.opacity = 1 - gone;
        text.style.visibility = gone === 1 ? 'hidden' : '';
        end.style.opacity = clamp((at - 0.93) / 0.06);
        turning = at === goal ? 0 : requestAnimationFrame(turn);
    };
    const go = () => {
        if (turning || hero.getBoundingClientRect().bottom < 0) return;
        last = performance.now();
        turning = requestAnimationFrame(turn);
    };
    addEventListener('scroll', go, {passive: true});
    new ResizeObserver(() => {
        pour.fit(sheet.clientWidth);
        go();
    }).observe(sheet);
});

// ── Lite is a recording. Venom is live: it opens, stays a while, closes, and is thrown differently the next time
const LINES = {
    lite: 'Lite is the default: soft black shapes that drip, stretch and snap back.',
    venom: 'Venom shoots a web, and the goo runs down it until the holes close.',
    'venom-light': 'In the light theme the goo turns white and folds like silk.',
};
const SLOWER = 1.5, STAYS_OPEN = 1.9, STAYS_CLOSED = 0.9;
const stage = $('.motion-stage'), lite = $('.motion-stage video'), desk = $('.motion-desk'), wet = $('.motion-goo');
let way = 'venom', seen = false, goo = null, pour = null, web = null, rest = STAYS_CLOSED, ticking = 0, before = 0;

const tick = now => {
    const dt = clamp((now - before) / 1000, 0, 0.05);
    before = now;
    if (rest > 0) {
        rest -= dt;
        if (rest <= 0) {
            if (web) web.close();
            else web = pour.web();
        }
    } else {
        if (!pass(web, dt / SLOWER)) {
            rest = web.opening ? STAYS_OPEN : STAYS_CLOSED;
            if (!web.opening) web = null;
        }
        pour.draw(web, way);
    }
    ticking = seen && way !== 'lite' ? requestAnimationFrame(tick) : 0;
};

const play = async () => {
    const asked = way;
    lite.hidden = asked !== 'lite';
    if (asked === 'lite') {
        if (!lite.src) lite.src = lite.dataset.src;
        if (seen && !still) lite.play().catch(() => {});
        return;
    }
    lite.pause();
    pour = await (goo ??= poured(wet));
    if (pour) await dress(pour, asked);
    // live goo opens over the closed desktop; without it the picture of the open one says the same
    const src = `media/goo/${LOOKS[asked].file}${pour ? '-closed' : ''}.webp`;
    await picture(src);
    if (way !== asked) return;
    desk.src = src;
    if (!pour || !seen || ticking) return;
    pour.fit(wet.clientWidth);
    before = performance.now();
    ticking = requestAnimationFrame(tick);
};
const choose = name => {
    way = name;
    $('.motion-line').textContent = LINES[name];
    lite.currentTime = 0;
    web = null;
    rest = STAYS_CLOSED;
    pour?.draw(null, name);
    play();
};
$$('[name="motion"]').forEach(input => input.addEventListener('change', () => choose(input.value)));
new IntersectionObserver(([{isIntersecting}]) => {
    seen = isIntersecting;
    if (seen) play();
    else lite.pause();
}, {threshold: 0.25}).observe(stage);
addEventListener('resize', () => {
    if (pour?.fit(wet.clientWidth) && way !== 'lite') pour.draw(web, way);
});
// a browser that comes back to the page keeps the choice it had
const chosen = $('[name="motion"]:checked').value;
if (chosen !== 'venom') choose(chosen);
