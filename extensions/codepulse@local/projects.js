// SPDX-License-Identifier: MIT
// What is only on this laptop, project by project: files not committed, commits that are on no remote (also on branches that were
// never uploaded and in linked copies), and projects that have no remote at all. For the "Only on this laptop" widget.
import {githubOf} from './git.js';

const US = '\x1f';

/** What `Git.overview()` (`o`) leaves out: {web, copies: [{path, branch, files, commits}], commits, branches: [{name, commits}]}. */
export async function onlyHere(git, o) {
    const run = (...args) => git.run(o.path, args);
    const web = githubOf(await git.try(o.path, ['remote', 'get-url', 'origin']))?.web ?? '';
    const copies = [];
    for (const block of (await run('worktree', 'list', '--porcelain')).trim().split('\n\n').slice(1)) {
        const value = name => block.split('\n').find(line => line.startsWith(`${name} `))?.slice(name.length + 1);
        if (/^prunable/m.test(block))
            continue;
        const path = value('worktree'), branch = value('branch')?.slice(11) ?? '', status = await git.run(path, ['status', '--porcelain']);
        copies.push({path, branch, files: status.split('\n').filter(Boolean).length,
            commits: branch || !o.hasRemote ? 0 : Number((await git.run(path, ['rev-list', '--count', 'HEAD', '--not', '--remotes', '--branches'])).trim())});
    }
    const found = {web, copies, commits: 0, branches: []};
    if (!o.hasRemote || o.initial)
        return found;
    const count = async (...refs) => Number((await run('rev-list', '--count', ...refs, '--')).trim());
    if (o.detached)
        found.commits = await count('HEAD', '--not', '--remotes', '--branches');
    if (!await count('--branches', '--not', '--remotes'))
        return found;
    const refs = (await run('for-each-ref', '--sort=-committerdate', `--format=%(refname)${US}%(upstream:track)`, 'refs/heads'))
        .split('\n').filter(Boolean).map(line => line.split(US)).map(([ref, track]) => ({ref, name: ref.slice(11), gone: track === '[gone]'}));
    refs.sort((a, b) => (b.name === o.branch) - (a.name === o.branch));
    const counted = [];
    for (const {ref, name, gone} of refs) {
        // uploaded once and deleted there: most often merged as one new commit
        if (gone && name !== o.branch)
            continue;
        // what two branches share counts once
        const commits = await count(ref, '--not', '--remotes', ...counted);
        counted.push(ref);
        if (name === o.branch)
            found.commits += commits;
        else if (commits)
            found.branches.push({name, commits});
    }
    return found;
}

// one project as lines: itself, its linked copies, its other branches. Each has the key it is marked by and the path of its project.
function lines(info) {
    const project = info.path;
    return linesOf(info).map(line => ({...line, project}));
}

function linesOf({path, name, error, notCommitted, hasRemote, initial, here}) {
    if (error ?? here.error)
        return [{key: path, path, name, error: true}];
    const {web, copies, commits, branches} = here, copyOf = new Map(copies.map(copy => [copy.branch, copy]));
    const on = branch => branches.find(each => each.name === branch)?.commits ?? 0;
    return [{key: path, path, name, web, files: notCommitted, commits, all: !hasRemote && !initial},
        ...copies.map(copy => ({key: copy.path, path: copy.path, name: copy.path.split('/').pop(), web, files: copy.files, commits: copy.commits + on(copy.branch)})),
        ...branches.filter(each => !copyOf.has(each.name)).map(each => ({key: `${path}:${each.name}`, path, name, web, branch: each.name, files: 0, commits: each.commits}))];
}

/**
 * From `local` (local.js) and the keys of what is meant to stay here: {loaded, total: projects, kept: how many lines stay here,
 * waiting: lines with work that is only here, most first, recent: the other projects, the one worked on last first}.
 */
export function summary(local, kept) {
    const infos = local.repos.map(({path}) => local.info.get(path)), loaded = local.scannedAt > 0 && infos.every(info => info?.error || info?.here);
    if (!loaded)
        return {loaded, total: 0, kept: 0, waiting: [], recent: []};
    const all = infos.flatMap(lines).filter(({error, all, files, commits}) => error || all || files || commits);
    const waiting = all.filter(({key}) => !kept.includes(key)), busy = new Set(waiting.map(({project}) => project));
    const much = ({files = 0, commits = 0}) => files + commits;
    return {
        loaded, total: infos.length, kept: all.length - waiting.length,
        waiting: waiting.sort((a, b) => much(b) - much(a) || a.name.localeCompare(b.name)),
        recent: infos.filter(({error, here, path}) => !error && !here.error && !busy.has(path)).sort((a, b) => (a.age ?? Infinity) - (b.age ?? Infinity))
            .map(({path, name, lastCommit, here}) => ({key: path, path, name, lastCommit, web: here.web, kept: kept.includes(path)})),
    };
}
