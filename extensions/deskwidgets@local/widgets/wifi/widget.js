// SPDX-License-Identifier: GPL-3.0-or-later
import {Wifi} from '../../cards/wifi.js';

export function create({preferences, size, width, kit, face}) {
    const card = new Wifi(preferences, face && {kit, face, size});
    card.width = width;
    card.sheet = card.view.sheet;
    card.view.setSize?.(size);
    card.setAccent = accent => card.view.setAccent(accent);
    return card;
}
