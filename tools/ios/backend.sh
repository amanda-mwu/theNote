#!/usr/bin/env bash
# The Note's server without Docker, for the iPhone journeys on GitHub's Mac: Postgres 17, the sign-in service, the letter service, a
# mailbox and the front door. Everything answers 127.0.0.1 only, holds made-up people and is thrown away.
#   tools/ios/backend.sh start | stop      Works on Linux too. Needs Node 24; Postgres 17 from Homebrew or the system.
# Versions as in tools/pilot/compose.yaml. Written for the old bash 3.2 of macOS.
set -euo pipefail
umask 077
root=$(cd "$(dirname "$0")/../.." && pwd)
work=${NOTE_BACKEND:-${RUNNER_TEMP:-/tmp}/note-backend}
logs=$work/logs
# Postgres refuses to start on a Mac without a language setting.
export LC_ALL=C PGCLIENTENCODING=UTF8
export DOOR_PORT=55321 DB_PORT=55322 MAIL_PORT=55324 CONTROL_PORT=55330 AUTH_PORT=55331 REST_PORT=55332 SMTP_PORT=55333

say() { echo "backend: $*"; }

if [ "${1:-}" = stop ]; then
  for name in door rest auth mail; do
    [ -f "$work/$name.pid" ] && kill "$(cat "$work/$name.pid")" 2>/dev/null || true
    rm -f "$work/$name.pid"
  done
  [ -f "$work/pgbin" ] && [ -f "$work/db/postmaster.pid" ] && "$(cat "$work/pgbin")/pg_ctl" -D "$work/db" -m fast -w stop > /dev/null
  say stopped
  exit 0
fi
[ "${1:-}" = start ] || { echo "Usage: $0 start | stop"; exit 2; }
[ ! -e "$work/db" ] || { say "$work exists already; stop it and delete the folder first"; exit 1; }
mkdir -p "$work/bin" "$logs"

case "$(uname -s)-$(uname -m)" in
  Darwin-arm64)
    # PostgREST looks for libpq in Homebrew's folder.
    HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALL_CLEANUP=1 HOMEBREW_NO_ENV_HINTS=1 brew install --quiet postgresql@17 libpq > "$logs/brew.log" 2>&1 \
      || { tail -15 "$logs/brew.log"; exit 1; }
    pgbin=$(brew --prefix postgresql@17)/bin
    rest_file=macos-aarch64.tar.xz rest_sum=2b90f4ec67db109e7a49404da722dd8a0d88b86f81996459e42441dec56d323b
    auth_file=darwin-arm64.tar.gz gotrue_sum=8e8e676e2570d7d60ecf20d5e4bb1d850b7a3348c931a340ca4ab1137de1965b
    mail_file=darwin-arm64.tar.gz mail_sum=05b92a4b804c34b0f6e665a482a1141be64256f500ecf23a204c2084a27a248b ;;
  Darwin-x86_64)
    # For Intel Macs there is no finished Postgres in Homebrew any more and no finished sign-in service, so this takes longer. Postgres is the one
    # that postgresql.org names for the Mac (EDB); its publisher names no sum, this one was worked out from the file. The sign-in service is built
    # from its source, by the number of the commit of the same version.
    pgbin=$work/pgsql/bin
    pg_sum=d63c6ff9251ed4bcb5742a8fcf5b23b64deaa1946f4164c411a5fb03d0c44380
    auth_commit=0522e7bcf7135a476d258b1603134b97846179fc
    rest_file=macos-x86-64.tar.xz rest_sum=08cb89dfe476ab473f8b231a3b88254c5236e77b542806a13560005231d3a069
    mail_file=darwin-amd64.tar.gz mail_sum=6aabc9576350b98eed9d6d96427fec092361415c6a7c094842cba5773716a5b3 ;;
  Linux-x86_64)
    pgbin=/usr/lib/postgresql/17/bin
    rest_file=linux-static-x86-64.tar.xz rest_sum=b986c926cf16a1c5d97954c57d3a6edd894a5da225c3f3fc0c25dc4105009dd7
    auth_file=x86.tar.gz gotrue_sum=26256174b8f30ddcecadd41e392cb73132b837226ec764f8a7b45f7d78a1c8d5
    mail_file=linux-amd64.tar.gz mail_sum=63b113aa9748adf7091b649ebe02693f99a459000cbe415faa6679f4b39f82cf ;;
  *) say "no programs known for $(uname -s) $(uname -m)"; exit 1 ;;
esac
echo "$pgbin" > "$work/pgbin"
psql() { "$pgbin/psql" -X -q -v ON_ERROR_STOP=1 -h "$work" -p "$DB_PORT" -d postgres "$@"; }

# fetch NAME URL SUM: downloads and compares.
fetch() {
  local file=$work/$1.download got
  curl -fsSL --retry 3 -o "$file" "$2"
  got=$(node -e 'console.log(require("node:crypto").createHash("sha256").update(require("node:fs").readFileSync(process.argv[1])).digest("hex"))' "$file")
  [ "$got" = "$3" ] || { say "$1: the download is not the expected file"; exit 1; }
}
# get NAME URL SUM: the same, and unpacks into bin/NAME.
get() {
  fetch "$@"
  mkdir -p "$work/bin/$1" && tar -xf "$work/$1.download" -C "$work/bin/$1" && rm "$work/$1.download"
}
intel_postgres() {
  fetch pg https://get.enterprisedb.com/postgresql/postgresql-17.12-1-osx-binaries.zip "$pg_sum"
  unzip -q "$work/pg.download" 'pgsql/bin/*' 'pgsql/lib/*' 'pgsql/share/*' -d "$work" && rm "$work/pg.download"
  # PostgREST looks for libpq in Homebrew's folder. The whole folder, because libpq has neighbours that it needs.
  [ -e /usr/local/opt/libpq/lib/libpq.5.dylib ] || { mkdir -p /usr/local/opt && ln -sfn "$work/pgsql" /usr/local/opt/libpq; }
}
intel_auth() {
  local source=$work/auth-source go=go
  # The Go of GitHub's Macs that is new enough; never another one from the network.
  [ -z "${GOROOT_1_26_X64:-}" ] || go=$GOROOT_1_26_X64/bin/go
  git init -q "$source"
  git -C "$source" fetch -q --depth 1 "$from/supabase/auth" "$auth_commit"
  git -C "$source" checkout -q FETCH_HEAD
  mkdir -p "$work/bin/auth"
  (cd "$source" && GOTOOLCHAIN=local CGO_ENABLED=0 "$go" build -o "$work/bin/auth/auth" .) > "$logs/auth-build.log" 2>&1 || { tail -15 "$logs/auth-build.log"; exit 1; }
  mv "$source/migrations" "$work/bin/auth/migrations"
  rm -rf "$source"
}
from=https://github.com
get rest "$from/PostgREST/postgrest/releases/download/v16.1/postgrest-v16.1-$rest_file" "$rest_sum" & a=$!
if [ -n "${auth_file:-}" ]; then get auth "$from/supabase/auth/releases/download/v2.195.0/auth-v2.195.0-$auth_file" "$gotrue_sum" & b=$!
else intel_auth & b=$!; fi
get mail "$from/axllent/mailpit/releases/download/v1.30.2/mailpit-$mail_file" "$mail_sum" & c=$!
if [ -n "${pg_sum:-}" ]; then intel_postgres & d=$!; else d=; fi
wait $a; wait $b; wait $c
[ -z "$d" ] || wait "$d"

# background NAME PROGRAM...: runs it, remembers its number.
background() { local name=$1; shift; nohup "$@" > "$logs/$name.log" 2>&1 < /dev/null & echo $! > "$work/$name.pid"; }
# answers NAME URL: waits until something answers there, whatever it says.
answers() {
  local i
  for i in $(seq 1 120); do
    curl -s -o /dev/null --max-time 2 "$2" && return 0
    kill -0 "$(cat "$work/$1.pid")" 2>/dev/null || break
    sleep 0.25
  done
  say "$1 did not start"; tail -20 "$logs/$1.log"; exit 1
}

# Secrets of this run. They stay in the folder and in the environment of these programs.
password=$(node -p 'require("node:crypto").randomBytes(24).toString("hex")')
GOTRUE_JWT_SECRET=$(node -p 'require("node:crypto").randomBytes(48).toString("hex")')
export GOTRUE_JWT_SECRET
printf '%s\n%s\n' "$password" "$GOTRUE_JWT_SECRET" > "$work/secrets"

say "database"
printf '%s' "$password" > "$work/pw"
"$pgbin/initdb" -D "$work/db" -U supabase_admin --pwfile="$work/pw" --auth-local=trust --auth-host=scram-sha-256 --encoding=UTF8 \
  --locale=C --locale-provider=icu --icu-locale=en-US > "$logs/initdb.log"
rm "$work/pw"
"$pgbin/pg_ctl" -D "$work/db" -l "$logs/db.log" -w start \
  -o "-p $DB_PORT -c listen_addresses=127.0.0.1 -c unix_socket_directories='$work' -c timezone=UTC -c fsync=off" > /dev/null \
  || { tail -20 "$logs/db.log"; exit 1; }
psql -U supabase_admin -v password="$password" -f "$root/tools/ios/setup.sql"

say "mailbox and front door"
background mail "$work/bin/mail/mailpit" --listen "127.0.0.1:$MAIL_PORT" --smtp "127.0.0.1:$SMTP_PORT" --disable-version-check
answers mail "http://127.0.0.1:$MAIL_PORT/api/v1/info"
# Closed by default to everybody but the app that is built with this key.
export PUBLIC_KEY=${EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:-sb_publishable_simulator_only}
background door node "$root/tools/ios/door.mjs"
answers door "http://127.0.0.1:$CONTROL_PORT/"

say "sign-in service"
export API_EXTERNAL_URL=http://127.0.0.1:$DOOR_PORT/auth/v1 GOTRUE_API_HOST=127.0.0.1 GOTRUE_API_PORT=$AUTH_PORT GOTRUE_DB_DRIVER=postgres \
  GOTRUE_DB_DATABASE_URL="postgresql://supabase_auth_admin:$password@127.0.0.1:$DB_PORT/postgres?sslmode=disable" \
  GOTRUE_DB_MIGRATIONS_PATH=$work/bin/auth/migrations GOTRUE_SITE_URL=thenote:// GOTRUE_JWT_EXP=3600 GOTRUE_JWT_AUD=authenticated \
  GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_JWT_ADMIN_ROLES=service_role GOTRUE_EXTERNAL_EMAIL_ENABLED=true \
  GOTRUE_EXTERNAL_PHONE_ENABLED=false GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED=false GOTRUE_MAILER_AUTOCONFIRM=false \
  GOTRUE_MAILER_SECURE_EMAIL_CHANGE_ENABLED=true GOTRUE_MAILER_OTP_LENGTH=8 GOTRUE_MAILER_OTP_EXP=600 GOTRUE_SMTP_HOST=127.0.0.1 \
  GOTRUE_SMTP_PORT=$SMTP_PORT GOTRUE_SMTP_ADMIN_EMAIL=thenote@example.com GOTRUE_SMTP_SENDER_NAME="The Note" GOTRUE_SMTP_MAX_FREQUENCY=1s \
  GOTRUE_RATE_LIMIT_EMAIL_SENT=100 GOTRUE_SECURITY_REFRESH_TOKEN_ROTATION_ENABLED=true GOTRUE_SECURITY_REFRESH_TOKEN_REUSE_INTERVAL=10 \
  GOTRUE_SECURITY_UPDATE_PASSWORD_REQUIRE_REAUTHENTICATION=true GOTRUE_HOOK_BEFORE_USER_CREATED_ENABLED=true \
  GOTRUE_HOOK_BEFORE_USER_CREATED_URI=pg-functions://postgres/app/before_user_created
templates=http://127.0.0.1:$CONTROL_PORT/templates
for mail in MAGIC_LINK CONFIRMATION RECOVERY REAUTHENTICATION; do
  export "GOTRUE_MAILER_SUBJECTS_$mail=Your code for The Note" "GOTRUE_MAILER_TEMPLATES_$mail=$templates/code.html"
done
export "GOTRUE_MAILER_SUBJECTS_EMAIL_CHANGE=Confirm your new email for The Note" "GOTRUE_MAILER_TEMPLATES_EMAIL_CHANGE=$templates/email-change.html"
chmod +x "$work/bin/auth/auth"
(cd "$work/bin/auth" && ./auth migrate > "$logs/auth-tables.log" 2>&1) || { tail -20 "$logs/auth-tables.log"; exit 1; }
background auth "$work/bin/auth/auth" serve
answers auth "http://127.0.0.1:$AUTH_PORT/health"

say "server rules"
for file in "$root"/supabase/migrations/*.sql; do
  psql -U postgres --single-transaction -f "$file" 2> "$logs/rules.log" || { say "refused: $(basename "$file")"; tail -5 "$logs/rules.log"; exit 1; }
done
[ "$(psql -U postgres -At -c 'select environment from private.settings')" = production ] || { say "not in production mode"; exit 1; }

say "letter service"
PGRST_DB_URI="postgresql://authenticator:$password@127.0.0.1:$DB_PORT/postgres" PGRST_DB_SCHEMAS=public PGRST_DB_EXTRA_SEARCH_PATH=public,extensions \
  PGRST_DB_MAX_ROWS=500 PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET=$GOTRUE_JWT_SECRET PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=$REST_PORT \
  background rest "$work/bin/rest/postgrest"
answers rest "http://127.0.0.1:$REST_PORT/rpc/my_status"

node "$root/tools/ios/people.mjs" check
say "ready: $("$pgbin/postgres" --version), $("$work/bin/rest/postgrest" --version | head -1), sign-in service 2.195.0, mailbox 1.30.2"
