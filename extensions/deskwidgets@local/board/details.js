// Present the same editable document interface to the sheet in both drawers.
import {detailLines, detailsText, marker} from '../agents/model.js';
import {Sheet} from '../notes/editor.js';
import {add, wrap} from '../dashboard/ui.js';

export function detailsSheet(drawer, change, footer = null) {
    const {actor, view, card} = drawer;
    const original = card.details.slice();
    const initial = detailsText(original);
    let current = original;
    const warning = wrap('', 'db-alert');
    warning.hide();
    add(actor, warning);
    const doc = {
        text: initial,
        accepts(text) {
            try {
                this.next = detailLines(current, text);
                warning.hide();
                return true;
            } catch (e) {
                warning.text = e.message;
                warning.show();
                return false;
            }
        },
        edit(text) {
            this.text = text;
            current = text === initial ? original.slice() : this.next ?? detailLines(current, text);
            this.next = null;
            change(current);
            // A first save can assign an ID. Undo must retain that same ID.
            if (!original.some(line => marker.test(line))) {
                const id = current.find(line => marker.test(line));
                if (id) original.push(id);
            }
        },
    };
    return new Sheet({actor, mode: drawer.mode, host: view.host, path: view.doc.path, doc, footer, placeholder: 'Add details…'});
}
