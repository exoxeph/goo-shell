import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export async function github({wait, note, shot}) {
    const real = GLib.build_filenamev([GLib.get_home_dir(), 'github.json']);
    if (GLib.file_test(real, GLib.FileTest.EXISTS)) {
        const {live} = await import('./github-live.js');
        return live({wait, note, shot}, JSON.parse(new TextDecoder().decode(GLib.file_get_contents(real)[1])));
    }
    const calls = [], unexpected = [];
    const name = 'sandbox/widget';
    const base = 'https://api.github.com/repos/' + name;
    const signed = 'https://storage.invalid/job?signature=fixture';
    const repo = {private: false, full_name: name, permissions: {push: true}, default_branch: 'main',
        allow_merge_commit: true, allow_squash_merge: true, allow_rebase_merge: false};
    const item = {repo: name, number: '#7', account: 'github', url: 'https://github.com/sandbox/widget/pull/7'};
    const sha = 'a'.repeat(40);
    const pr = {number: 7, title: 'Keep the preview in sync', body:
        '## Preview updates\n- Render after edits\n- Keep focus\n\n```js\nrefresh(true);\n```\n[Example](https://example.invalid)',
        state: 'open', mergeable: true, mergeable_state: 'clean', html_url: item.url,
        head: {repo, label: 'sandbox:preview', ref: 'preview', sha}, base: {ref: 'main'},
        commits: 2, changed_files: 2, additions: 1, deletions: 1, requested_reviewers: [{login: 'test-bot'}],
        user: {login: 'build-bot'}};
    const file = {filename: 'preview.js', additions: 1, deletions: 1,
        patch: '@@ -1 +1 @@\n-refresh(false);\n+refresh(true);'};
    const comment = {body: 'Can we cover the empty state?', user: pr.user, created_at: '2026-01-01T00:00:00Z'};
    const failed = {conclusion: 'failure', status: 'completed'};
    const issue = {number: 12, title: 'Handle empty preview', user: pr.user, state: 'closed',
        body: 'Show a placeholder for an empty document.', labels: [{name: 'bug'}],
        html_url: 'https://github.com/sandbox/widget/issues/12'};
    const created = {...issue, number: 13, html_url: 'https://github.com/sandbox/widget/issues/13', state: 'open'};
    let rejectHead = false;
    function transport(req) {
        calls.push(req);
        const path = req.url.slice(base.length).split('?')[0];
        if (req.method !== 'GET') {
            if (req.method === 'PUT' && path === '/pulls/7/merge') return {data: {merged: true}};
            if (req.method === 'POST' && path === '/issues/7/comments') return {status: 403};
            if (req.method === 'POST' && path === '/issues') return {status: 201, data: created};
            unexpected.push(req);
            throw new Error('Unexpected write ' + req.url);
        }
        if (rejectHead && path === '/pulls/7') return {status: 503, data: pr};
        if (req.url === signed) return {data: Array.from({length: 120}, (_, i) =>
            i === 10 ? '##[error] expected preview' : 'test case ' + i).join('\n')};
        if (path === '/actions/jobs/9/logs') return {status: 302, location: signed};
        const data = {
            '/issues/12': issue, '/issues/12/comments': [comment], '/issues/13': created,
            '': repo, '/pulls/7': {...pr, head: {...pr.head}},
            '/pulls/7/files': pr.changed_files > 100
                ? req.url.endsWith('page=1') ? Array.from({length: 100}, (_, i) => ({...file, filename: i + '.js'})) : [file]
                : [file, {filename: 'icon.png', additions: 0, deletions: 0}],
            '/pulls/7/reviews': [{...comment, state: 'COMMENTED', submitted_at: '2026-01-02T00:00:00Z'}],
            '/pulls/7/comments': [{...comment, path: file.filename}], '/issues/7/comments': [comment],
            ['/commits/' + pr.head.sha + '/check-runs']: {check_runs: [{name: 'Unit tests', conclusion: 'success'}]},
            ['/commits/' + pr.head.sha + '/status']: {statuses: [{context: 'Preview', state: 'success'}]},
            ['/compare/' + sha + '...' + pr.head.sha]: {commits: [{sha: pr.head.sha, commit: {message: 'Cover empty preview'}}]},
            '/actions/runs/8/jobs': {jobs: [{id: 9, name: 'Linux', ...failed,
                steps: [{name: 'Checkout', conclusion: 'success'}, {name: 'Test preview', ...failed}]}]},
        }[path];
        return data === undefined ? {status: 404} : {data};
    }

    let view;
    function check(ok, message) {
        if (!ok) throw new Error('FAIL ' + message);
        note('OK ' + message);
    }
    function setup() {
        const hook = globalThis.__codepulseTest;
        view = hook.github(transport);
        hook.open();
        view.show('pulls');
    }
    function find(label, actor = view.actor) {
        if (actor.label === label) return actor;
        for (const child of actor.get_children()) {
            const hit = find(label, child);
            if (hit) return hit;
        }
        return null;
    }
    const click = label => find(label).emit('clicked', 1);
    const writes = () => calls.filter(c => c.method !== 'GET');
    async function open(target = item) {
        view.openPage(target);
        for (let i = 0; i < 50 && view.page.status.text === 'Loading…'; i++) await wait(100);
        await wait(350);
        check(!view.page.status.text, 'loaded ' + (target.title || 'pull') + ' ' + view.page.status.text);
    }
    setup();
    await open();
    check(view.page.sheet && find('↗ Example'), 'real Sheet and Markdown link');
    check(view.page.actor.width > view.actor.width * 0.8 && view.page.actor.height > view.actor.height * 0.8,
        'page fills popup');
    await shot('github-1-pull');
    check(find('Patch unavailable · open file') && !find('Rebase'), 'missing patch and allowed methods');
    click(file.filename);
    const scroll = view.page.scroll;
    const diffAdj = scroll.get_vadjustment?.() ?? scroll.vadjustment;
    diffAdj.value = view.page.body.get_child_at_index(1).y;
    await wait(300);
    await shot('github-2-diff');
    const draft = 'Added a regression test.';
    const page = view.page;
    const adj = page.scroll.get_vadjustment?.() ?? page.scroll.vadjustment;
    adj.value = adj.upper - adj.page_size;
    page.sheet.draw(0);
    page.sheet.field.text = draft;
    view.engine._changed('all');
    await wait(400);
    check(view.page === page && page.sheet.doc.text === draft, 'poll preserves typing');
    await shot('github-3-reply');
    globalThis.__codepulseTest.close();
    await wait(600);
    Main.screenShield.lock(false);
    await wait(7000);
    check(!globalThis.__codepulseTest, 'locked');
    Main.screenShield.deactivate(false);
    await wait(7000);
    setup();
    await open();
    check(view.page.sheet.doc.text === draft, 'draft survives lock');
    click('Merge');
    await wait(250);
    check(!writes().length, 'first click sends nothing');
    await shot('github-4-confirm');
    click('Confirm merge');
    await wait(600);
    check(writes().length === 1 && writes()[0].body.sha === sha && writes()[0].method === 'PUT', 'one merge at viewed SHA');
    await open();
    click('Merge');
    rejectHead = true;
    click('Confirm merge');
    await wait(300);
    check(writes().length === 1 && view.page.confirm && calls.at(-1).conditional === false,
        'failed uncached check never merges');
    rejectHead = false;
    pr.head.sha = 'b'.repeat(40);
    pr.commits++;
    click('Confirm merge');
    await wait(600);
    check(writes().length === 1 && !view.page.confirm && view.page.pr.commits === 3 &&
        view.page.status.text.includes('New commits'), 'moved head requires confirmation');
    check(calls.some(c => c.url.includes('/compare/')), 'new commits fetched');
    repo.permissions.push = false;
    await open();
    check(!find('Merge'), 'no push');
    click('Comment');
    await wait(300);
    check(view.page.status.text.includes("can't write") && view.page.sheet.doc.text === draft, 'read-only refusal keeps draft');
    repo.permissions.push = true;
    pr.head.repo = {full_name: 'fork/widget'};
    await open();
    click('Merge');
    check(!find('□ Delete branch after'), 'fork');
    view.back();
    pr.user = {login: 'test-bot'};
    pr.changed_files = 101;
    await open();
    check(!find('Approve'), 'own PR');
    check(find('Large change · view full diff on GitHub') && !find(file.filename) &&
        calls.some(c => c.url.endsWith('/files?per_page=100&page=2')), 'huge PR paginated without diff');
    pr.changed_files = 2;
    pr.mergeable = false;
    await open();
    check(!find('Merge'), 'conflict');
    await shot('github-5-blocked');
    await open({...item, title: 'Preview checks', runId: 8, url: 'https://github.com/sandbox/widget/actions/runs/8'});
    await shot('github-6-run');
    check(!calls.some(c => c.url.endsWith('/logs')), 'no eager logs');
    check(view.page.privacy() === false, 'real idle shell privacy');
    click('Show log');
    await wait(500);
    check(calls.some(c => c.url.endsWith('/logs') && c.authorization && !c.conditional) &&
        calls.some(c => c.url === signed && !c.authorization && !c.conditional), 'token stripped at redirect');
    check(view.page.log.includes('##[error]') && find('Copy'), 'error in excerpt');
    await shot('github-7-log');
    view.page.privacy = () => true;
    await wait(400);
    check(!find('Copy') && view.page.mode === 'hidden', 'sharing hides log');
    await shot('github-8-hidden');
    view.page.privacy = () => null;
    await wait(350);
    check(!find('Copy') && find('Cannot verify screen privacy · Reveal log'), 'unknown requires reveal');
    view.show('issues');
    click('New issue');
    await wait(400);
    await shot('github-9-issue');
    const target = {...item, kind: 'issue', number: '#12', url: issue.html_url};
    await open(target);
    await shot('github-10-issue-page');
    const dash = globalThis.__deskwidgetsTest.dashboard;
    click('Add to board');
    await wait(900);
    const board = dash.board();
    const first = board.drawer.card;
    const press = label => find(label, board.drawer.actor).emit('clicked', 1);
    check(first.text.includes('#bug') && first.details.includes('  ' + issue.html_url), 'card tags and URL');
    check(find('Move to Done', board.drawer.actor) && board.find(first.id).name === 'Inbox', 'closed offer only');
    await shot('github-11-card');
    board.closeDetails();
    dash.board('second');
    dash.close();
    await wait(600);
    globalThis.__codepulseTest.open();
    await open(target);
    click('Add to board');
    await wait(900);
    check(dash.board().name === 'personal' && dash.board().drawer.card.details.includes('  ' + issue.html_url) &&
        dash.board().columns.flatMap(c => c.items).filter(c => c.details?.includes('  ' + issue.html_url)).length === 1,
        'duplicate found across boards');
    const linked = board.drawer.card;
    press('Move to Done');
    check(board.find(linked.id).name === 'Done', 'explicit move to Done');
    const id = board.create('Inbox', 'Add preview shortcut #feature');
    const card = board.find(id).items.find(c => c.id === id);
    card.details.push('  Keyboard access', '  > [Me · 2026-01-01 10:00] private comment');
    board.save();
    board.details(card);
    press('Make an issue');
    function fields(actor) {
        return actor.has_style_class_name?.('cp-entry') && actor.clutter_text ? [actor] :
            actor.get_children().flatMap(fields);
    }
    const [repoField, title, body] = fields(board.drawer.actor);
    check(title.text === 'Add preview shortcut' && body.text === 'Keyboard access', 'no metadata or comments');
    repoField.text = name;
    title.text += ' key';
    body.text += '\nSupport shortcuts.';
    press('Check repository');
    await wait(500);
    function hasText(actor, text) {
        return actor.text?.includes?.(text) || actor.get_children().some(child => hasText(child, text));
    }
    check(hasText(board.drawer.actor, '· Public ·'), 'public repository warning');
    await shot('github-12-preview');
    const preview = {title: title.text, body: body.text};
    check(writes().length === 2 && find('Confirm issue', board.drawer.actor).visible, 'preview before write');
    press('Confirm issue');
    await wait(500);
    check(JSON.stringify(writes().at(-1).body) === JSON.stringify(preview) &&
        board.drawer.card.details.includes('  ' + created.html_url), 'exact preview posted and URL saved');
    dash.close();
    await wait(600);
    Main.extensionManager.disableExtension('deskwidgets@local');
    await wait(1200);
    setup();
    await open();
    check(!globalThis.__deskwidgetsTest && view.page.field && !find('Add to board'), 'standalone fallback');
    // Escape peels one layer at a time, from inside the reply box
    let warm = false;
    const escape = async () => {
        const kb = globalThis._shotTestDevices[0];
        if (!warm) { // GNOME 51 ignores a device's first moments
            warm = true;
            for (const state of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED]) {
                kb.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Shift_L, state);
                await wait(50);
            }
            await wait(2500);
        }
        for (const state of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED]) {
            kb.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Escape, state);
            await wait(50);
        }
        await wait(700);
    };
    const isOpen = () => globalThis.__codepulseTest.state().open;
    pr.mergeable = true;
    pr.head.repo = repo;
    await open();
    const reply = view.page.field ?? view.page.sheet?.actor;
    reply?.navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
    click('Merge');
    await wait(300);
    await escape();
    check(view.page && !view.page.confirm && isOpen(), 'Escape closes the confirm box first');
    await escape();
    check(!view.page && isOpen(), 'Escape then closes the page');
    await escape();
    check(!isOpen(), 'Escape then closes the popup');
    await open({...item});
    globalThis.__codepulseTest.open();
    view.openPage(item);
    await wait(1200);
    (view.page.field ?? view.page.sheet?.field)?.grab_key_focus();
    await escape();
    check(!view.page && isOpen(), 'Escape works from the reply box');
    globalThis.__codepulseTest.close();
    await wait(600);

    // two clicks from the notification to the error
    const code = Main.extensionManager.lookup('codepulse@local').stateObj;
    code._engine.quietFrom = ''; // quiet hours would swallow it at night
    Main.messageTray.getSources().forEach(source => source.destroy());
    code._engine._emit('arrived', [{...item, title: 'Preview checks', runId: 8, tone: 'negative', counts: true,
        url: 'https://github.com/sandbox/widget/actions/runs/8'}]);
    await wait(1500);
    const sent = Main.messageTray.getSources().filter(s => s.title === 'Code').flatMap(s => s.notifications);
    check(sent.length === 1 && /Test preview/.test(sent[0].body), 'notification names the failed step');
    sent[0].activate();
    await wait(1800);
    check(isOpen() && view.page && find('Show log'), 'first click opens the run');
    view.page.privacy = () => false;
    const running = view.page;
    click('Show log');
    await wait(900);
    check(running.mode === 'shown' && running.log.includes('##[error]'), 'second click shows the error');
    globalThis.__codepulseTest.close();
    await wait(600);
    check(!view.page && running.dead && running.log === null, 'closing drops the log');

    check(!unexpected.length && writes().length === 3, 'only expected writes');
    note('PASS github');
}
