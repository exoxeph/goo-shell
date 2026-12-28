// SPDX-License-Identifier: GPL-3.0-or-later
// Goo Shell's cat in a browser: goocat/ is the extension's own code, unchanged; this paints it on a canvas and keeps its time.
import {LOOKS, lift, shapes} from './goocat/cat/draw.js';
import {FLOOR, HIGH, WIDE} from './goocat/cat/size.js';
import {Perch} from './goocat/perch.js';

function paint(c, list) {
    c.lineCap = c.lineJoin = 'round';
    for (const s of list) {
        c.globalAlpha = Math.max(0, Math.min(1, s.alpha ?? 1));
        c.beginPath();
        for (const p of s.paths) {
            const n = p.length, mid = i => [(p[i % n][0] + p[(i + 1) % n][0]) / 2, (p[i % n][1] + p[(i + 1) % n][1]) / 2];
            if (s.sharp || n < 5) {
                p.forEach((q, i) => i ? c.lineTo(...q) : c.moveTo(...q));
            } else {
                c.moveTo(...(s.closed ? mid(n - 1) : p[0]));
                for (let i = s.closed ? 0 : 1; i < (s.closed ? n : n - 1); i++)
                    c.quadraticCurveTo(...p[i], ...(!s.closed && i === n - 2 ? p[n - 1] : mid(i)));
            }
            if (s.closed) c.closePath();
        }
        if (s.fill) {
            c.fillStyle = s.fill;
            c.fill('evenodd');
        }
        if (s.stroke) {
            c.strokeStyle = s.stroke;
            c.lineWidth = s.width;
            c.stroke();
        }
    }
}

export class Tom {
    /** `unit`: CSS pixels a unit; without it the cat fills its canvas. `pace`: how much faster it walks. */
    constructor(canvas, {unit = 0, still = false, pace = 1, held = 'sit'} = {}) {
        Object.assign(this, {canvas, unit, still, pace, look: 'ink', visible: true});
        this.perch = new Perch(held);
        this._pen = canvas.getContext('2d');
        this._home = 0;
        this._size();
        new ResizeObserver(() => this._size()).observe(canvas);
        new IntersectionObserver(([{isIntersecting}]) => {
            this.visible = isIntersecting;
            this._go();
        }).observe(canvas);
        // now and then it blinks
        setInterval(() => {
            if (!this.visible || this.still || document.hidden) return;
            this.perch.blink();
            this._go();
        }, 4300);
    }

    _size() {
        const {canvas} = this, dense = Math.min(2, devicePixelRatio || 1);
        if (this.unit) {
            canvas.style.width = `${WIDE * this.unit}px`;
            canvas.style.height = `${HIGH * this.unit}px`;
        }
        const wide = canvas.clientWidth, high = canvas.clientHeight;
        this._scale = this.unit || Math.min(wide / WIDE, high / (HIGH + 4));
        const [w, h] = [Math.round(wide * dense), Math.round(high * dense)];
        if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
        this._dense = dense;
        this._draw();
    }

    _draw() {
        const c = this._pen, {canvas} = this, k = this._scale * this._dense, below = HIGH - FLOOR;
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, canvas.width, canvas.height);
        const {sunk} = this.perch;
        if (this.unit) canvas.style.transform = `translateX(${this._home + (this.perch.x - WIDE / 2) * this.unit}px)`;
        if (sunk >= 1) return;
        c.setTransform(k, 0, 0, k * Math.max(0.02, 1 - sunk), canvas.width / 2, canvas.height - below * k);
        const list = shapes(this.perch.pose(), LOOKS[this.look]);
        c.translate(0, -lift(list, below));
        paint(c, list);
    }

    _go() {
        if (this._ticking || !this.visible || this.perch.still) return;
        if (this.still) {               // no movement wanted: straight to where it ends
            for (let i = 0; i < 80 && !this.perch.still; i++) this.perch.tick(0.1);
            this._draw();
            return;
        }
        this._ticking = true;
        let last = performance.now();
        const step = now => {
            const walking = this.perch.move === 'stroll' ? this.pace : 1;
            // a first frame can be stamped earlier than the moment it was asked for
            this.perch.tick(Math.max(0, Math.min(0.05, (now - last) / 1000)) * walking);
            last = now;
            this._draw();
            this._ticking = this.visible && !this.perch.still;
            if (this._ticking) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    }

    /** Stands it at x at once. */
    place(x) {
        this._home = x - this.perch.x * this.unit;
        this._draw();
    }

    /** Walks it to x. */
    goTo(x) {
        const far = (x - this._home) / this.unit - this.perch.x;
        if (this.still) return this.place(x);
        this._act(() => this.perch.walk(far));
    }

    /** Turns its eyes to a point of the window. */
    face(x, y) {
        const box = this.canvas.getBoundingClientRect(), k = this._scale;
        this._act(() => this.perch.look((x - box.left - box.width / 2) / (90 * k), (y - box.bottom + 40 * k) / (70 * k)));
    }

    wear(look) {
        this.look = look;
        this._draw();
    }

    _act(act) {
        act();
        this._go();
    }

    hold(name) { this._act(() => this.perch.hold(name)); }
    play(move) { this._act(() => this.perch.play(move)); }
    press() { this._act(() => this.perch.press()); }
    release() { this._act(() => this.perch.release()); }
    drop() { this.perch.drop(); }
}
