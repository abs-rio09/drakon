#!/usr/bin/env bash
# Saves a full copy of a DRAKON database to a file (docs/deploy.md, part "Backups").
#
#   BACKUP_DATABASE_URL='postgres://...' scripts/backup.sh [folder]
#
# The address is read from the environment, so it never shows in the process
# list or the shell history. The file holds customers' names, phones and
# addresses, so the default folder is outside the (public) repo.
# Needs Docker: pg_dump runs from the postgres:18 image, the same major
# version as the database. The script only reads; it never changes the database.
set -euo pipefail

if [[ -z "${BACKUP_DATABASE_URL:-}" ]]; then
  echo "error: set BACKUP_DATABASE_URL first (the address is never printed)" >&2
  exit 2
fi

folder="${1:-$HOME/drakon-backups}"
mkdir -p "$folder"
chmod 700 "$folder"

file="$folder/drakon-$(TZ=Asia/Dhaka date +%Y-%m-%d-%H%M).dump"
partial="$file.partial"
trap 'rm -f "$partial"' EXIT

# Owner-only from the first byte: the dump is personal data.
umask 077

# --network host: "localhost" in the address means this computer.
# Custom format (-Fc): compressed, and pg_restore can read it.
docker run --rm --network host -e BACKUP_DATABASE_URL postgres:18 \
  sh -c 'exec pg_dump --format=custom --no-owner --no-privileges "$BACKUP_DATABASE_URL"' > "$partial"

mv "$partial" "$file"
echo "saved $file ($(du -h "$file" | cut -f1))"
