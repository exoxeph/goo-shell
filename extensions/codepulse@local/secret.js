// SPDX-License-Identifier: MIT
// The GitHub token lives in GNOME Keyring (libsecret), never in GSettings or a file. Async calls only.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Secret from 'gi://Secret';

const SCHEMA = new Secret.Schema('org.gnome.shell.extensions.codepulse', Secret.SchemaFlags.NONE, {
    account: Secret.SchemaAttributeType.STRING,
});
const ATTRS = {account: 'github'};

export function lookupToken(cancellable = null) {
    return new Promise(resolve => {
        Secret.password_lookup(SCHEMA, ATTRS, cancellable, (_, res) => {
            try {
                resolve(Secret.password_lookup_finish(res) ?? '');
            } catch (e) {
                if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                    console.warn(`codepulse: keyring lookup failed: ${e.message}`);
                resolve('');
            }
        });
    });
}

export function storeToken(token) {
    return new Promise((resolve, reject) => {
        Secret.password_store(SCHEMA, ATTRS, Secret.COLLECTION_DEFAULT, 'GitHub token for Code (GNOME Shell)', token,
            null, (_, res) => {
                try {
                    resolve(Secret.password_store_finish(res));
                } catch (e) {
                    reject(e);
                }
            });
    });
}

export function clearToken() {
    return new Promise(resolve => {
        Secret.password_clear(SCHEMA, ATTRS, null, (_, res) => {
            try {
                resolve(Secret.password_clear_finish(res));
            } catch {
                resolve(false);
            }
        });
    });
}

/** `gh auth token`, only when gh is installed. Resolves '' otherwise. */
export function ghToken(cancellable = null) {
    const gh = GLib.find_program_in_path('gh');
    if (!gh)
        return Promise.resolve('');
    return new Promise(resolve => {
        try {
            const proc = Gio.Subprocess.new([gh, 'auth', 'token'],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE | Gio.SubprocessFlags.INHERIT_FDS);
            proc.communicate_utf8_async(null, cancellable, (p, res) => {
                try {
                    const [, out] = p.communicate_utf8_finish(res);
                    resolve(p.get_successful() ? (out ?? '').trim() : '');
                } catch {
                    resolve('');
                }
            });
        } catch {
            resolve('');
        }
    });
}
