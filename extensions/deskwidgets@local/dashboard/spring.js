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

export class PourSpring extends Spring {
    constructor() {
        super(0, {stiffness: 484, damping: 42, eps: 0.01});
        this.target = 1;
    }

    advance(delta, pace = 1) {
        this.step(Math.min(Math.max(0, delta), 1 / 45) * pace);
        return Math.min(1, this.value);
    }
}

export function validRect(rect) {
    return rect.length === 4 && rect.every(Number.isFinite) && rect[2] > rect[0] && rect[3] > rect[1];
}
