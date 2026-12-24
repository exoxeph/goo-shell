// Matching other apps to the wallpaper's accent: the colour maths and the one careful text edit.

export const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const hexOf = values => '#' + values.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

function luminance(hex) {
    const [r, g, b] = rgb(hex).map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The accent pulled away from near-black and near-white, with the text colour that reads on it. */
export function readable(hex) {
    let colour = hex.toLowerCase();
    for (let i = 0; i < 20 && luminance(colour) < 0.12; i++)
        colour = hexOf(rgb(colour).map(v => v + (255 - v) * 0.12 + 4));
    for (let i = 0; i < 20 && luminance(colour) > 0.6; i++)
        colour = hexOf(rgb(colour).map(v => v * 0.9));
    return {colour, text: luminance(colour) > 0.3 ? '#101010' : '#ffffff'};
}

// Zorin's own theme colours: apps can only have one of these.
export const ZORIN = {Blue: '#15a6f0', Green: '#2eb398', Grey: '#8a8f94', Orange: '#f77e2a', Purple: '#9c5fd9', Red: '#e8495f'};

function hsl(hex) {
    const [r, g, b] = rgb(hex).map(v => v / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const l = (max + min) / 2;
    const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    const h = !d ? 0 : 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
    return {h, s};
}

/** The Zorin theme colour closest in hue. */
export function nearestZorin(hex) {
    const {h, s} = hsl(hex);
    if (s < 0.18)
        return 'Grey';
    const away = name => Math.min(Math.abs(hsl(ZORIN[name]).h - h), 360 - Math.abs(hsl(ZORIN[name]).h - h));
    return Object.keys(ZORIN).filter(n => n !== 'Grey').sort((a, b) => away(a) - away(b))[0];
}

/** 'ZorinBlue-Dark' → the same theme in another of Zorin's colours, or null if it is not a Zorin theme. */
export function zorinTheme(current, accent) {
    const match = current.match(/^Zorin(?:Blue|Green|Grey|Orange|Purple|Red)-(Light|Dark)$/);
    return match ? `Zorin${nearestZorin(accent)}-${match[1]}` : null;
}

const START = '// goo-shell accent: these lines are removed when the switch is off';
const END = '// goo-shell accent: end';

export function vscodeBlock(accent) {
    const {colour, text} = readable(accent);
    const colours = {
        'focusBorder': colour, 'activityBarBadge.background': colour, 'activityBarBadge.foreground': text,
        'button.background': colour, 'button.foreground': text, 'progressBar.background': colour,
        'textLink.foreground': colour, 'editorCursor.foreground': colour, 'selection.background': `${colour}66`,
        'tab.activeBorderTop': colour, 'activityBar.activeBorder': colour, 'panelTitle.activeBorder': colour,
    };
    const lines = Object.entries(colours).map(([key, value]) => `        "${key}": "${value}"`).join(',\n');
    return `\n    ${START}\n    "workbench.colorCustomizations": {\n${lines}\n    },\n    ${END}`;
}

/** The settings text without our lines: byte for byte what was there before. */
export function vscodeRemove(text) {
    const a = text.indexOf(`\n    ${START}`);
    const b = text.indexOf(END, a);
    return a < 0 || b < 0 ? text : text.slice(0, a) + text.slice(b + END.length);
}

/** VS Code's settings with our block added. Throws rather than touch anything of yours. */
export function vscodeAdd(text, accent) {
    const own = vscodeRemove(text);
    if (own.includes('workbench.colorCustomizations'))
        throw Error('Your VS Code settings already set their own colours');
    const open = own.match(/^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*\{/);
    if (!open)
        throw Error('Could not read your VS Code settings safely');
    const at = open[0].length;
    return own.slice(0, at) + vscodeBlock(accent) + own.slice(at);
}
