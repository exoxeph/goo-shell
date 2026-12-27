// What is not ours, in the light theme: Isle's island and the top bar. They keep drawing themselves dark, and what they drew is
// turned over on its way to the screen. Pictures and coloured icons in them are turned twice, so they stay as they are.
import Gio from 'gi://Gio';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {shaderEffect} from '../shader.js';

const Turned = shaderEffect('Turned', {}, '', '', () => true);
const PICTURES = ['isle-art', 'ih-wall', 'ih-accent-dot', 'goo-swatch', 'today', 'cp-badge-count'];   // style classes; filled badges are like pictures

// Only the name asked for says what an icon is: GLib offers a "-symbolic" one after every name.
let theme = null;
const lined = name => name.endsWith('-symbolic') || !(theme ??= new St.IconTheme()).has_icon(name) && theme.has_icon(`${name}-symbolic`);
const symbolic = icon => icon instanceof Gio.ThemedIcon ? lined(icon.get_names()[0] ?? '-symbolic')
    : icon instanceof Gio.FileIcon ? /-symbolic|^(isle-.*|github-mark)\.svg$/.test(icon.get_file().get_basename()) : icon instanceof Gio.EmblemedIcon && symbolic(icon.get_icon());
const isPicture = actor => actor instanceof St.Icon ? !!actor.gicon && !symbolic(actor.gicon)
    : actor.constructor.name === 'Picture' || PICTURES.some(name => actor.has_style_class_name?.(name));

export class Others {
    _dressed = new Map();       // actor → {effect, ids}

    constructor() {
        const group = Main.layoutManager.uiGroup;
        this._added = group.connect('child-added', (_, actor) => actor.name === 'isleIsland' && this._turn(actor));
        for (const actor of [Main.layoutManager.panelBox, group.get_children().find(a => a.name === 'isleIsland')])
            actor && this._turn(actor);
    }

    _turn(root) {
        this._watch(root, () => true);
    }

    // turns `actor` if `wanted` says so, else looks for pictures in it, now and as they come
    _watch(actor, wanted) {
        if (this._dressed.has(actor))
            return;
        const entry = {effect: null, ids: []};
        this._dressed.set(actor, entry);
        const sync = () => {
            const on = wanted(actor);
            if (on && !entry.effect)
                actor.add_effect(entry.effect = new Turned());
            else if (!on && entry.effect) {
                actor.remove_effect(entry.effect);
                entry.effect = null;
            }
        };
        sync();
        entry.ids.push(actor.connect('destroy', () => this._dressed.delete(actor)));
        if (actor instanceof St.Icon)
            entry.ids.push(actor.connect('notify::gicon', sync));
        else if (actor instanceof St.Button)
            entry.ids.push(actor.connect('notify::style-class', sync));
        if (entry.effect && isPicture(actor))       // all of it is a picture
            return;
        const watch = child => this._watch(child, isPicture);
        entry.ids.push(actor.connect('child-added', (_, child) => watch(child)));
        actor.get_children().forEach(watch);
    }

    destroy() {
        Main.layoutManager.uiGroup.disconnect(this._added);
        for (const [actor, {effect, ids}] of this._dressed) {
            ids.forEach(id => actor.disconnect(id));
            effect && actor.remove_effect(effect);
        }
        this._dressed.clear();
    }
}
