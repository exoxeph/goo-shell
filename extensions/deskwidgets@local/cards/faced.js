// SPDX-License-Identifier: GPL-3.0-or-later
// The Wi-Fi card's view in a look: the same calls as View (view.js), told to the face as one.
import {Faced} from '../host/kit.js';
import {stats} from '../wifi/verdict.js';

export class FacedView extends Faced {
    constructor(context, speed, reset) {
        super({...context, speed, reset});
        // the card sets what its buttons say
        for (const key of ['speed', 'reset'])
            this[key] = Object.defineProperty({}, 'label', {set: says => this.tell({[key]: says})});
    }

    update(info, status, router, internet, message) {
        this.tell({info, status, router, internet, message: message || status.message, loss: stats(internet).loss});
    }

    rates(rates) {
        this.tell({rates});
    }
}
