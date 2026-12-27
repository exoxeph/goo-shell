export const valid = s => typeof s === 'string' && /^[\p{L}\p{N}_][-\p{L}\p{N}_.]{0,99}$/u.test(s);
export const aliases = text => (text.match(/^aliases:\s*\[([^\]\n]*)\]/m)?.[1] ?? '')
    .split(',').map(s => s.trim().replace(/^['"]|['"]$/g, '')).filter(valid);
export function matches(list, query) {
    const q = query.toLowerCase();
    return list.filter(b => [b.name, ...b.aliases].some(s => s.toLowerCase().startsWith(q)));
}

export const marker = /^  <!-- (?:card|run): ([a-f0-9-]{36}) -->$/;
export const identity = card => card.details.find(s => marker.test(s))?.match(marker)[1];
const comment = /^  > \[([^\]\n]+) · (\d{4}-\d\d-\d\d \d\d:\d\d)\] (.*)$/;
const work = /(?:^|\s)@working\(([^()]+?) (\d{4}-\d\d-\d\dT\d\d:\d\d)\)/;
const since = /^  <!-- since: (\d{4}-\d\d-\d\dT\d\d:\d\d) -->$/;
const assignment = /(?:^|\s)(?:@@(claude|codex)\b|@assigned\(([^()]+)\))/i;
const done = /\s*<!-- done: \d{4}-\d\d-\d\d -->$/;
// Due dates follow Obsidian Kanban: @{2026-12-24}, with an optional @@{14:30}.
const dateToken = /(^|\s)@\{(\d{4}-\d\d-\d\d)\}/;
const timeToken = /(^|\s)@@\{((?:[01]\d|2[0-3]):[0-5]\d)\}/;
export const dueTokens = /(?:^|\s)(?:@\{\d{4}-\d\d-\d\d\}|@@\{(?:[01]\d|2[0-3]):[0-5]\d\})/g;
export const dayOf = (d = new Date()) => timestamp(d).slice(0, 10);
export function shiftDay(date, days) {
    const [y, m, d] = date.split('-').map(Number);
    return dayOf(new Date(y, m - 1, d + days, 12));
}
export const validDay = date => /^\d{4}-\d\d-\d\d$/.test(date) && shiftDay(date, 0) === date;
export const validTime = time => /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
export function dueOf(text) {
    const date = text.match(dateToken)?.[2];
    return date && validDay(date) ? {date, time: text.match(timeToken)?.[2] ?? null} : null;
}
// Rewrites only the two tokens; assignee, working marker and done stamp stay where they are.
export function setDue(text, date, time = null) {
    const rest = text.replace(dueTokens, '').trim();
    if (!date) return rest;
    const tokens = '@{' + date + '}' + (time ? ' @@{' + time + '}' : '');
    const at = rest.search(/\s*<!-- done: /);
    return (at < 0 ? rest + ' ' + tokens : rest.slice(0, at) + ' ' + tokens + rest.slice(at)).trim();
}
/** When it falls due: the given time, or the end of that day. */
export function dueAt({date, time}) {
    const [y, m, d] = date.split('-').map(Number);
    const [hour, minute] = time ? time.split(':').map(Number) : [24, 0];
    return new Date(y, m - 1, d, hour, minute);
}
export function dueState(due, now = new Date()) {
    if (dueAt(due) <= now) return 'overdue';
    return due.date === dayOf(now) ? 'today' : 'upcoming';
}
export function dueLabel(due, now = new Date()) {
    const today = dayOf(now);
    const [y, m, d] = due.date.split('-').map(Number);
    const day = due.date === today ? 'Today' : due.date === shiftDay(today, 1) ? 'Tomorrow'
        : due.date === shiftDay(today, -1) ? 'Yesterday'
        : new Date(y, m - 1, d).toLocaleDateString('en-GB', {day: 'numeric', month: 'short',
            ...(y !== now.getFullYear() && {year: 'numeric'})});
    return day + (due.time ? ' ' + due.time : '');
}
export const metadata = line => marker.test(line) || since.test(line) || comment.test(line);
export const detailsText = lines => lines.filter(s => !metadata(s)).map(s => s.slice(2)).join('\n');

// A card owns exactly two leading spaces, even on empty and already indented lines.
// Keep metadata at its boundary in the unchanged prefix or suffix. Within a
// replacement, retain the original line slots as far as the new length allows.
export function detailLines(original, text) {
    const next = text ? text.split(/\r\n?|\n/).map(s => '  ' + s) : [];
    const reserved = next.findIndex(metadata);
    if (reserved >= 0) throw Error('Line ' + (reserved + 1) + ' is reserved for board metadata. Escape it with a backslash.');
    if (detailsText(original) === text) return original.slice();
    const old = original.filter(s => !metadata(s));
    let head = 0, tail = 0;
    const limit = Math.min(old.length, next.length);
    while (head < limit && old[head] === next[head]) head++;
    while (tail < limit - head && old.at(-tail - 1) === next.at(-tail - 1)) tail++;
    const result = [];
    let before = 0, from = 0;
    for (const line of original) {
        if (!metadata(line)) {
            before++;
            continue;
        }
        const at = before === old.length ? next.length : before <= head ? before :
            before >= old.length - tail ? next.length - (old.length - before) : Math.min(before, next.length - tail);
        while (from < at) result.push(next[from++]);
        result.push(line);
    }
    return result.concat(next.slice(from));
}

export const visibleText = card => card.text.replace(work, '').replace(done, '').trim();
// Only the visible title is editable. Preserve the exact hidden stamp and
// working token, including an unchanged suffix after the working token.
export function editedTitle(card, title) {
    const visible = visibleText(card);
    if (title === visible) return card.text;
    const token = card.text.match(work);
    const stamp = card.text.replace(work, '').match(done);
    let value = title.trim();
    // Older cards can have the working token appended after the completion stamp.
    if (stamp && token && stamp.index < token.index)
        return value + card.text.slice(stamp.index);
    if (token) {
        const suffix = card.text.slice(token.index + token[0].length).replace(done, '').trimEnd();
        const prefix = card.text.slice(0, token.index).trimStart();
        if (!token.index) value = token[0] + ' ' + value;
        else if (suffix && value.endsWith(suffix))
            value = value.slice(0, -suffix.length) + token[0] + suffix;
        else if (value.startsWith(prefix + ' '))
            value = prefix + token[0] + value.slice(prefix.length);
        else value += token[0];
    }
    return value + (stamp?.[0] ?? '');
}
export const cleanTitle = card => visibleText(card).replace(assignment, '').trim();
export const timestamp = (d = new Date()) =>
    new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
export function identify(card, uuid) {
    if (!identity(card)) card.details.push('  <!-- card: ' + uuid() + ' -->');
    return card;
}
export function assignee(card) {
    const m = card.text.match(assignment);
    return m?.[2] ?? (m ? m[1].toLowerCase() === 'claude' ? 'Claude Code' : 'Codex' : null);
}
export function assign(card, name) {
    const suffix = !name ? '' : name === 'Claude Code' ? ' @@claude' : name === 'Codex' ? ' @@codex' : ' @assigned(' + name + ')';
    card.text = card.text.replace(assignment, '').replace(done, '').trim() + suffix + (card.text.match(done)?.[0] || '');
}
export function working(card, now = Date.now()) {
    const m = card.text.match(work);
    if (!m) return null;
    const start = card.details.find(s => since.test(s))?.match(since)[1] || m[2];
    const minutes = time => Math.max(0, Math.floor((now - Date.parse(time)) / 60000));
    const age = minutes(m[2]);
    return {agent: m[1], since: start, updated: m[2], stale: age >= 30, age, elapsed: minutes(start)};
}
export function setWorking(card, agent, time = timestamp(), start = time) {
    card.text = card.text.replace(work, '').trim();
    card.details = card.details.filter(s => !since.test(s));
    if (!agent) return;
    card.text += ' @working(' + agent + ' ' + time + ')';
    if (start !== time) card.details.push('  <!-- since: ' + start + ' -->');
}
export function comments(card) {
    return card.details.flatMap(line => {
        const m = line.match(comment);
        return m ? [{author: m[1], time: m[2], text: m[3]}] : [];
    });
}
export function addComment(card, author, text, time = timestamp()) {
    for (const line of text.trim().split(/\r?\n/))
        card.details.push('  > [' + author + ' · ' + time.replace('T', ' ') + '] ' + line);
}
export function describe(card, column, now = Date.now()) {
    const raw = cleanTitle(card);
    const tags = [...raw.matchAll(/(?:^|\s)#([\p{L}\p{N}_-]+)/gu)].map(m => m[1]);
    const {date: due = null, time = null} = dueOf(raw) ?? {};
    const title = raw.replace(dueTokens, '').replace(/(?:^|\s)#[\p{L}\p{N}_-]+/gu, '').trim();
    return {id: identity(card), column, title: title || raw, status: card.status,
        details: detailsText(card.details),
        tags, due, time, assignee: assignee(card), working: working(card, now), comments: comments(card)};
}
