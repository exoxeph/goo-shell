// SPDX-License-Identifier: GPL-3.0-or-later
import {UpdatesCard} from '../../cards/updates.js';

export function create({size, width, preview, id, kit, face}) {
    const card = new UpdatesCard({size, test: !preview && id === 'updates', dressed: face && {kit, face}});
    card.width = width;
    return card;
}
