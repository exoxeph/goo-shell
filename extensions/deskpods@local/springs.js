export const ISLAND = {stiffness: 155, damping: 18};   // Isle's size spring: a little overshoot
export const GENTLE = {stiffness: 155, damping: 25};   // Isle's radius spring: none
export const SLOW = {stiffness: 60, damping: 11};      // the strands: lazier, so they lag and stretch
export const LIFE = {...SLOW, eps: 0.002};             // the strands' life, 0 to 1: settles only when they are gone

export class Spring {
    constructor(value = 0, config = ISLAND) {
        this.value = this.target = value;
        this.speed = 0;
        this.config = config;
    }

    reset(value) {
        this.value = this.target = value;
        this.speed = 0;
    }

    // close enough to stop: a quarter pixel for sizes; springs on a 0-1 scale say how fine they need to be
    get settled() {
        const eps = this.config.eps ?? 0.25;
        return Math.abs(this.value - this.target) < eps && Math.abs(this.speed) < eps * 8;
    }

    step(dt) {
        for (let left = Math.min(dt, 0.1); left > 0 && !this.settled; left -= 1 / 240) {
            const h = Math.min(left, 1 / 240);
            const {stiffness, damping} = this.config;
            this.speed += (-stiffness * (this.value - this.target) - damping * this.speed) * h;
            this.value += this.speed * h;
        }
        if (this.settled) {
            this.value = this.target;
            this.speed = 0;
        }
        return this.settled;
    }
}

// A single clock drives all channels. A non-animated update snaps even channels
// already in flight (e.g. when reduced motion is turned on during a burst).
export const FAST = {stiffness: 600, damping: 40};
export const BURST = {stiffness: 300, damping: 26};
export const FLINCH = {stiffness: 3600, damping: 100};

export function advance(springs, dt, animate) {
    let moving = false;
    for (const spring of springs) {
        if (!animate)
            spring.reset(spring.target);
        else if (!spring.step(dt))
            moving = true;
    }
    return moving;
}

// One per visible pod, keyed by identity so a reorder preserves momentum.
export class Motion {
    constructor({w, h, y}) {
        this.w = new Spring(w);
        this.h = new Spring(h, SLOW);
        this.y = new Spring(y, BURST);
        this.tail = new Spring(w, SLOW);
        this.birth = new Spring(1, {stiffness: 100, damping: 17, eps: .002});
        this.pulse = new Spring(1, {...ISLAND, eps: .002});
        this.channels = [this.w, this.h, this.y, this.tail, this.birth, this.pulse];
    }

    sprout(origin) {
        this.y.reset(origin);
        this.w.reset(12);
        this.h.reset(12);
        this.birth.reset(0);
        this.birth.target = 1;
        this.w.speed = 140;
    }

    receive(x, y) {
        this.pulse.reset(0);
        this.pulse.target = 1;
        this.point = {x, y};
    }

    pose(r, {active, flinch, closing, dragging, idle, neighbor}, dt, animate) {
        this.w.config = active ? (flinch ? FLINCH : BURST) :
            closing || !this.birth.settled ? BURST : FAST;
        this.w.target = active ? (flinch ? 36 : 430) : r.ridge ? r.w :
            dragging ? 80 : r.hot ? r.room || 72 : idle ? 34 : r.w + (neighbor ? 4 : 0);
        this.h.target = active && flinch ? 84 : r.h;
        this.h.config = !this.birth.settled ? BURST : SLOW;
        this.y.target = r.y;
        this.tail.target = this.w.target;
        const moving = advance(this.channels, dt, animate);
        r.y = this.y.value;
        r.w = Math.max(5, Math.min(this.w.value, 457));
        r.h = Math.max(4, this.h.value);
        r.birth = Math.min(this.birth.value, 1);
        r.lag = Math.min(30, Math.abs(r.w - this.tail.value) * .14);
        const t = Math.min(this.pulse.value, 1);
        r.pulse = t === 1 ? 0 : Math.sin(Math.PI * t);
        if (r.pulse) {
            r.lump = {x: 3 + (this.point.x - 3) * (1 - t), y: this.point.y + (r.y - this.point.y) * t,
                radius: r.pulse * 9};
            r.w += 8 * r.pulse;
        }
        return moving;
    }
}
