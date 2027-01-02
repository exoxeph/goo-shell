// SPDX-License-Identifier: GPL-3.0-or-later
// A note in the looks lies on the tile as it is, with all of its height; writing in it stays the same.
export const stealth = ({kit, body}) => kit.col(body, 'padding: 14px 14px 12px; spacing: 6px;', {y_expand: true});

export function terminal(ctx) {
    ctx.kit.head(ctx.body, 'notes');
    return stealth(ctx);
}

export {stealth as smoke};
