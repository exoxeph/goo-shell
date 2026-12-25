// SPDX-License-Identifier: GPL-3.0-or-later
// The goo speed setting (Parasite's). The dashboard, the gallery and the wallpaper picker have springs quicker than Isle's
// own already, so only the two fast choices change them.
import {Strength} from './strength.js';

export const tempo = {pace: 1};

export class Tempo {
    constructor(dir) {
        const read = () => (tempo.pace = ['fast', 'light'].includes(this._shared.speed) ? 1.4 : 1);
        this._shared = new Strength(dir, null, read);
        read();
    }

    destroy() {
        this._shared.destroy();
        tempo.pace = 1;
    }
}
