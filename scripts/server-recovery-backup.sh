#!/usr/bin/env bash
set -euo pipefail
umask 077

APP_ARCHIVE="${1:?Pass the freshly created full application archive}"
[[ -f "$APP_ARCHIVE" ]] || { echo "Application archive not found" >&2; exit 1; }
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
WORK_DIR="$(mktemp -d)"
BUNDLE_NAME="wow-vps-recovery-$STAMP"
BUNDLE="$WORK_DIR/$BUNDLE_NAME"
OUTPUT_DIR="/var/backups/wow-vps-recovery"
ARCHIVE="$OUTPUT_DIR/$BUNDLE_NAME.tar.gz"
trap 'rm -rf "$WORK_DIR"' EXIT
mkdir -p "$OUTPUT_DIR" "$BUNDLE/application-snapshot" "$BUNDLE/system/rootfs" "$BUNDLE/inventory"
cp -a "$APP_ARCHIVE" "$BUNDLE/application-snapshot/"
cp -a /var/backups/wow-raid-planner "$BUNDLE/historical-backups"

# Preserve only service-specific settings; omit private SSH keys and histories.
for source in \
  /usr/local/etc/xray /usr/local/bin/xray /usr/local/share/xray \
  /etc/systemd/system/xray.service /etc/systemd/system/xray@.service \
  /etc/systemd/system/xray.service.d /etc/systemd/system/xray@.service.d \
  /etc/systemd/system/wow-raid-planner.service /etc/systemd/system/wow-raid-planner.service.d \
  /etc/nginx /etc/letsencrypt /etc/default/wow-raid-planner /etc/wow-raid-planner \
  /etc/ufw /etc/default/ufw /etc/nftables.conf /etc/iptables \
  /etc/sysctl.conf /etc/sysctl.d /etc/netplan /etc/systemd/network \
  /etc/systemd/resolved.conf /etc/systemd/resolved.conf.d \
  /etc/ssh/sshd_config /etc/ssh/sshd_config.d \
  /root/.ssh/authorized_keys /home/linuxuser/.ssh/authorized_keys \
  /etc/crontab /etc/cron.d /var/spool/cron/crontabs \
  /var/www/html /var/lib/xray; do
  if [[ -e "$source" ]]; then
    tar -C / -cf - "${source#/}" \
      | tar -C "$BUNDLE/system/rootfs" -xf -
  fi
done

if [[ "${WOW_RECOVERY_FULL_SYSTEM:-0}" == 1 ]]; then
  # Opt in only after explicit consent to preserve private keys and shell history.
  for source in /etc /root /home /usr/local/etc /usr/local/bin /usr/local/share; do
    if [[ -e "$source" ]]; then
      tar -C / -cf - "${source#/}" | tar -C "$BUNDLE/system/rootfs" -xf -
    fi
  done
  printf 'Full /etc, /root, /home and /usr/local settings and tools; includes secrets.\n' \
    > "$BUNDLE/inventory/backup-scope.txt"
else
  printf 'Service-specific settings only; no private SSH keys or shell history.\n' \
    > "$BUNDLE/inventory/backup-scope.txt"
fi

date -u +%FT%TZ > "$BUNDLE/inventory/created-utc.txt"
uname -a > "$BUNDLE/inventory/kernel.txt"
dpkg-query -W -f='${binary:Package}\t${Version}\n' > "$BUNDLE/inventory/packages.tsv"
apt-mark showmanual > "$BUNDLE/inventory/manual-packages.txt"
systemctl list-unit-files --no-pager > "$BUNDLE/inventory/unit-files.txt"
systemctl list-units --type=service --all --no-pager > "$BUNDLE/inventory/services.txt"
systemctl list-timers --all --no-pager > "$BUNDLE/inventory/timers.txt"
ss -lntup > "$BUNDLE/inventory/listening-ports.txt"
ip address show > "$BUNDLE/inventory/ip-addresses.txt"
ip route show table all > "$BUNDLE/inventory/routes.txt"
lsblk -f > "$BUNDLE/inventory/disks.txt"
df -h > "$BUNDLE/inventory/disk-usage.txt"
getent passwd | cut -d: -f1,3,4,6,7 > "$BUNDLE/inventory/system-users.txt"
getent group | cut -d: -f1,3 > "$BUNDLE/inventory/system-groups.txt"
find /var/backups/wow-raid-planner -maxdepth 1 -type f -printf '%f\t%s\n' \
  > "$BUNDLE/inventory/historical-backups.tsv"
if command -v ufw >/dev/null; then ufw status verbose > "$BUNDLE/inventory/ufw.txt"; fi
if command -v nft >/dev/null; then nft list ruleset > "$BUNDLE/inventory/nftables.txt"; fi
if command -v iptables-save >/dev/null; then iptables-save > "$BUNDLE/inventory/iptables.txt"; fi
if command -v ip6tables-save >/dev/null; then ip6tables-save > "$BUNDLE/inventory/ip6tables.txt"; fi
if [[ -x /usr/local/bin/xray ]]; then /usr/local/bin/xray version > "$BUNDLE/inventory/xray-version.txt"; fi
node --version > "$BUNDLE/inventory/node-version.txt"
npm --version > "$BUNDLE/inventory/npm-version.txt"

find "$BUNDLE" -type d -exec chmod 700 {} +
(cd "$BUNDLE" && find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS)
tar -C "$WORK_DIR" -czf "$ARCHIVE" "$BUNDLE_NAME"
chmod 600 "$ARCHIVE"
sha256sum "$ARCHIVE" > "$ARCHIVE.sha256"
echo "$ARCHIVE"
