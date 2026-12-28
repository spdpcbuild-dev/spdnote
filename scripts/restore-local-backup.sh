#!/usr/bin/env bash
set -euo pipefail
umask 077
name="${1:-}"; backup="${2:-}"; old_image="${3:-}"; confirmation="${4:-}"
[[ "$name" =~ ^spdnote(-dev)?$ && "$confirmation" == RESTORE && -f "$backup/data.tar" && "$old_image" =~ ^spdnote:rollback-[a-f0-9]+$ ]] || { echo 'Usage: restore-local-backup.sh spdnote BACKUP_DIR spdnote:rollback-ID RESTORE' >&2; exit 1; }
backup="$(realpath "$backup")"; docker image inspect "$old_image" >/dev/null
# Validate tar member names and reject links, special entries, absolute/parent paths. This command never follows paths outside /data.
python3 - "$backup/data.tar" <<'PY'
import tarfile, pathlib, sys
with tarfile.open(sys.argv[1]) as t:
    found=False
    for m in t:
        p=pathlib.PurePosixPath(m.name)
        if p.is_absolute() or '..' in p.parts or not (m.isfile() or m.isdir()): raise SystemExit('Unsafe archive entry; restore aborted')
        if p.name=='spdnote.sqlite':
            f=t.extractfile(m);found=bool(f and f.read(16)==b'SQLite format 3\x00')
    if not found: raise SystemExit('SQLite backup was not found or invalid')
PY
# Explicit operator action. Keep current data archive before restoring old generation.
docker stop --time 30 "$name" >/dev/null
current="$backup/pre-restore-$(date +%Y%m%d-%H%M%S).tar"
docker cp "$name:/data/." - > "$current.partial"
tar -tf "$current.partial" >/dev/null; mv "$current.partial" "$current"
docker run --rm --user 0:0 --volumes-from "$name" --mount "type=bind,src=$backup/data.tar,dst=/recovery.tar,readonly" --entrypoint sh "$old_image" -ec 'test -f /recovery.tar && test -d /data; find /data -mindepth 1 -maxdepth 1 -exec rm -rf {} +; tar -xf /recovery.tar -C /data; test -f /data/spdnote.sqlite'
echo "Data restored. Current generation retained as $current. Recreate with verified previous image $old_image using original Compose config before starting; do not start the failed new container."
