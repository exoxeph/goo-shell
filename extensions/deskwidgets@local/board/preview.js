import {detailsText} from '../agents/model.js';
import {parse} from '../notes/markdown.js';
import {lines} from '../notes/prose.js';

export function preview(card) {
    const text = detailsText(card.details);
    const tasks = parse(text).filter(b => b.checked != null);
    const image = /!\[[^\]\n]*\]\(([^)\s]+\.(?:png|jpe?g|webp|gif))\)/i;
    const picture = text.match(image)?.[1];
    const words = text.split('\n').map(line => line.replace(new RegExp(image, 'gi'), '')).join('\n');
    const sentence = text => lines(text).find(line => !line.code && line.plain.trim())?.plain.trim();
    // a heading like "Outcome" says nothing by itself: only when there is nothing else
    const first = sentence(parse(words).filter(b => b.type !== 'heading').map(b => b.raw).join('\n')) ?? sentence(words) ?? '';
    const chars = Array.from(first);
    return {...picture && {picture}, summary: chars.length > 72 ? chars.slice(0, 71).join('') + '…' : first,
        total: tasks.length, done: tasks.filter(b => b.checked).length};
}
