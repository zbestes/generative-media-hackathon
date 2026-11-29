#!/bin/bash
# feast-lens VM başlangıç betiği (Debian 12). Her açılışta ve her deploy'da çalışır; idempotenttir.
# İmaj etiketi instance metadata'sındaki `feast-lens-image` anahtarından okunur.
set -euo pipefail

MD=http://metadata.google.internal/computeMetadata/v1/instance/attributes
md() { curl -fsS -H 'Metadata-Flavor: Google' "$MD/$1"; }

IMAGE=$(md feast-lens-image)
SECRET=$(md feast-lens-secret 2>/dev/null || echo feast-lens-env)
REGISTRY=${IMAGE%%/*}
DATA_DEV=/dev/disk/by-id/google-feast-lens-data
DATA_MNT=/mnt/disks/data

# --- Swap: e2-micro'da 1 GB RAM var; video/görsel işleme anlık bellek ister -------------
if ! swapon --show=NAME --noheadings | grep -qx /swapfile; then
  if [ ! -f /swapfile ]; then
    fallocate -l 2G /swapfile
    chmod 600 /swapfile
    mkswap /swapfile
  fi
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
sysctl -q -w vm.swappiness=20

# --- Veri diski: SQLite + medya. Boot diskinden ayrı, günlük snapshot'lı -----------------
if ! blkid "$DATA_DEV" >/dev/null 2>&1; then
  mkfs.ext4 -m 0 -E lazy_itable_init=0,lazy_journal_init=0,discard "$DATA_DEV"
fi
mkdir -p "$DATA_MNT"
mountpoint -q "$DATA_MNT" || mount -o discard,defaults "$DATA_DEV" "$DATA_MNT"
if ! grep -q " $DATA_MNT " /etc/fstab; then
  echo "UUID=$(blkid -s UUID -o value "$DATA_DEV") $DATA_MNT ext4 discard,defaults,nofail 0 2" >> /etc/fstab
fi
# Container `node` kullanıcısıyla (uid 1000) çalışır.
chown 1000:1000 "$DATA_MNT"

# --- Docker ve otomatik güvenlik güncellemeleri ------------------------------------------
if ! command -v docker >/dev/null 2>&1; then
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q docker.io unattended-upgrades
  systemctl enable --now docker
fi
gcloud auth configure-docker "$REGISTRY" --quiet >/dev/null 2>&1

# --- Ortam değişkenleri Secret Manager'dan ----------------------------------------------
install -d -m 700 /etc/feast-lens
gcloud secrets versions access latest --secret="$SECRET" > /etc/feast-lens/env.tmp
chmod 600 /etc/feast-lens/env.tmp
mv /etc/feast-lens/env.tmp /etc/feast-lens/env

# --- Container -----------------------------------------------------------------------------
docker pull "$IMAGE"
docker stop -t 20 feast-lens >/dev/null 2>&1 || true
docker rm feast-lens >/dev/null 2>&1 || true
docker run -d --name feast-lens \
  --restart unless-stopped \
  -p 3000:3000 \
  --env-file /etc/feast-lens/env \
  -v "$DATA_MNT":/app/data \
  --log-driver=gcplogs \
  --security-opt no-new-privileges \
  --cap-drop ALL \
  "$IMAGE"

# Eski imajlar diski doldurmasın.
docker image prune -af >/dev/null 2>&1 || true
