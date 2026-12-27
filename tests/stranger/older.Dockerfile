# GNOME 47 to 50 on a clean Fedora: docker build --build-arg FEDORA=41 (47), 42 (48), 43 (49), 44 (50)
ARG FEDORA
FROM fedora:${FEDORA}
RUN useradd -m goo && dnf -y --refresh upgrade glib2 --exclude='*.i686' >/dev/null && \
    dnf -y install --skip-unavailable --exclude='*.i686' --setopt=install_weak_deps=False gnome-shell mutter gjs glib2 glib2-devel dbus-daemon \
    mesa-dri-drivers mesa-libEGL mesa-libgbm gsettings-desktop-schemas gnome-settings-daemon adwaita-icon-theme rsms-inter-fonts \
    libsoup3 gnome-calculator gnome-text-editor libsecret NetworkManager-libnm upower procps-ng python3 python3-pillow libgweather \
    gnome-shell-extension-background-logo gnome-backgrounds nautilus google-noto-sans-vf-fonts default-fonts \
    google-noto-color-emoji-fonts curl unzip util-linux-script util-linux dconf fontconfig python3-gobject gtk4 libadwaita \
    NetworkManager python3-dbusmock shadow-utils diffutils >/dev/null
