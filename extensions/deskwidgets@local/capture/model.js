export function route(value) {
    const line = value.trim().replace(/[\r\n]+/g, ' ');
    const match = /^(t|@(?!@)[^\s/]+)\s+(.+)$/.exec(line);
    if (!match)
        return {text: line};
    return {board: match[1] === 't' ? 'personal' : match[1].slice(1), text: match[2]};
}

export const prepend = (old, time, text) => `- ${time} ${text}\n${old}`;
