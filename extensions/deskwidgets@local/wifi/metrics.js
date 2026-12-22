// SPDX-License-Identifier: GPL-3.0-or-later
export function counters(text, iface) {
    const row = text.split('\n').find(line => line.split(':')[0].trim() === iface);
    if (!row)
        return null;
    const fields = row.slice(row.indexOf(':') + 1).trim().split(/\s+/);
    return [Number(fields[0]), Number(fields[8])];
}

export function rates(before, after, elapsedUs) {
    return after.map((bytes, i) => Math.max(0, bytes - before[i]) * 8 / elapsedUs);
}

export function latency(output) {
    const match = output.match(/\btime[=<]([\d.]+)\s*ms/);
    return match ? Number(match[1]) : null;
}

export function band(freq) {
    return freq >= 5925 ? '6' : freq >= 4900 ? '5' : '2.4';
}
