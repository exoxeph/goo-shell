#!/bin/sh
# Run as root (e.g. pkexec greeter/system.sh): installs the login-screen theme and the login-screen add-on.
# Nothing here overwrites files owned by Zorin or GNOME packages: the theme goes to /usr/local and is selected through
# the gdm-theme.gresource alternative; the add-on gets its own folder.
set -eu
here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd -P)
sh "$here/gdm-theme/build.sh"
install -D -m644 "$here/gdm-theme/theme.gresource" /usr/local/share/gdm-cat/theme.gresource
update-alternatives --install /usr/share/gnome-shell/gdm-theme.gresource gdm-theme.gresource /usr/local/share/gdm-cat/theme.gresource 30
# "manual": package updates can no longer switch the login theme
update-alternatives --set gdm-theme.gresource /usr/local/share/gdm-cat/theme.gresource
sh "$here/install.sh"
