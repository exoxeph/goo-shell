// What the desktop says to the program, a line at a time. Free of GNOME.

/** {close}, {size: [width, height]}, {dress} or {pod} for `line`; null for what makes no sense, which must not end the listening. */
export function said(line) {
    if (line === 'close')
        return {close: true};
    if (/^\d+x\d+$/.test(line))
        return {size: line.split('x').map(Number)};
    let what;
    try {
        what = JSON.parse(line);
    } catch {
        return null;
    }
    if (!what || typeof what !== 'object' || Array.isArray(what))
        return null;
    return 'dress' in what ? {dress: what.dress} : 'gone' in what || 'at' in what ? {pod: what} : null;
}
