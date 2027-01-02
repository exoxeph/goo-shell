// SPDX-License-Identifier: MIT
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import * as Http from './lib/http.js';
import * as GitHub from './lib/github.js';
import {clearToken, ghToken, lookupToken, storeToken} from './secret.js';

export default class Preferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        Http.open();
        window.connect('close-request', () => {
            Http.close();
            return false;
        });
        window.set_default_size(640, 760);

        const page = new Adw.PreferencesPage({title: 'Code', icon_name: 'emblem-system-symbolic'});
        window.add(page);

        // ── sign-in ─────────────────────────────────────────────────────────
        const account = new Adw.PreferencesGroup({
            title: 'GitHub',
            description: 'Create a classic token at github.com/settings/tokens with the scopes notifications, ' +
                'repo (includes writes), read:org and read:user. It is kept in GNOME Keyring, never in a settings file. ' +
                'The Tree and Status tabs work without it.',
        });
        page.add(account);
        const tokenRow = new Adw.PasswordEntryRow({title: 'Token'});
        account.add(tokenRow);
        const who = new Adw.ActionRow({title: 'Not checked yet', subtitle: 'Paste a token, then press Check'});
        const check = new Gtk.Button({label: 'Check', valign: Gtk.Align.CENTER, css_classes: ['suggested-action']});
        const forget = new Gtk.Button({label: 'Forget', valign: Gtk.Align.CENTER, css_classes: ['destructive-action']});
        who.add_suffix(forget);
        who.add_suffix(check);
        account.add(who);

        const say = (title, subtitle = '') => {
            who.title = title;
            who.subtitle = subtitle;
        };
        const words = {auth: 'GitHub refused this token (wrong, expired or revoked)', offline: 'Cannot reach GitHub',
            forbidden: 'This token is not allowed to read your account', rate_limit: 'Rate limited, try again later'};
        const verify = (token, save) => {
            check.sensitive = false;
            say('Checking…');
            GitHub.viewer({id: 'github', token, host: ''}, res => {
                check.sensitive = true;
                if (!res.ok) {
                    say(words[res.error] ?? `Failed: ${res.error}`, res.message || '');
                    return;
                }
                say(`Signed in as ${res.data.name} (@${res.data.login})`,
                    save ? 'Saved to GNOME Keyring' : 'Using the token from GNOME Keyring');
                if (!save)
                    return;
                storeToken(token).then(() => {
                    tokenRow.text = '';
                    settings.set_int('token-serial', settings.get_int('token-serial') + 1);
                }).catch(e => say('Could not save to GNOME Keyring', e.message));
            });
        };
        check.connect('clicked', () => {
            const typed = tokenRow.text.trim();
            if (typed) {
                verify(typed, true);
                return;
            }
            lookupToken().then(stored => {
                if (stored)
                    verify(stored, false);
                else
                    say('No token yet', 'Paste one above');
            });
        });
        tokenRow.connect('apply', () => check.emit('clicked'));
        tokenRow.show_apply_button = true;
        forget.connect('clicked', () => {
            clearToken().then(() => {
                settings.set_int('token-serial', settings.get_int('token-serial') + 1);
                say('Signed out', 'The token was removed from GNOME Keyring');
            });
        });
        lookupToken().then(stored => {
            if (stored)
                verify(stored, false);
        });

        const hasGh = GLib.find_program_in_path('gh') !== null;
        const cli = new Adw.SwitchRow({
            title: 'Use GitHub CLI login',
            subtitle: hasGh ? 'Runs “gh auth token” and uses that instead of the token above'
                : 'The GitHub CLI (gh) is not installed',
            sensitive: hasGh,
        });
        settings.bind('use-gh-cli', cli, 'active', Gio.SettingsBindFlags.DEFAULT);
        account.add(cli);
        if (hasGh) {
            cli.connect('notify::active', () => {
                if (cli.active)
                    ghToken().then(t => t ? verify(t, false) : say('gh is not signed in', 'Run “gh auth login” first'));
            });
        }

        // ── local repos ─────────────────────────────────────────────────────
        const folders = new Adw.PreferencesGroup({title: 'Repo folders',
            description: 'Searched for git repos up to 3 levels deep. Linked worktrees, submodules, hidden folders ' +
                'and node_modules are skipped. Git is only read, never changed.'});
        page.add(folders);
        const folderRows = [];
        const addRow = new Adw.EntryRow({title: 'Add a folder (e.g. ~/Work)', show_apply_button: true});
        const addFolder = f => {
            const list = settings.get_strv('repo-folders');
            if (f && !list.includes(f))
                settings.set_strv('repo-folders', [...list, f]);
        };
        const drawFolders = () => {
            for (const r of folderRows.splice(0))
                folders.remove(r);
            folders.remove(addRow);
            for (const f of settings.get_strv('repo-folders')) {
                const row = new Adw.ActionRow({title: f});
                row.add_prefix(new Gtk.Image({icon_name: 'folder-symbolic'}));
                const remove = new Gtk.Button({icon_name: 'list-remove-symbolic', valign: Gtk.Align.CENTER,
                    css_classes: ['flat'], tooltip_text: 'Remove this folder'});
                remove.connect('clicked', () => settings.set_strv('repo-folders',
                    settings.get_strv('repo-folders').filter(x => x !== f)));
                row.add_suffix(remove);
                folders.add(row);
                folderRows.push(row);
            }
            folders.add(addRow);
        };
        addRow.connect('apply', () => {
            addFolder(addRow.text.trim().replace(/\/+$/, ''));
            addRow.text = '';
        });
        const pick = new Gtk.Button({icon_name: 'folder-open-symbolic', valign: Gtk.Align.CENTER, css_classes: ['flat'],
            tooltip_text: 'Choose a folder'});
        pick.connect('clicked', () => {
            new Gtk.FileDialog({title: 'Folder with git repos'}).select_folder(window, null, (d, res) => {
                try {
                    addFolder(d.select_folder_finish(res)?.get_path());
                } catch {}
            });
        });
        addRow.add_suffix(pick);
        folders.add(addRow);
        drawFolders();
        const folderId = settings.connect('changed::repo-folders', drawFolders);
        window.connect('close-request', () => {
            settings.disconnect(folderId);
            return false;
        });

        // marked in the "Only on this laptop" widget
        const kept = new Adw.PreferencesGroup({title: 'Meant to stay on this laptop',
            description: 'The widget “Only on this laptop” leaves these out.'});
        page.add(kept);
        let keptRows = [];
        const drawKept = () => {
            keptRows.forEach(row => kept.remove(row));
            keptRows = settings.get_strv('kept-here').map(key => {
                const row = new Adw.ActionRow({title: GLib.markup_escape_text(key.replace(GLib.get_home_dir(), '~').replace(':', ', branch '), -1)});
                const remove = new Gtk.Button({icon_name: 'list-remove-symbolic', valign: Gtk.Align.CENTER, css_classes: ['flat'],
                    tooltip_text: 'Show it in the widget again'});
                remove.connect('clicked', () => settings.set_strv('kept-here', settings.get_strv('kept-here').filter(each => each !== key)));
                row.add_suffix(remove);
                kept.add(row);
                return row;
            });
            kept.visible = keptRows.length > 0;
        };
        drawKept();
        const keptId = settings.connect('changed::kept-here', drawKept);
        window.connect('close-request', () => {
            settings.disconnect(keptId);
            return false;
        });

        const local = new Adw.PreferencesGroup({title: 'This laptop'});
        page.add(local);
        const badgeLocal = new Adw.SwitchRow({title: 'Count repos to push in the top-bar badge',
            subtitle: 'A red ↑N next to the GitHub count: repos with commits not pushed'});
        settings.bind('badge-local', badgeLocal, 'active', Gio.SettingsBindFlags.DEFAULT);
        local.add(badgeLocal);
        const fetch = new Adw.SwitchRow({
            title: 'Check GitHub in the background',
            subtitle: 'git fetch --prune every few minutes per repo. It only updates what the laptop knows about ' +
                'GitHub; it never pulls, pushes, merges, checks out or deletes anything.',
        });
        settings.bind('auto-fetch', fetch, 'active', Gio.SettingsBindFlags.DEFAULT);
        local.add(fetch);
        local.add(spin(settings, 'fetch-interval', 'Background check every (seconds)', 120, 3600, 60));

        // ── notifications ───────────────────────────────────────────────────
        const notes = new Adw.PreferencesGroup({title: 'Notifications',
            description: 'Only for new things that need you: review requests, mentions, assignments, security ' +
                'alerts and failing runs on your branches.'});
        page.add(notes);
        const notify = new Adw.SwitchRow({title: 'Desktop notifications'});
        settings.bind('notify', notify, 'active', Gio.SettingsBindFlags.DEFAULT);
        notes.add(notify);
        for (const [key, title] of [['quiet-hours-start', 'Quiet hours from (HH:MM)'], ['quiet-hours-end', 'Quiet hours until (HH:MM, same as start = off)']]) {
            const row = new Adw.EntryRow({title, show_apply_button: true});
            row.text = settings.get_string(key);
            row.connect('apply', () => {
                if (/^\d{1,2}:\d{2}$/.test(row.text.trim()))
                    settings.set_string(key, row.text.trim());
                else
                    row.text = settings.get_string(key);
            });
            notes.add(row);
        }

        // ── polling ─────────────────────────────────────────────────────────
        const polling = new Adw.PreferencesGroup({title: 'How often to ask GitHub',
            description: 'Gitpulse’s defaults. Unchanged answers (304) do not count against the rate limit.'});
        page.add(polling);
        polling.add(spin(settings, 'inbox-interval', 'Inbox (seconds)', 30, 3600, 10));
        polling.add(spin(settings, 'search-interval', 'Pull requests and issues (seconds)', 60, 3600, 30));
        polling.add(spin(settings, 'actions-interval', 'Actions (seconds)', 60, 3600, 30));
        polling.add(spin(settings, 'profile-interval', 'Profile (seconds, only while open)', 300, 86400, 300));

        const about = new Adw.PreferencesGroup({title: 'About',
            description: 'The GitHub part is a port of Gitpulse by muddyblack (MIT): github.com/Muddyblack/kde-gitpulse'});
        page.add(about);
    }
}

function spin(settings, key, title, lower, upper, step) {
    const row = new Adw.SpinRow({title, adjustment: new Gtk.Adjustment({lower, upper, step_increment: step})});
    settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
    return row;
}
