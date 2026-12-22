#!/bin/sh
# Rebuilds the login-screen theme (theme.gresource) from src/. Install with ../system.sh (needs admin).
set -eu
cd "$(dirname "$0")/src"
glib-compile-resources --target=../theme.gresource gnome-shell-theme.gresource.xml
echo "built $(cd .. && pwd)/theme.gresource"
