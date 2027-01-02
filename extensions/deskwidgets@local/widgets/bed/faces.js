// SPDX-License-Identifier: GPL-3.0-or-later
// The bed in the looks: a hollow in the tile, a hammock of glass, a box of blocks. What a face is: host/dressed.js.

export const stealth = {
    at: [102, 73],
    back(pen) {
        pen.fill('M46 26H158A27 27 0 0 1 158 82H46A27 27 0 0 1 46 26Z', 'deep');
        pen.oval(102, 67, 76, 15, pen.tint(0.62, '#15161a'));
        pen.oval(102, 63, 66, 9, pen.tint(0.82, '#15161a'));
    },
    front(pen) {
        pen.fill('M10 56H19C22 73 40 79 102 79C164 79 182 73 185 56H194V86H10Z', 'body');
        pen.line('M19 56C22 73 40 79 102 79C164 79 182 73 185 56', 'edge');
    },
};

export const smoke = {
    bare: true, at: [102, 59],
    back(pen) {
        pen.line('M12 26L40 93M192 26L164 93M34 93.5H170', 'rim', 1.4);
        pen.fill('M12 26Q102 62 192 26Q102 116 12 26Z', 'rgba(8,9,12,0.55)');
        pen.line('M12 26Q102 62 192 26', 'thin', 1.4);
    },
    front(pen) {
        pen.fill('M12 26Q102 92 192 26Q102 134 12 26Z', 'glass');
        pen.line('M12 26Q102 92 192 26', 'rim', 1.4);
        pen.line('M12 26Q102 134 192 26', 'thin', 1.4);
    },
};

export const terminal = {
    name: 'bed', at: [102, 70],
    back: pen => pen.blocks(['g                     g', 'gg                   gg', 'gg                   gg', 'ggdaaaaaaaaaaaaaaaaadgg'], 11, 43),
    front(pen) {
        pen.fill('M18 74H187V86H18Z', 'solid');
        pen.blocks([' ggggggggggggggggggggg '], 11, 75);
    },
};
