// SPDX-License-Identifier: GPL-3.0-or-later
// The box in the looks: a tile with a slot, a case of glass, one drawn in lines. What a face is: host/dressed.js.

export const stealth = {
    bare: true, at: [102, 81],
    back(pen) {
        pen.fill('M18 34H186A18 18 0 0 1 204 52V78A18 18 0 0 1 186 96H18A18 18 0 0 1 0 78V52A18 18 0 0 1 18 34Z', 'body');
        pen.line('M18 34.5H186A17.5 17.5 0 0 1 203.5 52V78A17.5 17.5 0 0 1 186 95.5H18A17.5 17.5 0 0 1 0.5 78V52A17.5 17.5 0 0 1 18 34.5Z', 'edge', 1);
        pen.fill('M30 40H174A9 9 0 0 1 174 58H30A9 9 0 0 1 30 40Z', 'deep');
    },
    front(pen) {
        pen.fill('M2 49H21A9 9 0 0 0 30 57H174A9 9 0 0 0 183 49H202V78A16 16 0 0 1 186 94H18A16 16 0 0 1 2 78Z', 'body');
        pen.line('M21 49A9 9 0 0 0 30 57H174A9 9 0 0 0 183 49', 'edge');
        pen.fill('M88 70H116A5.5 5.5 0 0 1 116 81H88A5.5 5.5 0 0 1 88 70Z', 'deep');
    },
};

export const smoke = {
    bare: true, at: [102, 71],
    back: pen => pen.line('M46 32H158V84H46ZM22 42L46 32M182 42L158 32M22 94L46 84M182 94L158 84', 'thin', 1.4),
    front(pen) {
        const wall = 'M27 42H177A5 5 0 0 1 182 47V89A5 5 0 0 1 177 94H27A5 5 0 0 1 22 89V47A5 5 0 0 1 27 42Z';
        pen.fill(wall, 'glass');
        pen.line(wall, 'rim', 1.4);
    },
};

export const terminal = {
    bare: true, at: [102, 73],
    back(pen) {
        pen.fill('M34 32H170V60H34Z', 'deep');
        pen.line('M20 44L34 32H170L184 44M20 44L3 33L17 23L34 32M184 44L201 33L187 23L170 32', 'edge', 1);
    },
    front(pen) {
        pen.fill('M20 44H184V94H20Z', 'solid');
        pen.line('M20 44H184V94H20Z', 'edge', 1);
        pen.blocks(['g g', ' g ', 'g g'], 91, 58);
    },
};
