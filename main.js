// Goo Shell's page: the recordings, the film, the cat and the copy button. The goo itself is in live.js.
import {Tom} from './cat.js';

const $ = (selector, root = document) => root.querySelector(selector), $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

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
    $('.cat-window').classList.toggle('snowy', snow);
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
