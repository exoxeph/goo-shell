// SPDX-License-Identifier: MIT
// Test-only data, adapted from Gitpulse tests/Fixtures.js (https://github.com/Muddyblack/kde-gitpulse, commit a4045d4).
// Copyright (c) 2026 muddyblack. MIT License, see NOTICE. Changes: GitHub items only (the Forgejo rows became GitHub
// ones), filled into this extension's Engine, plus a status summary and a pushes-per-day series for the Tree tab.
// Loaded only when SHOT_OUT is set (headless screenshots); nothing here touches the network.
import * as Contract from './lib/contract.js';
import * as Forge from './lib/forge.js';
import * as GH from './lib/github.js';

export function install(core) {
    const ACC = Forge.normalise({id: 'github', provider: 'github', token: 'x', login: 'muddyblack'});
    core.token = 'fixture';
    core.identities = {github: {login: 'muddyblack', name: 'Muddyblack', avatarUrl: ''}};
    core._bootstrapped = 1;

    const now = Date.now();
    const iso = minAgo => new Date(now - minAgo * 60000).toISOString();

    const inbox = [GH.notification(ACC, {
        id: '1', unread: true, reason: 'review_requested', updated_at: iso(4),
        repository: {full_name: 'muddyblack/gitpulse'},
        subject: {title: 'Review requested: popup tab order', type: 'PullRequest', url: 'https://api.github.com/repos/muddyblack/gitpulse/pulls/14'},
    }), GH.notification(ACC, {
        id: '4', unread: true, reason: 'review_requested', updated_at: iso(11),
        repository: {full_name: 'muddyblack/forgejo-thing'},
        subject: {title: 'Review requested: drop the vendored copy', type: 'PullRequest', url: 'https://api.github.com/repos/muddyblack/forgejo-thing/pulls/3'},
    }), GH.notification(ACC, {
        id: '2', unread: true, reason: 'mention', updated_at: iso(52),
        repository: {full_name: 'muddyblack/ai-usage-widget'},
        subject: {title: '@muddyblack can you confirm the path?', type: 'Issue', url: 'https://api.github.com/repos/muddyblack/ai-usage-widget/issues/42'},
    }), GH.notification(ACC, {
        id: '5', unread: true, reason: 'subscribed', updated_at: iso(300),
        repository: {full_name: 'muddyblack/dotfiles'},
        subject: {title: 'Release v2.1 notes', type: 'Release', url: 'https://api.github.com/repos/muddyblack/dotfiles/releases/7'},
    }), GH.notification(ACC, {
        id: '3', unread: false, reason: 'state_change', updated_at: iso(1500),
        repository: {full_name: 'muddyblack/dotfiles'},
        subject: {title: 'PR merged: waybar cleanup', type: 'PullRequest', url: 'https://api.github.com/repos/muddyblack/dotfiles/pulls/5'},
    })];

    const actions = [GH.run(ACC, {
        id: 11, name: 'flake-check', display_title: 'nix build .#nixosConfigurations', status: 'completed',
        conclusion: 'failure', head_branch: 'main', run_number: 42, updated_at: iso(26),
        actor: {login: 'muddyblack'}, repository: {full_name: 'muddyblack/nixos-config'},
    }), GH.run(ACC, {
        id: 12, name: 'build-plasmoid', display_title: 'package', status: 'in_progress', head_branch: 'feat/actions-tab',
        updated_at: iso(2), pull_requests: [{number: 12}], actor: {login: 'muddyblack'},
        repository: {full_name: 'muddyblack/gitpulse'},
    }), GH.run(ACC, {
        id: 13, name: 'tests', status: 'completed', conclusion: 'success', head_branch: 'main', updated_at: iso(180),
        actor: {login: 'muddyblack'}, repository: {full_name: 'muddyblack/ai-usage-widget'},
    }), GH.run(ACC, {
        id: 91, name: 'build', display_title: 'drop the vendored copy', status: 'completed', conclusion: 'failure',
        head_branch: 'fix/vendored', run_number: 42, updated_at: iso(48), actor: {login: 'someone'},
        repository: {full_name: 'muddyblack/forgejo-thing'},
    })];

    const pulls = [GH.searchItem(ACC, {
        id: 21, number: 58, title: 'Fix interpreter resolution', state: 'open', updated_at: iso(60),
        html_url: 'https://github.com/muddyblack/ai-usage-widget/pull/58',
        repository_url: 'https://api.github.com/repos/muddyblack/ai-usage-widget',
        url: 'https://api.github.com/repos/muddyblack/ai-usage-widget/issues/58',
        user: {login: 'kdeuser'}, assignees: [], additions: 1240, deletions: 180,
        pull_request: {url: 'https://api.github.com/repos/muddyblack/ai-usage-widget/pulls/58'},
    }), GH.searchItem(ACC, {
        id: 22, number: 14, title: 'Popup tab order', state: 'open', updated_at: iso(8),
        html_url: 'https://github.com/muddyblack/gitpulse/pull/14',
        repository_url: 'https://api.github.com/repos/muddyblack/gitpulse',
        url: 'https://api.github.com/repos/muddyblack/gitpulse/issues/14',
        user: {login: 'friend'}, assignees: [], additions: 48, deletions: 12,
        pull_request: {url: 'https://api.github.com/repos/muddyblack/gitpulse/pulls/14'},
    }), GH.searchItem(ACC, {
        id: 23, number: 12, title: 'Actions tab: show the pull request', state: 'open', draft: true, updated_at: iso(200),
        html_url: 'https://github.com/muddyblack/gitpulse/pull/12',
        repository_url: 'https://api.github.com/repos/muddyblack/gitpulse',
        url: 'https://api.github.com/repos/muddyblack/gitpulse/issues/12',
        user: {login: 'muddyblack'}, assignees: [], additions: 320, deletions: 41,
        pull_request: {url: 'https://api.github.com/repos/muddyblack/gitpulse/pulls/12'},
    })];
    pulls[0].reviewRequested = true;
    pulls[1].reviewRequested = true;

    const issues = [GH.searchItem(ACC, {
        id: 31, number: 9, title: 'Badge count wrong when every section is empty', state: 'open', updated_at: iso(180),
        html_url: 'https://github.com/muddyblack/gitpulse/issues/9',
        repository_url: 'https://api.github.com/repos/muddyblack/gitpulse',
        url: 'https://api.github.com/repos/muddyblack/gitpulse/issues/9',
        user: {login: 'muddyblack'}, assignees: [{login: 'muddyblack'}], labels: [{name: 'bug'}],
    }), GH.searchItem(ACC, {
        id: 32, number: 51, title: 'Support GitHub Enterprise hosts', state: 'open', updated_at: iso(4000),
        html_url: 'https://github.com/muddyblack/gitpulse/issues/51',
        repository_url: 'https://api.github.com/repos/muddyblack/gitpulse',
        url: 'https://api.github.com/repos/muddyblack/gitpulse/issues/51',
        user: {login: 'someone'}, assignees: [], labels: [{name: 'enhancement'}],
    })];

    const sections = {inbox, actions, pulls, issues};
    core.badge = Contract.badge(sections);
    core.sections = sections;
    core.everLoaded = true;
    core.lastUpdateMs = now - 12000;
    core.rateLimit = 5000;
    core.rateRemaining = 4870;

    const comps = [['git', 'Git Operations', 'operational'], ['web', 'Webhooks', 'operational'],
        ['api', 'API Requests', 'operational'], ['issues', 'Issues', 'operational'],
        ['prs', 'Pull Requests', 'operational'], ['actions', 'Actions', 'degraded_performance'],
        ['pages', 'Pages', 'operational'], ['codespaces', 'Codespaces', 'operational']];
    core.statusSummary = {status: {indicator: 'minor', description: 'Partially degraded service'},
        components: comps.map(([id, name, status]) => ({id, name, status, showcase: true}))};
    core.statusComponents = Contract.components(core.statusSummary, true);
    const day = 86400000;
    core.incidents = [
        {impact: 'major', name: 'Elevated errors', status: 'resolved', created_at: new Date(now - 3 * day).toISOString(),
            resolved_at: new Date(now - 3 * day + 7200000).toISOString(), components: [{id: 'actions'}]},
        {impact: 'minor', name: 'Delayed webhooks', status: 'resolved', created_at: new Date(now - 20 * day).toISOString(),
            resolved_at: new Date(now - 20 * day + 3600000).toISOString(), components: [{id: 'web'}, {id: 'api'}]},
        {impact: 'minor', name: 'Slow pages builds', status: 'resolved', created_at: new Date(now - 47 * day).toISOString(),
            resolved_at: new Date(now - 46 * day).toISOString(), components: [{id: 'pages'}, {id: 'actions'}]},
        {impact: 'minor', name: 'Actions jobs queued', status: 'investigating', created_at: new Date(now - 3600000).toISOString(),
            components: [{id: 'actions'}]},
    ];
    core.lastStatus = now - 12000;

    const profile = GH._profileOf({
        login: 'muddyblack', name: 'Muddyblack', bio: 'information should be free', location: 'Germany',
        createdAt: '2016-01-01T00:00:00Z', followers: {totalCount: 76}, following: {totalCount: 18},
        gists: {totalCount: 0}, organizations: {totalCount: 5}, sponsors: {totalCount: 0},
        starredRepositories: {totalCount: 139},
        repositories: {totalCount: 62, nodes: [{nameWithOwner: 'muddyblack/a', stargazerCount: 139}]},
        contributionsCollection: {totalCommitContributions: 22, totalIssueContributions: 23,
            totalPullRequestContributions: 58, totalPullRequestReviewContributions: 12, restrictedContributionsCount: 650},
    });
    // A full year of consecutive days, as in Gitpulse's fixture.
    const dayList = [];
    let seed = 7;
    let cursor = new Date(now - 364 * day);
    for (let i = 0; i < 365; i++) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        const r = seed / 2147483648;
        const weekday = cursor.getDay();
        dayList.push({
            date: `${cursor.getFullYear()}-${`0${cursor.getMonth() + 1}`.slice(-2)}-${`0${cursor.getDate()}`.slice(-2)}`,
            count: weekday === 0 || weekday === 6 ? Math.floor(r * 4) : Math.floor(r * r * 18),
        });
        cursor = new Date(cursor.getTime() + day);
    }
    const samples = [];
    [9, 9, 10, 11, 11, 13, 14, 16, 19, 20, 20, 21, 22, 2, 20, 21, 19].forEach(h => samples.push({
        at: new Date(2026, 0, 5, h, 0, 0).toISOString(), count: 1 + (h % 3)}));
    core.profiles = {github: {
        profile, calendar: Contract.calendar(dayList, 1293), clock: Contract.clock(samples),
        languages: Contract.languages([
            {name: 'QML', bytes: 38, color: '#44a51c'}, {name: 'TypeScript', bytes: 24, color: '#3178c6'},
            {name: 'JavaScript', bytes: 18, color: '#f1e05a'}, {name: 'Python', bytes: 12, color: '#3572A5'},
            {name: 'Nix', bytes: 8, color: '#7e7eff'}], 6),
    }};

    // Pushes per day for any repo the Tree tab asks about.
    const counts = [0, 2, 0, 1, 3, 0, 0, 1, 4, 2, 0, 0, 0, 5];
    const pushes = counts.map((count, i) => {
        const d = new Date(now - (13 - i) * day);
        return {date: d.toISOString().slice(0, 10), count};
    });
    core.pushesFor = () => ({at: now, loading: false, data: pushes});
}
