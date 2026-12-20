#!/usr/bin/env bash
set -Eeuo pipefail

# One-time cutover. Run as root from this repository after reviewing the
# candidate config and an empty, application-initialized PostgreSQL target.
# The original H2 file is never modified or removed by this script.

if [[ $(id -u) -ne 0 ]]; then
    echo 'Run as root' >&2
    exit 1
fi

exec 9>/run/lock/bnbtc-h2-postgres-cutover.lock
flock -n 9 || { echo 'Another cutover is running' >&2; exit 1; }

live_h2=/var/lib/bnbtc-tracker/database.mv.db
live_config=/etc/bnbtc-tracker/traccar.xml
candidate_config=/etc/bnbtc-tracker/traccar.postgresql.xml
credentials=/etc/bnbtc-tracker/postgresql-production-credentials
repo_dir=/root/system/bnbtc-tracker
stamp=$(date -u +%Y%m%dT%H%M%SZ)
backup_dir=/var/backups/bnbtc-tracker/h2-to-postgresql-${stamp}
workdir=/var/backups/bnbtc-tracker/h2-to-postgresql-work-${stamp}
snapshot=${backup_dir}/database.mv.db
state=preflight

rollback_if_needed() {
    local result=$?
    if [[ $state != complete && $state != preflight ]]; then
        echo "Cutover stopped at state=$state; restoring the H2 service" >&2
        systemctl stop bnbtc-tracker || true
        if [[ -s ${backup_dir}/traccar.xml ]]; then
            install -o root -g bnbtc-tracker -m 640 "${backup_dir}/traccar.xml" "$live_config"
        fi
        systemctl start bnbtc-tracker || true
        for (( attempt=1; attempt<=30; attempt++ )); do
            if curl -fsS --max-time 2 http://127.0.0.1:8082/api/server >/dev/null 2>&1; then
                echo 'H2 rollback API is healthy' >&2
                break
            fi
            sleep 2
        done
    fi
    exit "$result"
}
trap rollback_if_needed EXIT
trap 'exit 130' INT TERM

[[ -s $live_h2 && -s $live_config && -s $candidate_config && -s $credentials ]] || {
    echo 'Required source or candidate file missing' >&2
    exit 1
}
systemctl is-active --quiet bnbtc-tracker || { echo 'H2 tracker is not active' >&2; exit 1; }
grep -q 'jdbc:h2:/var/lib/bnbtc-tracker/database' "$live_config" || {
    echo 'Live config is not the expected H2 database' >&2
    exit 1
}
grep -q 'jdbc:postgresql://127.0.0.1:5432/skyprotracker_prod' "$candidate_config" || {
    echo 'Candidate config points to an unexpected database' >&2
    exit 1
}
available=$(df -B1 --output=avail / | tail -1 | tr -d ' ')
if (( available < 115000000000 )); then
    echo "Not enough pre-cutover free space: $available bytes" >&2
    exit 1
fi
mkdir -m 700 "$backup_dir" "$workdir"
install -o root -g root -m 600 "$live_config" "${backup_dir}/traccar.xml"
echo "Backup directory: $backup_dir"
echo "Import work directory: $workdir"

state=stopped
echo 'Stopping H2 tracker for a consistent snapshot and final import'
systemctl stop bnbtc-tracker
if systemctl is-active --quiet bnbtc-tracker; then
    echo 'Tracker did not stop' >&2
    exit 1
fi
stop_result=$(systemctl show bnbtc-tracker --property=Result --value)
if [[ $stop_result != success ]]; then
    echo "Tracker did not stop cleanly (systemd result: $stop_result)" >&2
    exit 1
fi

state=snapshot
cp --reflink=auto --sparse=always "$live_h2" "$snapshot"
chmod 600 "$snapshot"
sync
live_hash=$(sha256sum "$live_h2" | awk '{print $1}')
copy_hash=$(sha256sum "$snapshot" | awk '{print $1}')
if [[ $live_hash != "$copy_hash" ]]; then
    echo 'H2 snapshot checksum differs from the stopped source' >&2
    exit 1
fi
printf '%s  %s\n' "$copy_hash" database.mv.db >"${backup_dir}/SHA256SUMS"
echo "Consistent H2 snapshot verified: $(stat -c %s "$snapshot") bytes"

state=importing
python3 "$repo_dir/deploy/h2_to_postgres_linux.py" \
    --source "$snapshot" \
    --workdir "$workdir" \
    --credentials "$credentials" \
    2>&1 | tee "${backup_dir}/import-console.log"

[[ -s ${workdir}/validation-summary.json ]] || {
    echo 'Import finished without a validation summary' >&2
    exit 1
}
state=switching
install -o root -g bnbtc-tracker -m 640 "$candidate_config" "$live_config"
systemctl start bnbtc-tracker

ready=0
for (( attempt=1; attempt<=45; attempt++ )); do
    if curl -fsS --max-time 2 http://127.0.0.1:8082/api/server >/dev/null; then
        ready=1
        break
    fi
    sleep 2
done
if (( ready != 1 )); then
    echo 'PostgreSQL tracker API did not become healthy' >&2
    exit 1
fi
if ! systemctl is-active --quiet bnbtc-tracker; then
    echo 'PostgreSQL tracker service is not active' >&2
    exit 1
fi
state=complete
echo 'Cutover complete. Original H2 and verified snapshot retained for rollback.'
echo "Backup directory: $backup_dir"
echo "Validation summary: ${workdir}/validation-summary.json"
