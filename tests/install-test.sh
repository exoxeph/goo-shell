#!/bin/sh
# Tests the one-command install on a clean system. Needs docker and network.
# usage: tests/install-test.sh ubuntu|fedora
set -eu
repo=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
sh "$repo/tools/package.sh" >/dev/null
case "${1-}" in
    ubuntu) image=ubuntu:24.04
        prep='export DEBIAN_FRONTEND=noninteractive; apt-get update -qq && apt-get install -y -qq --no-install-recommends gnome-shell gjs dconf-cli dbus dbus-user-session curl ca-certificates fontconfig libglib2.0-bin unzip bsdutils >/dev/null' ;;
    fedora) image=goo-gnome51; prep='true' ;;
    *) echo "usage: tests/install-test.sh ubuntu|fedora" >&2; exit 2 ;;
esac
docker run --rm -v "$repo/dist:/dist:ro" -v "$repo/tests/install-inside.sh:/inside.sh:ro" "$image" sh -c "$prep
    useradd -m tester
    su tester -c 'cd && dbus-run-session -- sh /inside.sh'"
