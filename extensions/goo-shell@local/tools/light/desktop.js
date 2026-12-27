// The desktop's own light or dark style. The light theme moves all of it: menus and dialogs lie on the goo with GNOME's text on them.
import Gio from 'gi://Gio';

const LOOK = 'org.gnome.desktop.interface', SHELL = 'org.gnome.shell.extensions.user-theme';
const NAMES = /-(Light|Dark)$/;       // Zorin's themes come in twos and are chosen by name

function open(id, key) {
    const schema = Gio.SettingsSchemaSource.get_default().lookup(id, true);
    return schema?.has_key(key) ? new Gio.Settings({settings_schema: schema}) : null;
}

const ALL = [[LOOK, 'color-scheme'], [LOOK, 'gtk-theme'], [SHELL, 'name']];

function move(keys, next) {
    const before = {};
    for (const [id, key] of keys) {
        const settings = open(id, key), was = settings?.get_string(key), now = settings && next(key, was, id);
        if (settings)
            before[`${id} ${key}`] = was;
        if (now && now !== was)
            settings.set_string(key, now);
    }
    return before;
}

/** Whether the desktop is in its dark style. */
export const isDark = () => open(LOOK, 'color-scheme').get_string('color-scheme') === 'prefer-dark';

/** The apps in their dark or light style. Dark goo keeps the panel's theme dark: its text is on the goo. */
export const setDark = dark => move(ALL.slice(0, 2), (key, was) =>
    key === 'color-scheme' ? dark ? 'prefer-dark' : 'default' : was.replace(NAMES, dark ? '-Dark' : '-Light'));

/** Everything light. Returns what was there, for `restore`. */
export const allLight = () => move(ALL, (key, was) => key === 'color-scheme' ? 'prefer-light' : was.replace(NAMES, '-Light'));

/** Back to `before`; of a theme chosen since then, its dark one. */
export const restore = before => move(ALL, (key, now, id) => {
    const was = before[`${id} ${key}`];
    return key === 'color-scheme' || was?.replace(NAMES, '') === now.replace(NAMES, '') ? was : now.replace(NAMES, '-Dark');
});
