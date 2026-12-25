// SPDX-License-Identifier: GPL-3.0-or-later
// Every GitHub button against the real GitHub, in a throwaway repo made for it: pull requests titled "Try merge",
// "Try squash", "Try rebase", "Try conflict", "Try moved" and "Try comment", from branches try/<name>, with a "bug" label.
// Any write to another repo is refused here, before it is sent.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export async function live({wait, note, shot}, {token, login, repo, run}) {
    const api = 'https://api.github.com', root = '/repos/' + repo;
    const writes = [], refused = [];
    let failed = 0;
    const check = (ok, name) => {
        failed += ok ? 0 : 1;
        note(`${ok ? 'OK' : 'FAIL'} ${name}`);
    };
    const transport = ({method, url}) => {
        if (method !== 'GET') {
            if (!url.startsWith(`${api}${root}/`)) {
                refused.push(method + ' ' + url);
                return {status: 403};
            }
            writes.push(method + ' ' + url.slice(api.length + root.length));
        }
        return 'network';
    };
    const hook = globalThis.__codepulseTest;
    const view = hook.github(transport, {token, login});
    const GitHub = await import(Main.extensionManager.lookup('codepulse@local').dir.get_uri() + '/lib/github.js');
    const ask = (path, options = {}) => new Promise(done =>
        GitHub.detail(view.engine.accountFor('github'), root + path, options, done));
    const until = async (test, ms = 15000) => {
        for (let t = 0; t < ms; t += 200) {
            if (test())
                return true;
            await wait(200);
        }
        return false;
    };
    const find = (label, actor = view.actor) => {
        if (actor.label === label)
            return actor;
        for (const child of actor.get_children()) {
            const hit = find(label, child);
            if (hit)
                return hit;
        }
        return null;
    };
    const click = (label, actor) => {
        const button = find(label, actor);
        if (!button)
            throw new Error(`no button "${label}" (${view.page?.status.text})`);
        button.emit('clicked', 1);
    };
    const status = () => view.page?.status.text ?? '';
    const settled = () => until(() => !['Loading…', 'Sending…'].includes(status()));
    const open = async item => {
        if (!hook.state().open)
            hook.open();
        view.openPage({account: 'github', repo, ...item});
        await settled();
    };
    const pulls = (await ask('/pulls?state=open&per_page=50')).data;
    const pull = name => {
        const pr = pulls.find(p => p.title === 'Try ' + name);
        return {number: '#' + pr.number, url: pr.html_url, title: pr.title};
    };
    try {
        await open(pull('comment'));
        check(!status(), `a pull request opens (${status()})`);
        check(!find('Approve') && !find('Request changes'), 'no review of your own pull request');
        const text = 'Hello from the **reply box**\n\n- one\n- two';
        view.page.sheet.draw(0);
        view.page.sheet.field.text = text;
        await wait(300);
        await shot('live-1-pull');
        click('Comment');
        await settled();
        check(status() === 'Sent', `Comment (${status()})`);
        const comments = (await ask(`/issues/${pull('comment').number.slice(1)}/comments`)).data;
        check(comments.at(-1)?.body === text, 'the comment is on GitHub, word for word');
        check(!view.page.sheet.doc.text, 'the reply box is empty again');

        for (const how of ['merge', 'squash', 'rebase'].filter(h => pulls.some(p => p.title === 'Try ' + h))) {
            const item = pull(how), number = item.number.slice(1);
            await until(() => false, 1500); // GitHub works out again whether the next one can be merged
            for (let i = 0; i < 6; i++) {
                await open(item);
                if (await until(() => find(how[0].toUpperCase() + how.slice(1)), 9000))
                    break;
            }
            click(how[0].toUpperCase() + how.slice(1));
            await wait(300);
            if (how === 'merge')
                click('□ Delete branch after');
            await shot('live-2-' + how);
            click('Confirm merge');
            await settled();
            check(status() === (how === 'merge' ? 'Merged · branch deleted' : 'Merged'), `${how} (${status()})`);
            const pr = (await ask('/pulls/' + number)).data;
            const commit = (await ask('/commits/' + pr.merge_commit_sha)).data;
            check(pr.merged && commit.parents.length === (how === 'merge' ? 2 : 1), `${how}: merged on GitHub that way`);
            const branch = await ask('/git/ref/heads/try/' + how);
            check(branch.ok === (how !== 'merge'), `${how}: branch ${how === 'merge' ? 'deleted' : 'kept'}`);
            check(!find('Merge') && !find('Squash') && !find('Rebase'), `${how}: cannot be merged twice`);
        }

        await open(pull('conflict'));
        await until(() => find('Merge') || !view.page.checking, 12000);
        check(!find('Merge'), 'a conflict cannot be merged');
        await shot('live-3-conflict');

        const moved = pull('moved');
        for (let i = 0; i < 6 && !find('Squash'); i++) {
            await open(moved);
            await wait(1500);
        }
        click('Squash');
        const pushed = await ask(`/contents/later-${Date.now()}.txt`, {method: 'PUT',
            body: {message: 'Pushed while you were reading', content: 'bGF0ZXIK', branch: 'try/moved'}});
        check(pushed.ok, 'a commit arrives while the box is open');
        await wait(1500);
        click('Confirm merge');
        await settled();
        check(await until(() => /New commits|blocked/.test(status())) && !(await ask('/pulls/' + moved.number.slice(1))).data.merged,
            `nothing merged, the new commit is shown (${status()})`);
        await shot('live-4-moved');

        view.back();
        view.show('issues');
        click('New issue');
        await wait(400);
        const fields = actor => actor.has_style_class_name?.('cp-entry') && actor.clutter_text ? [actor]
            : actor.get_children().flatMap(fields);
        const [name, title, body, labels] = fields(view.page.actor);
        name.text = repo;
        title.text = 'Made from the New issue page';
        body.text = 'Line one\n\nLine "two" & <three>';
        labels.text = 'bug';
        click('Create issue');
        await settled();
        await shot('live-5-issue');
        check(status().startsWith('Created issue #'), `Create issue (${status()})`);
        const number = status().match(/#(\d+)/)?.[1];
        const issue = (await ask('/issues/' + number)).data;
        check(issue.title === title.text && issue.body === body.text && issue.labels[0]?.name === 'bug', 'issue is on GitHub as typed');

        const target = {kind: 'issue', number: '#' + number, url: issue.html_url, title: issue.title};
        await open(target);
        const dash = globalThis.__deskwidgetsTest.dashboard;
        click('Add to board');
        await until(() => dash.board()?.drawer?.card);
        const board = dash.board();
        check(board.drawer.card.details.includes('  ' + issue.html_url), 'Add to board');
        await ask('/issues/' + number, {method: 'PATCH', body: {state: 'closed'}});
        const first = board.drawer.card;
        board.closeDetails();
        await wait(500);
        board.details(board.find(first.id).items.find(c => c.id === first.id));
        check(await until(() => find('Move to Done', board.drawer.actor)), 'the card sees that it was closed');
        await shot('live-6-card');
        board.closeDetails();
        const id = board.create('Inbox', 'Made from a board card');
        const card = board.find(id).items.find(c => c.id === id);
        card.details.push('  From the board');
        board.save();
        board.details(card);
        await wait(500);
        click('Make an issue', board.drawer.actor);
        fields(board.drawer.actor)[0].text = repo;
        click('Check repository', board.drawer.actor);
        await until(() => find('Confirm issue', board.drawer.actor)?.visible);
        await shot('live-7-make');
        click('Confirm issue', board.drawer.actor);
        check(await until(() => board.drawer.card?.details.some(d => d.includes('/issues/'))), 'Make an issue: the link is saved on the card');
        const link = board.drawer.card.details.find(d => d.includes('/issues/'));
        const made = (await ask('/issues/' + link.match(/issues\/(\d+)/)[1])).data;
        check(made?.body === 'From the board', 'Make an issue: it is on GitHub');
        dash.close();
        await wait(800);

        if (run) { // a public project's failed build, only read
            await open({repo: run.repo, runId: run.id, title: 'A failed build', url: `https://github.com/${run.repo}/actions/runs/${run.id}`});
            check(!status() && find('Show log'), `a failed build opens (${status()})`);
            view.page.privacy = () => false;
            click('Show log');
            check(await until(() => view.page.log?.length > 100), 'its log downloads');
            await shot('live-8-log');
        }
        const own = (await ask('/actions/runs?status=failure&per_page=1')).data?.workflow_runs?.[0];
        if (own) {
            await open({runId: own.id, title: 'Own failed build', url: own.html_url});
            click('Re-run failed jobs');
            await settled();
            check(status() === 'Re-run requested', `Re-run failed jobs (${status()})`);
        } else {
            note('SKIP Re-run failed jobs: this repo has no failed build');
        }
        check(!refused.length, `nothing tried to write elsewhere ${refused.join(', ')}`);
    } catch (e) {
        failed++;
        note(`FAIL ${e.message}\n${e.stack}`);
        await shot('live-error');
    }
    note('writes: ' + writes.join(' | '));
    note(failed ? `FAILED ${failed}` : 'PASS github');
}
