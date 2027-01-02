// SPDX-License-Identifier: GPL-3.0-or-later
// The bowl in the looks. Its rim lies before the cat's feet, so that its face stays in sight. What a face is: host/dressed.js.
const DISH = 'M114 70Q140 80 166 70C165 82 157 89 140 89C123 89 115 82 114 70Z';

export const stealth = {
    feel: 'dish', at: [92, 78],
    back(pen) {
        pen.oval(140, 70, 26, 5.5, 'deep');
        pen.fill('M118 70Q140 57 162 70Q140 77 118 70Z', pen.tint(0.48, '#15161a'));
    },
    front: pen => pen.fill(DISH, 'accent'),
};

export const smoke = {
    bare: true, feel: 'dish', at: [91, 79],
    back(pen) {
        pen.oval(108, 84, 90, 10, 'rgba(12,13,16,0.45)');
        pen.oval(140, 70, 26, 5.5, 'rgba(8,9,12,0.6)');
        pen.fill('M119 70Q140 58 161 70Q140 77 119 70Z', 'accent', 0.85);
    },
    front(pen) {
        pen.fill(DISH, 'glass');
        pen.line(DISH, 'rim', 1.4);
    },
};

export const terminal = {
    name: 'bowl', feel: 'dish', at: [91, 79],
    back: pen => pen.blocks([' dadad '], 115, 62),
    front(pen) {
        pen.fill('M114 69H172V77H164V85H122V77H114Z', 'solid');
        pen.blocks(['ggggggg', ' ggggg '], 115, 70);
    },
};
