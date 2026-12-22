#!/bin/sh
# run as root: adds the clock, weather, mascot and notch to the login screen
set -e
here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd -P)
rm -rf /usr/share/gnome-shell/extensions/lockrice-greeter@local
cp -r "$here/lockrice-greeter@local" /usr/share/gnome-shell/extensions/
chown -R root:root /usr/share/gnome-shell/extensions/lockrice-greeter@local
chmod -R u=rwX,go=rX /usr/share/gnome-shell/extensions/lockrice-greeter@local
printf "[org/gnome/shell]\nenabled-extensions=['lockrice-greeter@local']\n" > /usr/share/gdm/dconf/95-lockrice
# the login screen shows the weather for the city set in GNOME Weather by the person running this
uid=${PKEXEC_UID:-$(id -u "${SUDO_USER:-root}")}
user=$(id -nu "$uid")
home=$(getent passwd "$user" | cut -d: -f6)
city=$(runuser -u "$user" -- env HOME="$home" dconf read /org/gnome/shell/weather/locations 2>/dev/null || true)
if [ -n "$city" ] && [ "$city" != "@av []" ]; then
    printf "\n[org/gnome/shell/weather]\nlocations=%s\n" "$city" >> /usr/share/gdm/dconf/95-lockrice
fi
chmod 644 /usr/share/gdm/dconf/95-lockrice
/usr/share/gdm/generate-config
