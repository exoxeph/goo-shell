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
export const metadata = line => marker.test(line) || since.test(line) || comment.test(line);
export const visibleText = card => card.text.replace(work, '').replace(done, '').trim();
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
    const due = raw.match(/@\{(\d{4}-\d\d-\d\d)\}/)?.[1] || null;
    const title = raw.replace(/(?:^|\s)#[\p{L}\p{N}_-]+|@\{\d{4}-\d\d-\d\d\}/gu, '').trim();
    return {id: identity(card), column, title: title || raw, status: card.status,
        details: card.details.filter(s => !metadata(s)).map(s => s.slice(2)).join('\n'),
        tags, due, assignee: assignee(card), working: working(card, now), comments: comments(card)};
}
