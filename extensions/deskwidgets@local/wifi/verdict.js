// SPDX-License-Identifier: GPL-3.0-or-later
// null is a sent packet without a reply. An empty series has no evidence yet.
export function stats(samples) {
    // An unavailable gateway or missing binary is not a lost packet.
    const sent = samples.filter(x => x !== undefined).length;
    const recent = samples.slice(-12).filter(Number.isFinite).sort((a, b) => a - b);
    const mid = Math.floor(recent.length / 2);
    const median = recent.length ? (recent[mid] + recent[(recent.length - 1) >> 1]) / 2 : NaN;
    const loss = 100 * samples.filter(x => x === null).length / sent;
    return {median, loss};
}

export function verdict(connected, signal, router, internet) {
    const slow = (message, blameCard = false) => ({state: 'Slow', message, blameCard});
    const down = message => ({state: 'Down', message, blameCard: false});
    if (!connected)
        return down('Not connected to Wi-Fi.');
    if (signal < 35)
        return slow('Weak signal — move closer to the router.');
    const r = stats(router);
    const i = stats(internet);
    if (signal >= 60 && (r.median > 80 || r.loss > 10))
        return slow("Strong signal but even your router is slow, so it's this laptop's Wi-Fi card stalling, not your internet provider. Resetting Wi-Fi usually fixes it.", true);
    if (r.median < 30 && r.loss < 5) {
        if (i.loss === 100)
            return down("Connected to the router but there's no internet.");
        if (i.median > 250 || i.loss > 10)
            return slow("Your Wi-Fi is fine; the internet itself is slow right now — that's your provider.");
    }
    return {state: 'Healthy', message: 'Wi-Fi and internet are both fine.', blameCard: false};
}

// Count probe rounds, never repaints or bursts of NM property changes.
export function evaluate(previous, next, round = true) {
    if (previous?.state !== 'Healthy' || next.state === 'Healthy')
        return next;
    if (!round)
        return previous;
    return previous.pending === next.message ? next : {...previous, pending: next.message};
}


// A pause creates empty time slots, never synthetic packet loss.
export function appendSample(series, sample, elapsedSeconds) {
    const gaps = Math.min(59, Math.max(0, Math.round(elapsedSeconds / 10) - 1));
    return [...series, ...Array(gaps).fill(undefined), sample].slice(-60);
}
