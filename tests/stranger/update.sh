#!/bin/bash
# Updates the public release to this one inside a running desktop, on a clean system, then logs in again.
# usage: tests/stranger/update.sh <new results folder> zorin|ubuntu|fedora|gnome47..gnome50 [from version, default 0.0.2]
# from version "here": this one, installed over itself (0.0.2 does not install on GNOME 47 to 50)
set -eu
if [ "$1" = inside ]; then
    . /etc/os-release
    if [ "$(id -u)" = 0 ]; then
        mkdir -p /run/dbus /run/user/4242 /tmp/.X11-unix; chmod 1777 /tmp/.X11-unix
        id stranger >/dev/null 2>&1 || useradd -m -u 4242 -s /bin/bash stranger
        chown 4242:4242 /run/user/4242 /out; chmod 700 /run/user/4242; chmod 666 /dev/dri/renderD128
        printf '<busconfig><policy context="default"><allow own="*"/><allow send_destination="*"/></policy></busconfig>' > /etc/dbus-1/system.d/stranger.conf
        dbus-daemon --system --fork; python3 -I /stranger/system.py & sleep 2
        exec su stranger -s /bin/bash -c "cd && exec bash /stranger/update.sh inside $2"
    fi
    export HOME=/home/stranger LANG=C.UTF-8 XDG_RUNTIME_DIR=/run/user/4242 XDG_SESSION_ID=c1 XDG_SESSION_TYPE=wayland STRANGER_OUT=/out
    case $ID in zorin) mode=zorin; export XDG_CURRENT_DESKTOP=zorin:GNOME ;; ubuntu) mode=ubuntu; export XDG_CURRENT_DESKTOP=ubuntu:GNOME ;; *) mode=user; export XDG_CURRENT_DESKTOP=GNOME ;; esac
    export mode
    if [ "$2" = here ]; then dbus-run-session -- sh -c 'cat /dist/get.sh | GOO_URL=file:///dist GOO_YES=1 sh'
    else dbus-run-session -- sh -c "curl -fsSL https://github.com/exoxeph/goo-shell/releases/download/$2/get.sh | GOO_URL=https://github.com/exoxeph/goo-shell/releases/download/$2 GOO_YES=1 sh"; fi
    cp -r /stranger/update@test ~/.local/share/gnome-shell/extensions/
    export FROM=$2
    for ROUND in update again later; do
        export ROUND
        dbus-run-session -- bash -c '
            list=$(gsettings get org.gnome.shell enabled-extensions)
            case $list in *update@test*) ;; *) gsettings set org.gnome.shell enabled-extensions "${list%]}, '"'update@test'"']" ;; esac
            timeout -k 5 150 gnome-shell --headless --wayland --no-x11 --mode=$mode --virtual-monitor 1920x1080' \
            > /out/$ROUND.log 2>&1 || echo "FAIL $ROUND: the desktop ended with $?" >> /out/log.txt
        # the number can be the same before and after, so look at the files themselves
        mkdir -p ~/package && tar -xzf /dist/goo-shell.tar.gz -C ~/package
        for d in ~/package/goo-shell/extensions/*/; do diff -rq -x tests -x gschemas.compiled "$d" ~/.local/share/gnome-shell/extensions/"$(basename "$d")"; done > /out/$ROUND-files.txt 2>&1 || true
        if [ -s /out/$ROUND-files.txt ]; then echo "FAIL $ROUND: the add-ons are not the ones in the package"; else echo "PASS $ROUND: the add-ons are the ones in the package"; fi >> /out/log.txt
    done
    exit
fi
here=$(dirname "$(realpath "$0")"); repo=$(realpath "$here/../.."); out=$(realpath -m "$1")
mkdir -p "$out"; dist=$(mktemp -d); trap 'rm -rf -- "${dist:?}"' EXIT; cp -a "$repo/dist/." "$dist/"; chmod 755 "$dist"; chmod 777 "$out"
timeout 800 docker run --rm -v "$dist:/dist:ro" -v "$here:/stranger:ro" -v "$out:/out" --device /dev/dri/renderD128 --shm-size 512m \
    --security-opt seccomp=unconfined --security-opt apparmor=unconfined --security-opt systempaths=unconfined \
    "goo-stranger-$2" bash /stranger/update.sh inside "${3:-0.0.2}" > "$out/install.log" 2>&1 || true
for round in update again later; do grep -qx "DONE $round" "$out/log.txt" || echo "FAIL $round: did not finish"; done
grep -E "PASS|FAIL|version" "$out/log.txt"
