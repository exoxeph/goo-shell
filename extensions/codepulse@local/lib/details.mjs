// SPDX-License-Identifier: MIT
export function timeline(...groups) {
    const date = x => x.submitted_at || x.created_at || '';
    return groups.flat().sort((a, b) => date(a).localeCompare(date(b)));
}

export function failed(x) {
    return ['failure', 'timed_out', 'action_required', 'startup_failure', 'cancelled', 'error']
        .includes(x.conclusion || x.state);
}

export function failedFirst(items) {
    const rank = x => !failed(x) ? 2 : x.conclusion === 'cancelled' ? 1 : 0;
    return [...items].sort((a, b) => rank(a) - rank(b));
}

export function blockers(pr, checks, reviews) {
    const reasons = [];
    if (pr.state !== 'open') reasons.push('Closed');
    if (pr.draft) reasons.push('Draft');
    if (pr.mergeable === false || pr.mergeable_state === 'dirty') reasons.push('Conflicts');
    if (checks.some(failed)) reasons.push('Failed checks');
    const votes = new Map();
    for (const r of timeline(reviews))
        if (['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(r.state))
            votes.set(r.user?.login, r.state);
    if ([...votes.values()].includes('CHANGES_REQUESTED')) reasons.push('Changes requested');
    if (pr.mergeable_state === 'blocked')
        reasons.push(![...votes.values()].includes('APPROVED') ? 'Missing review or required check' : 'Branch rules');
    return reasons;
}

// `ink` turns the colours for the light theme: only these, never a colour written in the patch
export function hunks(patch, ink = colour => colour) {
    if (!patch) return [];
    return patch.split(/\n(?=@@ )/).map(hunk => hunk.split('\n').map(line => {
        const safe = line.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;').replaceAll("'", '&apos;');
        const color = {'+': '#4ade80', '-': '#f87171', '@': '#60a5fa'}[line[0]];
        return color ? `<span foreground="${ink(color)}">${safe}</span>` : safe;
    }).join('\n'));
}

export function excerpt(text) {
    const lines = text.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-?]*[ -/]*[@-~]/g, '')
        .replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z +/gm, '').trimEnd().split(/\r?\n/);
    const error = lines.findIndex(line => line.includes('##[error]'));
    const start = Math.max(0, Math.min(lines.length - 50, error < 0 ? lines.length : error - 3));
    return lines.slice(start, start + 50).join('\n');
}

export function reviewState(state) {
    return state === 'CHANGES_REQUESTED' ? 'requested changes' : state?.toLowerCase().replaceAll('_', ' ');
}

export function reviewers(pr, reviews) {
    const states = new Map();
    for (const review of timeline(reviews)) {
        const name = review.user?.login;
        if (name && (review.state !== 'COMMENTED' || !states.has(name)))
            states.set(name, reviewState(review.state));
    }
    for (const u of pr.requested_reviewers || []) states.set(u.login, 'requested');
    for (const t of pr.requested_teams || []) states.set(t.slug, 'requested');
    states.delete(pr.user.login);
    return [...states].map(([name, state]) => name + ' — ' + state).join(', ');
}

export function screenPrivacy(shares, recordings, screencast) {
    if (shares?.size || recordings?.size || screencast === true) return true;
    if (shares instanceof Set && recordings instanceof Set && screencast === false) return false;
    return null;
}
