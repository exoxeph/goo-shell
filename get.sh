#!/bin/sh
# goo-shell in one command: downloads the small release file (not the repo), checks it and runs tools/setup.sh.
#
#   curl -fsSL https://github.com/exoxeph/goo-shell/releases/latest/download/get.sh | sh
#   curl -fsSL https://github.com/exoxeph/goo-shell/releases/latest/download/get.sh | sh -s -- uninstall
#
# Run it as yourself, not with sudo. Running it again updates.
set -eu

main() {
    base=${GOO_URL:-https://github.com/exoxeph/goo-shell/releases/latest/download}
    home="${XDG_DATA_HOME:-${HOME:?}/.local/share}/goo-shell"
    action=${1:-install}
    [ "$(id -u)" -ne 0 ] || { echo "Run this as yourself, not with sudo." >&2; exit 1; }

    if [ "$action" != uninstall ]; then
        mkdir -p "$home"
        new=$(mktemp -d "$home/download.XXXXXX")
        echo "Downloading goo-shell..."
        curl -fsSL "$base/goo-shell.tar.gz" -o "$new/goo-shell.tar.gz"
        curl -fsSL "$base/goo-shell.tar.gz.sha256" -o "$new/goo-shell.tar.gz.sha256"
        (cd "$new" && sha256sum -c --quiet goo-shell.tar.gz.sha256) || { echo "The download is damaged. Nothing was changed." >&2; exit 1; }
        tar -xzf "$new/goo-shell.tar.gz" -C "$new"
        # keep the copy from last time aside instead of deleting it
        if [ -d "$home/app" ]; then mv -T "$home/app" "$new/previous"; fi
        mv "$new/goo-shell" "$home/app"
    fi
    [ -f "$home/app/tools/setup.sh" ] || { echo "goo-shell was not installed with this command." >&2; exit 1; }

    # piped into sh, stdin is this script: take the answers from the terminal instead
    if [ ! -t 0 ] && (: </dev/tty) 2>/dev/null; then
        exec sh "$home/app/tools/setup.sh" "$action" </dev/tty
    fi
    exec sh "$home/app/tools/setup.sh" "$action"
}

# nothing runs until the whole script has arrived
main "$@"
