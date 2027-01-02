// Venom's pods: every open one is a small window of its own, beside the strip or anywhere on the desktop, and so is a file that
// lies there by itself. The desktop (rooms.js) is told what happens, puts the windows where they belong and draws the goo.
import Gdk from 'gi://Gdk?version=4.0';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import {Body, Fence} from './fence.js';
import {line} from './grid.js';
import {EDGE, LOOSE, clampTo, home, isFree, place, take, titleOf} from './free.js';

const HAND = [48, 22];      // where in a pod just pulled off, or a file let go, the mouse is

export class Fences {
    constructor(edge, app, room, tell) {
        Object.assign(this, {edge, app, room, tell});
        this._all = new Map();
        /** The one opened beside the strip, which goes away again by itself. */
        this.peeked = null;
        this._from = {};
    }

    /** The strip has another look, or is at the other edge, or nothing is to be seen. */
    wear() {
        this.resize(this.room);
        this.sync();
    }

    /** The strip: how wide, and at which edge. */
    get strip() { return {edge: this.edge.slim?.reach ?? EDGE, right: !!this.edge.slim?.right}; }

    /** How far `x` is from the strip; less than nothing over it. */
    _off(x) {
        const {edge, right} = this.strip;
        return right ? this.room[0] - edge - x : x - edge;
    }

    /** What is `x` from the strip's edge of the screen. */
    _in(x) { return this.strip.right ? this.room[0] - x : x; }

    resize(room) {
        this.room = room;
        this._floor?.destroy();
        this._floor = null;
        for (const fence of this._all.values())
            fence.lie();
    }

    /** Windows for what stands on the desktop, and for nothing else. */
    sync() {
        const pods = this.edge.off ? [] : this.edge.pods;
        this.edge.draw();       // the strip closes up, or makes room, first
        for (const pod of pods) {
            const fence = this._all.get(pod.id);
            if (!isFree(pod) || fence && !fence.shutting && fence !== this.peeked)
                continue;
            if (fence === this.peeked)
                this.peeked = null;
            this._open(pod.id, pod.at, this._from[pod.id]);
        }
        for (const [id, fence] of this._all) {
            const pod = pods.find(p => p.id === id);
            if (fence !== this.peeked && !fence.shutting && !(fence.last && !pod && !this.edge.off) && (!pod || !isFree(pod)))
                fence.shut(pod ? this._lobe(id) : null);
            else if (fence === this.peeked && !pod && id !== '+')
                this.unpeek();
            fence.refresh();
        }
        this._from = {};
    }

    refresh(id) {
        this._all.get(id)?.refresh();
    }

    _open(id, at, from, edit = false) {
        let fence = this._all.get(id);
        if (!fence)
            this._all.set(id, fence = new Fence(this, id));
        fence.open(at, from, edit);
        return fence;
    }

    // where the strip ends to look at: in the looks there is a gap between it and a pod beside it
    get _rim() {
        return this._in(this.edge.slim?.shape.wide ?? this.strip.edge);
    }

    /** Where a pod sticks out of the strip. */
    _lobe(id) {
        const row = this.edge.rows.find(r => r.id === id);
        return [this._in(6), row?.y ?? this.room[1] / 2];
    }

    peek(id, edit) {
        const at = this._lobe(id);
        const free = this._all.get(id);
        if (free && free !== this.peeked && !free.shutting)
            return free.edit();
        if (this.peeked?.id !== id)
            this.unpeek();
        this.peeked = this._open(id, [this._in(this.strip.edge), at[1] - 40], [this._rim, at[1]], edit || id === '+');
        this.edge.draw();
    }

    unpeek() {
        const {peeked} = this;
        if (!peeked || peeked.dialog)
            return;
        this.peeked = null;
        peeked.shut([this._rim, this._lobe(peeked.id)[1]]);
        this.edge.draw();
    }

    /** Pulled off the strip, by the mouse. */
    carry(row) {
        const pod = this.edge.pods.find(p => p.id === row.id);
        this.unpeek();
        this.edge.carried = row.id;
        this.tell({do: 'carry', name: titleOf(pod), count: String(row.count ?? ''), from: [this._in(4), row.y]});
        this.edge.draw();
    }

    /** Let go at a place on the desktop, or (null) nowhere. */
    put(id, at) {
        this.edge.carried = null;
        const off = at && this._off(at[0]) > 20;
        this.tell({do: 'let', away: !off});
        if (off) {
            this._from[id] = at;
            this.edge.commit(place(this.edge.pods, id, {at: at.map((v, i) => Math.round(v - HAND[i]))}));
        }
        this.edge.draw();
    }

    /** Something could not be saved. */
    failed(text) {
        const all = [...this._all.values()].filter(f => !f.shutting), fence = this.peeked ?? all.find(f => f.win.is_active);
        if (fence?.pod)
            fence.say(fence.id, text);
        else
            fence?.content(line(text));
    }

    /** What the desktop says. */
    hear({gone, at}) {
        if (gone)
            this._all.get(gone)?.gone();
        if (!at)
            return;
        const [id, x, y] = at, {pods} = this.edge, pod = pods.find(p => p.id === id), fence = this._all.get(id);
        if (!pod || !fence)
            return;
        const off = this._off(this.strip.right ? x + fence.size[0] : x);
        if (fence === this.peeked) {        // pulled away from the strip it was opened at
            if (off > 20) {
                this.peeked = null;
                this.edge.commit(place(pods, id, {at: [x, y]}));
                this.edge.draw();
            } else {
                fence.lie();
            }
        } else if (off < -24 && !pod.loose) {
            if (!this.edge.commit(home(pods, id)))
                fence.lie();
        } else {
            this.edge.commit(place(pods, id, {at: [x, y]}));
            fence.lie();
        }
    }

    forget(fence) {
        if (this._all.get(fence.id) === fence)
            this._all.delete(fence.id);
    }

    /** A file of the pod `id` is on its way out, or (null) no longer: meanwhile the wallpaper takes it. */
    export(id) {
        this.edge.exporting = id ?? false;
        const rows = this.edge.rows.filter(r => r.name && r.id !== id).map(r => [r.y, r.h]);
        this.tell(id ? {do: 'pull', id, edge: this._rim, rows} : {do: 'let'});
        if (id && !this._floor)
            this._floor = this._lay();
        this._floor?.set_visible(!!id);
    }

    _lay() {
        const child = new Body({width_request: this.room[0], height_request: this.room[1]});
        child.lay(...this.room, {body: new Gdk.RGBA(), edge: null, round: 0});        // nothing to see, but a window that draws nothing at all never shows up
        const floor = new Gtk.ApplicationWindow({application: this.app, title: 'Desk Pods floor', decorated: false, resizable: false, css_classes: ['pods'], child});
        floor.add_controller(this.takes(null));
        return floor;
    }

    /** What is let go on the pod `id`, or (null) on the wallpaper. */
    takes(id) {
        const drop = Gtk.DropTarget.new(Gdk.FileList.$gtype, Gdk.DragAction.COPY), {edge} = this;
        drop.connect('drop', (_, list, x, y) => {
            const uris = list.get_files().map(f => f.get_uri()), from = edge.exporting || null;
            const at = clampTo([x - LOOSE[0] / 2, y - 24], LOOSE, this.room, this.strip), known = edge.pods.find(p => p.id === id);
            const next = take(edge.pods, from, id, uris.map(uri => this._kept(from, uri)), at, GLib.uuid_string_random());
            if (!next)
                return false;
            if (known?.loose)
                this._all.get(id)?.grow(known.at);
            return edge.commit(next);
        });
        return drop;
    }

    // an app is dragged as its file, but kept as the app
    _kept(from, uri) {
        const item = this.edge.sources.get(from)?.items.find(each => each.dragUri === uri);
        return item?.uri ?? uri;
    }
}
