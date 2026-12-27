// Keep links in ordinary details so existing board clients round-trip them.
import {describe, detailLines, metadata} from '../agents/model.js';
import {cards, newCard} from './model.js';

export function githubLink(text) {
    const match = text.match(/https:\/\/github\.com\/([\w-]+\/(?!\.{1,2}\/)[\w.-]+)\/(issues|pull|actions\/runs)\/(\d+)\b/i);
    if (!match) return null;
    const [, repo, kind, number] = match;
    const type = kind.toLowerCase();
    return {url: match[0], path: '/repos/' + repo + '/' + (type === 'pull' ? 'pulls' : type) + '/' + number, type};
}

// A card's own link is a line holding nothing but the URL; one mentioned in a sentence is not it.
export function cardLink(details) {
    for (const line of details.split('\n')) {
        const link = githubLink(line.trim());
        if (link && line.trim().replace(/\/$/, '') === link.url) return link;
    }
    return null;
}

export function linkedCard(model, url) {
    return model.columns.flatMap(cards).find(card =>
        cardLink(describe(card, '').details)?.url.toLowerCase() === url.toLowerCase());
}

export function githubCard({title, labels = [], body, url}) {
    const tags = labels.map(l => (l.name ?? l).trim().replace(/[^\p{L}\p{N}_-]+/gu, '-'));
    const card = newCard([title.replace(/[\r\n]+/g, ' '), ...tags.map(t => '#' + t)].join(' '));
    const text = [url, body].filter(Boolean).join('\n\n').split(/\r\n?|\n/)
        .map(line => metadata('  ' + line) ? '\\' + line : line).join('\n');
    card.details = detailLines([], text);
    return card;
}
