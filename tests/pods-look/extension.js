// Stands in for the widgets when only the pods are tested: PODS_LOOK=stealth, or terminal,right.
import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {tokens} from './tokens.js';

export default class Look extends Extension {
    enable() {
        const told = new Set(), dress = {watch: fn => {
            told.add(fn);
            fn(dress.now);
            return () => told.delete(fn);
        }};
        globalThis._wear = some => {
            const {skin = 'original', pods = true, side = 'left', light = false, glass = null} = some, colors = tokens(skin, '#c4a5f0', light);
            dress.now = {skin, pods, side, quiet: false, light, colors, glass};
            told.forEach(fn => fn(dress.now));
        };
        const [skin, side] = (GLib.getenv('PODS_LOOK') || 'original').split(',');
        globalThis._wear({skin, side, light: GLib.getenv('PODS_TONE') === 'light'});
        this.looks = {dress};
    }

    disable() {
        this.looks = null;
    }
}
