import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {parse, template, serialize, cards, insert, ensure, complete} from '../board/model.js';
import {valid, identity, identify, setWorking} from './model.js';

export const date = (d = new Date()) => new Date(+d - d.getTimezoneOffset()*60000).toISOString().slice(0,10);
export function store(root) {
    if (!path.isAbsolute(root)) throw Error('Absolute notes folder required');
    fs.mkdirSync(root, {recursive:true, mode:0o700});
    root = fs.realpathSync(root);
    function file(name, create = false) {
        let p = root;
        for (const part of name.split('/')) {
            if (!part || ['.','..'].includes(part)) throw Error('Unsafe path');
            if (create) fs.mkdirSync(p, {recursive:true, mode:0o700});
            p = path.join(p, part);
            const st = fs.lstatSync(p,{throwIfNoEntry:false});
            if (st && !(st.isDirectory() || st.isFile() && st.nlink === 1)) throw Error('Unsafe file');
        }
        return p;
    }
    function read(name, fallback) {
        const p = file(name);
        return fallback !== undefined && !fs.existsSync(p) ? fallback : fs.readFileSync(p,'utf8');
    }
    function write(name, text, old) {
        const dest = file(name,true);
        const tmp = dest+'.'+randomUUID();
        fs.writeFileSync(tmp,text,{flag:'wx', mode:0o600});
        try {
            if (old !== undefined && read(name,'') !== old) throw Error('Changed on disk, retry');
            fs.renameSync(tmp,dest);
        } finally { fs.rmSync(tmp,{force:true}); }
    }
    // Only a real picture is copied, so this cannot carry anything else into the notes.
    function attach(source) {
        if (!path.isAbsolute(source)) throw Error('Give the full path of the picture');
        const st = fs.statSync(source);
        if (!st.isFile() || st.size > 20 * 1024 * 1024) throw Error('Not a picture file under 20 MB');
        const bytes = fs.readFileSync(source);
        const hex = bytes.subarray(0, 12).toString('hex');
        const ext = hex.startsWith('89504e470d0a1a0a') ? 'png' : hex.startsWith('ffd8ff') ? 'jpg'
            : hex.startsWith('47494638') ? 'gif'
                : hex.startsWith('52494646') && hex.slice(16) === '57454250' ? 'webp' : null;
        if (!ext) throw Error('Not a PNG, JPEG, GIF or WebP picture');
        const name = 'agent-' + randomUUID() + '.' + ext;
        fs.writeFileSync(file('notes/attachments/' + name, true), bytes, {flag:'wx', mode:0o600});
        return name;
    }
    function board(name, fn) {
        if (!valid(name)) throw Error('Invalid board');
        const key = 'boards/'+name+'.md';
        // Serialize the read/modify/write section between concurrent MCP clients.
        const lock = file(key + '.lock', true);
        for (let i = 0; ; i++) {
            try {
                fs.writeFileSync(lock, String(process.pid), {flag:'wx', mode:0o600});
                break;
            } catch (e) {
                if (e.code !== 'EEXIST' || i >= 100) throw e;
                try {
                    const owner = Number(fs.readFileSync(lock));
                    if (owner > 0) process.kill(owner, 0);
                } catch (err) {
                    if (err.code === 'ESRCH') fs.rmSync(lock, {force:true});
                }
                Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
            }
        }
        try {
            const old = read(key,'');
            const b = parse(old || template);
            for (const col of b.columns)
                for (const card of cards(col)) identify(card, randomUUID);
            const result = fn(b);
            const next = serialize(b);
            if (next !== old) write(key,next,old);
            return result;
        } finally { fs.unlinkSync(lock); }
    }
    function activity(name, event) {
        if (!valid(name)) throw Error('Invalid board');
        fs.appendFileSync(file('boards/.activity/'+name+'.jsonl',true),
            JSON.stringify({time:Date.now(),board:name,...event})+'\n',{mode:0o600});
    }
    return {file, read, write, board, activity, attach};
}
export function find(b, id) {
    const found = b.columns.flatMap(col => cards(col).filter(c => identity(c) === id).map(card => ({col,card})));
    if (found.length !== 1) throw Error('Use a unique card ID from read_board');
    return found[0];
}
export function move(b, entry, name) {
    const {col,card}=entry;
    if (name !== col.name) {
        col.items.splice(col.items.indexOf(card),1);
        entry.col=ensure(b,name);
        insert(entry.col,card);
    }
    if (name !== 'Doing') setWorking(card,null);
    complete(card,name === 'Done',date());
    if (name === 'Doing') card.status = '/';
    if (name === 'Blocked') card.status = '!';
}
