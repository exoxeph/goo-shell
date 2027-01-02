// SPDX-License-Identifier: MIT
// Code: a top-bar badge with the GitHub "needs you" count that opens the full view (Gitpulse's tabs plus Tree).
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Engine} from './engine.js';
import {Git} from './git.js';
import {LocalRepos} from './local.js';
import {summary} from './projects.js';
import * as GitHub from './lib/github.js';
import {failed, failedFirst} from './lib/details.mjs';
import * as Http from './lib/http.js';
import * as Forge from './lib/forge.js';
import * as Fmt from './lib/format.js';
import {ghToken, lookupToken} from './secret.js';
import {Signals} from './signals.js';
import {cardControls} from './ui/board.js';
import {FullView} from './ui/view.js';
import * as W from './ui/widgets.js';
import {toned} from './tone.js';

const noAnimation = menu => menu._getPopupAnimationFromParams ? {animate: false} : false;

const TESTING = GLib.getenv('SHOT_OUT') !== null;
const GITHUB_TEST = TESTING && GLib.getenv('SHOT_SCENARIO') === 'github';

const Badge = GObject.registerClass(
class CodepulseBadge extends PanelMenu.Button {
    _init(gicon) {
        super._init(0.5, 'Code', false);
        this.add_style_class_name('cp-badge-button');
        const b = new St.BoxLayout({style_class: 'cp-badge-box'});
        b.add_child(new St.Icon({gicon, style_class: 'system-status-icon cp-badge-icon'}));
        this._count = new St.Label({style_class: 'cp-badge-count', y_align: Clutter.ActorAlign.CENTER, visible: false});
        b.add_child(this._count);
        // local work, a separate part: repos with commits not pushed
        this._local = new St.Label({style_class: 'cp-badge-count cp-badge-local', y_align: Clutter.ActorAlign.CENTER,
            visible: false});
        b.add_child(this._local);
        this.add_child(b);
        this.menu.actor.add_style_class_name('codepulse-menu');
        this.menu.box.add_style_class_name('cp-menu-box');
    }

    setCount(n, local = 0) {
        this._count.text = String(n);
        this._count.visible = n > 0;
        this._local.text = `↑${local}`;
        this._local.visible = local > 0;
    }
});

export default toned(class Codepulse extends Extension {
    githubCard(parent, data, link, actions) {
        if (this._engine) cardControls(this._engine, parent, data, link, actions);
    }

    enable() {
        if (this._on)           // GNOME can tell it twice to start, or to stop, when its rounds of restarts overlap
            return;
        this._on = true;
        this._settings = this.getSettings();
        this._signals = new Signals();
        this._gen = 0;
        this._identity = null;
        this._cancellable = new Gio.Cancellable();
        Http.open();
        this._git = new Git();
        if (!GITHUB_TEST) this._migrateFolders();
        this._local = new LocalRepos(this._git, this._settings, () => this._onLocal());
        this._engine = new Engine();
        this._applySettings();
        this._engineIds = [
            this._engine.connect('changed', what => this._onChanged(what)),
            this._engine.connect('arrived', items => this._announce(items)),
        ];

        const gicon = Gio.FileIcon.new(this.dir.get_child('icons').get_child('github-mark.svg'));
        this._button = new Badge(gicon);
        this._signals.connect(this._button.menu, 'open-state-changed', (_, open) => this._onOpen(open));
        // on the menu, not the stage: its modal grab keeps key events inside it
        this._signals.connect(this._button.menu.actor, 'captured-event', (_, event) => {
            if (!this._view?.page || event.type() !== Clutter.EventType.KEY_PRESS ||
                event.get_key_symbol() !== Clutter.KEY_Escape) return false;
            this._view.back();
            return true;
        });
        // GNOME 51's menus hear Escape before that signal and close: its own kind of key handler, added first, wins
        if (Clutter.KeyController) {
            const keys = new Clutter.KeyController();
            keys.connect('key-press', () => {
                if (!this._view?.page || keys.get_key()[1] !== Clutter.KEY_Escape) return Clutter.EVENT_PROPAGATE;
                this._view.back();
                return Clutter.EVENT_STOP;
            });
            this._button.menu.actor.add_action_full('codepulse-escape', Clutter.EventPhase.CAPTURE, keys);
        }
        // right click: this part's page in Goo Shell's settings (its own window without Goo Shell)
        this._signals.connect(this._button, 'captured-event', (_, event) => {
            if (event.type() !== Clutter.EventType.BUTTON_PRESS || event.get_button() !== Clutter.BUTTON_SECONDARY)
                return Clutter.EVENT_PROPAGATE;
            const goo = Main.extensionManager.lookup('goo-shell@local')?.stateObj?.tools;
            if (goo)
                goo.openSettings('github');
            else
                this.openPreferences();
            return Clutter.EVENT_STOP;
        });
        this._centre(this._button.menu);
        Main.panel.addToStatusArea(this.uuid, this._button, 0, 'right');
        // PopupMenu refuses to open while its box is empty, so the view exists from the start
        this._ensureView();

        this._signals.connect(this._settings, 'changed', (_, key) => this._onSetting(key));

        if (TESTING) {
            this._test = this._testHook();
            globalThis.__codepulseTest = this._test;
        } else {
            this._loadToken();
            this._scheduleFetch(true);
        }
        if (!this._engine.configured && !TESTING)
            this._engine.start();
        // read-only, so it also runs under the test driver
        if (!GITHUB_TEST) this._local.start();
    }

    disable() {
        if (!this._on)
            return;
        this._on = false;
        this._widgetListeners.clear();
        this._projectListeners.clear();
        this._gen++;
        this._unwatchKeyring();
        this._cancellable?.cancel();
        this._cancellable = null;
        this._stopTimers('_fetchTimer', '_treeTimer', '_tickTimer', '_staggerTimer');
        this._signals?.clear();
        this._signals = null;
        for (const id of this._engineIds ?? [])
            this._engine?.disconnect(id);
        this._engineIds = null;
        this._engine?.stop();
        this._engine = null;
        this._local?.stop();
        this._local = null;
        this._git?.destroy();
        this._git = null;
        Http.close();
        this._view = null;
        // PopupMenu.destroy() destroys its actors and only then emits 'destroy', so listeners that dress menus
        // (Parasite's goo) touch dead actors. Close it, then tell them it is going while it is still whole.
        try {
            this._button?.menu.close(noAnimation(this._button.menu));
            this._button?.menu.emit('destroy');
        } catch {}
        this._button?.destroy();
        this._button = null;
        this._source?.destroy();
        this._source = null;
        if (this._test && globalThis.__codepulseTest === this._test)
            delete globalThis.__codepulseTest;
        this._test = null;
        this._settings = null;
    }

    _stopTimers(...names) {
        for (const name of names) {
            if (this[name])
                GLib.Source.remove(this[name]);
            this[name] = 0;
        }
    }

    // ── settings and token ──────────────────────────────────────────────────

    _applySettings() {
        const s = this._settings, e = this._engine;
        e.inboxIntervalSec = s.get_int('inbox-interval');
        e.searchIntervalSec = s.get_int('search-interval');
        e.actionsIntervalSec = s.get_int('actions-interval');
        e.profileIntervalSec = s.get_int('profile-interval');
        e.statusIntervalSec = s.get_int('status-interval');
        e.quietFrom = s.get_string('quiet-hours-start');
        e.quietTo = s.get_string('quiet-hours-end');
    }

    _onSetting(key) {
        if (!this._engine)
            return;
        if (key === 'token-serial' || key === 'use-gh-cli') {
            if (!TESTING)
                this._loadToken();
        } else if (key.endsWith('-interval') || key.startsWith('quiet-hours')) {
            this._applySettings();
            this._engine._sync();
            if (key === 'fetch-interval')
                this._scheduleFetch(false);
        } else if (key === 'auto-fetch') {
            this._scheduleFetch(false);
        } else if (key === 'repo-folders') {
            this._local.refresh(true);
        } else if (key === 'kept-here') {
            this._publishProjects();
        } else if (key === 'tree-repo') {
            this._view?.tabs.get('tree').refresh(true);
        } else if (key === 'badge-local') {
            this._updateBadge();
        }
    }

    /**
     * Once, from the one-folder version: the old `projects-dir` (if the user changed it) joins the folder list, and
     * an old folder-name `tree-repo` is cleared so the Tree tab opens on "All repos" (new picks store a path).
     */
    _migrateFolders() {
        const s = this._settings;
        const pick = s.get_string('tree-repo');
        if (pick && !pick.startsWith('/'))
            s.reset('tree-repo');
        if (s.get_user_value('projects-dir') === null)
            return;
        const old = s.get_string('projects-dir').trim();
        if (old && s.get_user_value('repo-folders') === null) {
            const list = s.get_strv('repo-folders');
            s.set_strv('repo-folders', [old, ...list.filter(f => f !== old)]);
        }
        s.reset('projects-dir');
    }

    _updateBadge() {
        if (!this._engine || !this._button)
            return;
        const local = this._settings.get_boolean('badge-local') ? this._local?.toPush ?? 0 : 0;
        this._button.setCount(this._engine.badge.needsYou, local);
    }

    _onLocal() {
        this._updateBadge();
        this._publishProjects();
        if (this._button?.menu.isOpen)
            this._view?.queue('tree');
    }

    async _loadToken() {
        const gen = this._gen;
        const cancellable = this._cancellable;
        let token = '';
        if (this._settings.get_boolean('use-gh-cli'))
            token = await ghToken(cancellable);
        if (!token)
            token = await lookupToken(cancellable);
        if (gen !== this._gen || !this._engine)
            return;
        if (token) {
            this._engine.setToken(token);
            this._unwatchKeyring();
        } else {
            if (this._engine.token)
                this._engine.setToken('');
            // At login the keyring can still be locked when we ask (its unlock prompt gets cancelled), which reads
            // as "no token". Try again as soon as the keyring changes (it is unlocked) and whenever the popup opens.
            this._watchKeyring();
        }
    }

    _watchKeyring() {
        if (this._keyringSub || TESTING)
            return;
        this._keyringSub = Gio.DBus.session.signal_subscribe('org.freedesktop.secrets',
            'org.freedesktop.Secret.Service', 'CollectionChanged', '/org/freedesktop/secrets', null,
            Gio.DBusSignalFlags.NONE, () => {
                if (this._keyringIdle)
                    return;
                // several collections can change together: one retry for the lot
                this._keyringIdle = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
                    this._keyringIdle = 0;
                    if (this._engine && !this._engine.token)
                        this._loadToken();
                    return GLib.SOURCE_REMOVE;
                });
            });
    }

    _unwatchKeyring() {
        if (this._keyringSub)
            Gio.DBus.session.signal_unsubscribe(this._keyringSub);
        this._keyringSub = 0;
        this._stopTimers('_keyringIdle');
    }

    // ── background fetch (opt-in, fetch only) ───────────────────────────────

    _scheduleFetch(first) {
        this._stopTimers('_fetchTimer');
        if (TESTING || !this._settings.get_boolean('auto-fetch'))
            return;
        // the first round waits a minute so it never competes with the login
        const delay = first ? 60 : this._settings.get_int('fetch-interval');
        this._fetchTimer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, delay, () => {
            this._fetchTimer = 0;
            this._fetchAll().finally(() => {
                if (this._settings && !this._fetchTimer)
                    this._scheduleFetch(false);
            });
            return GLib.SOURCE_REMOVE;
        });
    }

    async _fetchAll() {
        const gen = this._gen;
        const git = this._git, local = this._local;
        if (!git || !local || TESTING)
            return;
        await local.refresh();
        for (const repo of [...local.repos]) {
            if (gen !== this._gen || !this._settings?.get_boolean('auto-fetch'))
                return;
            // only repos with an origin remote (an empty .git or a local-only repo has none)
            if (!(await git.try(repo.path, ['config', '--get', 'remote.origin.url'])).trim())
                continue;
            if (gen !== this._gen)
                return;
            try {
                await git.fetch(repo.path);
                await local.readOne(repo.path);
            } catch (e) {
                if (e.message === 'closed')
                    return;
                console.debug(`codepulse: fetch ${repo.name}: ${e.message}`);
            }
            // staggered: a short breath between repos so fetches never pile up
            await new Promise(resolve => {
                this._staggerTimer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 3, () => {
                    this._staggerTimer = 0;
                    resolve();
                    return GLib.SOURCE_REMOVE;
                });
            });
        }
        if (gen === this._gen && this._button?.menu.isOpen && this._view?.tab === 'tree')
            this._view.tabs.get('tree').refresh(true);
    }

    // ── the popup ───────────────────────────────────────────────────────────

    /** Centre the big popup under the bar instead of pinning it to the button's edge. */
    _centre(menu) {
        const bp = menu._boxPointer;
        if (!bp || typeof bp._reposition !== 'function')
            return;
        const original = bp._reposition;
        bp._reposition = function (box) {
            original.call(this, box);
            try {
                const index = Main.layoutManager.findIndexForActor(this._sourceActor);
                const area = Main.layoutManager.getWorkAreaForMonitor(index < 0 ? Main.layoutManager.primaryIndex : index);
                const width = box.get_width();
                box.set_origin(Math.floor(area.x + (area.width - width) / 2), box.y1);
            } catch {}
        };
    }

    _ensureView() {
        if (this._view)
            return this._view;
        this._view = new FullView({
            engine: this._engine, settings: this._settings, git: this._git, local: this._local,
            openPrefs: () => {
                this._button.menu.close();
                try {
                    this.openPreferences();
                } catch (e) {
                    console.warn(`codepulse: ${e.message}`);
                }
            },
            close: () => this._button.menu.close(),
            lastLooked: () => this._lastLooked ?? this._settings.get_int64('last-looked'),
            generation: () => this._gen,
            identity: () => this._identity,
        });
        this._button.menu.box.add_child(this._view.actor);
        return this._view;
    }

    _onOpen(open) {
        if (!this._engine)
            return;
        if (open) {
            this._lastLooked = this._settings.get_int64('last-looked');
            const view = this._ensureView();
            this._engine.setPopupOpen(true);
            view.render();
            if (!GITHUB_TEST) this._local?.refresh();
            if (!this._engine.token && !TESTING)
                this._loadToken();
            if (view.tab === 'tree')
                view.tabs.get('tree').refresh();
            this._tickTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 10, () => {
                this._view?.queue('busy');
                return GLib.SOURCE_CONTINUE;
            });
            this._treeTimer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 30, () => {
                if (this._view?.tab === 'tree')
                    this._view.tabs.get('tree').refresh();
                return GLib.SOURCE_CONTINUE;
            });
        } else {
            this._view?.dropPage();
            this._engine.setPopupOpen(false);
            this._stopTimers('_treeTimer', '_tickTimer');
            if (!TESTING)
                this._settings.set_int64('last-looked', Date.now());
            this._lastLooked = null;
        }
    }

    _widgetListeners = new Set();

    watchReviews(callback) {
        this._widgetListeners.add(callback);
        this._publishWidget();
        return () => this._widgetListeners.delete(callback);
    }

    _publishWidget() {
        if (!this._widgetListeners.size)
            return;
        const engine = this._engine;
        const snapshot = engine?.configured ? {
            reviews: engine.sections.pulls.filter(item => item.reviewRequested),
            failures: engine.sections.actions.filter(item => item.tone === 'negative'),
            error: !!engine.primaryError,
            days: engine.profileBundle?.calendar ?? null,
        } : null;
        for (const callback of this._widgetListeners)
            callback(snapshot);
    }

    _projectListeners = new Set();

    /** Tells what is only on this laptop (projects.js), null while this add-on is off. Needs no GitHub. */
    watchProjects(callback) {
        this._projectListeners.add(callback);
        this._local?.readHere(true);
        callback(this._projects());
        return () => {
            this._projectListeners.delete(callback);
            if (!this._projectListeners.size)
                this._local?.readHere(false);
        };
    }

    /** Look again, unless that was only just done. */
    refreshProjects() {
        this._local?.refresh();
    }

    /** `key`, of a line in what watchProjects() tells, is meant to stay on this laptop. */
    keepHere(key) {
        const kept = this._settings?.get_strv('kept-here');
        if (kept && !kept.includes(key))
            this._settings.set_strv('kept-here', [...kept, key]);
    }

    _projects() {
        return this._local && summary(this._local, this._settings.get_strv('kept-here'));
    }

    _publishProjects() {
        if (!this._projectListeners.size)
            return;
        const now = this._projects();
        for (const callback of this._projectListeners)
            callback(now);
    }

    _onChanged(what) {
        this._publishWidget();
        if (what === 'badge' || what === 'all')
            this._updateBadge();
        if (this._button?.menu.isOpen)
            this._view?.queue(what);
    }

    // ── desktop notifications (Gitpulse main.qml announce()) ────────────────

    _announce(items, run = null) {
        if (!items.length || !this._settings.get_boolean('notify') || this._engine.quiet)
            return;
        try {
            if (!run) {
                const engine = this._engine, gen = engine.generation;
                for (const item of items.filter(i => i.runId && i.tone === 'negative')) {
                    GitHub.pages(engine.accountFor(item.account), '/repos/' + item.repo +
                        '/actions/runs/' + item.runId + '/jobs', 'jobs', res => {
                        if (engine !== this._engine || gen !== engine.generation) return;
                        const job = res.ok && failedFirst(res.data).find(failed);
                        const step = failedFirst(job?.steps || []).find(failed);
                        this._announce([{...item, title: [item.title, job?.name, step?.name].filter(Boolean).join(' · ')}], item);
                    });
                }
                items = items.filter(i => !i.runId || i.tone !== 'negative');
                if (!items.length) return;
            }
            if (!this._source) {
                this._source = new MessageTray.Source({title: 'Code', iconName: 'mail-unread-symbolic'});
                this._source.connect('destroy', () => {
                    this._source = null;
                });
                Main.messageTray.add(this._source);
            }
            let title, body, url;
            if (items.length === 1) {
                title = `${items[0].repo} · ${Fmt.reasonLabel(items[0].reason) || items[0].label}`;
                body = items[0].title;
                url = items[0].url;
            } else {
                title = `${items.length} new items need you`;
                body = items.slice(0, 3).map(i => `${i.repo} — ${i.title}`).join('\n');
                const acct = this._engine.liveAccounts[0];
                url = acct ? Forge.notificationsUrl(acct) : 'https://github.com/notifications';
            }
            const n = new MessageTray.Notification({source: this._source, title, body});
            n.connect('activated', () => {
                if (!run) return W.openUrl(url);
                this._button.menu.open(noAnimation(this._button.menu));
                this._view.show('actions');
                this._view.openPage(run);
            });
            this._source.addNotification(n);
        } catch (e) {
            console.warn(`codepulse: notification failed: ${e.message}`);
        }
    }

    // ── headless test hook (only when SHOT_OUT is set) ──────────────────────

    _testHook() {
        return {
            github: (transport, account = {token: 'synthetic', login: 'test-bot'}) => {
                Http.testTransport(transport);
                this._engine.installFixtures(e => {
                    e.token = account.token;
                    e.identities.github = {login: account.login, id: 'fixture'};
                });
                return this._view;
            },
            fixtures: () => {
                return import('./fixtures.js').then(m => {
                    this._engine?.installFixtures(m.install);
                    this._updateBadge();
                    return this._engine?.badge;
                });
            },
            announce: () => {
                const item = this._engine.sections.inbox.find(i => i.counts);
                this._announce(item ? [item] : []);
                return !!this._source;
            },
            signedOut: () => this._engine?.token === '' && !this._engine.configured,
            setIdentity: (name, email) => {
                this._identity = {name, email};
            },
            setProjects: dirs => this._settings.set_strv('repo-folders', Array.isArray(dirs) ? dirs : [dirs]),
            repos: () => this._local?.repos.map(r => r.path) ?? [],
            overviewLoaded: () => !!this._local?.loaded && !this._local.scanning,
            localRows: () => this._local?.rows().map(o => ({name: o.name, branch: o.branch, error: o.error,
                notCommitted: o.notCommitted, toPush: o.toPush, toPull: o.toPull, unpushed: o.unpushed,
                upstream: o.hasUpstream, others: o.others?.length})) ?? [],
            openRepo: path => {
                const tab = this._ensureView().tabs.get('tree');
                tab.open(path);
                return tab.current?.path ?? null;
            },
            showAll: () => this._ensureView().tabs.get('tree').open(''),
            open: () => {
                this._button.menu.open(noAnimation(this._button.menu));
                return this._button.menu.isOpen;
            },
            close: () => this._button.menu.close(),
            show: tab => {
                this._ensureView().show(tab);
                return this._view.tab;
            },
            picker: open => {
                this._ensureView().tabs.get('tree').pickerOpen = open;
                this._view.render();
            },
            refreshTree: () => this._view?.tabs.get('tree').refresh(true),
            treeLoaded: () => {
                const t = this._view?.tabs.get('tree');
                return !!(t?.current && t.data.get(t.current.path));
            },
            state: () => {
                const t = this._view?.tabs.get('tree');
                const d = t?.current ? t.data.get(t.current.path) : null;
                const [bx, by] = this._button.menu.actor.get_transformed_position();
                const [bw, bh] = this._button.menu.actor.get_transformed_size();
                return {
                    open: this._button.menu.isOpen, tab: this._view?.tab, badge: this._engine.badge.needsYou,
                    perTab: this._engine.badge.perTab, countVisible: this._button._count.visible,
                    menu: [Math.round(bx), Math.round(by), Math.round(bw), Math.round(bh)],
                    tree: d ? {repo: d.name, head: d.head, base: d.base, commits: d.commits.length, lanes: d.lanes,
                        branches: d.branches.length, stale: d.stale.length, toPush: d.toPush, toPull: d.toPull,
                        notCommitted: d.notCommitted, mine: d.commits.filter(c => c.mine).length} : null,
                    fetchTimer: !!this._fetchTimer, token: this._engine.token ? 'set' : 'none',
                    local: {repos: this._local?.repos.length, toPush: this._local?.toPush,
                        badgeLocal: this._button._local.visible ? this._button._local.text : ''},
                };
            },
        };
    }
});
