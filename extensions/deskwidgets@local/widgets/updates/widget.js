// SPDX-License-Identifier: GPL-3.0-or-later
import {UpdatesCard} from '../../cards/updates.js';

export function create({size, width, preview, id}) {
    const card = new UpdatesCard({size, test: !preview && id === 'updates'});
    card.width = width;
    return card;
}
