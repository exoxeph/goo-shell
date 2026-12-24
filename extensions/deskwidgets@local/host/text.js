// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {VERTICAL} from '../box.js';

// One request per activation or manual refresh. Never interpret stdout as markup.
export function textCard(file, {width, fail, settings, size}, unchanged) {
    const actor = new St.BoxLayout({...VERTICAL, style_class: 'dw-card', reactive: true});
    const output = new St.Label({text: '…'});
    output.clutter_text.line_wrap = true;
    actor.add_child(output);
    const refresh = new St.Button({style_class: 'dw-button', label: 'Refresh'});
    actor.add_child(refresh);
    let active = false;
    let job;

    function stop() {
        if (!job)
            return;
        job.cancel.cancel();
        if (!job.exited)
            job.proc.force_exit();
        if (job.timer)
            GLib.Source.remove(job.timer);
        job = null;
    }

    async function run() {
        if (!active || job)
            return;
        let task;
        try {
            if (!unchanged())
                throw Error('Script changed');
            const launcher = new Gio.SubprocessLauncher({
                flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE,
            });
            launcher.set_cwd(file.get_parent().get_path());
            launcher.setenv('WIDGET_SIZE', size, true);
            launcher.setenv('WIDGET_SETTINGS', JSON.stringify(settings), true);
            const proc = launcher.spawnv([file.get_path()]);
            job = task = {proc, cancel: new Gio.Cancellable()};
            task.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 5000, () => {
                task.timer = 0;
                stop();
                fail();
                return GLib.SOURCE_REMOVE;
            });
            const stream = proc.get_stdout_pipe();
            const bytes = new Uint8Array(4097);
            let used = 0;
            while (used < bytes.length) {
                const chunk = await request(stream, "read_bytes", bytes.length - used, GLib.PRIORITY_DEFAULT, task.cancel);
                if (!chunk.get_size())
                    break;
                bytes.set(chunk.get_data(), used);
                used += chunk.get_size();
            }
            if (used > 4096)
                throw Error('Too much output');
            await request(proc, "wait_check", task.cancel);
            task.exited = true;
            if (job === task)
                output.text = new TextDecoder().decode(bytes.subarray(0, used)).trim();
        } catch {
            if (job === task || !task)
                fail();
        } finally {
            if (job === task)
                stop();
        }
    }
    refresh.connect('clicked', run);
    return {actor, width, setActive(value) {
        if (active === value)
            return;
        active = value;
        if (active)
            run();
        else
            stop();
    }, destroy() {
        active = false;
        stop();
        actor.destroy();
    }};
}

function request(object, method, ...args) {
    return new Promise((resolve, reject) => object[method + '_async'](...args, (source, result) => {
        try {
            resolve(source[method + '_finish'](result));
        } catch (e) {
            reject(e);
        }
    }));
}
