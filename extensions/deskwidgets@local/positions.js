// SPDX-License-Identifier: GPL-3.0-or-later
export function readPositions(json) {
    try {
        const values = JSON.parse(json);
        if (values && typeof values === 'object' && !Array.isArray(values))
            return values;
    } catch {
        // A manual settings edit should never make the desktop unusable.
    }
    return {};
}

export function position(saved, width, height, snap = false) {
    const fit = (v, fallback, max) => {
        const n = Number.isFinite(v) ? v : fallback;
        return Math.max(0, Math.min(Math.floor(max), snap ? Math.round(n / 16) * 16 : n));
    };
    return {x: fit(saved?.x, 40, width), y: fit(saved?.y, 60, height)};
}
