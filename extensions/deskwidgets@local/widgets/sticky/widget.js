// SPDX-License-Identifier: GPL-3.0-or-later
import St from 'gi://St';
import Pango from 'gi://Pango';
import {starter, text} from '../../host/starter.js';

export function create(context) {
    return starter(context, ({settings, dashboard, body, small, large, preview, empty, end, watch, guard}) => {
        const name = settings.note.trim();
        if (!name)
            return empty('Set a note filename in widget settings.');
        if (name.startsWith('boards/') || !name.endsWith('.md'))
            return empty('Choose a Markdown note outside boards.');
        let doc;
        try { doc = dashboard.document(name); } catch { return empty('Cannot open this note.'); }
        const status = text(body, '', 'dw-strong');
        const entry = new St.Entry({style_class: 'dw-note', can_focus: !preview, hint_text: 'Write a note…'});
        entry.clutter_text.set_single_line_mode(false);
        entry.clutter_text.set_line_wrap(true);
        entry.clutter_text.set_line_wrap_mode(Pango.WrapMode.WORD_CHAR);
        entry.clutter_text.editable = !preview;
        entry.style = 'height: ' + (large ? 228 : small ? 66 : 64) + 'px;';
        entry.clip_to_allocation = true;
        body.add_child(entry);
        let loading = false;
        function sync() {
            status.text = doc.conflict ? 'Conflict · open Notes' : doc.error ? 'Could not save' : name.split('/').pop().slice(0, -3);
            if (entry.get_text() !== doc.text) {
                loading = true;
                entry.set_text(doc.text);
                loading = false;
            }
        }
        sync();
        end(doc.watch(guard(sync)));
        if (!preview)
            watch(entry.clutter_text, 'text-changed', () => {
                if (!loading)
                    doc.edit(entry.get_text(), 500, guard(sync));
            });
    });
}
