// Release numbers. No GNOME in here.
const numbers = version => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version ?? '')?.slice(1).map(Number);

export const isVersion = version => !!numbers(version);

export function isNewer(latest, installed) {
    const a = numbers(latest), b = numbers(installed);
    if (!a || !b)
        return false;
    const i = a.findIndex((n, index) => n !== b[index]);
    return i >= 0 && a[i] > b[i];
}
