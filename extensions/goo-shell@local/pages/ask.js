import Adw from 'gi://Adw';

/** Says what would change, and calls `yes` only when that is agreed to. Without `label` there is nothing to agree to. */
export function ask(window, heading, body, label, yes) {
    const dialog = new Adw.MessageDialog({transient_for: window, modal: true, heading, body});
    dialog.add_response('cancel', label ? 'Cancel' : 'Close');
    dialog.close_response = 'cancel';
    if (label) {
        dialog.add_response('yes', label);
        dialog.set_response_appearance('yes', Adw.ResponseAppearance.SUGGESTED);
    }
    dialog.connect('response', (_, response) => response === 'yes' && yes());
    dialog.present();
    return dialog;
}
