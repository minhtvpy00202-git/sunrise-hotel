#!/usr/bin/env bash
set -euo pipefail
cd /srv/apps/qlks/source
exec 9>/srv/apps/qlks/deploy.lock
flock -n 9 || exit 0
git fetch origin main
revision=$(git rev-parse origin/main)
if [[ -f /srv/apps/qlks/deployed-revision ]] && [[ $(cat /srv/apps/qlks/deployed-revision) == "$revision" ]]; then exit 0; fi
git merge --ff-only origin/main
docker compose --env-file /srv/apps/qlks/.env -f deploy/compose.yaml build
docker compose --env-file /srv/apps/qlks/.env -f deploy/compose.yaml up -d --wait
for attempt in {1..30}; do
  if curl --fail --silent http://127.0.0.1:18080/api/v1/session/csrf >/dev/null; then
    printf '%s\n' "$revision" > /srv/apps/qlks/deployed-revision
    exit 0
  fi
  sleep 2
done
exit 1
