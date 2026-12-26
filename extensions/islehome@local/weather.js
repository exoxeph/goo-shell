// SPDX-License-Identifier: GPL-3.0-or-later
// Home's weather card: a small one in Isle's row, a larger one in the control centre.
import Gio from 'gi://Gio';
import St from 'gi://St';
import {weatherFeed} from './forecast.js';
import {box, card, center, icon, label} from './widgets.js';

const CLOUDS = 'weather-few-clouds-symbolic';

function openWeatherApp() {
    try {
        Gio.DesktopAppInfo.new('org.gnome.Weather.desktop')?.launch([], null);
    } catch (error) {
        console.log('islehome: could not open GNOME Weather (' + error.message + ')');
    }
}

// A box called `style` holding `children`.
function group(style, children, vertical = false) {
    const actor = box(style, vertical);
    children.forEach(child => actor.add_child(child));
    return actor;
}

// The next hours side by side, each with its time, sky and temperature, and `humid` its humidity.
function ahead(count, {style = '', stamp, size, humid = false}) {
    const slots = Array.from({length: count}, () => {
        const slot = {time: label('—', stamp), symbol: icon(CLOUDS, size), temp: label('—', 'ih-title'),
            ...humid && {humidity: label('—', 'ih-humidity')}};
        Object.values(slot).forEach(child => (child.x_align = center));
        return slot;
    });
    const row = group('ih-ahead', slots.map(slot => {
        const column = group(style, Object.values(slot), true);
        column.y_align = center;
        if (!style)
            column.x_align = center;
        return column;
    }));
    const paint = hours => slots.forEach((slot, i) => {
        for (const [key, child] of Object.entries(slot))
            child[key === 'symbol' ? 'icon_name' : 'text'] = hours[i][key];
    });
    return {row, paint};
}

function compact() {
    const city = label('Weather', 'isle-home-caption-label');
    const status = label('Loading…', 'ih-detail');
    const symbol = icon(CLOUDS, 26);
    const temp = label('—', 'isle-home-figure');
    const condition = label('Weather');
    const feels = label('Feels like —', 'isle-home-row-detail');
    const words = group('', [condition, feels], true);
    words.y_align = center;
    const hours = ahead(3, {stamp: 'ih-detail', size: 14});
    const body = group('ih-weather', [group('ih-inner', [city, status]), group('ih-inner', [symbol, temp, words]), hours.row], true);
    function paint(data) {
        symbol.icon_name = data.symbol;
        temp.text = data.temp;
        condition.text = data.condition;
        feels.text = data.feels;
        hours.paint(data.hours);
        status.text = '';
    }
    return {body, paint, status, city};
}

function detailed() {
    const symbol = icon(CLOUDS, 34);
    const temp = label('—', 'ih-temperature');
    temp.x_expand = true;
    const range = label('— / —', 'ih-range');
    const overview = group('ih-overview', [symbol, temp, range]);
    const description = label('Weather', 'ih-condition');
    const name = label('Weather  ·', 'ih-stamp');
    const status = label('Loading…', 'ih-stamp');
    const place = group('ih-location', [icon('find-location-symbolic', 11), name, status]);
    overview.y_expand = place.y_expand = false;
    const hours = ahead(4, {style: 'ih-hour', stamp: 'ih-stamp', size: 18, humid: true});
    const body = group('ih-forecast', [overview, description, place, hours.row], true);
    function paint(data) {
        symbol.icon_name = data.symbol;
        temp.text = data.temp;
        range.text = data.range;
        description.text = data.condition + '  ·  ' + data.feels;
        hours.paint(data.hours);
    }
    const city = {set text(text) {
        name.text = text + '  ·';
    }};
    return {body, paint, status, city};
}

export function weather(centre = false) {
    const {body, ...show} = centre ? detailed() : compact();
    // Clicking the weather opens GNOME Weather, which is also where the city is chosen.
    const button = new St.Button({child: body, can_focus: true, x_expand: true, y_expand: true,
        accessible_name: 'Open GNOME Weather'});
    button.connect('clicked', openWeatherApp);
    return card('weather', button, [weatherFeed({...show, ages: centre})]);
}
