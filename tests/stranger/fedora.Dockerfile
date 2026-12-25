FROM goo-gnome51
RUN dnf -y install --exclude='*.i686' gnome-shell-extension-background-logo gnome-backgrounds f45-backgrounds-gnome nautilus gnome-text-editor google-noto-sans-vf-fonts google-noto-color-emoji-fonts curl unzip util-linux-script util-linux dconf fontconfig python3-gobject gtk4 libadwaita upower NetworkManager python3-dbusmock procps-ng shadow-utils dbus-daemon >/dev/null
