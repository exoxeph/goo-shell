// SPDX-License-Identifier: GPL-3.0-or-later
// On X11 GNOME must be told which parts take clicks, or the cat's whole layer would. GNOME 50 has no X11 and no such option.
import {PACKAGE_VERSION} from 'resource:///org/gnome/shell/misc/config.js';

export const clicks = on => parseInt(PACKAGE_VERSION) < 50 ? {affectsInputRegion: on} : {};
