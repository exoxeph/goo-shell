// SPDX-License-Identifier: GPL-3.0-or-later
import {Wifi} from '../../cards/wifi.js';

export function create({preferences, size, width}) {
    const card = new Wifi(preferences);
    card.width = width;
    card.view.setSize(size);
    card.setAccent = accent => card.view.setAccent(accent);
    return card;
}
