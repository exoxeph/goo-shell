# Desktop widgets

Right-click the dashboard button or choose **Widget gallery** from a card’s menu.
Choose a size and **Add widget**. **Add another** gives a copy its own settings and position.
Use the copy selector, then **Apply** or **Remove**. Right-click a card and choose **Move widgets**
to drag it. **Done** locks the layout. The original Wi-Fi and Updates switches still work
in both preferences panels. Their saved locations survive switching them off.

## Make a widget

Copy the [template](widget-template) into the widgets directory under
`$XDG_DATA_HOME/goo-shell` (the default data directory is `$HOME/.local/share`).
The final two path components are `widgets/widget-template`. Rename the folder and the
manifest ID together. Use lowercase letters, digits and hyphens, starting with a letter.
Built-in names are reserved. Reopen the gallery to rescan.

* **widget.json** declares API 1, ID, display name, themed icon, kind, supported sizes
  and up to six settings. Each setting has a key, a string or boolean type and a matching
  default. Keep the manifest within 16 KiB and the entry file within 256 KiB.
* **widget.js** exports a synchronous create function. It gets id, size, width in
  logical pixels, settings, preview, openSettings, signals, cancellable and fail. Return a fresh reactive
  St.BoxLayout, width and the two lifecycle methods shown in the example.
  Small is 208 pixels wide. Medium and large are 432 pixels wide. Add vertical detail
  for large. The host measures height, snaps new positions to 16 pixels and owns dragging.
* **setActive** can repeat. Start work only while active, cancel it on false and
  release every resource on destroy, including the actor. Handle asynchronous errors
  with fail(). Keep previews free of side effects. Never block Shell or modify its
  windows. Use signals.on(source, name, callback). The host clears signals and cancels cancellable on teardown.

## Text only

Set kind to "text" and replace widget.js with an executable file named run.
For example, use a shell script with a shebang and `printf 'Hello\n'`.
The host runs it in its folder at activation and on Refresh. It receives WIDGET_SIZE
and WIDGET_SETTINGS (JSON). Print up to 4096 bytes of plain UTF-8 within five seconds.
Avoid background processes. The host stops the direct child when hidden.

## Trust

Only approve code you have reviewed. Modules run inside Shell with your privileges.
Scripts can also read files and run commands. The warning covers the manifest and
entry file. Changes to either require approval again. External dependencies are
outside that check. GJS caches modules, so log out and back in after changing code.
Use **Review**, **Retry** or **Remove** on an error card. No loader can recover from
a module that blocks Shell’s main thread.
