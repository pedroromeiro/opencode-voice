#!/usr/bin/env bash
# Installs opencode-voice for OpenCode on Linux, WSL2, and macOS.
#
#   curl -fsSL https://raw.githubusercontent.com/pedroromeiro/opencode-voice/main/install.sh | bash
#
# Safe to run again: it updates the plugin and keeps existing keys and settings.

set -euo pipefail

REPO="https://github.com/pedroromeiro/opencode-voice.git"
INSTALL_DIR="${OPENCODE_VOICE_DIR:-$HOME/.local/share/opencode-voice}"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"
ASSUME_YES=0
SKIP_DEPS=0

usage() {
  cat <<'USAGE'
Usage: install.sh [options]

  --dir PATH    Where to download the plugin (default ~/.local/share/opencode-voice)
  --yes         Don't ask anything: install dependencies, keep keys already set
  --skip-deps   Don't install system packages
  --help        Show this help

Run from inside a clone of the repository, it uses that folder instead.
USAGE
}

info() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33mwarning:\033[0m %s\n' "$*" >&2; }
die() {
  printf '\033[1;31merror:\033[0m %s\n' "$*" >&2
  exit 1
}
has() { command -v "$1" >/dev/null 2>&1; }
is_wsl() { [ -n "${WSL_DISTRO_NAME:-}${WSL_INTEROP:-}" ]; }
# stdin is the script itself under "curl | bash", so questions use the terminal.
can_ask() { [ "$ASSUME_YES" = 0 ] && { : </dev/tty; } 2>/dev/null; }

confirm() {
  [ "$ASSUME_YES" = 1 ] && return 0
  can_ask || return 1
  local answer
  printf '%s [Y/n] ' "$1" >/dev/tty
  read -r answer </dev/tty
  case "$answer" in [nN]*) return 1 ;; *) return 0 ;; esac
}

run_as_root() {
  if [ "$(id -u)" = 0 ]; then
    "$@"
  elif has sudo; then
    sudo "$@"
  else
    die "root access is needed to run: $*"
  fi
}

install_packages() {
  if [ "$(uname -s)" = Darwin ]; then
    has brew || die "Homebrew is needed to install: $* (https://brew.sh)"
    brew install "$@"
  elif has apt-get; then
    run_as_root apt-get update
    run_as_root apt-get install -y "$@"
  elif has dnf; then
    run_as_root dnf install -y "$@"
  elif has pacman; then
    run_as_root pacman -S --needed --noconfirm "$@"
  else
    die "install these with your package manager, then run this again: $*"
  fi
}

ensure_dependencies() {
  has opencode || [ -x "$HOME/.opencode/bin/opencode" ] ||
    warn "OpenCode was not found. Install it from https://opencode.ai/docs/"
  if [ "$SKIP_DEPS" = 1 ]; then return; fi

  local missing=()
  has git || missing+=(git)
  if [ "$(uname -s)" = Darwin ]; then
    has sox || missing+=(sox)
  elif ! has ffmpeg && ! has sox; then
    missing+=(ffmpeg)
  fi
  if [ "${#missing[@]}" -gt 0 ]; then
    confirm "Install missing packages: ${missing[*]}?" ||
      die "missing packages: ${missing[*]}"
    install_packages "${missing[@]}"
  fi

  if is_wsl && ! has ffplay.exe; then
    if has powershell.exe && confirm "Install ffmpeg on Windows too, for reliable sound?"; then
      powershell.exe -NoProfile -Command \
        "winget install --id Gyan.FFmpeg --exact --accept-source-agreements --accept-package-agreements" \
        </dev/null || warn "could not install ffmpeg on Windows; run: winget install Gyan.FFmpeg"
      warn "close every WSL window before starting OpenCode, so ffplay.exe is found"
    else
      warn "speech may cut out on WSL2 without ffmpeg on Windows: winget install Gyan.FFmpeg"
    fi
  fi
}

download_plugin() {
  local here=""
  if [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then
    here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  fi
  if [ -n "$here" ] && [ -f "$here/index.js" ] && [ -f "$here/lib/gemini-live.js" ]; then
    INSTALL_DIR="$here"
    info "Using the plugin in $INSTALL_DIR"
  elif [ -d "$INSTALL_DIR/.git" ]; then
    info "Updating $INSTALL_DIR"
    git -C "$INSTALL_DIR" pull --ff-only
  elif [ -e "$INSTALL_DIR" ]; then
    die "$INSTALL_DIR already exists and is not a clone; choose another with --dir"
  else
    info "Downloading to $INSTALL_DIR"
    git clone --depth 1 "$REPO" "$INSTALL_DIR"
    INSTALL_DIR="$(cd "$INSTALL_DIR" && pwd)"
  fi
}

save_key() {
  local name="$1" label="$2" file="$CONFIG_DIR/voice.env" value="" saved=0
  if [ -f "$file" ] && grep -q "^export $name=" "$file"; then saved=1; fi
  if can_ask; then
    if [ "$saved" = 1 ]; then
      printf '%s (Enter keeps the saved one): ' "$label" >/dev/tty
    elif [ -n "${!name:-}" ]; then
      printf '%s (Enter uses %s from this terminal): ' "$label" "$name" >/dev/tty
    else
      printf '%s (hidden while typing, Enter to skip): ' "$label" >/dev/tty
    fi
    read -rs value </dev/tty
    printf '\n' >/dev/tty
  fi
  if [ -z "$value" ]; then
    if [ "$saved" = 1 ]; then return; fi
    value="${!name:-}"
  fi
  if [ -z "$value" ]; then
    warn "$name is not set. Add it later to $file"
    return
  fi
  local rest=""
  if [ -f "$file" ]; then rest="$(grep -v "^export $name=" "$file" || true)"; fi
  (
    umask 077
    {
      if [ -n "$rest" ]; then printf '%s\n' "$rest"; fi
      printf 'export %s=%q\n' "$name" "$value"
    } >"$file"
  )
  chmod 600 "$file"
}

load_keys_in_shell() {
  local file="$CONFIG_DIR/voice.env" rc
  [ -f "$file" ] || return 0
  case "$(basename "${SHELL:-bash}")" in
    zsh) rc="${ZDOTDIR:-$HOME}/.zshrc" ;;
    bash) if [ "$(uname -s)" = Darwin ]; then rc="$HOME/.bash_profile"; else rc="$HOME/.bashrc"; fi ;;
    *)
      warn "load the keys in your shell before starting OpenCode: $file"
      return
      ;;
  esac
  if [ -f "$rc" ] && grep -q 'opencode/voice\.env' "$rc"; then return; fi
  printf '\n# opencode-voice\n[ -f "%s" ] && . "%s"\n' "$file" "$file" >>"$rc"
  info "Keys will be loaded from $rc"
}

# shellcheck disable=SC2016 # Python, not shell
MERGE_PY='
import json, os, sys

path, package = sys.argv[1:3]
config = {}
if os.path.exists(path):
    with open(path, encoding="utf-8") as f:
        config = json.loads(f.read() or "{}")
google = "https://generativelanguage.googleapis.com/v1beta"
defaults = {
    "endpoint": google + "/openai",
    "model": "gemini-3.5-flash-lite",
    "apiKeyEnv": "GEMINI_API_KEY",
    "sttEndpoint": google,
    "sttModel": "gemini-3.5-flash-lite",
    "sttApiKeyEnv": "GEMINI_API_KEY",
    "sttLiveModel": "gemini-transcribe-live-1",
    "ttsEndpoint": "https://api.fish.audio/v1",
    "ttsModel": "s2-pro",
    "ttsApiKeyEnv": "FISHAUDIO_API_KEY",
}

def name(plugin):
    value = plugin.get("package", "") if isinstance(plugin, dict) else plugin
    return value.replace("\\", "/").rstrip("/").split("/")[-1].split("@")[0]

config.setdefault("$schema", "https://opencode.ai/v2/cli.json")
config.setdefault("keybinds", {}).setdefault("session.rename", "none")
plugins = config.setdefault("plugins", [])
entry = {"package": package, "options": defaults}
for i, plugin in enumerate(plugins):
    if name(plugin) == "opencode-voice":
        # Settings the user already chose win; a fully configured entry is kept.
        if isinstance(plugin, dict) and plugin.get("options"):
            entry = {**plugin, "package": package}
        plugins[i] = entry
        break
else:
    plugins.append(entry)
with open(path + ".tmp", "w", encoding="utf-8") as f:
    json.dump(config, f, indent=2, ensure_ascii=False)
    f.write("\n")
os.replace(path + ".tmp", path)
'

configure_opencode() {
  local file="$CONFIG_DIR/cli.json"
  has python3 || die "python3 is needed to edit $file safely"
  if [ -f "$file" ]; then cp -p "$file" "$file.bak-opencode-voice"; fi
  python3 -c "$MERGE_PY" "$file" "$INSTALL_DIR" ||
    die "could not edit $file, so it was left unchanged. See the README to configure it by hand"
  info "Configured $file"
}

main() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --dir)
        [ $# -ge 2 ] || die "--dir needs a path"
        INSTALL_DIR="$2"
        shift
        ;;
      --yes) ASSUME_YES=1 ;;
      --skip-deps) SKIP_DEPS=1 ;;
      --help)
        usage
        exit 0
        ;;
      *) die "unknown option: $1 (see --help)" ;;
    esac
    shift
  done

  ensure_dependencies
  download_plugin
  mkdir -p "$CONFIG_DIR"
  info "API keys: https://aistudio.google.com and https://fish.audio"
  save_key GEMINI_API_KEY "Gemini API key"
  save_key FISHAUDIO_API_KEY "Fish Audio API key"
  load_keys_in_shell
  configure_opencode

  info "Done. Open a NEW terminal, start opencode, and press ctrl+r to dictate."
}

# Defined first and called last, so a partial download never runs.
main "$@"
