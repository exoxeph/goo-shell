// SPDX-License-Identifier: GPL-3.0-or-later
/** Paints shapes from draw.js on a browser canvas (its context already moved to the cat's feet and scaled). */
export function paint(ctx, list) {
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const s of list) {
        ctx.globalAlpha = Math.max(0, Math.min(1, s.alpha ?? 1));
        if (s.text) {
            ctx.fillStyle = s.fill;
            ctx.font = `700 ${s.size}px system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(s.text, s.x, s.y);
            continue;
        }
        ctx.beginPath();
        for (const p of s.paths) {
            const n = p.length;
            if (s.sharp || n < 5) {
                p.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
            } else {                        // through the middles, bending at the points
                const mid = i => [(p[i % n][0] + p[(i + 1) % n][0]) / 2, (p[i % n][1] + p[(i + 1) % n][1]) / 2];
                ctx.moveTo(...(s.closed ? mid(n - 1) : p[0]));
                for (let i = s.closed ? 0 : 1; i < (s.closed ? n : n - 1); i++)
                    ctx.quadraticCurveTo(...p[i], ...(!s.closed && i === n - 2 ? p[n - 1] : mid(i)));
            }
            if (s.closed)
                ctx.closePath();
        }
        if (s.fill) {
            ctx.fillStyle = s.fill;
            ctx.fill('evenodd');
        }
        if (s.stroke) {
            ctx.strokeStyle = s.stroke;
            ctx.lineWidth = s.width;
            ctx.stroke();
        }
    }
    ctx.globalAlpha = 1;
}
