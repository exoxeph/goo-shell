// SPDX-License-Identifier: MIT
// Profile and Status tabs. What they show follows Gitpulse's ProfileTab.qml (stats, CommitClock, Heatmap,
// TrendChart, LanguageBar) and StatusTab.qml (indicator banner, components, 90-day incident strips); the drawing is
// new cairo code. Data comes from the ported Contract.js.
import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {initials} from '../git.js';
import * as Contract from '../lib/contract.js';
import * as Fmt from '../lib/format.js';
import {ink} from '../tone.js';
import * as W from './widgets.js';

const HEAT = ['#18181b', '#0e3a5c', '#155e8f', '#1d8fd1', '#4fc3ff'];

const colour = lang => lang.color || Fmt.languageColor(lang.name) || '#71717a';

function stat(value, name) {
    const b = W.vbox('cp-stat');
    b.add_child(W.label(Fmt.compact(value), 'cp-stat-value'));
    b.add_child(W.label(name, 'cp-stat-name'));
    return b;
}

function bigStat(value, name, caption) {
    const b = W.vbox('cp-bigstat', {x_expand: true});
    b.add_child(W.label(value, 'cp-bigstat-value', {x_align: Clutter.ActorAlign.CENTER}));
    b.add_child(W.label(name, 'cp-bigstat-name', {x_align: Clutter.ActorAlign.CENTER}));
    b.add_child(W.label(caption || ' ', 'cp-bigstat-caption', {x_align: Clutter.ActorAlign.CENTER}));
    return b;
}

function dial(clock) {
    return W.drawing(170, 170, (cr, w, h) => {
        const cx = w / 2, cy = h / 2, r = 58;
        cr.setSourceRGBA(...W.rgba(ink('#27272a')));
        cr.setLineWidth(1.5);
        cr.arc(cx, cy, r, 0, 2 * Math.PI);
        cr.stroke();
        const peak = clock?.peak || 1;
        for (let hr = 0; hr < 24; hr++) {
            const n = clock?.hours[hr] ?? 0;
            const a = hr / 24 * 2 * Math.PI - Math.PI / 2;
            const len = 6 + (n / peak) * 46;
            cr.setSourceRGBA(...W.rgba(ink(n ? '#60a5fa' : '#3f3f46'), n ? 0.35 + 0.65 * n / peak : 1));
            cr.setLineWidth(n ? 4 : 2);
            cr.setLineCap(1);
            cr.moveTo(cx + Math.cos(a) * 12, cy + Math.sin(a) * 12);
            cr.lineTo(cx + Math.cos(a) * (12 + len), cy + Math.sin(a) * (12 + len));
            cr.stroke();
        }
        cr.setSourceRGBA(...W.rgba(ink('#60a5fa')));
        cr.arc(cx, cy, 4, 0, 2 * Math.PI);
        cr.fill();
        cr.setSourceRGBA(...W.rgba(ink('#71717a')));
        cr.selectFontFace('Inter', 0, 0);
        cr.setFontSize(10);
        for (const [t, x, y] of [['00', cx - 6, 12], ['06', w - 14, cy + 4], ['12', cx - 6, h - 4], ['18', 2, cy + 4]]) {
            cr.moveTo(x, y);
            cr.showText(t);
        }
    });
}

function heatmap(calendar, width) {
    const weeks = calendar.weeks.slice(-53);
    const cell = Math.max(6, Math.floor((width - 2) / weeks.length) - 2);
    const gap = 2;
    return W.drawing(weeks.length * (cell + gap), 7 * (cell + gap), cr => {
        weeks.forEach((week, x) => {
            week.forEach((day, y) => {
                if (!day)
                    return;
                cr.setSourceRGBA(...W.rgba(ink(HEAT[day.level] ?? HEAT[0])));
                W.roundRect(cr, x * (cell + gap), y * (cell + gap), cell, cell, 2);
                cr.fill();
            });
        });
    });
}

function trend(calendar, width) {
    const days = calendar.recent;
    return W.drawing(width, 60, (cr, w, h) => {
        const max = Math.max(1, ...days.map(d => d.count));
        const step = w / Math.max(1, days.length - 1);
        const y = d => h - 4 - (d.count / max) * (h - 10);
        cr.moveTo(0, h);
        days.forEach((d, i) => cr.lineTo(i * step, y(d)));
        cr.lineTo(w, h);
        cr.closePath();
        cr.setSourceRGBA(...W.rgba(ink('#3b82f6'), 0.18));
        cr.fill();
        days.forEach((d, i) => (i ? cr.lineTo : cr.moveTo).call(cr, i * step, y(d)));
        cr.setSourceRGBA(...W.rgba(ink('#60a5fa')));
        cr.setLineWidth(2);
        cr.stroke();
    });
}

function languageBar(langs, width) {
    const b = W.vbox('cp-langs');
    b.add_child(W.drawing(width, 10, (cr, w) => {
        let x = 0;
        W.roundRect(cr, 0, 0, w, 10, 5);
        cr.clip();
        for (const l of langs) {
            const lw = w * l.share / 100;
            cr.setSourceRGBA(...W.rgba(colour(l)));
            cr.rectangle(x, 0, lw + 0.5, 10);
            cr.fill();
            x += lw;
        }
    }));
    const legend = W.box('cp-lang-legend');
    for (const l of langs) {
        const item = W.box('cp-lang');
        item.add_child(new St.Widget({style_class: 'cp-lang-dot',
            style: `background-color: ${colour(l)};`, y_align: Clutter.ActorAlign.CENTER}));
        item.add_child(W.label(`${l.name} ${Math.round(l.share)}%`, 'cp-lang-name'));
        legend.add_child(item);
    }
    b.add_child(legend);
    return b;
}

export class ProfileTab {
    constructor(ctx) {
        this.ctx = ctx;
    }

    build() {
        const engine = this.ctx.engine;
        if (!engine.configured) {
            return W.placeholder('Sign in to GitHub in settings', 'Your stats, contribution heatmap and when you ship.',
                'dialog-password-symbolic', 'Open settings', () => this.ctx.openPrefs());
        }
        const bundle = engine.profileBundle;
        const viewer = engine.viewer;
        const p = bundle?.profile;
        if (!p && !viewer) {
            return W.placeholder(engine.errorFor('profile') ? 'Profile unavailable' : 'Loading…',
                engine.errorFor('profile') ? 'The token may not allow GraphQL (read:user).' : '', 'avatar-default-symbolic');
        }
        const page = W.box('cp-page cp-profile', {x_expand: true, y_expand: true});
        // left: identity and stats
        const left = W.card('', '', 'cp-profile-left');
        const who = W.box('cp-who');
        who.add_child(W.avatar(initials(p?.name || viewer?.name || viewer?.login), true, 'cp-avatar-big'));
        const names = W.vbox('cp-who-text');
        names.add_child(W.label(p?.name || viewer?.name || viewer?.login, 'cp-who-name'));
        names.add_child(W.label(`@${p?.login || viewer?.login}`, 'cp-who-login cp-mono'));
        if (p?.bio)
            names.add_child(W.label(p.bio, 'cp-who-bio'));
        const where = [p?.location, p?.createdAt ? `joined ${Fmt.relative(p.createdAt)} ago` : ''].filter(Boolean).join(' · ');
        if (where)
            names.add_child(W.label(where, 'cp-who-where'));
        who.add_child(names);
        left.add_child(who);
        if (p) {
            const grid = new St.Widget({layout_manager: new Clutter.GridLayout({column_homogeneous: true}),
                style_class: 'cp-stat-grid'});
            const lm = grid.layout_manager;
            [[p.starsEarned, 'stars'], [p.commits, 'commits'], [p.pulls, 'PRs'], [p.issues, 'issues'],
                [p.reviews, 'reviews'], [p.repos, 'repos'], [p.followers, 'followers'], [p.orgs, 'orgs']]
                .forEach(([v, n], i) => lm.attach(stat(v, n), i % 4, Math.floor(i / 4), 1, 1));
            left.add_child(grid);
        } else {
            left.add_child(W.label('Stats need a token that can use GraphQL (read:user).', 'cp-note'));
        }
        const rhythm = Contract.rhythm(bundle?.clock);
        const ship = W.box('cp-ship-title');
        ship.add_child(W.label('When I ship', 'cp-subtitle'));
        ship.add_child(W.spacer());
        ship.add_child(W.label(rhythm.length ? `mostly ${rhythm[0].name}` : '', 'cp-dim-small'));
        left.add_child(ship);
        const dialRow = W.box('cp-dial-row');
        dialRow.add_child(dial(bundle?.clock));
        const cal = bundle?.calendar;
        dialRow.add_child(bigStat(cal ? Fmt.compact(cal.total) : '—', 'Contributions', cal ? `${Fmt.shortDate(cal.first)} — now` : ''));
        dialRow.add_child(bigStat(cal ? String(cal.current) : '—', 'Current streak', cal?.currentFrom ? `since ${Fmt.shortDate(cal.currentFrom)}` : ''));
        dialRow.add_child(bigStat(cal ? String(cal.streak) : '—', 'Longest streak',
            cal?.streakSpan?.[0] ? `${Fmt.shortDate(cal.streakSpan[0])} — ${Fmt.shortDate(cal.streakSpan[1])}` : ''));
        left.add_child(dialRow);
        left.add_child(W.label(bundle?.clock ? `commits by hour · ${bundle.clock.tz}` : 'no commit times yet', 'cp-dim-small cp-mono'));
        page.add_child(left);

        // right: heatmap, trend, languages
        const right = W.vbox('cp-profile-right', {x_expand: true});
        const heat = W.card('Contributions', cal ? `${cal.activeDays} active days` : '', 'cp-heat-card');
        if (cal) {
            heat.add_child(heatmap(cal, 600));
            if (p?.privateContributions)
                heat.add_child(W.label(`plus ${p.privateContributions} in private repositories`, 'cp-dim-small'));
        } else {
            heat.add_child(W.label('The contribution calendar needs a classic token with read:user; fine-grained tokens are often refused.', 'cp-note'));
        }
        right.add_child(heat);
        if (cal) {
            const avg = cal.recent.reduce((n, d) => n + d.count, 0) / Math.max(1, cal.recent.length);
            const t = W.card('Last 30 days', `peak ${Math.max(...cal.recent.map(d => d.count))} · avg ${avg.toFixed(1)}/day`);
            t.add_child(trend(cal, 600));
            right.add_child(t);
        }
        const langs = bundle?.languages ?? [];
        const l = W.card('Languages', 'by bytes, own repositories');
        if (langs.length)
            l.add_child(languageBar(langs, 600));
        else
            l.add_child(W.label('No language data yet.', 'cp-note'));
        right.add_child(l);
        page.add_child(right);
        return page;
    }
}

export class StatusTab {
    constructor(ctx) {
        this.ctx = ctx;
    }

    build() {
        const engine = this.ctx.engine;
        const summary = engine.statusSummary;
        const page = W.vbox('cp-page', {x_expand: true, y_expand: true});
        if (!summary) {
            page.add_child(W.placeholder(engine.errorFor('status') ? 'Cannot reach githubstatus.com' : 'Loading GitHub status…',
                '', 'network-wireless-symbolic'));
            return page;
        }
        const ind = summary.status ?? {};
        const tone = W.TONE[Fmt.indicatorTone(ind.indicator)] ?? 'grey';
        const banner = W.box(`cp-banner cp-banner-${tone}`);
        banner.add_child(new St.Widget({style_class: `cp-dot cp-dot-${tone}`, y_align: Clutter.ActorAlign.CENTER}));
        const bt = W.vbox();
        bt.add_child(W.label(ind.description || 'Unknown', 'cp-banner-title'));
        const active = Contract.activeIncidents(engine.incidents);
        bt.add_child(W.label(active.length ? active.map(i => i.name).join(' · ') : `Monitoring ${engine.statusComponents.length} services`, 'cp-banner-detail'));
        banner.add_child(bt);
        page.add_child(banner);

        const list = W.vbox('cp-card cp-status-list');
        list.add_child(W.sectionTitle('Components', '90 days · incident-free days'));
        const now = Date.now();
        for (const c of engine.statusComponents) {
            const strip = Contract.incidentStrip(engine.incidents, c.id, 90, now);
            const sum = Contract.stripSummary(strip);
            const r = W.vbox('cp-status-row');
            const top = W.box();
            top.add_child(new St.Widget({style_class: `cp-dot cp-dot-${W.TONE[c.tone]}`, y_align: Clutter.ActorAlign.CENTER}));
            top.add_child(W.label(c.name, 'cp-status-name'));
            top.add_child(W.spacer());
            top.add_child(W.label(`${sum.cleanDays}/${sum.days}`, 'cp-dim-small cp-mono'));
            top.add_child(W.label(Fmt.humanise(c.status), `cp-status-state cp-text-${W.TONE[c.tone]}`));
            r.add_child(top);
            r.add_child(W.drawing(1240, 14, (cr, w) => {
                const cw = w / strip.length;
                strip.forEach((d, i) => {
                    const col = {positive: '#22c55e', neutral: '#f59e0b', negative: '#ef4444', accent: '#60a5fa'}[d.tone] ?? ink('#3f3f46');
                    cr.setSourceRGBA(...W.rgba(col, d.impact ? 1 : 0.55));
                    W.roundRect(cr, i * cw + 0.75, 0, cw - 1.5, 14, 2);
                    cr.fill();
                });
            }));
            list.add_child(r);
        }
        list.add_child(W.label('Strips come from GitHub’s public incident feed, not from published uptime figures.', 'cp-dim-small'));
        page.add_child(W.scroll(list));
        return page;
    }
}
