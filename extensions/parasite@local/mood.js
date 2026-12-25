// How the creature feels, shared by the parts: its strength (a setting), tiredness (a low battery), and whether it is
// busy swallowing something at the island.
export const mood = {
    power: 0.6,         // 0 off, 0.6 subtle, 1 full: how far every reaction goes
    pace: 1,            // slower when tired
    droop: 1,           // and hanging lower
    swallowing: false,  // the island's own drips sit this out
};

export function setStrength(name) {
    mood.power = {off: 0, subtle: 0.6, full: 1}[name] ?? 0.6;
}

export function setTired(tired) {
    mood.pace = tired ? 0.62 : 1;
    mood.droop = tired ? 1.35 : 1;
}
