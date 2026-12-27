import Gio from 'gi://Gio';

export function append(path, line) {
    const stream = Gio.File.new_for_path(path).append_to(Gio.FileCreateFlags.NONE, null);
    stream.write_all(new TextEncoder().encode(line + '\n'), null);
    stream.close(null);
}
