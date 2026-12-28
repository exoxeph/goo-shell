// A mouse wheel moves the page in jumps; this lets it glide there. Trackpads, touch, keys and the scroll bar are smooth
// already and stay as the browser has them, and so does everything for someone who wants no motion.
const PULL = 9;         // how hard the page is drawn to where the wheel wants it
let goal = 0, at = 0, last = 0, moving = 0, finger = 0;

const stop = () => {
    cancelAnimationFrame(moving);
    moving = 0;
};
const step = now => {
    at += (goal - at) * (1 - Math.exp(-Math.min(0.05, Math.max(0, now - last) / 1000) * PULL));
    last = now;
    if (Math.abs(goal - at) < 0.5) at = goal;
    scrollTo({top: at, behavior: 'instant'});
    moving = at === goal ? 0 : requestAnimationFrame(step);
};
const wheel = event => {
    if (event.defaultPrevented || event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    // a wheel turns in whole notches, a finger in anything between; what began as a finger stays one
    const notches = event.deltaMode !== 0 || event.wheelDeltaY && event.wheelDeltaY % 120 === 0;
    if (!notches || event.timeStamp - finger < 250) {
        finger = event.timeStamp;
        return stop();
    }
    event.preventDefault();
    const lines = event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? innerHeight * 0.9 : 1;
    if (!moving) at = goal = scrollY;
    goal = Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight, goal + event.deltaY * lines));
    if (moving || goal === at) return;
    last = performance.now();
    moving = requestAnimationFrame(step);
};
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    addEventListener('wheel', wheel, {passive: false});
    // whoever takes the page another way has it at once
    for (const name of ['pointerdown', 'keydown', 'touchstart', 'resize']) addEventListener(name, stop, {passive: true});
}
