// St.BoxLayout's way of saying "top to bottom" differs between GNOME 46 and 51.
import Clutter from 'gi://Clutter';
import St from 'gi://St';

export const VERTICAL = 'orientation' in St.BoxLayout.prototype
    ? {orientation: Clutter.Orientation.VERTICAL} : {vertical: true};
