// Goo Shell's page: the scroll that opens the island, the recordings, the film, the cat and the copy button.
import {Tom} from './cat.js';

const $ = (selector, root = document) => root.querySelector(selector), $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ── the hero: a recording as pictures, turned by the scroll
const hero = $('.hero'), sheet = $('.hero-goo'), pen = sheet.getContext('2d');
const COUNT = 78, FIRST = 0.04, LAST = 0.86;          // the part of the scroll that turns them
const pictures = [];
let shown = -1, at = 0, turning = 0;

const load = n => new Promise(done => {
    const picture = new Image();
    picture.onload = () => {
        pictures[n] = picture;
        done();
    };
    picture.onerror = done;
    picture.src = `media/hero/${String(n + 1).padStart(2, '0')}.webp`;
});
/** The nearest picture that has arrived. */
const nearest = n => {
    for (let far = 0; far < COUNT; far++) {
        if (pictures[n - far]) return n - far;
        if (pictures[n + far]) return n + far;
    }
    return -1;
};
const draw = () => {
    const n = nearest(Math.round(at * (COUNT - 1)));
    if (n < 0 || n === shown) return;
    shown = n;
    pen.drawImage(pictures[n], 0, 0, sheet.width, sheet.height);
};
const through = () => clamp(-hero.getBoundingClientRect().top / (hero.offsetHeight - innerHeight));
const turn = () => {
    const far = through(), goal = clamp((far - FIRST) / (LAST - FIRST));
    at += (goal - at) * 0.16;
    if (Math.abs(goal - at) < 0.002) at = goal;
    draw();
    const text = $('.hero-text'), gone = clamp((far - 0.02) / 0.12);
    text.style.opacity = 1 - gone;
    text.style.visibility = gone === 1 ? 'hidden' : '';
    $('.hero-end').style.opacity = clamp((at - 0.9) / 0.08);
    turning = at === goal ? 0 : requestAnimationFrame(turn);
};
load(0).then(async () => {
    draw();
    if (still) return;
    const go = () => {
        if (!turning) turning = requestAnimationFrame(turn);
    };
    addEventListener('scroll', go, {passive: true});
    addEventListener('resize', go);
    go();
    // first a few from all over, then the ones between; half of them on a small screen
    const fine = innerWidth < 720 || navigator.connection?.saveData ? 2 : 1;
    const order = [];
    for (let step = 16; step >= fine; step /= 2)
        for (let n = 0; n < COUNT; n += step)
            if (!order.includes(n)) order.push(n);
    order.push(COUNT - 1);
    for (let i = 0; i < order.length; i += 6) {
        await Promise.all(order.slice(i, i + 6).map(load));
        shown = -1;
        go();
    }
});

// ── the recordings: loaded when they come near, playing only while they are looked at
const start = video => {
    if (!video.src) video.src = video.dataset.src;
    if (!still) video.play().catch(() => {});
};
const seen = new IntersectionObserver(entries => entries.forEach(({target, isIntersecting}) => isIntersecting ? start(target) : target.pause()), {threshold: 0.25});
$$('video.loop').forEach(video => seen.observe(video));

// on the wall one row plays at a time, the one nearest the middle of the window
const rows = $$('.row'), onScreen = new Set();
let playing = null;
const middle = row => {
    const {top, height} = row.getBoundingClientRect();
    return Math.abs(top + height / 2 - innerHeight / 2);
};
const pickRow = () => {
    const row = [...onScreen].sort((a, b) => middle(a) - middle(b))[0] ?? null;
    if (row === playing) return;
    if (playing) $$('video', playing).forEach(video => video.pause());
    playing = row;
    if (row) $$('video', row).forEach(start);
};
const rowSeen = new IntersectionObserver(entries => {
    entries.forEach(({target, isIntersecting}) => isIntersecting ? onScreen.add(target) : onScreen.delete(target));
    pickRow();
}, {threshold: [0, 0.3, 0.6, 0.9]});
rows.forEach(row => rowSeen.observe(row));

// ── Lite or Venom
const LINES = {
    lite: 'Lite is the default: soft black shapes that drip, stretch and snap back.',
    venom: 'Venom shoots a web, and the goo runs down it until the holes close.',
    'venom-light': 'In the light theme the goo turns white and folds like silk.',
};
const stage = $('.motion-stage'), ways = $$('video', stage);
let stageSeen = false;
const show = name => ways.forEach(video => {
    const on = video.dataset.motion === name;
    video.hidden = !on;
    if (!on) return video.pause();
    video.currentTime = 0;
    if (stageSeen) start(video);
});
$$('[name="motion"]').forEach(input => input.addEventListener('change', () => {
    $('.motion-line').textContent = LINES[input.value];
    show(input.value);
}));
new IntersectionObserver(([{isIntersecting}]) => {
    stageSeen = isIntersecting;
    const video = ways.find(each => !each.hidden);
    isIntersecting ? start(video) : video.pause();
}, {threshold: 0.25}).observe(stage);
// a browser that comes back to the page keeps the choice it had
const chosen = $('[name="motion"]:checked');
if (chosen.value !== 'venom') chosen.dispatchEvent(new Event('change'));

// ── the film
const film = $('#film-video'), play = $('.film-play');
play.addEventListener('click', () => {
    film.controls = true;
    play.hidden = true;
    film.play().catch(() => {});
    film.focus();
});
film.addEventListener('ended', () => {
    film.controls = false;
    film.load();            // back to its cover
    play.hidden = false;
});

// ── Ink: on the taskbar, at the part you are reading; at the cat's own part it moves up there
const bar = $('.bar'), links = $$('.bar a'), small = new Tom($('.bar-cat'), {unit: 0.62, still, pace: 2.2}), big = new Tom($('.cat-big'), {still, held: 'gone'});
let stop = 'top';
const spot = () => {
    const link = links.find(each => each.dataset.to === stop && each.offsetWidth) ?? links.find(each => each.offsetWidth);
    return link.offsetLeft + link.offsetWidth / 2;
};
small.place(spot());
const arrive = name => {
    if (name === stop) return;
    const was = stop;
    stop = name;
    links.forEach(link => link.dataset.to === name ? link.setAttribute('aria-current', 'true') : link.removeAttribute('aria-current'));
    if (name === 'cat') {
        small.hold('gone');
        big.hold('sit');
    } else {
        if (was === 'cat') {
            big.hold('gone');
            small.place(spot());
            small.hold('sit');
        } else {
            small.goTo(spot());
        }
    }
};
links[0].setAttribute('aria-current', 'true');
const stops = $$('[data-stop]');
const reading = () => {
    const line = innerHeight * 0.55, now = stops.filter(each => each.getBoundingClientRect().top <= line).at(-1);
    if (now) arrive(now.dataset.stop);
};
addEventListener('scroll', reading, {passive: true});
addEventListener('resize', () => small.place(spot()));
document.fonts.ready.then(() => small.place(spot()));
reading();

addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    small.face(event.clientX, event.clientY);
    big.face(event.clientX, event.clientY);
}, {passive: true});
const cat = $('.cat-big');
cat.addEventListener('pointerdown', event => event.button || big.press());
addEventListener('pointerup', () => big.release());
addEventListener('pointercancel', () => big.drop());
$$('.cat-moves button').forEach(button => button.addEventListener('click', () => {
    if (button.dataset.do !== 'look') return big.play(button.dataset.do);
    const snow = big.look === 'ink';
    big.wear(snow ? 'snow' : 'ink');
    small.wear(snow ? 'snow' : 'ink');
    $('i', button).textContent = snow ? 'Ink' : 'Snow';
    cat.setAttribute('aria-label', `${snow ? 'Snow, a white cat' : 'Ink, a black cat'}, sitting and watching your pointer`);
}));

// ── links inside the page glide, and land on the part itself for the keyboard
$$('a[href^="#"]').forEach(link => link.addEventListener('click', event => {
    const goal = $(link.getAttribute('href'));
    event.preventDefault();
    goal.scrollIntoView({behavior: still ? 'auto' : 'smooth'});
    goal.tabIndex = -1;
    goal.focus({preventScroll: true});
    goal.style.outline = 'none';
}));

$('.copy').addEventListener('click', async ({currentTarget: button}) => {
    try {
        await navigator.clipboard.writeText($('.command code').textContent);
        button.textContent = 'Copied';
    } catch {
        getSelection().selectAllChildren($('.command code'));
        button.textContent = 'Press Ctrl C';
    }
    setTimeout(() => (button.textContent = 'Copy'), 2000);
});
