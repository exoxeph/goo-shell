// Isle's springs. `eps`: how near is near enough to stop: a quarter pixel, unless the scale is finer.
export const ISLAND = {stiffness: 155, damping: 18};   // Isle's size spring: a little overshoot
export const GENTLE = {stiffness: 155, damping: 25};   // Isle's radius spring: none
export const SLOW = {stiffness: 60, damping: 11};      // lazier, so what it moves lags and stretches
export const LIFE = {...SLOW, eps: 0.01};              // how alive the strands are, 0 to 1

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
