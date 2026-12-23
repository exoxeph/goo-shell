// Goo Shell site: the loops, the living headline, the parts switcher, the accent swatches, the copy button.
const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// the loops: a video loads and plays only while it is on screen, and pauses when it leaves
const loops = [...document.querySelectorAll('video.loop')];
const watch = new IntersectionObserver(entries => {
  for (const e of entries) {
    const v = e.target;
    if (e.isIntersecting) {
      if (!v.getAttribute('src')) v.src = v.dataset.src;
      if (!still) v.play().catch(() => {});
    } else {
      v.pause();
    }
  }
}, {rootMargin: '200px 0px'});
loops.forEach(v => watch.observe(v));

// the living headline: each letter breathes on its own beat and swells under the pointer
// (screen readers keep reading the plain heading through aria-label)
const h1 = document.querySelector('h1');
if (h1 && !still) {
  const text = h1.textContent;
  h1.setAttribute('aria-label', text.replace(/\u00a0/g, ' '));
  let i = 0;
  h1.innerHTML = text.split(/(\s+)/).map(word => /^\s+$/.test(word) ? word
    : `<span class="word" aria-hidden="true" style="white-space: nowrap">${[...word].map(ch => `<span class="letter" style="--i: ${i++}">${ch}</span>`).join('')}</span>`).join('');
  const letters = [...h1.querySelectorAll('.letter')];
  h1.addEventListener('pointermove', e => {
    for (const l of letters) {
      const r = l.getBoundingClientRect();
      const near = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)) < r.height * 0.6;
      l.classList.toggle('swell', near);
    }
  });
  h1.addEventListener('pointerleave', () => letters.forEach(l => l.classList.remove('swell')));
}

// the hero's strand drops straight out of the nav island
const hang = document.querySelector('.hero-hang');
const island = document.querySelector('.island');
const placeStrand = () => {
  if (!hang || !island) return;
  const a = island.getBoundingClientRect(), h = hang.getBoundingClientRect();
  const x = a.left + a.width / 2 - h.left;
  hang.style.setProperty('--strand-x', `${Math.max(64, Math.min(h.width - 64, x))}px`);
};
placeStrand();
window.addEventListener('resize', placeStrand);

// six parts: a vertical tab list that swaps the one playing recording
const list = document.querySelector('.parts-list');
if (list) {
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const panel = document.querySelector('[data-shot="part"] video');
  const select = (tab, focus) => {
    tabs.forEach(t => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    });
    panel.poster = tab.dataset.loop + '.jpg';
    panel.dataset.src = tab.dataset.loop + '.mp4';
    panel.src = panel.dataset.src;
    panel.setAttribute('aria-label', tab.dataset.alt);
    panel.play().catch(() => {});
    if (focus) tab.focus({preventScroll: true});
  };
  tabs.forEach(t => t.addEventListener('click', () => select(t)));
  list.addEventListener('keydown', e => {
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    const next = {ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: tabs.length - 1}[e.key];
    if (next === undefined) return;
    e.preventDefault();
    select(tabs[(next + tabs.length) % tabs.length], true);
  });
}

// the swatches: the page takes the wallpaper picker's colours, remembered for the next visit
const swatches = [...document.querySelectorAll('.swatch')];
const pick = s => {
  swatches.forEach(b => b.setAttribute('aria-pressed', String(b === s)));
  document.documentElement.style.setProperty('--color-accent', s.style.getPropertyValue('--c'));
  try { localStorage.setItem('goo-accent', s.getAttribute('aria-label')); } catch {}
};
swatches.forEach(s => s.addEventListener('click', () => pick(s)));
try {
  const saved = swatches.find(s => s.getAttribute('aria-label') === localStorage.getItem('goo-accent'));
  if (saved) pick(saved);
} catch {}

// copy the install commands
document.querySelectorAll('.copy').forEach(b => b.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(b.parentElement.querySelector('code').innerText);
    b.textContent = 'Copied';
  } catch {
    b.textContent = 'Select and copy';
  }
  setTimeout(() => (b.textContent = 'Copy'), 1600);
}));

// every move down the page is one slow glide to a place that is re-aimed each frame (sections further down are drawn only
// as they come near, so their place can shift while we travel)
const islandEnd = () => document.querySelector('.island')?.getBoundingClientRect().bottom ?? 0;
const clampY = y => Math.max(0, Math.min(y, document.documentElement.scrollHeight - window.innerHeight));
const slowly = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
let travel = null;   // the glide under way
const glideTo = (goal, time, done) => {
  if (still) {
    window.scrollTo(0, clampY(goal()));
    done?.();
    return;
  }
  const mine = travel = {};
  const from = window.scrollY;
  const start = performance.now();
  const step = now => {
    if (travel !== mine) return;
    const t = Math.min(1, Math.max(0, (now - start) / time));
    window.scrollTo(0, from + (clampY(goal()) - from) * slowly(t));
    if (t < 1) return requestAnimationFrame(step);
    travel = null;
    done?.();
  };
  requestAnimationFrame(step);
};
// a finger on the screen takes over at once
window.addEventListener('touchstart', () => { travel = null; }, {passive: true});

// in-page links: the section's top just below the island
const glide = target => {
  const goal = () => target === document.body ? 0 : target.getBoundingClientRect().top + window.scrollY - islandEnd() - 24;
  const time = Math.min(1600, 900 + Math.abs(clampY(goal()) - window.scrollY) * 0.2);
  glideTo(goal, time, () => target.focus({preventScroll: true}));
};

// sectional scrolling: one turn of the wheel, one swipe or one Page Down glides to the next section. A section that fits
// is centred below the island; a taller one gets several stops, so nothing in it is skipped
const SECTION_TIME = 1200;
const places = [...document.querySelectorAll('main > section, body > footer')];
const stops = () => {
  const top = islandEnd(), room = window.innerHeight - top, y = window.scrollY, out = [];
  places.forEach((el, n) => {
    const height = el.getBoundingClientRect().height;
    const at = () => el.getBoundingClientRect().top + window.scrollY - top;
    const over = height + 32 - room;
    if (n === 0) out.push(() => 0);
    if (over <= 60) {
      if (n) out.push(() => at() - (room - el.getBoundingClientRect().height) / 2);
      return;
    }
    const more = Math.ceil(over / (room * 0.7));
    for (let k = n ? 0 : 1; k <= more; k++)
      out.push(() => at() - 16 + over * k / more);
  });
  // stops that land in the same place (the last ones, at the foot of the page) count once
  return out.map(goal => ({goal, y: clampY(goal())})).filter((s, i, all) => !i || s.y - all[i - 1].y > 60);
};
const turnTo = direction => {
  const y = window.scrollY, all = stops();
  const next = direction > 0 ? all.find(s => s.y > y + 30) : all.reverse().find(s => s.y < y - 30);
  if (next) glideTo(next.goal, SECTION_TIME);
  return !!next;
};
const sectional = () => !still && window.innerHeight >= 560;
let turned = 0, lastWheel = 0, lastSize = 0, waiting = false;
window.addEventListener('wheel', e => {
  if (!sectional() || e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY) return;
  e.preventDefault();
  const size = Math.abs(e.deltaY) * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1);
  const pause = e.timeStamp - lastWheel > 160;
  // a trackpad keeps sending ever smaller steps after the fingers leave: wait for a pause or a fresh push. A mouse
  // wheel's notches are all one size
  const fresh = pause || size >= 100 || size > lastSize * 1.8 + 4;
  lastWheel = e.timeStamp;
  lastSize = size;
  if (travel) {
    waiting = true;
    turned = 0;
    return;
  }
  if (waiting && !fresh) return;
  waiting = false;
  if (pause) turned = 0;
  turned += size * Math.sign(e.deltaY);
  if (Math.abs(turned) < 24) return;
  waiting = true;
  turnTo(Math.sign(turned));
  turned = 0;
}, {passive: false});
window.addEventListener('keydown', e => {
  if (!sectional() || e.ctrlKey || e.altKey || e.metaKey) return;
  const space = e.key === ' ' && !e.target.closest?.('button, a, video, input, textarea, select, [role="tab"]');
  const direction = e.key === 'PageDown' || (space && !e.shiftKey) ? 1 : e.key === 'PageUp' || (space && e.shiftKey) ? -1 : 0;
  if (!direction) return;
  e.preventDefault();
  if (!travel) turnTo(direction);
});

document.querySelectorAll('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
  const hash = a.getAttribute('href');
  const target = hash === '#top' ? document.body : document.querySelector(hash);
  if (!target) return;
  e.preventDefault();
  if (target !== document.body && !target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  glide(target);
}));

// a link that arrives with a #section still lands there, then the address bar is tidied back to the plain URL
if (location.hash) {
  window.addEventListener('load', () => {
    const target = document.querySelector(location.hash);
    if (target) glide(target);
    history.replaceState(null, '', location.pathname + location.search);
  });
}
