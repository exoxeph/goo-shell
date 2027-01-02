// SPDX-License-Identifier: GPL-3.0-or-later
// Your days on GitHub in the looks, and what waits for you there.
export function stealth({kit, body, small, large}, {reviews, failures, days, error}) {
    const box = kit.col(body, 'padding: 16px 18px;', {y_expand: true});
    const waits = reviews.length + failures.length, blocks = kit.skin === 'terminal';
    const count = days ? `${days.total} ${small || blocks && !large ? '' : 'contributions'}`.trim() : 'GitHub';
    const says = waits ? `${waits} waiting` : days ? `${days.current}-day streak` : '';
    kit.head(box, count, blocks && small && days ? '' : says, {size: small ? 16 : 14, style: 'padding-bottom: 11px;', ...waits && {color: 'accent', weight: 600}});
    if (!days) {
        kit.text(box, error ? 'GitHub can not be reached' : waits ? [...reviews, ...failures].slice(0, small ? 3 : 4).map(item => item.title).join('\n')
            : 'Nothing waits for you', {color: 'mid', wrap: true, y_expand: true});
        return;
    }
    kit.squares(box, 7)(days.weeks.slice(small ? -9 : large ? -24 : -17).flat().map(day => day && day.level / 4));
}

export {stealth as smoke, stealth as terminal};
