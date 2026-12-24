// SPDX-License-Identifier: GPL-3.0-or-later
// Timing and announce-once behaviour follow Isle's update check
// (https://github.com/zickrian/isle, Copyright (C) 2026 zickrian, GPL-3.0-or-later).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

const RELEASES = 'https://github.com/exoxeph/goo-shell/releases';
export const COMMAND = `curl -fsSL ${RELEASES}/latest/download/get.sh | sh`;
export const EVERY_S = 24 * 3600;
// Named in the code: between an update and the next login, GNOME still holds the old metadata.json.
export const SCHEMA = 'org.gnome.shell.extensions.goo-shell';
export const notesUrl = version => `${RELEASES}/tag/${version}`;
export const now = () => Math.floor(Date.now() / 1000);

const numbers = version => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version ?? '')?.slice(1).map(Number);

export function isNewer(latest, installed) {
    const a = numbers(latest), b = numbers(installed);
    if (!a || !b)
        return false;
    const i = a.findIndex((n, index) => n !== b[index]);
    return i >= 0 && a[i] > b[i];
}

// The "latest release" page redirects to that release's own page, so no API and no rate limit.
export function latestVersion(session, cancellable) {
    // the variable is for the tests
    const message = Soup.Message.new('HEAD', GLib.getenv('GOO_UPDATE_URL') || `${RELEASES}/latest`);
    message.add_flags(Soup.MessageFlags.NO_REDIRECT);
    return new Promise((resolve, reject) => {
        session.send_async(message, GLib.PRIORITY_LOW, cancellable, (_, result) => {
            try {
                session.send_finish(result).close(null);
                const tag = message.get_response_headers().get_one('Location')?.split('/tag/')[1];
                if (numbers(tag))
                    resolve(tag);
                else
                    reject(new Error(`no release number (HTTP ${message.status_code})`));
            } catch (error) {
                reject(error);
            }
        });
    });
}

/** The release's own notes as plain lines, without code blocks and Markdown marks. */
export function plainNotes(body) {
    const lines = body.replace(/```[\s\S]*?```/g, '').split('\n')
        .map(l => l.replace(/\*\*|`/g, '').replace(/^#+\s*/, '').replace(/^- /, '• ').trim())
        .filter(l => l && !l.startsWith('Install with') && !l.startsWith('Then log out'));
    return lines.slice(0, 10).join('\n') + (lines.length > 10 ? '\n…' : '');
}

export function releaseNotes(version, session, cancellable) {
    const message = Soup.Message.new('GET', GLib.getenv('GOO_NOTES_URL') ||
        `https://api.github.com/repos/exoxeph/goo-shell/releases/tags/${version}`);
    message.get_request_headers().append('User-Agent', 'goo-shell');
    return new Promise((resolve, reject) => {
        session.send_and_read_async(message, GLib.PRIORITY_LOW, cancellable, (_, result) => {
            try {
                const bytes = session.send_and_read_finish(result);
                const {body} = JSON.parse(new TextDecoder().decode(bytes.get_data()));
                if (message.status_code !== 200 || !body)
                    throw new Error(`no notes (HTTP ${message.status_code})`);
                resolve(plainNotes(body));
            } catch (error) {
                reject(error);
            }
        });
    });
}

/** The version of the copy on disk, which an update replaces while the old one still runs. */
export function installedVersion(dir, fallback) {
    try {
        const [, bytes] = dir.get_child('metadata.json').load_contents(null);
        return JSON.parse(new TextDecoder().decode(bytes))['version-name'] ?? fallback;
    } catch {
        return fallback;
    }
}

/** Asks GitHub and remembers the answer. */
export async function check(settings, session, cancellable = new Gio.Cancellable()) {
    const latest = await latestVersion(session, cancellable);
    settings.set_string('latest-version', latest);
    settings.set_int64('last-checked', now());
    return latest;
}
