// Everyday or Developer. Everyday really switches the developer parts off; your notes, tokens, repos and
// widget layout stay where they are, and switching back brings them up again.

export const DEVELOPER_ADDONS = ['codepulse@local', 'barstats@local'];
export const DEVELOPER_WIDGETS = ['github', 'projects', 'system'];
export const EVERYDAY_ADDONS = ['barstyles@local', 'blobbar@local', 'notchlaunch@local', 'islehome@local',
    'parasite@local', 'lockrice@local', 'deskwidgets@local', 'goocat@local'];

export const MODES = {
    everyday: {title: 'Everyday', line: 'Goo, lock screen, wallpapers, notes, weather, music, calendar, updates and a cat'},
    developer: {title: 'Developer', line: 'All of Everyday, plus GitHub, the branch tree and system stats'},
};

/** Which add-ons to switch on and off and which widgets to hide, for a mode. */
export function plan(mode) {
    if (!Object.hasOwn(MODES, mode))
        throw Error('Unknown mode');
    const developer = mode === 'developer';
    return {
        on: developer ? [...EVERYDAY_ADDONS, ...DEVELOPER_ADDONS] : [...EVERYDAY_ADDONS],
        off: developer ? [] : [...DEVELOPER_ADDONS],
        hidden: developer ? [] : [...DEVELOPER_WIDGETS],
    };
}

/** The writes that switch add-ons on and off. GNOME starts a round of restarts at every change of what runs, and rounds that
 * overlap turn an add-on off twice: so only the last write changes anything, and 'disabled' has the last word. */
export function switches({enabled, disabled}, {on, off}) {
    const missing = on.filter(uuid => !enabled.includes(uuid)), steps = [];
    const held = [...disabled, ...missing.filter(uuid => !disabled.includes(uuid))];
    if (held.length > disabled.length)
        steps.push(['disabled', held]);
    if (missing.length)
        steps.push(['enabled', [...enabled, ...missing]]);
    const wanted = [...held.filter(uuid => !on.includes(uuid)), ...off.filter(uuid => !held.includes(uuid))];
    if (wanted.join() !== held.join())
        steps.push(['disabled', wanted]);
    return steps;
}
