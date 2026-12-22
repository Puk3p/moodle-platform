#!/usr/bin/env bash
# Installs the platform for real on this machine and takes it through what a school's server goes
# through: a license, a nightly update, a release that does not start, a power cut in the middle of an
# update, a backup put back. Releases come from the real portal, run here (portal/src/dev.mjs) with
# DynamoDB, S3 and a registry that asks for a password in containers.
#
# Only for a throwaway Linux machine with systemd and Docker (a CI runner): it installs into
# /opt/moodle and needs ports 80, 443, 5000, 8000, 8098 and 9090. Needs the images of all services, by
# default the ones built here:
#
#   docker compose -f deploy/compose.yml --profile web build
#   sudo deploy/install/test.sh [IMAGE_PREFIX TAG]
set -euo pipefail

source_prefix=${1:-moodle} source_tag=${2:-dev}
services=(identity-service academic-service assessment-service progress-service messaging-service gateway web)
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
releases=$work/releases
site=https://moodle.test
portal=http://127.0.0.1:8098
owner_email=owner@portal.test
export MOODLE_START_TIMEOUT=420

[ "$(id -u)" -eq 0 ] || { echo "run as root"; exit 1; }
[ ! -e /opt/moodle ] || { echo "/opt/moodle exists: not a throwaway machine"; exit 1; }

step() { printf '\n== %s (%ss)\n' "$*" "$SECONDS"; }
fail() {
  printf 'FAILED: %s\n' "$*" >&2
  exit 1
}
expect() { # expect WHAT EXPECTED ACTUAL
  [ "$2" = "$3" ] || fail "$1: expected '$2', got '$3'"
  echo "ok  $1"
}
finish() {
  local code=$?
  [ "$code" -eq 0 ] || moodle logs 2>/dev/null | tail -n 80 || true
  [ "$code" -eq 0 ] || docker logs --tail 30 moodle-test-portal || true
  docker rm -f moodle-test-registry moodle-test-dynamodb moodle-test-s3 moodle-test-portal >/dev/null 2>&1 || true
  rm -rf "$work"
  exit "$code"
}
trap finish EXIT

# publish VERSION [FOLDER_OF_DEPLOY]: the same images under another version, and its files.
publish() {
  local version=$1 deploy=${2:-$here/..} service
  docker login -u school -p school localhost:5000 >/dev/null 2>&1
  for service in "${services[@]}"; do
    docker tag "$source_prefix/$service:$source_tag" "localhost:5000/moodle/$service:$version"
    [ ! -f "$work/broken-$service" ] || docker build -q -t "localhost:5000/moodle/$service:$version" - <"$work/broken-$service" >/dev/null
    docker push -q "localhost:5000/moodle/$service:$version" >/dev/null
    # As on a server that does not have it yet.
    docker image rm "localhost:5000/moodle/$service:$version" >/dev/null
  done
  docker logout localhost:5000 >/dev/null
  "$deploy/install/bundle.sh" "$version" localhost:5000/moodle "$portal" "$releases/$version"
  docker exec moodle-test-portal node src/publish.mjs "$version" "/releases/$version"
}

# owner METHOD PATH [FORM_FIELD...]: the portal's owner, in a browser.
owner() {
  local form=() field
  # Not with -X, which would send the page after the form as a form too.
  [ "$1" = GET ] || form=(-d "")
  for field in "${@:3}"; do form+=(--data-urlencode "$field"); done
  curl -sS --max-time 30 -L -b "$work/owner" -c "$work/owner" -H "Origin: $portal" "${form[@]}" "$portal$2"
}
license() { # license VALID_UNTIL: changes the license of the school
  owner POST "$school" "name=Test School" "emails=it@school.test" "validUntil=$1" >/dev/null
}

installed() { sed -n 's/^IMAGE_TAG=//p' /opt/moodle/app/release.env; }
running() { docker inspect --format '{{.Config.Image}}' "$(docker ps -q --filter label=com.docker.compose.project=moodle --filter label=com.docker.compose.service=gateway)" | sed 's/.*://'; }
sql() { docker exec -i moodle-mysql-1 sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -N' <<<"$1"; }
in_files() { docker run --rm -v moodle_academic-uploads:/files --entrypoint sh "$source_prefix/web:$source_tag" -c "$1"; }

# request METHOD PATH [JSON [CURL_OPTION...]]: as the browser does it, through HTTPS with the site's own certificate
# authority; prints the status code and leaves the answer in $work/body.
request() {
  local token
  token=$(awk '$6 == "__Host-XSRF-TOKEN" {print $7}' "$work/cookies" 2>/dev/null || true)
  curl -s -o "$work/body" -w '%{http_code}' --max-time 30 --cacert "$work/ca.crt" \
    --resolve moodle.test:443:127.0.0.1 -b "$work/cookies" -c "$work/cookies" \
    -A installer-test -X "$1" -H "X-XSRF-TOKEN: $token" \
    ${3:+-H "Content-Type: application/json" -d "$3"} "${@:4}" "$site$2" || true
}
sign_in() {
  rm -f "$work/cookies"
  request GET /api/auth/session >/dev/null
  request POST /api/auth/login "{\"email\":\"$1\",\"password\":\"$2\"}"
}
has_class() { request GET /api/classes/list >/dev/null && grep -c '"name":"9A"' "$work/body" || true; }

step "The portal, with a release and a school"
mkdir -p "$releases" "$work/registry"
docker run --rm --entrypoint caddy "$source_prefix/web:$source_tag" hash-password --plaintext school |
  sed 's/^/school:/' >"$work/registry/htpasswd"
docker run -d --name moodle-test-registry -p 127.0.0.1:5000:5000 -v "$work/registry:/auth:ro" \
  -e REGISTRY_AUTH=htpasswd -e REGISTRY_AUTH_HTPASSWD_REALM=test -e REGISTRY_AUTH_HTPASSWD_PATH=/auth/htpasswd registry:2 >/dev/null
docker run -d --name moodle-test-dynamodb -p 127.0.0.1:8000:8000 amazon/dynamodb-local:2.6.1 >/dev/null
docker run -d --name moodle-test-s3 -p 127.0.0.1:9090:9090 -e COM_ADOBE_TESTING_S3MOCK_STORE_INITIAL_BUCKETS=releases adobe/s3mock:5.2.3 >/dev/null
docker run -d --name moodle-test-portal --network host -v "$here/../../portal:/source:ro" -v "$releases:/releases:ro" -w /app \
  -e PORTAL_URL="$portal" -e ADMINS="$owner_email" -e MAIL_FILE=/tmp/mail -e REGISTRY="localhost:5000 school school" -e TABLE=portal -e BUCKET=releases \
  -e AWS_REGION=eu-north-1 -e AWS_ACCESS_KEY_ID=test -e AWS_SECRET_ACCESS_KEY=test \
  -e AWS_ENDPOINT_URL_DYNAMODB=http://127.0.0.1:8000 -e AWS_ENDPOINT_URL_S3=http://127.0.0.1:9090 \
  node:24-alpine sh -c 'cp -r /source/package*.json /source/src . && npm ci --omit=dev --no-audit --no-fund && exec node src/dev.mjs' >/dev/null
curl -s -o /dev/null --retry 60 --retry-delay 2 --retry-all-errors "$portal/"
curl -s -o /dev/null --retry 30 --retry-delay 2 --retry-all-errors http://127.0.0.1:9090/favicon.ico
publish v99.0.0

owner POST /intrare "email=$owner_email" >/dev/null
owner POST /link "t=$(docker exec moodle-test-portal sed -n 's/.*link?t=//p' /tmp/mail)" >/dev/null
owner POST /scoli "name=Test School" "emails=it@school.test" "validUntil=2099-12-31" >"$work/body"
code=$(grep -oE 'MDL(-[2-9A-Z]{5}){5}' "$work/body" | head -n 1)
school=$(grep -oE '/scoli/[0-9a-f-]{36}' "$work/body" | head -n 1)
[ -n "$code" ] || fail "the owner did not get a license code"

step "Installing"
expect "a wrong license is refused" 1 "$(curl -fsSL "$portal/install.sh" | bash -s -- --license MDL-WRONG >"$work/refused.log" 2>&1; echo $?)"
expect "saying why" 1 "$(grep -c 'this license code is not known' "$work/refused.log")"
expect "the images are not public" 1 "$(docker pull -q localhost:5000/moodle/web:v99.0.0 >/dev/null 2>&1; echo $?)"
curl -fsSL "$portal/install.sh" |
  bash -s -- --license "$code" --address moodle.test --email Head@School.test | tee "$work/install.log"
password=$(sed -n 's/^  Password: *//p' "$work/install.log")
moodle certificate >"$work/ca.crt"
expect "the site opens" 200 "$(request GET /)"
expect "a page below the root opens" 200 "$(request GET /take-quiz/1)"
expect "the API asks to sign in" 401 "$(request GET /api/courses)"
expect "the administrator signs in" 200 "$(sign_in head@school.test "$password")"
expect "and administers" 200 "$(request GET /api/admin/students)"
expect "no sample accounts" "head@school.test" "$(sql 'SELECT email FROM identity.users')"
expect "no sample data" 0 "$(sql 'SELECT (SELECT COUNT(*) FROM academic.courses) + (SELECT COUNT(*) FROM assessment.quizzes) + (SELECT COUNT(*) FROM progress.grades)')"
expect "no development secrets" 0 "$(docker inspect $(docker ps -q --filter label=com.docker.compose.project=moodle) --format '{{json .Config.Env}}' | grep -cE 'dev-secret|-dev"|local-dev' || true)"
expect "the password is not kept" 0 "$(grep -c "$password" /opt/moodle/.env || true)"
expect "the settings are private" 600 "$(stat -c %a /opt/moodle/.env)"
expect "only root can change the installation" "755 755" "$(stat -c %a /opt/moodle /opt/moodle/app | tr '\n' ' ' | sed 's/ $//')"
expect "only the web server is public" "443 80" "$(docker ps --format '{{.Ports}}' --filter label=com.docker.compose.project=moodle | grep -oE '0\.0\.0\.0:[0-9]+' | cut -d: -f2 | sort | tr '\n' ' ' | sed 's/ $//')"
expect "nightly updates are on" enabled "$(systemctl is-enabled moodle-update.timer)"
expect "a second install is refused" 1 "$(bash "$releases/v99.0.0/install.sh" >/dev/null 2>&1; echo $?)"
expect "the license is private" "600 700" "$(stat -c %a /opt/moodle/state/license /opt/moodle/state | tr '\n' ' ' | sed 's/ $//')"
expect "the registry password is not kept" 0 "$(grep -c localhost:5000 /root/.docker/config.json || true)"
expect "the portal knows the version" 1 "$(owner GET "$school" | grep -c '<dd>99.0.0</dd>')"
expect "and that it works, and updates itself" 2 "$(owner GET "$school" | grep -cE '<dd>(Funcționează|Pornite)</dd>')"
expect "the license works on this server only" 409 "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Authorization: Bearer $code" -H "X-Server: $(openssl rand -hex 16)" "$portal/api/download")"

step "Using it"
expect "a class is added" 200 "$(request POST /api/admin/classes '{"name":"9A"}')"
cp "$work/cookies" "$work/admin-cookies"
rm -f "$work/cookies"
request GET /api/auth/session >/dev/null
expect "a teacher registers" 200 "$(request POST /api/auth/register '{"email":"ana@school.test","password":"Teacher-123","firstName":"Ana","lastName":"Pop"}')"
expect "as a student at first" 403 "$(request GET /api/admin/students)"
expect "live chat connects" 101 "$(request GET /ws/000/installer/websocket "" --http1.1 -H 'Connection: Upgrade' \
  -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' -H "Origin: $site" --max-time 3)"
moodle role ana@school.test teacher
expect "and is made a teacher" TEACHER "$(sql "SELECT role FROM identity.user_roles r JOIN identity.users u ON u.id = r.user_id WHERE email = 'ana@school.test'")"
expect "the administrator's role stays" 1 "$(moodle role head@school.test student >/dev/null 2>&1; echo $?)"
in_files 'echo homework > /files/probe && chown 10001 /files/probe'
moodle backup
backup=$(find /opt/moodle/backups -mindepth 1 -maxdepth 1 -type d)

step "The nightly update"
moodle auto-update 03:15
expect "at the chosen hour" 1 "$(grep -c '03:15:00' /etc/systemd/system/moodle-update.timer)"
systemctl start moodle-update.service
expect "nothing new, nothing done" v99.0.0 "$(running)"
publish v99.1.0
license 2020-01-01
systemctl start moodle-update.service
expect "an expired license gets no updates" v99.0.0 "$(running)"
expect "but the platform keeps working" 401 "$(rm -f "$work/cookies"; request GET /api/courses)"
license 2099-12-31
systemctl start moodle-update.service
expect "renewed, the new release runs" v99.1.0 "$(running)"
expect "and the portal knows" 1 "$(owner GET "$school" | grep -c 'De la 99.0.0 la 99.1.0')"
cp "$work/admin-cookies" "$work/cookies"
expect "nobody is signed out, nothing is lost" 1 "$(has_class)"

step "A release that does not start, and damages the databases first"
cp -R "$here/.." "$work/deploy"
sed -i 's/^FLUSH PRIVILEGES;/DELETE FROM identity.classes;\nCREATE TABLE IF NOT EXISTS identity.left_behind (id INT);\n&/' "$work/deploy/mysql/init/01-databases.sh"
printf 'FROM %s\nENTRYPOINT ["false"]\n' "$source_prefix/gateway:$source_tag" >"$work/broken-gateway"
publish v99.2.0 "$work/deploy"
rm "$work/broken-gateway"
expect "the update reports failure" 1 "$(MOODLE_START_TIMEOUT=150 moodle update >"$work/broken.log" 2>&1; echo $?)"
tail -n 3 "$work/broken.log"
expect "the previous release runs" v99.1.0 "$(running)"
expect "with the databases as they were" 1 "$(has_class)"
expect "completely" 0 "$(sql "SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'left_behind'")"
expect "the portal knows it failed" 1 "$(owner GET "$school" | grep -c '<h3>Actualizarea la 99.2.0 nu a mers; a rămas pe 99.1.0')"
moodle update | tee "$work/again.log"
expect "it is not tried again every night" 1 "$(grep -c 'did not work here before' "$work/again.log")"

step "A power cut in the middle of an update"
publish v99.3.0
setsid moodle update >"$work/cut.log" 2>&1 &
until [ "$(installed)" = v99.3.0 ]; do sleep 0.2; done
sleep 5
kill -9 -- "-$(pgrep -of 'moodle install-next')"
expect "it was cut halfway" 1 "$(find /opt/moodle/state -name update-in-progress | wc -l)"
systemctl start moodle-recover.service
expect "the server starts on the previous release" v99.1.0 "$(running)"
expect "with everything on it" 1 "$(has_class)"
moodle update
expect "the next update works" v99.3.0 "$(running)"
expect "and keeps everything" 1 "$(has_class)"
expect "old images are removed" "v99.1.0 v99.3.0" "$(docker image ls localhost:5000/moodle/web --format '{{.Tag}}' | sort | tr '\n' ' ' | sed 's/ $//')"

step "A new license code"
new_code=$(owner POST "$school/cod" | grep -oE 'MDL(-[2-9A-Z]{5}){5}' | head -n 1)
expect "the old one stops working" 1 "$(moodle update >/dev/null 2>&1; echo $?)"
expect "a wrong one is not kept" 1 "$(moodle license MDL-WRONG >/dev/null 2>&1; echo $?)"
moodle license "$new_code"
expect "the new one works" "Up to date (v99.3.0)." "$(moodle update)"

step "Putting the backup back"
sql 'DELETE FROM identity.classes'
in_files 'rm /files/probe; echo later > /files/other'
moodle restore "$backup" --yes
expect "the databases" 1 "$(has_class)"
expect "the files" "probe homework" "$(in_files 'cd /files && ls && cat probe' | tr '\n' ' ' | sed 's/ $//')"
expect "and who owns them" 10001 "$(in_files 'stat -c %u /files/probe')"
moodle status

step "All good"
