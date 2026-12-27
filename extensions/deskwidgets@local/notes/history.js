// The document is shared between views. An external reload invalidates stale undo.
const histories = new WeakMap();
export function history(doc) {
    let state = histories.get(doc);
    if (!state || state.text !== doc.text) {
        state = {text: doc.text, past: [], future: []};
        histories.set(doc, state);
    }
    return state;
}
export function record(doc, text, index, caret) {
    const h = history(doc);
    h.past.push({text: doc.text, index, caret});
    if (h.past.length > 100) h.past.shift();
    h.future = [];
    h.text = text;
}
export function travel(doc, redo, index, caret) {
    const h = history(doc);
    const next = (redo ? h.future : h.past).pop();
    if (!next) return null;
    (redo ? h.past : h.future).push({text: doc.text, index, caret});
    h.text = next.text;
    return next;
}
