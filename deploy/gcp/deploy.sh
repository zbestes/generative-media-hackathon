#!/bin/bash
# lens.feast.tr'ye yeni sürüm: imajı Cloud Build'de derler, VM'in metadata'sına yazar ve
# başlangıç betiğini IAP üzerinden yeniden çalıştırır (birkaç saniyelik kesinti).
# Kullanım: deploy/gcp/deploy.sh   (repo kökünden, temiz bir çalışma ağacıyla)
set -euo pipefail

PROJECT=feast-temp-services-0
REGION=europe-west3
ZONE=europe-west3-b
VM=feast-lens-vm
REPO=$REGION-docker.pkg.dev/$PROJECT/feast-lens/feast-lens
BUILD_SA=projects/$PROJECT/serviceAccounts/feast-lens-build@$PROJECT.iam.gserviceaccount.com
STAGING=gs://$PROJECT-lens-build/source

cd "$(dirname "$0")/../.."

TAG=$(git rev-parse --short HEAD)
if [ -n "$(git status --porcelain)" ]; then
  TAG="$TAG-dirty-$(date +%Y%m%d%H%M%S)"
fi
IMAGE=$REPO:$TAG

echo "==> Build: $IMAGE"
gcloud builds submit . \
  --project "$PROJECT" --region "$REGION" \
  --config deploy/gcp/cloudbuild.yaml \
  --substitutions "_IMAGE=$IMAGE" \
  --service-account "$BUILD_SA" \
  --gcs-source-staging-dir "$STAGING"

echo "==> VM: $VM"
gcloud compute instances add-metadata "$VM" --project "$PROJECT" --zone "$ZONE" \
  --metadata "feast-lens-image=$IMAGE" \
  --metadata-from-file startup-script=deploy/gcp/startup.sh
gcloud compute ssh "$VM" --project "$PROJECT" --zone "$ZONE" --tunnel-through-iap \
  --command 'sudo google_metadata_script_runner startup'

echo "==> Sağlık kontrolü"
gcloud compute ssh "$VM" --project "$PROJECT" --zone "$ZONE" --tunnel-through-iap \
  --command 'for i in $(seq 1 30); do curl -fsS http://127.0.0.1:3000/api/health && exit 0; sleep 2; done; exit 1'
echo
echo "==> Tamam: https://lens.feast.tr"
