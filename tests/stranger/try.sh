#!/bin/bash
# One login on a clean system without goo. usage: tests/stranger/try.sh <new results folder> <distro> <mode>
here=$(dirname "$(realpath "$0")"); mkdir -p "$1"; out=$(realpath "$1"); chmod 777 "$out"
docker run --rm -v "$here:/stranger:ro" --security-opt seccomp=unconfined --security-opt apparmor=unconfined --security-opt systempaths=unconfined --device /dev/dri/renderD128 --shm-size 512m -v "$out:/out" "goo-stranger-$2" \
    bash -c "id stranger >/dev/null 2>&1 || useradd -m -u 4242 -s /bin/bash stranger; bash /stranger/inside.sh case $2 $3 none 1920x1080 default native" > "$out/session.log" 2>&1
