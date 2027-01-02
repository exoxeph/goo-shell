// SPDX-License-Identifier: GPL-3.0-or-later
// The scratching post in the looks. What a face is: host/dressed.js.
const turns = (count, from, step, draw) => Array.from({length: count}, (_, i) => draw(from + i * step, i));

export const stealth = {
    at: [90, 83],
    back(pen) {
        pen.fill('M121 14H145V82H121Z', 'wood');
        turns(13, 20, 4.7, y => pen.line(`M121 ${y}H145`, 'deep', 1.6));
        pen.line('M116 35L125 38M116 42L127 45M117 49L124 51', 'low', 1.6);
        pen.fill('M116.5 9H149.5A4.5 4.5 0 0 1 149.5 18H116.5A4.5 4.5 0 0 1 116.5 9Z', 'accent');
        pen.fill('M107 79H159A3 3 0 0 1 159 85H107A3 3 0 0 1 107 79Z', 'wood');
    },
};

export const smoke = {
    bare: true, at: [90, 90],
    back(pen) {
        const post = 'M122 14A6 6 0 0 1 128 8H139A6 6 0 0 1 145 14V90H122Z';
        pen.line('M12 90H192', 'rim', 1.4);
        pen.fill(post, 'glass');
        pen.line(post, 'rim', 1.4);
        turns(9, 25, 5, (y, i) => pen.line(`M122 ${y}Q133 ${y + 4} 145 ${y}`, i > 1 && i < 6 ? 'accent' : 'thin', 1.5));
    },
};

export const terminal = {
    name: 'post', at: [90, 84],
    back: pen => pen.blocks(['aaaaa', ' ddd ', ' ddd ', '  ed ', ' ded ', '  dd ', ' ddd ', 'ggggg'], 112, 21),
};
