// SPDX-License-Identifier: GPL-3.0-or-later
// Which of your builds broke or got well between two looks at the list. The first look is only remembered.
export class Builds {
    _last = null;

    /** `runs`: codepulse's items. Returns [{event: 'failed' | 'fixed', text, open}]. */
    read(runs) {
        if (!runs.length)
            return [];
        const newest = new Map();
        for (const run of runs) {
            if (!run.runId || !run.yours || run.running || !['positive', 'negative'].includes(run.tone))
                continue;
            const key = [run.repo, run.title, run.detail].join('\n'), other = newest.get(key);
            if (!other || run.updatedAt > other.updatedAt || (run.updatedAt === other.updatedAt && run.runId > other.runId))
                newest.set(key, run);
        }
        const first = !this._last, known = this._last ??= new Map(), found = [];
        for (const [key, run] of newest) {
            const was = known.get(key);
            known.set(key, run.tone);
            if (first || was === run.tone || (run.tone === 'positive' && was !== 'negative'))
                continue;
            const event = run.tone === 'negative' ? 'failed' : 'fixed', repo = run.repo.split('/').at(-1);
            found.push({event, text: `${event === 'failed' ? 'Build failed' : 'Fixed'} in ${repo}: ${run.title}`, open: {url: run.url}});
        }
        return found;
    }
}
