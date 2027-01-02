// SPDX-License-Identifier: GPL-3.0-or-later
// Bars that follow the sound. GStreamer does the analysis in its own process, on the speaker
// output only: never the microphone. No GStreamer, no bars.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const FLOOR = -70; // dB
const BANDS = 64;

// An internal stream stays off GNOME's "something is recording" list, like any level meter.
// dont-reconnect: if the speaker goes away the stream ends; it is never moved to another source.
const COMMAND = ['gst-launch-1.0', '-m', 'pulsesrc', 'device=@DEFAULT_MONITOR@', 'client-name=goo-visualiser',
    'stream-properties=props,media.class=(string)Stream/Input/Audio/Internal,node.dont-reconnect=(string)true',
    '!', 'audio/x-raw,rate=16000,channels=1',
    '!', 'spectrum', 'bands=' + BANDS, 'interval=50000000', 'threshold=' + FLOOR,
    '!', 'fakesink', 'sync=false'];

/** `count` levels of 0..1 from one spectrum line, low notes first and given more room; null for other lines. */
export function levels(line, count) {
    const found = line.match(/magnitude=\(float\)\{([^}]*)\}/);
    if (!found)
        return null;
    const db = found[1].split(',').map(Number);
    const edge = i => Math.round(Math.pow(i / count, 1.7) * db.length);
    return Array.from({length: count}, (_, i) => {
        const from = Math.min(edge(i), db.length - 1);
        const peak = Math.max(...db.slice(from, Math.max(from + 1, edge(i + 1))));
        return Math.min(1, Math.max(0, (peak - FLOOR) / 48));
    });
}

export class Spectrum {
    constructor(onLine) {
        this._onLine = onLine;
        this._process = null;
    }

    start() {
        if (this._process)
            return;
        const command = (GLib.getenv('SHOT_OUT') && globalThis.__gooSpectrumTest) || COMMAND;
        if (!GLib.find_program_in_path(command[0]))
            return;
        let process;
        try {
            process = Gio.Subprocess.new(command,
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE | Gio.SubprocessFlags.INHERIT_FDS);
        } catch {
            return;
        }
        this._process = process;
        const cancel = this._cancel = new Gio.Cancellable();
        const stream = new Gio.DataInputStream({base_stream: process.get_stdout_pipe()});
        const read = () => stream.read_line_async(GLib.PRIORITY_DEFAULT_IDLE, cancel, (_, result) => {
            let line;
            try {
                [line] = stream.read_line_finish_utf8(result);
            } catch {
                return;
            }
            if (cancel.is_cancelled())
                return;
            // it ended by itself: flat bars, and the next press of play tries again
            if (line === null)
                return this.stop();
            this._onLine(line);
            read();
        });
        read();
    }

    stop() {
        if (!this._process)
            return;
        this._cancel.cancel();
        this._process.force_exit();
        this._process = null;
        this._onLine(null);
    }
}
