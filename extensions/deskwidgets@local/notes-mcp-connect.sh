#!/bin/sh
# Invoke only after the user approves connecting both clients.
set -eu
umask 077
export PATH="$HOME/.local/bin:$PATH"
node=/usr/bin/node
server="$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd -P)/notes-mcp"
notes=${1:-"$HOME/Notes"}
case "$notes" in /*) ;; *) echo 'Use an absolute notes directory' >&2; exit 1;; esac
test -x "$node" && test -f "$server" || exit 1
command -v claude >/dev/null
claude_file="$HOME/.claude.json"
codex_file="$HOME/.codex/config.toml"
stamp=$(date +%Y%m%d-%H%M%S-%N)
for file in "$claude_file" "$codex_file"; do
    test -f "$file" && test ! -L "$file" || { echo "Missing or linked config: $file" >&2; exit 1; }
    backup="$file.dashboard-$stamp.bak"
    cp -- "$file" "$backup"
    chmod 600 "$backup"
    printf 'Backup %s\n' "$backup"
done
claude mcp add --scope user notes -- "$node" "$server" "$notes"
"$node" --input-type=module - "$codex_file" "$server" "$notes" <<'JS'
import fs from 'node:fs';
const [file,server,notes]=process.argv.slice(2);
const old=fs.readFileSync(file,'utf8');
if (/^\s*\[\s*["']?mcp_servers["']?\s*\.\s*["']?notes["']?\s*\]/m.test(old)) {
    console.log('Codex notes entry already exists. Left unchanged.');
} else {
    const next=old+'\n[mcp_servers.notes]\ncommand = "/usr/bin/node"\nargs = '+JSON.stringify([server,notes])+'\n';
    const tmp=file+'.notes-'+process.pid;
    fs.writeFileSync(tmp,next,{flag:'wx',mode:0o600});
    try {
        if (fs.readFileSync(file,'utf8')!==old) throw Error('Codex configuration changed during registration');
        fs.renameSync(tmp,file);
    } finally { fs.rmSync(tmp,{force:true}); }
}
JS
