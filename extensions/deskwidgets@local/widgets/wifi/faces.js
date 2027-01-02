// SPDX-License-Identifier: GPL-3.0-or-later
// The Wi-Fi in the looks. Built once; gives the function that shows what is known.
const number = n => Number.isFinite(n) ? String(Math.round(n)) : '—';
const TONES = {Slow: 'warn', Down: 'bad'};

export function stealth({kit, body, small, large, speed, reset}) {
    const blocks = kit.skin === 'terminal', head = blocks && kit.head(body, 'Wi-Fi');
    const top = kit.row(body, `padding: ${blocks ? 10 : 12}px 18px 0;`), words = kit.col(top, '', {x_expand: true});
    const name = blocks ? head.right : kit.text(words, '', {size: 12, color: 'mid'});
    const line = kit.row(words, 'spacing: 9px;');
    const delay = kit.text(line, '', {size: blocks ? 20 : 24, weight: kit.heavy});
    const says = small ? null : kit.text(line, '', {color: 'mid', style: 'padding-top: 5px;'});
    const icon = kit.icon(top, 'network-wireless-signal-excellent-symbolic', 20, 'accent');
    if (!small && !large)
        kit.button(top, 'power-profile-performance-symbolic', 'Speed test', speed);
    let message, buttons, flow;
    if (large) {
        message = kit.text(body, '', {wrap: true, color: 'mid', style: 'padding: 8px 18px 0;'});
        kit.spring(body);
        const foot = kit.row(body, 'padding: 0 18px 8px; spacing: 8px;');
        flow = kit.text(foot, '', {size: 12, color: 'low', x_expand: true});
        buttons = [['speed', 'Speed test', speed], ['reset', 'Reset', reset]].map(([key, label, run]) => [key, label, kit.pill(foot, label, run)]);
    } else {
        kit.spring(body);
    }
    const spark = kit.spark(body, large ? 40 : 28);
    return ({info, status, internet, message: told, loss, rates, ...news}) => {
        const last = internet?.at(-1), tone = kit.colors[TONES[status?.state]];
        name.text = info?.name ?? 'Wi-Fi';
        delay.text = !info ? 'Off' : Number.isFinite(last) ? `${number(last)} ms` : '…';
        icon.style = `color: ${tone ?? kit.colors.accent};`;
        if (says) {
            says.text = !info ? '' : tone ? status.state : `${number(info.signal)}%${blocks && !large ? '' : ' signal'}, ${loss > 0 ? `${number(loss)}% lost` : 'no loss'}`;
            says.style = `font-size: 14px; padding-top: 5px; color: ${tone ?? kit.colors.mid};`;
        }
        if (message) {
            message.text = told ?? '';
            flow.text = rates ? `↓ ${rates[0].toFixed(1)}  ↑ ${rates[1].toFixed(1)} Mb/s` : '';
            for (const [key, label, button] of buttons)
                button.say(news[key] && news[key] !== 'Reset Wi-Fi' ? news[key] : label);
        }
        const seen = (internet ?? []).filter(Number.isFinite);
        spark([seen, 0, Math.max(30, ...seen) * 1.3]);
    };
}

export {stealth as smoke, stealth as terminal};
