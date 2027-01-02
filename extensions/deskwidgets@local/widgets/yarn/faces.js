// SPDX-License-Identifier: GPL-3.0-or-later
// The yarn in the looks: {ball(pen), thread(pen)}, 204 wide. What a pen draws: host/dressed.js.
function ball(pen, x, y, r, color, ink) {
    pen.oval(x, y, r, r, color);
    for (const k of [-0.55, -0.1, 0.35])
        pen.line(`M${x - r * 0.92} ${y + r * k * 0.6}Q${x} ${y + r * (k + 0.75)} ${x + r * 0.92} ${y + r * k * 0.6}`, ink, 1.7);
    pen.line(`M${x - r * 0.3} ${y - r * 0.93}Q${x + r * 0.7} ${y - r * 0.2} ${x + r * 0.35} ${y + r * 0.9}`, ink, 1.7);
}

export const stealth = {
    thread: pen => pen.line('M142 82C110 86 60 78 34 83C8 88 14 74 26 70', 'accent', 2),
    ball: pen => ball(pen, 142, 63, 20, 'accent', pen.tint(0.62, '#000000')),
};

export const smoke = {
    bare: true,
    thread: pen => pen.line('M142 90C100 90 60 87 4 90', 'accent', 1.8),
    ball: pen => ball(pen, 142, 70, 20, pen.tint(0.78, '#1a1b20'), 'rgba(255,255,255,0.5)'),
};

export const terminal = {
    name: 'yarn',
    thread: pen => pen.blocks(['ddddddddddddddddd'], 14, 81),
    ball: pen => pen.blocks(['  aad  ', ' adaad ', 'aadaada', 'adaadaa', ' daada ', '  daa  '], 122, 33),
};
