// The login screen, looked at: at rest, asking for a password, a wrong one, and back. Nobody logs in here.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const OUT = GLib.getenv('SHOT_OUT');
const lines = [];
const note = line => {
    lines.push(line);
    GLib.file_set_contents(`${OUT}/log.txt`, `${lines.join('\n')}\n`);
};
const check = (ok, what) => note(`${ok ? 'PASS' : 'FAIL'} ${what}`);
const wait = ms => new Promise(done => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    done();
    return GLib.SOURCE_REMOVE;
}));

async function shot(name) {
    const stream = Gio.File.new_for_path(`${OUT}/${name}.png`).replace(null, false, 0, null);
    await new Promise(done => new Shell.Screenshot().screenshot(false, stream, () => done()));
    stream.close(null);
}

async function story() {
    await wait(4000);
    const ext = Main.extensionManager.lookup('lockrice-greeter@local'), on = ext?.stateObj, dialog = Main.screenShield?._dialog;
    check(ext?.state === 1 && !ext.error, `the login screen add-on runs (${ext?.state} ${ext?.error ?? ''})`);
    check(!!dialog?._authPrompt && Main.sessionMode.isGreeter, 'this is a login screen');
    check(on?._dialog === dialog && !!on._scene && !on._scene.destroyed && on._column.actor.mapped, 'it is dressed');
    await shot('1-rest');
    const body = JSON.stringify(on._scene.body ?? null);
    // the password page, without a password service behind it
    const prompt = dialog._authPrompt;
    prompt.setQuestion?.('Password');
    prompt.show();
    prompt.opacity = 255;
    dialog._authPrompt.updateSensitivity?.({sensitive: true});
    await wait(2500);
    check(on._asking === true && !on._revealed, 'it makes way for the password');
    check(prompt.mapped && dialog._menuButtonBox?.opacity !== 0, 'GNOME’s own box and session menu are there to use');
    await shot('2-password');
    prompt._entry?.set_text?.('abcd');
    await wait(800);
    prompt._userVerifier?.emit('verification-failed', 'gdm-password', true);
    await wait(600);
    check(!on._revealed, 'a wrong password does not upset it');
    await shot('3-wrong');
    prompt.hide();
    await wait(2000);
    check(on._asking === false && !on._revealed && on._column.actor.mapped, 'and the clock comes back');
    note(`info body ${body}`);
    Main.extensionManager.disableExtension('lockrice-greeter@local');
    await wait(1500);
    check(!on._scene && !on._layer && dialog.mapped, 'taken away it leaves GNOME’s own login screen');
    note('end');
}

export default class extends Extension {
    enable() {
        story().catch(e => note(`FAIL ${e.message}\n${e.stack}`)).finally(() => global.context.terminate());
    }

    disable() {}
}
