// How the creature feels, shared by the parts: its strength (a setting), tiredness (a low battery), and whether it is
// busy swallowing something at the island.
export const mood = {
    power: 0.6,         // 0 off, 0.6 subtle, 1 full: how far every reaction goes
    pace: 1,            // slower when tired
    droop: 1,           // and hanging lower
    hurry: 1.4,         // the speed setting: how much quicker than Isle's own springs
    light: false,       // no strands and no ripple, for slower computers
    swallowing: false,  // the island's own drips sit this out
    webbed: false,      // and this: Venom has the island
    venom: false,       // Venom, not Lite
    seize: null,        // Venom's own way for Alt+Tab: (its popup, about to show) => whether it took that
    own: new Set(),     // Venom's own ways for some menus: (menu, whether it opened) => whether it took that
    hung: null,         // Venom's own way for dialogs: (dialog, its box, whether it opens) => whether it took that
    apps: null,         // Venom's own way for app windows: (window actor, whether it closes) => whether it took that
};

export function setStrength(name) {
    mood.power = {off: 0, subtle: 0.6, full: 1}[name] ?? 0.6;
}

export function setStyle(name) {
    mood.venom = name === 'venom';
}

export function setTired(tired) {
    mood.pace = tired ? 0.62 : 1;
    mood.droop = tired ? 1.35 : 1;
}

export function setSpeed(name) {
    mood.hurry = {calm: 1, normal: 1.4, fast: 2, light: 2}[name] ?? 1.4;
    mood.light = name === 'light';
}
