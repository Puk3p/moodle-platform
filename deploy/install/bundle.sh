#!/usr/bin/env bash
# Makes the files of a release that servers install from (deploy/INSTALL.md):
#
#   deploy/install/bundle.sh v1.2.0 IMAGE_PREFIX PORTAL_URL OUTPUT_FOLDER
#
#   moodle-platform.tar.gz   compose.yml, the database init script, the moodle command
#   install.sh               what the portal serves at /install.sh
#
# The images (<prefix>/<service>:<version>) are published separately, and first; then
# portal/src/publish.mjs offers these files to the schools.
set -euo pipefail

version=${1:?version} prefix=${2:?image prefix} portal=${3:?portal address} out=${4:?output folder}
[[ $version =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$ ]] || {
  echo "$version is not a version like v1.2.0" >&2
  exit 1
}
[[ $portal =~ ^https?://[a-z0-9.:-]+$ ]] || {
  echo "$portal is not an address like https://portal.example.org" >&2
  exit 1
}
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

install -m 644 "$here/../compose.yml" "$work/compose.yml"
mkdir -p "$work/mysql/init" "$out"
install -m 755 "$here/../mysql/init/01-databases.sh" "$work/mysql/init/"
install -m 755 "$here/moodle" "$work/moodle"
printf 'IMAGE_PREFIX=%s\nIMAGE_TAG=%s\nPORTAL_URL=%s\n' "$prefix" "$version" "$portal" >"$work/release.env"

sed "s|@PORTAL_URL@|$portal|" "$here/install.sh" >"$out/install.sh"
tar -czf "$out/moodle-platform.tar.gz" -C "$work" compose.yml mysql moodle release.env
