import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

function folders() {
    const home = os.homedir();
    const config = process.env.XDG_CONFIG_HOME || home+'/.config';
    const schema = (process.env.XDG_DATA_HOME || home+'/.local/share')+
        '/gnome-shell/extensions/codepulse@local/schemas';
    let value;
    try {
        const args = fs.existsSync(schema+'/gschemas.compiled') ? ['--schemadir',schema] : [];
        value = execFileSync('gsettings',[...args,'get','org.gnome.shell.extensions.codepulse','repo-folders'],
            {encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:2000});
    } catch {
        try {
            const ini = fs.readFileSync(config+'/glib-2.0/settings/keyfile','utf8');
            const group = ini.split(/^\[/m).find(s=>s.startsWith('org/gnome/shell/extensions/codepulse]'));
            value = group?.match(/^repo-folders\s*=\s*(.+)$/m)?.[1];
        } catch { /* Codepulse is optional. */ }
    }
    if (!value) return [home+'/Projects',home+'/Desktop'];
    return [...value.matchAll(/'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"/g)]
        .map(m => path.resolve((m[1] ?? m[2]).replace(/\\(['"\\])/g,'$1').replace(/^~(?=\/|$)/,home)));
}

// Compare paths only. Session paths never grant file access outside the notes root.
export function currentBoard(boards, cwd, roots) {
    const parents = folders();
    function match(dir) {
        if (!path.isAbsolute(dir)) throw Error('Use an absolute cwd');
        const candidates = new Set();
        for (const parent of parents) {
            const rel = path.relative(parent,dir);
            if (rel === '..' || rel.startsWith('../') || path.isAbsolute(rel)) continue;
            const segments = [path.basename(parent), ...rel.split('/').slice(0,3)];
            for (const b of boards) {
                if ([b.name,...b.aliases].some(n=>segments.some(s=>s.toLowerCase()===n.toLowerCase())))
                    candidates.add(b.name);
            }
        }
        return [...candidates];
    }
    const sessions = cwd ? [cwd] : roots.filter(r=>r.uri?.startsWith('file://')).map(r=>fileURLToPath(r.uri));
    let names = [...new Set(sessions.flatMap(match))];
    if (!cwd && !names.length) names = match(process.cwd());
    return {board:names.length===1 ? names[0] : null, candidates:names};
}
