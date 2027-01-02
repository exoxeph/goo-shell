// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

// Use the same row packing for the height request and the final allocation.
const ChipLayout = GObject.registerClass(class ChipLayout extends Clutter.LayoutManager {
    gap = 0;

    vfunc_get_preferred_width(_container, _forHeight) {
        // The board chooses the column width independently of the tags.
        return [0, 0];
    }

    vfunc_get_preferred_height(container, forWidth) {
        const height = this._layout(container, forWidth < 0 ? container.natural_width : forWidth);
        return [height, height];
    }

    vfunc_allocate(container, allocation) {
        const bounds = new Clutter.ActorBox();
        this._layout(container, allocation.get_width(), (child, x, y, width, height) => {
            bounds.set_origin(x, y);
            bounds.set_size(width, height);
            child.allocate(bounds);
        });
    }

    _layout(container, available, place) {
        let x = 0;
        let y = 0;
        let rowHeight = 0;
        for (const child of container.get_children()) {
            if (!child.visible)
                continue;
            const [, preferredWidth] = child.get_preferred_width(-1);
            const width = Math.min(Math.ceil(preferredWidth), available);
            if (x > 0 && x + width > available) {
                x = 0;
                y += rowHeight + this.gap;
                rowHeight = 0;
            }
            const [, height] = child.get_preferred_height(width);
            place?.(child, x, y, width, height);
            x += width + this.gap;
            rowHeight = Math.max(rowHeight, height);
        }
        return y + rowHeight;
    }
});

export function chipRows(scale) {
    const layout = new ChipLayout();
    layout.gap = 5 * scale;
    return new St.Widget({
        layout_manager: layout, request_mode: Clutter.RequestMode.HEIGHT_FOR_WIDTH,
        min_width: 0, natural_width: 120 * scale,
    });
}
