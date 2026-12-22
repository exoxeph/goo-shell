import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Signals} from '../signals.js';

export class Privacy {
    handles = new Map();
    signals = new Signals();
    constructor(changed) {
        const controller = global.backend.get_remote_access_controller?.();
        const track = handle => {
            if (!handle || handle.isRecording || this.handles.has(handle))
                return;
            const signals = new Signals();
            signals.on(handle, 'stopped', () => {
                signals.clear();
                this.handles.delete(handle);
                changed(this.handles.size > 0);
            });
            this.handles.set(handle, signals);
            changed(true);
        };
        if (controller)
            this.signals.on(controller, 'new-handle', (_, handle) => track(handle));
        try {
            const existing = Main.panel.statusArea?.screenSharing?._handles;
            if (existing instanceof Set)
                existing.forEach(track);
        } catch (e) {
            console.debug('Dashboard share indicator unavailable', e.message);
        }
    }
    destroy() {
        this.signals.clear();
        for (const signals of this.handles.values())
            signals.clear();
        this.handles.clear();
    }
}
