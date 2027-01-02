// SPDX-License-Identifier: MIT
// Every repo on this laptop: finds them in the repo folders, reads one "All repos" row per repo (read-only git),
// and keeps the count of repos with commits not pushed for the bar badge. Rescans every 10 minutes and when the
// popup opens (at most every 30 s).
import GLib from 'gi://GLib';
import {onlyHere} from './projects.js';

const RESCAN_SEC = 600;
const DEBOUNCE_MS = 30000;

/** Worst first: not pushed > not committed > to pull > no upstream > clean > broken. */
export function severity(o) {
    if (!o || o.error)
        return -1;
    if (o.unpushed && o.hasRemote)
        return 4;
    if (o.notCommitted)
        return 3;
    if (o.toPull)
        return 2;
    if (!o.hasUpstream)
        return 1;
    return 0;
}

export class LocalRepos {
    /** `changed()` is called after a scan and as rows arrive. */
    constructor(git, settings, changed) {
        this.git = git;
        this.settings = settings;
        this.changed = changed;
        this.repos = [];
        this.info = new Map();
        this.scannedAt = 0;
        this.scanning = null;
        this._again = false;
        this._timer = 0;
        this._alive = true;
    }

    folders() {
        return this.settings.get_strv('repo-folders');
    }

    start() {
        this.refresh(true);
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, RESCAN_SEC, () => {
            this.refresh(true);
            return GLib.SOURCE_CONTINUE;
        });
    }

    stop() {
        this._alive = false;
        if (this._timer)
            GLib.Source.remove(this._timer);
        this._timer = 0;
    }

    /** Whether to read what is only on this laptop (projects.js) as well: a few git calls more for each repo. */
    readHere(wanted) {
        this._here = wanted;
        // what was read before is kept, and looked at again unless that was only just done
        if (wanted)
            this.refresh(!this.info.size || [...this.info.values()].some(({error, here}) => !error && !here));
    }

    /** Find the repos and read every row; returns the running scan if there is one. */
    refresh(force = false) {
        if (this.scanning) {
            // a folder change while scanning: scan again once this one ends
            if (force)
                this._again = true;
            return this.scanning;
        }
        if (!force && Date.now() - this.scannedAt < DEBOUNCE_MS)
            return Promise.resolve();
        this.scanning = this._scan().catch(e => {
            if (e.message !== 'closed')
                console.debug(`codepulse: scan: ${e.message}`);
        }).finally(() => {
            this.scanning = null;
            if (this._again && this._alive) {
                this._again = false;
                this.refresh(true);
            }
        });
        return this.scanning;
    }

    async _scan() {
        const repos = await this.git.findRepos(this.folders());
        if (!this._alive)
            return;
        this.repos = repos;
        const paths = new Set(repos.map(r => r.path));
        for (const key of [...this.info.keys()].filter(k => !paths.has(k)))
            this.info.delete(key);
        this.scannedAt = Date.now();
        this.changed();
        for (const repo of repos) {
            if (!this._alive || this._again)
                return;
            await this.readOne(repo.path, false);
        }
        if (this._alive)
            this.changed();
    }

    /** Re-read one repo's row (also after a fetch). */
    async readOne(path, announce = true) {
        try {
            const o = await this.git.overview(path);
            if (this._here) {
                o.here = await onlyHere(this.git, o).catch(e => {
                    if (e.message === 'closed')
                        throw e;
                    return {error: true};
                });
            } else {
                o.here = this.info.get(path)?.here;
            }
            if (!this._alive)
                return;
            this.info.set(path, o);
        } catch (e) {
            if (!this._alive || e.message === 'closed')
                throw e;
            this.info.set(path, {path, name: GLib.path_get_basename(path), error: e.message.split('\n')[0].replace(/^fatal:\s*/, ''),
                at: Date.now()});
        }
        if (announce && this._alive)
            this.changed();
    }

    /** Rows sorted worst first, then by the newest commit. */
    rows() {
        return this.repos.map(r => this.info.get(r.path) ?? {path: r.path, name: r.name, pending: true})
            .sort((a, b) => severity(b) - severity(a) || (a.age ?? Infinity) - (b.age ?? Infinity) ||
                a.name.localeCompare(b.name));
    }

    /** Repos with commits that are on no remote yet (only counted where a remote exists). */
    get toPush() {
        return this.count(o => o.unpushed && o.hasRemote);
    }

    count(test) {
        let n = 0;
        for (const o of this.info.values()) {
            if (!o.error && !o.pending && test(o))
                n++;
        }
        return n;
    }

    get loaded() {
        return this.repos.length > 0 && this.repos.every(r => this.info.has(r.path));
    }
}
