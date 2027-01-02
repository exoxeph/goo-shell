// SPDX-License-Identifier: GPL-3.0-or-later
// Pending updates in the looks. Built once; gives the function that shows what summarize() (updates/summary.js) says.
export function stealth({kit, body, small, large, open, check}) {
    const box = kit.col(body, `padding: ${large ? 16 : 12}px 18px;`, {y_expand: true});
    const blocks = kit.skin === 'terminal';
    if (blocks)
        kit.head(body, 'updates');
    const line = kit.row(box, 'spacing: 14px;', {y_expand: !large});
    const icon = kit.icon(line, 'folder-download-symbolic', 26, 'accent');
    const words = kit.col(line, '', {x_expand: true, y_align: icon.y_align});
    const title = kit.text(words, '', {size: blocks ? 16 : 18, weight: 600}), says = kit.text(words, '', {size: 12, color: 'mid'});
    icon.y_align = title.y_align;
    words.y_align = title.y_align;
    // the small one has no room for a button beside its words: all of it is one
    let act = () => {}, button, rows;
    if (small) {
        body.reactive = true;
        body.connect('button-release-event', () => act());
    } else {
        button = kit.pill(line, '', () => act(), true);
    }
    if (large) {
        rows = kit.col(box, 'padding-top: 12px; spacing: 6px;', {y_expand: true});
        kit.pill(line, 'Check now', check);
    }
    return s => {
        const some = s.total > 0;
        act = some ? open : check;
        title.text = !s.known || s.allFailed ? blocks ? s.subtitle || 'No answer' : 'Updates' : some ? `${s.total} ${s.total === 1 ? 'update' : 'updates'}` : 'Up to date';
        says.text = s.checking ? 'Checking…' : s.security ? `${s.security} for security` : small ? s.subtitle.replace(/^Checked /, '') : s.subtitle;
        says.visible = !blocks || says.text !== title.text;
        icon.icon_name = some || !s.known ? 'folder-download-symbolic' : 'object-select-symbolic';
        if (button) {
            button.say(some ? 'Open' : 'Check');
            button.visible = !large || some;
        }
        if (!rows)
            return;
        rows.destroy_all_children();
        for (const row of s.rows) {
            const one = kit.row(rows, 'spacing: 10px;');
            kit.text(one, row.label, {x_expand: true});
            if (row.count > 1)
                kit.text(one, `${row.count} packages`, {size: 12, color: 'low'});
            if (row.security)
                kit.text(one, 'security', {size: 12, weight: 600, color: 'accent'});
        }
        if (!s.rows.length)
            kit.text(rows, s.message ?? '', {color: 'mid', wrap: true});
    };
}

export {stealth as smoke, stealth as terminal};
