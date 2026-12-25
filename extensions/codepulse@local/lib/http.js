// SPDX-License-Identifier: MIT
// Ported from Gitpulse package/contents/code/Http.js (https://github.com/Muddyblack/kde-gitpulse, commit a4045d4).
// Copyright (c) 2026 muddyblack. MIT License, see NOTICE. Changes: the QML XMLHttpRequest transport is replaced by
// libsoup 3 (one Soup.Session per extension lifetime, GCancellable per request); the result envelope, the ETag /
// Last-Modified cache, the rate-limit headers and the error classification are kept as they were.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Soup from 'gi://Soup?version=3.0';

/** The complete set of failure modes the UI has to render. */
export const ERR = {
    NONE: '',
    NO_TOKEN: 'no_token', // nothing configured yet
    AUTH: 'auth', // 401 — token invalid, expired or revoked
    FORBIDDEN: 'forbidden', // 403 — token lacks the scope for this endpoint
    RATE_LIMIT: 'rate_limit', // 403/429 — primary or secondary limit
    NOT_FOUND: 'not_found', // 404 — also what forges return for "no access"
    SERVER: 'server', // 5xx — the forge's problem, retry later
    OFFLINE: 'offline', // no network / DNS / TLS failure
    PARSE: 'parse', // 200 with a body we could not read
};

// ── session ─────────────────────────────────────────────────────────────────

let _session = null;
const _live = new Set();

/** One session for the lifetime of the extension (or the settings window). */
export function open() {
    if (_session)
        return;
    _session = new Soup.Session({user_agent: 'codepulse-gnome/1', timeout: 30, idle_timeout: 60});
}

/** Cancel everything in flight and drop the session and the cache. */
export function close() {
    for (const handle of [..._live])
        handle.abort();
    _live.clear();
    _session?.abort();
    _session = null;
    clearCache();
}

// ── conditional-request cache ───────────────────────────────────────────────
//
// A 304 does not count against GitHub's rate limit, so every GET carries the
// previous ETag. This is the single reason the widget can poll the inbox every
// 60 s and still use a rounding error of the hourly budget.

let _cache = {};
/** Cap on cached bodies, oldest first. */
export const MAX_CACHE_ENTRIES = 160;

export function clearCache() {
    _cache = {};
}

/** Drop cached bodies for one prefix — used when a token or filter changes. */
export function invalidate(prefix) {
    for (const k in _cache) {
        if (!prefix || k.indexOf(prefix) === 0)
            delete _cache[k];
    }
}

function _remember(key, entry) {
    _cache[key] = entry;
    const keys = Object.keys(_cache);
    if (keys.length <= MAX_CACHE_ENTRIES)
        return;
    keys.sort((a, b) => _cache[a].at - _cache[b].at);
    for (let i = 0; i < keys.length - MAX_CACHE_ENTRIES; i++)
        delete _cache[keys[i]];
}

export function cacheSize() {
    return Object.keys(_cache).length;
}

// ── core request ────────────────────────────────────────────────────────────

function _header(msg, name) {
    return msg.get_response_headers()?.get_one(name) ?? null;
}

function _rateFrom(msg) {
    const num = h => {
        const v = _header(msg, h);
        return v === null || v === '' ? -1 : parseInt(v, 10);
    };
    let limit = num('x-ratelimit-limit');
    if (limit < 0)
        limit = num('ratelimit-limit');
    if (limit < 0)
        return null;
    let remaining = num('x-ratelimit-remaining');
    if (remaining < 0)
        remaining = num('ratelimit-remaining');
    let reset = num('x-ratelimit-reset');
    if (reset < 0)
        reset = num('ratelimit-reset');
    return {limit, remaining, used: num('x-ratelimit-used'), reset};
}

function _messageOf(body) {
    if (!body)
        return '';
    try {
        const j = JSON.parse(body);
        const m = j.message || j.error || j.error_description || '';
        return typeof m === 'string' ? m : JSON.stringify(m);
    } catch {
        return '';
    }
}

function _classify(status, text, rate) {
    const s = status;
    if (s === 0)
        return ERR.OFFLINE;
    if ((s >= 200 && s < 300) || s === 304)
        return ERR.NONE;
    if (s === 401)
        return ERR.AUTH;
    if (s === 429)
        return ERR.RATE_LIMIT;
    if (s === 403) {
        // Out of budget, or the token cannot do this: only the first is worth backing off for.
        if (rate && rate.remaining === 0)
            return ERR.RATE_LIMIT;
        const m = _messageOf(text).toLowerCase();
        if (m.indexOf('rate limit') >= 0 || m.indexOf('abuse') >= 0)
            return ERR.RATE_LIMIT;
        return ERR.FORBIDDEN;
    }
    if (s === 404)
        return ERR.NOT_FOUND;
    return ERR.SERVER;
}

function _envelope(over) {
    return Object.assign({
        ok: false, status: 0, error: ERR.NONE, message: '', data: null,
        notModified: false, rate: null, retryAfter: 0,
    }, over);
}

/**
 * One HTTP call.
 *
 * opts: { url, method, token, scheme, body, accept, headers, conditional, cacheKey }
 * Returns a handle `{abort(), done}`; an aborted request never calls back.
 */
let fake;
export function testTransport(fn) {
    if (GLib.getenv('SHOT_OUT') !== null) fake = fn;
}

export function request(opts, cb) {
    const method = opts.method || 'GET';
    const url = opts.url;
    const key = opts.cacheKey || url;
    const conditional = !opts.text && opts.conditional !== false && method === 'GET';
    const cached = conditional ? _cache[key] : null;
    const handle = {done: false, cancellable: new Gio.Cancellable(), abort() {
        if (this.done)
            return;
        this.done = true;
        _live.delete(this);
        this.cancellable.cancel();
        this.redirect?.abort();
    }};
    const finish = res => {
        if (handle.done)
            return;
        handle.done = true;
        _live.delete(handle);
        try {
            cb(res);
        } catch (e) {
            logError(e, 'codepulse: request callback');
        }
    };

    let msg = null;
    try {
        if (!_session)
            throw new Error('network is not open');
        msg = Soup.Message.new(method, url);
        if (!msg)
            throw new Error(`bad url ${url}`);
    } catch (e) {
        // Report asynchronously, the way a real request would, so callers can rely on the order.
        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            finish(_envelope({error: ERR.OFFLINE, message: String(e.message ?? e)}));
            return GLib.SOURCE_REMOVE;
        });
        _live.add(handle);
        return handle;
    }
    const h = msg.get_request_headers();
    if (opts.text || method !== 'GET')
        msg.add_flags(Soup.MessageFlags.NO_REDIRECT);
    h.replace('Accept', opts.accept || 'application/json');
    if (opts.token)
        h.replace('Authorization', `${opts.scheme || 'Bearer'} ${opts.token}`);
    for (const name in opts.headers ?? {}) {
        if (opts.headers[name])
            h.replace(name, opts.headers[name]);
    }
    if (cached?.etag)
        h.replace('If-None-Match', cached.etag);
    else if (cached?.lastModified)
        h.replace('If-Modified-Since', cached.lastModified);
    if (opts.body !== undefined && opts.body !== null) {
        const bytes = new GLib.Bytes(new TextEncoder().encode(JSON.stringify(opts.body)));
        msg.set_request_body_from_bytes('application/json', bytes);
    }

    _live.add(handle);
    const cap = 4 * 1024 * 1024;
    function receive(status, data, location) {
        if (handle.done) return;
        if (opts.text && status >= 300 && status < 400 && /^https:\/\//i.test(location) && !opts.redirected) {
            handle.redirect = request({url: location, text: true, conditional: false, redirected: true},
                finish);
            return;
        }
        const ok = status >= 200 && status < 300;
        finish(_envelope({status, ok, data: ok ? data : null, message: data?.message || ''}));
    }
    if (fake) {
        const reply = fake({method, url, body: opts.body, authorization: h.get_one('Authorization'),
            conditional}) ?? {status: 404};
        if (reply !== 'network') {
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                receive(reply.status ?? 200, reply.data, reply.location);
                return GLib.SOURCE_REMOVE;
            });
            return handle;
        }
    }
    if (opts.text) {
        const fail = () => finish(_envelope({error: ERR.OFFLINE}));
        _session.send_async(msg, GLib.PRIORITY_DEFAULT, handle.cancellable, (session, result) => {
            let stream;
            try {
                stream = session.send_finish(result);
            } catch { return fail(); }
            const status = msg.get_status();
            if (status !== 200 || handle.done) {
                stream.close(null);
                receive(status, null, _header(msg, 'Location'));
                return;
            }
            const buffer = new Uint8Array(cap);
            let used = 0;
            function read() {
                stream.read_bytes_async(Math.min(65536, cap - used), GLib.PRIORITY_DEFAULT,
                    handle.cancellable, (_, result) => {
                        try {
                            const chunk = stream.read_bytes_finish(result).get_data();
                            if (chunk?.length && !handle.done) {
                                buffer.set(chunk, used);
                                used += chunk.length;
                                if (used < cap) return read();
                            }
                            stream.close(null);
                            if (!handle.done)
                                receive(status, new TextDecoder().decode(buffer.subarray(0, used)));
                        } catch { fail(); }
                    });
            }
            read();
        });
        return handle;
    }
    _session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, handle.cancellable, (session, result) => {
        let text = '';
        try {
            const bytes = session.send_and_read_finish(result);
            const data = bytes?.get_data();
            text = data && data.length ? new TextDecoder().decode(data) : '';
        } catch (e) {
            if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED) || handle.done)
                return;
            finish(_envelope({error: ERR.OFFLINE, message: e.message, data: cached ? cached.body : null}));
            return;
        }
        if (handle.done)
            return;
        const status = msg.get_status();
        const rate = _rateFrom(msg);
        const error = _classify(status, text, rate);
        const retryAfter = parseInt(_header(msg, 'retry-after') || '0', 10) || 0;

        if (status === 304 && cached) {
            finish(_envelope({ok: true, status, data: cached.body, notModified: true, rate}));
            return;
        }
        if (error !== ERR.NONE) {
            // Serving the stale body beats blanking the list.
            finish(_envelope({status, error, message: _messageOf(text), data: cached ? cached.body : null, rate, retryAfter}));
            return;
        }
        let parsed = null;
        if (text.length) {
            try {
                parsed = JSON.parse(text);
            } catch (e) {
                finish(_envelope({status, error: ERR.PARSE, message: String(e), rate}));
                return;
            }
        }
        if (conditional) {
            const etag = _header(msg, 'etag');
            const lastModified = _header(msg, 'last-modified');
            if (etag || lastModified)
                _remember(key, {etag, lastModified, body: parsed, at: Date.now()});
        }
        finish(_envelope({ok: true, status, data: parsed, rate}));
    });
    return handle;
}

/** Fan out N independent calls and fire once, in order. Returns a handle that aborts them all. */
export function all(tasks, cb) {
    const results = new Array(tasks.length);
    let left = tasks.length;
    const handles = [];
    const group = {
        get done() {
            return handles.every(x => !x || x.done);
        },
        abort() {
            handles.forEach(x => x?.abort());
        },
    };
    if (!left) {
        cb([]);
        return group;
    }
    tasks.forEach((task, i) => {
        handles.push(task(res => {
            results[i] = res;
            if (--left === 0)
                cb(results);
        }));
    });
    return group;
}

/** The canonical "nothing is configured" answer. */
export function noToken(cb) {
    cb(_envelope({error: ERR.NO_TOKEN}));
    return null;
}

/** A synthetic success, for a source a forge simply does not have. */
export function empty(cb, data) {
    cb(_envelope({ok: true, data: data === undefined ? [] : data}));
    return null;
}

/** "https://codeberg.org/" → "https://codeberg.org". */
export function trimHost(host) {
    return String(host || '').trim().replace(/\/+$/, '');
}

export function query(params) {
    const out = [];
    for (const k in params) {
        const v = params[k];
        if (v === undefined || v === null || v === '')
            continue;
        out.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
    }
    return out.length ? `?${out.join('&')}` : '';
}
