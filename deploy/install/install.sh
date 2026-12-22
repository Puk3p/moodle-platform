#!/usr/bin/env bash
# Installs the platform on this server, for a school that has a license:
#
#   curl -fsSL @PORTAL_URL@/install.sh | sudo bash
#
# It asks for the license code, the site's address and the administrator's email. To answer
# beforehand, add `-s -- --license MDL-... --address moodle.school.ro --email it@school.ro` (--local
# for a certificate of the server's own, --no-auto-update). See deploy/INSTALL.md. Everything after
# the download is `moodle setup`.
set -euo pipefail

ROOT=/opt/moodle
STATE=$ROOT/state
PORTAL=@PORTAL_URL@

die() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}
fetch() { curl -fsSL --retry 3 --connect-timeout 15 --max-time 900 "$@"; }

check_server() {
  [ "$(id -u)" -eq 0 ] || die "run this as root (sudo bash)"
  [ "$(uname -s)" = Linux ] || die "this needs a Linux server (Ubuntu or Debian)"
  [ -d /run/systemd/system ] || die "this needs a server that runs systemd"
  local tool memory
  for tool in curl tar gzip openssl flock sha256sum; do
    command -v "$tool" >/dev/null || die "$tool is missing; install it first"
  done
  memory=$(awk '/^MemTotal:/ {print int($2 / 1024)}' /proc/meminfo)
  [ "$memory" -ge 5500 ] || printf 'Warning: %s MB of memory; 8 GB are recommended, and it may not start with less than 6.\n' "$memory" >&2
}

install_docker() {
  if ! command -v docker >/dev/null; then
    echo "Installing Docker (from get.docker.com)"
    local script
    script=$(mktemp)
    fetch -o "$script" https://get.docker.com
    sh "$script" >/dev/null
    rm -f "$script"
  fi
  systemctl enable --now --quiet docker
  # Settings come from two files (--env-file twice), which older versions do not take.
  local version
  version=$(docker compose version --short 2>/dev/null | sed 's/^v//') || true
  [ -n "$version" ] || die "Docker is installed without Docker Compose; install docker-compose-plugin"
  [ "$(printf '2.20\n%s\n' "$version" | sort -V | head -n 1)" = 2.20 ] ||
    die "Docker Compose $version is too old; at least 2.20 is needed"
}

ask_license() {
  local code
  # This script itself comes through standard input (curl | bash), so ask on the terminal.
  { : </dev/tty; } 2>/dev/null || die "no terminal to ask on; give the license code with --license"
  read -r -p "License code (MDL-...): " code </dev/tty
  printf '%s' "$code"
}

# Exchanges the license code for the latest release, in $ROOT/app.
download() {
  local code=$1 answer status files
  # One license is for one server: this is how the portal tells them apart. Kept, so that running
  # the installer again is still the same server.
  [ -s "$STATE/server" ] || openssl rand -hex 16 >"$STATE/server"
  # Through a file, not an argument: arguments are visible to every user of the server.
  answer=$(curl -sS --retry 3 --connect-timeout 15 --max-time 60 -w '\n%{http_code}' -X POST \
    -H @<(printf 'Authorization: Bearer %s\nX-Server: %s\n' "$code" "$(cat "$STATE/server")") \
    "$PORTAL/api/download") || die "could not reach $PORTAL"
  status=${answer##*$'\n'}
  answer=${answer%$'\n'*}
  [ "$status" = 200 ] || die "$answer"
  (umask 077 && printf '%s\n' "$code" >"$STATE/license")

  value() { sed -n "s/^$1=//p" <<<"$answer"; }
  echo "Installing the platform $(value version) in $ROOT"
  files=$(mktemp -d)
  fetch -o "$files/moodle-platform.tar.gz" "$(value bundle_url)"
  printf '%s  %s\n' "$(value bundle_sha256)" "$files/moodle-platform.tar.gz" | sha256sum --quiet --strict --check ||
    die "the download is damaged; try again"
  rm -rf "$ROOT/app" && mkdir "$ROOT/app"
  tar -xzf "$files/moodle-platform.tar.gz" --no-same-owner -C "$ROOT/app"
  rm -rf "$files"
}

main() {
  local license="" options=()
  while [ $# -gt 0 ]; do
    case $1 in
      --license) license=${2:?--license needs a value} && shift ;;
      *) options+=("$1") ;;
    esac
    shift
  done
  check_server
  [ ! -f "$STATE/installed" ] || die "already installed; to update: sudo moodle update"
  mkdir -p "$ROOT"
  # A server may have a rule (an ACL) on /opt that lets everyone write in what is made there, whatever
  # the umask. Nothing in this folder inherits it.
  if command -v setfacl >/dev/null; then setfacl -b "$ROOT"; fi
  chmod 755 "$ROOT"
  mkdir -p "$STATE" "$ROOT/backups"
  chmod 700 "$STATE" "$ROOT/backups"
  [ -n "$license" ] || license=$(cat "$STATE/license" 2>/dev/null || ask_license)
  # Before Docker: a code that does not work is said at once.
  download "$license"
  install_docker
  exec bash "$ROOT/app/moodle" setup "${options[@]}"
}

# Last, so that nothing runs if the download of this script was cut short.
main "$@"
