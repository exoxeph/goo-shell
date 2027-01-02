// SPDX-License-Identifier: GPL-3.0-or-later
import {starter, provider, text, row} from '../../host/starter.js';

// °C at which a cat finds the place pleasant, and too much
const WARM = 60, HOT = 85;

export function create(context) {
    let degrees = 0;
    const card = starter(context, ctx => {
        const {body, clear, small, large, empty, guard, face} = ctx;
        provider(ctx, 'barstats@local', source => {
            if (!source?.watchStats)
                return empty('Enable Barstats for readings');
            let fields;
            return source.watchStats(guard(data => {
                degrees = parseFloat(data?.temperature) || 0;
                if (!data) {
                    fields = null;
                    return empty('Waiting for Barstats');
                }
                if (face) {
                    if (!fields) {
                        clear();
                        fields = face(ctx);
                    }
                    return fields(data);
                }
                if (!fields) {
                    clear();
                    const line = row(body);
                    const ram = row(line, true);
                    ram.x_expand = true;
                    fields = {percent: text(ram, '', 'dw-figure')};
                    text(ram, 'Memory');
                    if (!small) {
                        const metrics = row(line, true);
                        for (const name of ['cpu', 'battery', 'temperature'])
                            fields[name] = text(metrics, '');
                    }
                    if (large)
                        fields.ram = text(body, '');
                }
                const labels = {percent: '', cpu: 'CPU   ', ram: 'Memory used   ', battery: 'Battery   ', temperature: 'Core   '};
                for (const [key, label] of Object.entries(fields)) {
                    const value = labels[key] + data[key];
                    if (label.text !== value)
                        label.text = value;
                }
            }));
        });
    });
    return {...card, feel: () => degrees >= HOT ? 'hot' : degrees >= WARM ? 'warm' : null};
}
