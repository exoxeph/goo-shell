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

// in-page links glide there: eased out like a settling spring, re-aimed every frame (sections further down are drawn
// only as they come near, so their place can shift while we travel); the island's height is left clear above
const glide = target => {
  const offset = () => (document.querySelector('.island')?.getBoundingClientRect().bottom ?? 0) + 24;
  const goal = () => Math.max(0, Math.min(target.getBoundingClientRect().top + window.scrollY - offset(),
    document.documentElement.scrollHeight - window.innerHeight));
  if (still) {
    window.scrollTo(0, goal());
  } else {
    const from = window.scrollY;
    const time = Math.min(1100, 500 + Math.abs(goal() - from) * 0.18);
    const start = performance.now();
    const ease = t => 1 - Math.pow(1 - t, 4);
    let stop = false;
    const cancel = () => { stop = true; };
    window.addEventListener('wheel', cancel, {once: true, passive: true});
    window.addEventListener('touchstart', cancel, {once: true, passive: true});
    const step = now => {
      if (stop) return;
      const t = Math.min(1, (now - start) / time);
      window.scrollTo(0, from + (goal() - from) * ease(t));
      if (t < 1) requestAnimationFrame(step);
      else target.focus({preventScroll: true});
    };
    requestAnimationFrame(step);
  }
};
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
