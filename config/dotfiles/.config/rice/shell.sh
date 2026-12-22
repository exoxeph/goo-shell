# >>> rice terminal >>>  (sourced from ~/.bashrc)
# only inside Ghostty; other terminals and editors stay plain bash
if [[ $- == *i* && ${TERM_PROGRAM-} == ghostty ]]; then
  export PATH="$HOME/.local/bin:$PATH"
  [ -f ~/.local/share/blesh/ble.sh ] && source ~/.local/share/blesh/ble.sh --attach=none
  command -v starship >/dev/null && eval "$(starship init bash)"
  command -v atuin >/dev/null && eval "$(atuin init bash)"
  # tell Ghostty the current folder, so new tabs and splits open in it
  __rice_cwd() { printf '\e]7;file://%s%s\e\\' "$HOSTNAME" "${PWD// /%20}"; }
  starship_precmd_user_func=__rice_cwd
  # the card with the mascot, when the window is wide enough for it
  (( $(tput cols) >= 90 )) && fastfetch
  alias keys='printf "%s\n" "Right arrow      take the grey suggestion" "Up arrow         search your history" "Ctrl+Shift+P     every terminal action, searchable" "Ctrl+Shift+T     new tab" "Ctrl+Shift+O     split right" "Ctrl+Shift+E     split down"'
  [[ ${BLE_VERSION-} ]] && ble-attach
fi
# <<< rice terminal <<<
