// SPDX-License-Identifier: MIT
// Ported from Gitpulse package/contents/code/Forge.js (https://github.com/Muddyblack/kde-gitpulse, commit a4045d4).
// Copyright (c) 2026 muddyblack. MIT License, see NOTICE. Changes: ES module imports/exports for GJS; GitHub is the
// only provider for now (the GitLab and Forgejo rows and imports are left out, as are the calls nothing here uses).

import * as Http from './http.js';
import * as GitHub from './github.js';
// Gitpulse — the forge registry.
//
// One account list, three providers, one dispatch table. Engine.qml talks only
// to this file, so adding a fourth forge is a new module plus a row in
// PROVIDERS — not a change to the engine, the badge arithmetic or either
// frontend.
//
// An account is:
//   { id, provider, host, token, graphqlToken, label, enabled,
//     login, userId, avatarUrl }
// The first six are persisted by the host; the last three are filled in by the
// identity call and are not written back to disk.


/**
 * Everything the settings UI needs to describe a forge, so neither frontend
 * hard-codes a provider name, a token URL or a scope list.
 */
export var PROVIDERS = [
    {
        id: GitHub.ID,
        short: "GH",
        label: GitHub.LABEL,
        module: GitHub,
        defaultHost: GitHub.DEFAULT_HOST,
        // GitHub Enterprise Server is the same API on a different host.
        selfHosted: true,
        hostHint: "https://github.example.com",
        tokenPath: "/settings/tokens",
        tokenPlaceholder: "ghp_… or github_pat_…",
        scopes: "notifications, repo (includes writes), read:org, read:user",
        icon: "github",
        brand: "#8b949e",
        cli: "gh auth token"
    }
];

export function descriptor(providerId) {
    for (var i = 0; i < PROVIDERS.length; i++) {
        if (PROVIDERS[i].id === providerId)
            return PROVIDERS[i];
    }
    return PROVIDERS[0];
}

export function moduleFor(acct) {
    return descriptor(acct && acct.provider).module;
}

export function capabilities(acct) {
    return moduleFor(acct).CAPABILITIES;
}

// ── the account list ────────────────────────────────────────────────────────

export function normalise(acct) {
    var d = descriptor(acct && acct.provider);
    var host = Http.trimHost(acct && acct.host) || d.defaultHost;
    return {
        id: (acct && acct.id) || d.id,
        provider: d.id,
        host: host,
        token: (acct && acct.token) || "",
        graphqlToken: (acct && acct.graphqlToken) || "",
        label: (acct && acct.label) || "",
        useCli: !!(acct && acct.useCli),
        enabled: !acct || acct.enabled !== false,
        // Runtime-only, filled in by the identity call.
        login: (acct && acct.login) || "",
        userId: (acct && acct.userId) || 0,
        avatarUrl: (acct && acct.avatarUrl) || ""
    };
}

/**
 * Accounts as the engine should poll them.
 *
 * `cliToken` is whatever `gh auth token` produced, which the host resolves
 * because reading it needs a process and this file has none. Accounts with no
 * usable credential are dropped rather than polled: an empty token is a
 * guaranteed 401, once per interval, forever.
 */
export function active(accounts, cliToken) {
    return (accounts || []).map(function (a) {
        if (!a.useCli)
            return a;
        var copy = normalise(a);
        copy.token = cliToken || "";
        return copy;
    }).filter(function (a) {
        return a.enabled && a.token !== "";
    });
}

/**
 * Two letters for a dense row: "GH", "GL", "CB".
 *
 * Deliberately not the forge's brand colour — this widget follows the desktop
 * palette everywhere else, and three brand colours in a notification list read
 * as decoration rather than as information.
 */
export function shortName(providerId) {
    return descriptor(providerId).short;
}

// ── dispatch ────────────────────────────────────────────────────────────────
//
// Each of these is "ask this account's provider", and exists so Engine.qml can
// stay free of provider names.

export function viewer(acct, cb) {
    return moduleFor(acct).viewer(acct, cb);
}

export function inbox(acct, opts, cb) {
    return moduleFor(acct).inbox(acct, opts, cb);
}

export function work(acct, opts, cb) {
    return moduleFor(acct).work(acct, opts, cb);
}

export function pipelines(acct, opts, cb) {
    return moduleFor(acct).pipelines(acct, opts, cb);
}

export function profile(acct, cb) {
    return moduleFor(acct).profile(acct, cb);
}

/**
 * The hour dial and, where the forge has one, the contribution calendar.
 *
 * GitHub splits this: real commit timestamps come from GraphQL when the token
 * allows it, and from the public event feed when it does not. GitLab and
 * Forgejo each have a single call that answers both.
 */
export function activity(acct, hint, cb) {
    var mod = moduleFor(acct);
    if (mod.activity)
        return mod.activity(acct, cb);
    if (!mod.clock)
        return Http.empty(cb, null);
    return mod.clock(acct, hint, function (res) {
        if (res.ok && res.data) {
            cb({
                ok: true,
                status: res.status,
                error: "",
                message: "",
                data: {
                    calendar: null,
                    clock: res.data
                },
                notModified: false,
                rate: res.rate,
                retryAfter: 0
            });
            return;
        }
        // GraphQL refused, or there were no repositories to ask about — the
        // public event feed still yields a usable shape.
        mod.events(acct, function (fallback) {
            cb({
                ok: true,
                status: fallback.status,
                error: "",
                message: "",
                data: {
                    calendar: null,
                    clock: fallback.ok ? fallback.data : null
                },
                notModified: false,
                rate: fallback.rate,
                retryAfter: 0
            });
        });
    });
}

export function markAllRead(acct, stamp, cb) {
    return moduleFor(acct).markAllRead(acct, stamp, cb);
}

export function notificationsUrl(acct) {
    return moduleFor(acct).notificationsUrl(acct);
}
