// SPDX-License-Identifier: MIT
// Re-implementation in plain JS of Gitpulse package/contents/ui/engine/Engine.qml
// (https://github.com/Muddyblack/kde-gitpulse, commit a4045d4). Copyright (c) 2026 muddyblack. MIT License, see NOTICE.
// The QML property bindings and Timers became explicit fields, GLib timeouts and a _sync() that re-evaluates what
// the bindings used to. Kept: the bootstrap-identity-first start, per-source polling (inbox 60 s, searches 180 s,
// Actions 300 s, profile 30 min, status 3 min while open), ETag'd requests, the cross-tab de-dup and "needs you"
// badge (Contract.badge), the seeded first pass that never notifies, quiet hours, rate-limit pause and resume, and
// the 400 ms restart debounce. Dropped: Copilot, multiple Plasma panels, avatar cache versions, mute/allow lists.
// New: a generation token so no late reply touches state after stop(), and pushesFor() for the Tree tab.
import GLib from 'gi://GLib';

import * as Http from './lib/http.js';
import * as Forge from './lib/forge.js';
import * as GitHub from './lib/github.js';
import * as Contract from './lib/contract.js';

const emptySections = () => ({inbox: [], actions: [], pulls: [], issues: []});

function minutesOf(text) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(text || '').trim());
    if (!m)
        return -1;
    return Math.min(23, +m[1]) * 60 + Math.min(59, +m[2]);
}

export class Engine {
    constructor() {
        this._handlers = new Map();
        this._nextHandler = 1;
        this._timers = {};
        this._gen = 0;
        this._inflight = [];

        // inputs
        this.token = '';
        this.active = true;
        this.popupOpen = false;
        this.inboxIntervalSec = 60;
        this.searchIntervalSec = 180;
        this.actionsIntervalSec = 300;
        this.profileIntervalSec = 1800;
        this.statusIntervalSec = 180;
        this.watchRepoCount = 6;
        this.includeOrgRepos = false;
        this.quietFrom = '';
        this.quietTo = '';

        this._reset();
        this.statusSummary = null;
        this.statusComponents = [];
        this.incidents = [];
        this.lastStatus = 0;
    }

    _reset() {
        this.identities = {};
        this.sections = emptySections();
        this.badge = Contract.badge(emptySections());
        this.profiles = {};
        this.errors = {};
        this.accountErrors = {};
        this.pushes = {};
        this._pending = 0;
        this.everLoaded = false;
        this.lastUpdateMs = 0;
        this.rateLimit = -1;
        this.rateRemaining = -1;
        this.rateResetMs = 0;
        this._announced = {};
        this._seeded = false;
        this._seenSources = {};
        this._bootstrapped = 0;
        this.lastDetails = 0;
    }

    // ── tiny emitter: 'changed' (what), 'arrived' (items), 'action-failed' (what, message) ─────────────────────

    connect(name, callback) {
        const id = this._nextHandler++;
        this._handlers.set(id, {name, callback});
        return id;
    }

    disconnect(id) {
        this._handlers.delete(id);
    }

    _emit(name, ...args) {
        for (const {name: n, callback} of [...this._handlers.values()]) {
            if (n !== name)
                continue;
            try {
                callback(...args);
            } catch (e) {
                logError(e, `codepulse: ${name} handler`);
            }
        }
    }

    _changed(what) {
        this._emit('changed', what);
    }

    // ── accounts ────────────────────────────────────────────────────────────

    get generation() { return this._gen; }

    get accounts() {
        return Forge.active(this.token ? [Forge.normalise({id: 'github', provider: 'github', token: this.token})] : [], '');
    }

    get configured() {
        return this.accounts.length > 0;
    }

    get liveAccounts() {
        return this.accounts.map(a => {
            const who = this.identities[a.id];
            return who ? Object.assign({}, a, {login: who.login, userId: who.id, avatarUrl: who.avatarUrl}) : a;
        });
    }

    accountFor(id) {
        return this.liveAccounts.find(a => a.id === id) ?? null;
    }

    get viewer() {
        const first = this.liveAccounts[0];
        return first ? this.identities[first.id] ?? null : null;
    }

    get profileBundle() {
        const first = this.liveAccounts[0];
        return first ? this.profiles[first.id] ?? null : null;
    }

    get busy() {
        return this._pending > 0;
    }

    /** Fatal-for-everything conditions, in the order the banner should report them. */
    get primaryError() {
        if (!this.configured)
            return Http.ERR.NO_TOKEN;
        for (const slot of ['inbox', 'search', 'actions', 'profile']) {
            const e = this.errors[slot];
            if (e === Http.ERR.AUTH || e === Http.ERR.RATE_LIMIT || e === Http.ERR.OFFLINE)
                return e;
        }
        return '';
    }

    /** True while the local clock is inside the configured quiet window. Equal values disable it. */
    get quiet() {
        const from = minutesOf(this.quietFrom), to = minutesOf(this.quietTo);
        if (from < 0 || to < 0 || from === to)
            return false;
        const d = new Date();
        const now = d.getHours() * 60 + d.getMinutes();
        return from < to ? now >= from && now < to : now >= from || now < to;
    }

    errorFor(slot) {
        return this.errors[slot] || '';
    }

    messageFor(slot) {
        return this.errors[`${slot}:msg`] || '';
    }

    // ── lifecycle ───────────────────────────────────────────────────────────

    /** Restart on any credential change, debounced like Gitpulse's _restartTimer. */
    setToken(token) {
        if ((token || '') === this.token)
            return;
        this.token = token || '';
        this._timeout('restart', 400, () => this.start(), false);
    }

    setPopupOpen(open) {
        if (this.popupOpen === open)
            return;
        this.popupOpen = open;
        if (open && this.active && !this._timers.restart) {
            const now = Date.now();
            if (now - this.lastStatus >= this.statusIntervalSec * 1000)
                this.refreshStatus();
            if (this._bootstrapped && now - this.lastDetails >= this.profileIntervalSec * 1000)
                this.refreshDetails();
        }
        this._sync();
    }

    start() {
        this._clear('restart');
        if (!this.active)
            return;
        this.cancel();
        const gen = this._gen;
        Http.clearCache();
        const keep = {summary: this.statusSummary, comps: this.statusComponents, inc: this.incidents};
        this._reset();
        Object.assign(this, {statusSummary: keep.summary, statusComponents: keep.comps, incidents: keep.inc});
        this._changed('all');

        const list = this.accounts;
        if (!list.length) {
            // The status tab needs no credentials.
            this.refreshStatus();
            this._sync();
            return;
        }
        // Identity first: the login decides "yours" on a pipeline, so nothing else may run before it lands.
        let left = list.length;
        this._pending += 1;
        list.forEach(acct => {
            this._track(Forge.viewer(acct, res => {
                if (gen !== this._gen)
                    return;
                if (res.ok && res.data)
                    this.identities = Object.assign({}, this.identities, {[acct.id]: res.data});
                else
                    this._absorbAccount(acct, 'inbox', res);
                if (--left > 0)
                    return;
                this._pending -= 1;
                this._bootstrapped = Object.keys(this.identities).length;
                if (this._bootstrapped > 0) {
                    this.refreshAll(true);
                } else {
                    this._setError('inbox', res.error || Http.ERR.AUTH, res.message);
                    this._touch();
                }
                this._sync();
                this._changed('all');
            }));
        });
        this._sync();
    }

    /** Stop every timer and in-flight request; nothing calls back afterwards. */
    stop() {
        for (const name of Object.keys(this._timers))
            this._clear(name);
        this.cancel();
        this._handlers.clear();
    }

    refreshAll(includeSlow) {
        if (!this.configured) {
            this.refreshStatus();
            return;
        }
        if (!this._bootstrapped) {
            this.start();
            return;
        }
        this.refreshInbox();
        this.refreshSearch();
        this.refreshActions();
        this.refreshStatus();
        if (includeSlow && this.popupOpen)
            this.refreshDetails();
    }

    refreshDetails() {
        this.lastDetails = Date.now();
        this.refreshProfile();
    }

    /** Abort every in-flight request — the account changed, or the extension is going away. */
    cancel() {
        this._gen++;
        this._inflight.forEach(x => {
            try {
                x?.abort();
            } catch {}
        });
        this._inflight = [];
        this._pending = 0;
    }

    // ── sources ─────────────────────────────────────────────────────────────

    _fanOut(slot, source, call, finish) {
        const gen = this._gen;
        const list = this.liveAccounts.filter(a => Forge.capabilities(a)[source]);
        if (!list.length) {
            finish([], []);
            return;
        }
        this._pending += 1;
        this._changed('busy');
        const results = new Array(list.length);
        let left = list.length;
        list.forEach((acct, i) => {
            this._track(call(acct, res => {
                if (gen !== this._gen)
                    return;
                results[i] = res;
                this._absorbAccount(acct, slot, res);
                if (--left > 0)
                    return;
                this._pending -= 1;
                this._absorbSlot(slot, results);
                finish(results, list);
                this._sync();
                this._changed('busy');
            }));
        });
    }

    refreshInbox() {
        this._fanOut('inbox', 'inbox', (acct, done) => Forge.inbox(acct, {perPage: 50}, done), results => {
            let items = [];
            let changed = false;
            results.forEach(res => {
                if (!res.ok || !res.data)
                    return;
                if (!res.notModified)
                    changed = true;
                items = items.concat(res.data);
            });
            this._sourceSeen('inbox');
            if (!results.length || (!changed && this.everLoaded)) {
                this._touch();
                return;
            }
            this._commit('inbox', items);
        });
    }

    refreshSearch() {
        this._fanOut('search', 'pulls', (acct, done) => Forge.work(acct, {pulls: true, issues: true}, done), results => {
            let pulls = [], issues = [], any = false;
            results.forEach(res => {
                if (!res.ok || !res.data)
                    return;
                any = true;
                pulls = pulls.concat(res.data.pulls || []);
                issues = issues.concat(res.data.issues || []);
            });
            this._sourceSeen('search');
            if (!any)
                return; // keep the previous list rather than blanking it
            const next = this._cloneSections();
            next.pulls = pulls;
            next.issues = issues;
            this._publish(next, 'pulls');
        });
    }

    refreshActions() {
        this._fanOut('actions', 'pipelines', (acct, done) => Forge.pipelines(acct, {
            count: this.watchRepoCount, includeOrgs: this.includeOrgRepos,
        }, done), results => {
            let runs = [], any = false;
            results.forEach(res => {
                if (!res.ok || !res.data)
                    return;
                any = true;
                runs = runs.concat(res.data);
            });
            this._sourceSeen('actions');
            if (!any && this.everLoaded)
                return;
            this._commit('actions', runs);
        });
    }

    refreshProfile() {
        this._fanOut('profile', 'profile', (acct, done) => Forge.profile(acct, done), (results, list) => {
            const gen = this._gen;
            results.forEach((res, i) => {
                if (!res.ok || !res.data)
                    return;
                const acct = list[i];
                this._mergeProfile(acct.id, {
                    profile: res.data.profile, calendar: res.data.calendar, languages: res.data.languages,
                });
                const hint = {repos: res.data.repos || [], viewerId: res.data.viewerId};
                this._track(Forge.activity(acct, hint, act => {
                    if (gen === this._gen && act.ok && act.data)
                        this._mergeProfile(acct.id, {clock: act.data.clock, calendar: act.data.calendar || undefined});
                }));
            });
            // A token that cannot do GraphQL still gets the hour dial from the public event feed.
            if (!results.some(r => r?.ok)) {
                list.forEach(acct => this._track(Forge.activity(acct, {}, act => {
                    if (gen === this._gen && act.ok && act.data?.clock)
                        this._mergeProfile(acct.id, {clock: act.data.clock});
                })));
            }
        });
    }

    _mergeProfile(id, patch) {
        const bundle = Object.assign({}, this.profiles[id] ?? {});
        for (const k in patch) {
            if (patch[k] !== undefined)
                bundle[k] = patch[k];
        }
        this.profiles = Object.assign({}, this.profiles, {[id]: bundle});
        this._changed('profile');
    }

    refreshStatus() {
        if (!this.popupOpen || !this.active)
            return;
        const gen = this._gen;
        this.lastStatus = Date.now();
        this._track(GitHub.serviceSummary(res => {
            if (gen !== this._gen)
                return;
            this._setError('status', res.ok ? '' : res.error, res.message || '');
            if (res.ok && res.data) {
                this.statusSummary = res.data;
                this.statusComponents = Contract.components(res.data, true);
            }
            this._changed('status');
        }));
        this._track(GitHub.serviceIncidents(res => {
            if (gen !== this._gen)
                return;
            if (res.ok && res.data)
                this.incidents = res.data.incidents || [];
            this._changed('status');
        }));
    }

    /** Pushes per day for one repo ("owner/name"), cached for five minutes. New, for the Tree tab. */
    pushesFor(repo) {
        const acct = this.liveAccounts[0];
        if (!acct?.login || !repo)
            return null;
        const entry = this.pushes[repo];
        if (!entry || (Date.now() - entry.at > 300000 && !entry.loading)) {
            const gen = this._gen;
            this.pushes[repo] = Object.assign({}, entry ?? {data: null}, {at: Date.now(), loading: true});
            this._track(GitHub.pushEvents(acct, repo, 14, res => {
                if (gen !== this._gen)
                    return;
                this.pushes[repo] = {at: Date.now(), loading: false, data: res.ok ? res.data : entry?.data ?? null,
                    error: res.ok ? '' : res.error};
                this._absorbAccount(acct, 'pushes', res);
                this._changed('pushes');
            }));
        }
        return this.pushes[repo];
    }

    // ── mutations (only ever started by a button) ───────────────────────────

    markRead(item) {
        if (!item || item.kind !== Contract.KIND.NOTIFICATION || !item.unread)
            return;
        const acct = this.accountFor(item.account);
        if (!acct)
            return;
        this._setUnread(item.id, false);
        const gen = this._gen;
        this._track(Forge.markRead(acct, item, res => {
            if (gen === this._gen && !res.ok) {
                this._setUnread(item.id, true); // put it back, honestly
                this._emit('action-failed', 'mark-read', res.message || res.error);
            }
        }));
    }

    markAllRead(cb) {
        const stamp = new Date().toISOString();
        const list = this.liveAccounts.filter(a => Forge.capabilities(a).markAllRead);
        if (!list.length) {
            cb?.(false);
            return;
        }
        const gen = this._gen;
        let left = list.length, allOk = true;
        list.forEach(acct => this._track(Forge.markAllRead(acct, stamp, res => {
            if (gen !== this._gen)
                return;
            if (!res.ok) {
                allOk = false;
                this._emit('action-failed', 'mark-all-read', res.message || res.error);
            }
            if (--left > 0)
                return;
            if (allOk)
                this.refreshInbox();
            cb?.(allOk);
        })));
    }

    rerun(item, cb) {
        const acct = item ? this.accountFor(item.account) : null;
        if (!acct || item.kind !== Contract.KIND.RUN || !Forge.capabilities(acct).rerun) {
            cb?.(false);
            return;
        }
        const gen = this._gen;
        this._track(Forge.rerun(acct, item, res => {
            if (gen !== this._gen)
                return;
            if (!res.ok)
                this._emit('action-failed', 'rerun', res.message || res.error);
            else
                this.refreshActions();
            cb?.(res.ok);
        }));
    }

    _setUnread(id, unread) {
        const next = this._cloneSections();
        next.inbox = next.inbox.map(i => i.id !== id ? i
            : Object.assign({}, i, {unread, tone: unread ? Contract.reasonTone(i.reason) : 'muted'}));
        this._publish(next, 'inbox');
    }

    // ── plumbing ────────────────────────────────────────────────────────────

    _track(handle) {
        if (!handle)
            return;
        this._inflight = this._inflight.filter(x => x && !x.done);
        this._inflight.push(handle);
    }

    _cloneSections() {
        const s = this.sections;
        return {inbox: s.inbox || [], actions: s.actions || [], pulls: s.pulls || [], issues: s.issues || []};
    }

    _commit(slot, items) {
        const next = this._cloneSections();
        next[slot] = items;
        this._publish(next, slot);
    }

    _publish(next, what) {
        this.badge = Contract.badge(next); // also runs cross-tab dedupe
        this.sections = next;
        this.everLoaded = true;
        this._touch();
        this._announce(next);
        this._changed(what);
        this._changed('badge');
    }

    _touch() {
        this.lastUpdateMs = Date.now();
    }

    get _expectedSources() {
        return ['inbox', 'search', 'actions'];
    }

    _sourceSeen(name) {
        if (this._seeded || this._seenSources[name])
            return;
        this._seenSources = Object.assign({}, this._seenSources, {[name]: true});
        this._seeded = this._expectedSources.every(s => this._seenSources[s]);
    }

    /** Fire 'arrived' for needs-you items this session has not reported yet; the first full pass is backlog. */
    _announce(next) {
        const fresh = [];
        const live = {};
        for (const slot of ['inbox', 'actions', 'pulls']) {
            for (const item of next[slot] || []) {
                if (!item.counts)
                    continue;
                live[item.id] = true;
                if (!this._announced[item.id])
                    fresh.push(item);
            }
        }
        this._announced = live;
        if (fresh.length && this._seeded && !this.quiet)
            this._emit('arrived', fresh);
    }

    _absorbAccount(acct, slot, res) {
        if (res.rate && res.rate.limit > 0) {
            this.rateLimit = res.rate.limit;
            this.rateRemaining = res.rate.remaining;
            this.rateResetMs = res.rate.reset > 0 ? res.rate.reset * 1000 : 0;
        }
        const next = Object.assign({}, this.accountErrors);
        if (res.ok || !res.error)
            delete next[acct.id];
        else
            next[acct.id] = {error: res.error, message: res.message || '', slot};
        this.accountErrors = next;
    }

    /** One error per source; a slot only reports failure when nothing came back at all. */
    _absorbSlot(slot, results) {
        let worst = '', message = '', anyOk = false;
        const rank = {auth: 4, rate_limit: 3, offline: 3, server: 2, forbidden: 1, not_found: 1, parse: 1};
        results.forEach(res => {
            if (!res)
                return;
            if (res.ok && !res.error) {
                anyOk = true;
                return;
            }
            if ((rank[res.error] || 0) > (rank[worst] || 0)) {
                worst = res.error;
                message = res.message || '';
            }
        });
        this._setError(slot, anyOk ? '' : worst, anyOk ? '' : message);
    }

    _setError(slot, code, message) {
        const next = Object.assign({}, this.errors);
        if (code)
            next[slot] = code;
        else
            delete next[slot];
        next[`${slot}:msg`] = message || '';
        this.errors = next;
        this._changed('errors');
    }

    // ── timers ──────────────────────────────────────────────────────────────

    _timeout(name, ms, fn, repeat) {
        this._clear(name);
        this._timers[name] = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            if (!repeat)
                delete this._timers[name];
            try {
                fn();
            } catch (e) {
                logError(e, `codepulse: ${name} timer`);
            }
            return repeat ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE;
        });
    }

    _clear(name) {
        if (this._timers[name])
            GLib.Source.remove(this._timers[name]);
        delete this._timers[name];
    }

    /** What the QML `running:` bindings said, evaluated by hand after anything that can change them. */
    _sync() {
        const want = {};
        const polling = this.active && this.configured && this._bootstrapped > 0 &&
            this.primaryError !== Http.ERR.RATE_LIMIT;
        want.inbox = polling ? [Math.max(30, this.inboxIntervalSec) * 1000, () => this.refreshInbox()] : null;
        want.search = polling ? [Math.max(60, this.searchIntervalSec) * 1000, () => this.refreshSearch()] : null;
        want.actions = polling ? [Math.max(60, this.actionsIntervalSec) * 1000, () => this.refreshActions()] : null;
        want.slow = polling && this.popupOpen
            ? [Math.max(300, this.profileIntervalSec) * 1000, () => this.refreshDetails()] : null;
        want.status = this.active && this.popupOpen
            ? [Math.max(60, this.statusIntervalSec) * 1000, () => this.refreshStatus()] : null;
        for (const [name, spec] of Object.entries(want)) {
            const key = spec ? `${spec[0]}` : '';
            if ((this._timerKeys ??= {})[name] === key && (!!this._timers[name] === !!spec))
                continue;
            this._timerKeys[name] = key;
            if (spec)
                this._timeout(name, spec[0], spec[1], true);
            else
                this._clear(name);
        }
        // Rate-limit recovery: wake up a few seconds after the window rolls over.
        if (this.active && this.primaryError === Http.ERR.RATE_LIMIT && this.rateResetMs > 0) {
            if (!this._timers.resume) {
                this._timeout('resume', Math.max(5000, this.rateResetMs - Date.now() + 5000), () => {
                    for (const slot of ['inbox', 'search', 'actions'])
                        this._setError(slot, '', '');
                    this.refreshAll(false);
                    this._sync();
                }, false);
            }
        } else {
            this._clear('resume');
        }
    }

    /** Test-only: put the engine to sleep and fill it with fixture data (see fixtures.js). */
    installFixtures(fill) {
        this.active = false;
        this.cancel();
        for (const name of Object.keys(this._timers))
            this._clear(name);
        fill(this);
        this._changed('all');
        this._changed('badge');
    }
}
