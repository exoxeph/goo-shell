#!/bin/bash
# What a stranger sees on a clean Zorin, Ubuntu or Fedora: installs the release with its own one command, then logs in
# with every layout, screen size and answer. Needs docker. Nothing of this computer's own settings is used.
# usage: tests/stranger/run.sh <results folder> zorin|ubuntu|fedora|gnome47..gnome50 [quick|only]   (only: the cases in $ONLY, one a line)
# Several at once: run tools/package.sh first and set PACKED=1.
# Images: docker build -t goo-stranger-ubuntu -f ubuntu.Dockerfile . (same for fedora); goo-stranger-zorin is the
# filesystem.squashfs of the official Zorin disc image, through `docker import`.
set -u
here=$(dirname "$(realpath "$0")"); repo=$(realpath "$here/../.."); out=$(realpath -m "$1"); distro=$2; how=${3:-full}
base=goo-stranger-$distro; tag=$(id -u)-$$; jobs=${JOBS:-4}
mkdir -p "$out"; [ -n "${PACKED:-}" ] || sh "$repo/tools/package.sh" >/dev/null; rm -rf "$out/dist"; cp -a "$repo/dist" "$out/dist"
common=(-v "$out/dist:/dist:ro" -v "$here:/stranger:ro" --security-opt seccomp=unconfined --security-opt apparmor=unconfined --security-opt systempaths=unconfined)
docker image inspect "$base" >/dev/null || exit 2
made=()
trap 'docker rmi -f "${made[@]}" >/dev/null 2>&1' EXIT
prepare() { # <look>: a clean user, with goo installed as a stranger would
    local box=goo-stranger-$tag-$1
    docker run --name "$box" "${common[@]}" "$base" bash -c "id stranger >/dev/null 2>&1 || useradd -m -u 4242 -s /bin/bash stranger
        [ $1 = none ] || bash /stranger/inside.sh install $1" > "$out/install-$1.log" 2>&1 && echo "PASS install, look: $1" || { echo "FAIL install, look: $1"; tail -5 "$out/install-$1.log"; }
    docker commit "$box" "$box" >/dev/null; docker rm "$box" >/dev/null
}
one() { # <mode> <look> <size> <layout> <style> [VAR=value]
    local name=$2-$3-$4-$5${6:+-${6%%=*}} box=$2 dir
    case ${6:-} in BEFORE=*) box=none ;; esac
    [ "$1" = user ] && [ "$distro" = ubuntu ] && name=$name-plain
    dir=$out/$name; mkdir -p "$dir"; chmod 777 "$dir"
    timeout 420 docker run --rm "${common[@]}" ${6:+-e "$6"} --device /dev/dri/renderD128 --shm-size 512m -v "$dir:/out" "goo-stranger-$tag-$box" \
        bash /stranger/inside.sh case "${distro/gnome??/fedora}" "$1" "$2" "$3" "$4" "$5" > "$dir/session.log" 2>&1
    if [ -n "$(find "$dir" -name '*.png' -empty)" ]; then echo "NO PICTURES $name"; fi
    if grep -qx DONE "$dir/log.txt" 2>/dev/null; then echo "done $name: $(grep -c 'OVERLAP\|OFFSCREEN' "$dir/log.txt") clashes, $(grep -c '^TROUBLE\|^EXTERROR' "$dir/log.txt") trouble"
    else echo "INCOMPLETE $name"; fi
}
sizes='1920x1080 1366x768 3840x2400'
case $distro in
    zorin) mode=zorin layouts='default top full dock touch gnome' ;;
    ubuntu) mode=ubuntu layouts='default bottom floating hide' ;;
    fedora|gnome*) mode=user layouts='default' ;;
esac
for look in none goo keep bare; do prepare $look & done; wait
for look in none goo keep bare; do made+=("goo-stranger-$tag-$look"); done
docker run --rm "${common[@]}" "goo-stranger-$tag-none" bash /stranger/inside.sh uninstall > "$out/uninstall.log" 2>&1 \
    && echo "PASS uninstall leaves the desktop's own add-ons as they were" || { echo "FAIL uninstall"; tail -4 "$out/uninstall.log"; }
list() {
    [ "$how" = only ] && { printf '%s\n' "$ONLY"; return; }
    [ "$how" = quick ] && { echo "$mode goo 1920x1080 default native"; return; }
    for l in $layouts; do
        echo "$mode none 1920x1080 $l native"
        for look in goo keep; do for s in $sizes; do echo "$mode $look $s $l native"; done; done
        echo "$mode keep 1920x1080 $l dark"
        [ "$l" = default ] || for look in goo keep; do echo "$mode $look 1920x1080 $l native BEFORE=$look"; done
    done
    for look in goo keep; do echo "$mode $look 1920x1080 default native FIRST=1"; done
    for l in $layouts; do echo "$mode bare 1920x1080 $l native"; done
    [ $distro = zorin ] && for look in none goo keep; do echo "$mode $look 1920x1080 default native LIVE=1"; done
    [ $distro = ubuntu ] && for look in none goo keep; do echo "user $look 1920x1080 default native"; done
}
while read -r line; do
    while [ "$(jobs -rp | wc -l)" -ge "$jobs" ]; do wait -n; done
    one $line </dev/null &
done < <(list)
wait
