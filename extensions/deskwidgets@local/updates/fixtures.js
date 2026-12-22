// Fake check results for unit tests and the headless screenshots (never used for real data).
const sys = (name, source, security = false, arch = 'amd64') => ({name, version: '1', arch, source, security});

const FILLER = ['bash', 'coreutils', 'curl', 'dbus', 'e2fsprogs', 'gnupg2', 'grub2', 'gzip', 'iproute2', 'kmod',
    'less', 'libpng1.6', 'libxml2', 'nano', 'ncurses', 'openssh', 'pam', 'procps', 'rsync', 'sed', 'sudo', 'tar',
    'tzdata', 'util-linux', 'xz-utils'];

export const FIXTURES = {
    zero: now => ({system: [], snap: [], flatpak: [], errors: {}, checkedAt: now - 3 * 60000, via: 'fixture'}),

    // 35 system (2 security, both Brave) + 5 snap + 0 flatpak = 40, the mock-up's rows on top.
    forty: now => ({
        system: [
            sys('brave-browser', 'brave-browser', true),
            sys('brave-keyring', 'brave-browser', true),
            sys('gstreamer1.0-plugins-good', 'gst-plugins-good1.0'),
            sys('gstreamer1.0-plugins-bad', 'gst-plugins-bad1.0'),
            sys('libgstreamer-plugins-bad1.0-0', 'gst-plugins-bad1.0'),
            sys('gstreamer1.0-plugins-ugly', 'gst-plugins-ugly1.0'),
            sys('flatpak', 'flatpak'),
            sys('libflatpak0', 'flatpak'),
            sys('gir1.2-flatpak-1.0', 'flatpak'),
            sys('7zip', '7zip'),
            ...FILLER.map(n => sys(n, n)),
        ],
        snap: ['core22', 'core24', 'firefox', 'gnome-46-2404', 'snapd'].map(name => ({name, version: '1'})),
        flatpak: [],
        errors: {},
        checkedAt: now - 12 * 60000,
        via: 'fixture',
    }),

    error: now => ({
        system: null, snap: null, flatpak: null,
        errors: {system: 'PackageKit and apt both failed', snap: 'snapd not reachable', flatpak: 'network down'},
        checkedAt: now - 60000,
        via: 'fixture',
    }),
};
