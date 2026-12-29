#!/bin/bash
# The add-ons' own checks (tests/shell-shot.sh, tests/pods.sh) on a clean Fedora with GNOME 51, or another image.
# STAGE=1 tests the add-ons of this working copy instead of the ones in dist/.
# usage: tests/stranger/checks.sh <new results folder> fedora scenario...    ("pods" runs tests/pods.sh)
set -eu
if [ "$1" = inside ]; then
    shift
    if [ "$(id -u)" = 0 ]; then
        mkdir -p /run/dbus /run/user/4242 /tmp/.X11-unix; chmod 1777 /tmp/.X11-unix
        id stranger >/dev/null 2>&1 || useradd -m -u 4242 -s /bin/bash stranger
        chown 4242:4242 /run/user/4242 /out; chmod 666 /dev/dri/renderD128
        printf '<busconfig><policy context="default"><allow own="*"/><allow send_destination="*"/></policy></busconfig>' > /etc/dbus-1/system.d/stranger.conf
        dbus-daemon --system --fork; python3 -I /repo/tests/stranger/system.py & sleep 2
        command -v cmp >/dev/null || dnf -qy install diffutils >/dev/null 2>&1
        cp /repo/.walls/* /usr/share/backgrounds/ 2>/dev/null || true
        exec su stranger -s /bin/bash -c "cd && exec bash /repo/tests/stranger/checks.sh inside $*"
    fi
    export HOME=/home/stranger USER=stranger LANG=C.UTF-8 XDG_RUNTIME_DIR=/run/user/4242 XDG_CURRENT_DESKTOP=GNOME SHOT_MODE=user GOO_URL=file:///repo/dist
    mkdir -p ~/Desktop ~/Downloads ~/Documents
    dbus-run-session -- bash -c 'cat /repo/dist/get.sh | GOO_YES=1 sh; for k in deskwidgets/coach-seen=true goo-shell/first-run=false; do dconf write /org/gnome/shell/extensions/${k%=*} ${k#*=}; done
        for s in "$@"; do
            if [ $s = pods ]; then bash /repo/tests/pods.sh > /out/pods.txt 2>&1 || echo "FAIL pods.sh ended with $?" >> /out/pods.txt; cp -r "$(head -1 /out/pods.txt)" /out/pods; chmod -R a+rX /out/pods; continue; fi
            SHOT_SCENARIO=$s SHOT_TIMEOUT=240 bash /repo/tests/shell-shot.sh /out/$s > /out/$s.txt 2>&1 || true
        done' - "$@"
    exit
fi
repo=$(realpath "$(dirname "$(realpath "$0")")/../.."); out=$(realpath -m "$1"); image=goo-stranger-$2; shift 2
mkdir -p "$out"; chmod 777 "$out"; copy=$(mktemp -d); trap 'rm -rf -- "${copy:?}"' EXIT
tar -C "$repo" --exclude=./.git -c . | tar -C "$copy" -x; chmod 755 "$copy"
# widget-sets switches between pictures in this folder; Fedora has none directly in it
mkdir "$copy/.walls"; find /usr/share/backgrounds -maxdepth 1 -name "*.jpg" -size -6M | sort | head -5 | xargs -r cp -t "$copy/.walls"
timeout 580 docker run --rm ${STAGE:+-e STAGE=/repo/extensions} -v "$copy:/repo:ro" -v "$out:/out" --device /dev/dri/renderD128 --shm-size 512m --security-opt seccomp=unconfined \
    --security-opt apparmor=unconfined --security-opt systempaths=unconfined "$image" bash /repo/tests/stranger/checks.sh inside "$@" > "$out/run.log" 2>&1 || true
bad=0
for s in "$@"; do
    log=$out/$s/log.txt; [ $s = pods ] && log=$out/pods.txt
    echo "$s: $(grep -c '^PASS' "$log" 2>/dev/null || true) pass, $(grep -c '^FAIL' "$log" 2>/dev/null || true) fail"; grep '^FAIL' "$log" 2>/dev/null || true
    if grep -q 'CRITICAL.*shader' "$out/$s/shell.log" 2>/dev/null; then echo 'FAIL the graphics card did not get all the numbers'; bad=1; fi
    if ! grep -q '^PASS' "$log" 2>/dev/null || { [ $s != pods ] && ! grep -q '^end ' "$log"; } || grep -q '^FAIL' "$log"; then bad=1; fi
done
exit $bad
