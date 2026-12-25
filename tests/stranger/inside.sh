#!/bin/bash
# Inside the container. `install <look>` is the real one-command install by a new user; `case ...` logs in once.
set -eu
what=$1; shift
if [ "$(id -u)" = 0 ]; then
    if [ "$what" = case ]; then
        mkdir -p /run/dbus /run/user/4242 /tmp/.X11-unix; chmod 1777 /tmp/.X11-unix
        chown 4242:4242 /run/user/4242 /out; chmod 700 /run/user/4242
        [ -e /dev/dri/renderD128 ] && chmod 666 /dev/dri/renderD128
        printf '<busconfig><policy context="default"><allow own="*"/><allow send_destination="*"/></policy></busconfig>' > /etc/dbus-1/system.d/stranger.conf
        dbus-daemon --system --fork
        python3 -I /stranger/system.py &
        sleep 2
    fi
    exec su stranger -s /bin/bash -c "cd && exec bash /stranger/inside.sh $what $*"
fi
export HOME=/home/stranger LANG=C.UTF-8
# what a person's own session says; without it GNOME forgets the distro's own add-ons
case $(. /etc/os-release; echo "$ID") in
    zorin) export XDG_CURRENT_DESKTOP=zorin:GNOME ;;
    ubuntu) export XDG_CURRENT_DESKTOP=ubuntu:GNOME ;;
    *) export XDG_CURRENT_DESKTOP=GNOME ;;
esac
case $what in
install)
    export GOO_URL=file:///dist
    case $1 in
        goo) dbus-run-session -- sh -c 'cat /dist/get.sh | GOO_YES=1 sh' ;;
        keep) dbus-run-session -- python3 -I /stranger/answer.py look ;;
        bare) dbus-run-session -- python3 -I /stranger/answer.py extras ;;
    esac
    [ -d ~/.local/share/gnome-shell/extensions/goo-shell@local ] ;;
uninstall) # the desktop's own add-ons must be exactly as they were before goo
    export GOO_URL=file:///dist
    dbus-run-session -- bash -c '
        list() { gsettings get org.gnome.shell $1; }
        dconf reset -f /org/gnome/shell/; rm -rf ~/.local/share/goo-shell
        a=$(list enabled-extensions; list disabled-extensions)
        cat /dist/get.sh | GOO_YES=1 sh >/dev/null 2>&1
        [ "$(list enabled-extensions)" != "$(echo "$a" | head -1)" ] || { echo "goo was not switched on"; exit 1; }
        cat /dist/get.sh | GOO_YES=1 sh -s -- uninstall
        b=$(list enabled-extensions; list disabled-extensions)
        echo "before: $a"; echo "after: $b"; [ "$a" = "$b" ]' ;;
case)
    distro=$1 mode=$2 look=$3 size=$4 layout=$5 style=$6
    export XDG_RUNTIME_DIR=/run/user/4242 XDG_SESSION_ID=c1 XDG_SESSION_TYPE=wayland STRANGER_OUT=/out DISTRO=$distro
    mkdir -p ~/.local/share/gnome-shell/extensions ~/.config ~/Desktop ~/Documents ~/Downloads
    cp -r /stranger/stranger@test ~/.local/share/gnome-shell/extensions/
    scale=1; [ "$size" = 3840x2400 ] && scale=2
    cat > ~/.config/monitors.xml <<XML
<monitors version="2"><configuration><logicalmonitor><x>0</x><y>0</y><scale>$scale</scale><primary>yes</primary>
<monitor><monitorspec><connector>Meta-0</connector><vendor>MetaVendor</vendor><product>MetaVirtualMonitor</product><serial>0x00</serial></monitorspec>
<mode><width>${size%x*}</width><height>${size#*x}</height><rate>60.000</rate></mode></monitor></logicalmonitor></configuration></monitors>
XML
    export mode size distro layout style look
    exec dbus-run-session -- bash -c '
        [ -z "${BEFORE:-}" ] || { python3 -I /stranger/layout.py $distro $layout $style; GOO_URL=file:///dist bash /stranger/inside.sh reinstall $BEFORE; }
        python3 -I /stranger/layout.py $distro $layout $style
        if [ "$look" != none ] && [ -z "${FIRST:-}" ]; then
            dconf write /org/gnome/shell/extensions/deskwidgets/coach-seen true
            dconf write /org/gnome/shell/extensions/goo-shell/first-run false
            dconf write /org/gnome/shell/extensions/goo-shell/cheatsheet-seen true
            dconf write /org/gnome/shell/extensions/goo-shell/seen-version "\"99.0.0\""
        fi
        timeout -k 5 170 gnome-shell --headless --wayland --no-x11 --mode=$mode --virtual-monitor $size' ;;
reinstall)
    if [ "$1" = goo ]; then cat /dist/get.sh | GOO_YES=1 sh; else python3 -I /stranger/answer.py look; fi ;;
esac
