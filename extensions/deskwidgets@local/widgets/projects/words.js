// SPDX-License-Identifier: GPL-3.0-or-later
// What the card says about your projects. Free of GNOME.
const DAY = 86400;
const many = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;

/** When something was, `at` and `now` in seconds. */
export function ago(at, now) {
    const days = Math.floor((now - at) / DAY);
    if (!at)
        return '';
    if (days < 1)
        return 'today';
    if (days < 2)
        return 'yesterday';
    if (days < 14)
        return `${days} days ago`;
    if (days < 60)
        return `${Math.floor(days / 7)} weeks ago`;
    return days < 730 ? `${Math.floor(days / 30)} months ago` : `${Math.floor(days / 365)} years ago`;
}

function only({error, all, files, commits}) {
    if (error)
        return "can't be read";
    if (all)
        return 'all of it';
    return [files && many(files, 'file'), commits && many(commits, 'commit')].filter(Boolean).join(', ');
}

/** From watchProjects() of the Code add-on: {says: why there is nothing to show} or {safe, count, title, right, lines}, at most `room` lines:
 *  first what is only here, then what you worked on last. */
export function words(news, room, now = Date.now() / 1000) {
    if (!news)
        return {says: 'Switch on Code in the Goo Shell settings'};
    if (!news.loaded)
        return {says: 'Looking at your projects'};
    if (!news.total)
        return {says: 'No projects found. Add their folder in the settings of Code.'};
    const {waiting, recent, total, kept} = news, safe = !waiting.length, count = new Set(waiting.map(({project}) => project)).size;
    const lines = [...waiting.map(line => ({...line, waits: true, says: only(line)})),
        ...recent.map(({lastCommit, ...line}) => ({...line, says: line.kept ? 'stays here' : safe ? ago(lastCommit, now) : 'backed up'}))].slice(0, room);
    return {safe, count, lines, title: safe ? 'All backed up' : 'Only on this laptop',
        right: safe ? kept ? `${kept} stay${kept === 1 ? 's' : ''} here` : many(total, 'project') : `${count} of ${total}`};
}
