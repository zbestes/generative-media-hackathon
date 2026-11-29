# lens.feast.tr — GCP dağıtımı

Proje `feast-temp-services-0`, bölge `europe-west3` (Frankfurt).

```
İstemci ─► Cloudflare (proxied)
        ─► Global HTTPS LB 34.54.100.211 (Cert Manager sertifikası, TLS ≥1.2 MODERN)
             └─ Cloud Armor feast-lens-armor
        ─► feast-lens-vm :3000 (e2-micro, dış IP yok)  ──► Cloud NAT ─► fal.ai, mutfak.feast.tr
```

## Yeni sürüm

```bash
deploy/gcp/deploy.sh
```

Cloud Build imajı derler (`feast-lens-build` SA) → Artifact Registry `feast-lens` → VM metadata'sındaki
`feast-lens-image` güncellenir → `startup.sh` IAP üzerinden yeniden çalışır (birkaç saniyelik kesinti).

## Kaynaklar

| Kaynak | Ad | Not |
|---|---|---|
| VPC / subnet | `feast-lens-vpc` / `feast-lens-ew3` 10.10.0.0/24 | Private Google Access, flow log |
| Firewall | `feast-lens-allow-lb` | tcp:3000 yalnızca 130.211.0.0/22, 35.191.0.0/16 (LB + health check) |
| | `feast-lens-allow-iap-ssh` | tcp:22 yalnızca 35.235.240.0/20 (IAP) |
| | `feast-lens-deny-all-ingress` | geri kalan her şey, log'lu |
| NAT | `feast-lens-router` / `feast-lens-nat` | VM'in tek çıkış yolu |
| VM | `feast-lens-vm` (europe-west3-b) | Debian 12, Shielded VM, OS Login, proje SSH anahtarları kapalı, silme koruması |
| Veri diski | `feast-lens-data` 30 GB → `/mnt/disks/data` → container `/app/data` | `auto-delete=no` |
| Snapshot | `feast-lens-daily` | 02:00 UTC, 14 gün (veri + boot diski) |
| Ortam | Secret Manager `feast-lens-env` | VM her başlangıçta `/etc/feast-lens/env`'e yazar |
| Origin header | Secret Manager `feast-lens-origin-auth` | Şu an kullanılmıyor (bkz. Cloud Armor notu) |
| Sertifika | Cert Manager `lens-feast-tr` (DNS authorization) + map `feast-lens-map` | Cloudflare proxy'si açıkken de yenilenir |
| LB | `feast-lens-be` → `feast-lens-urlmap` → `feast-lens-https` → `feast-lens-https-fr` | timeout 120 s, %100 istek logu |

Servis hesapları: `feast-lens-vm` (AR reader, log/metric writer, yalnız `feast-lens-env` secret'ı),
`feast-lens-build` (AR writer, log writer, build kaynak bucket'ı okuma).

## Cloud Armor (`feast-lens-armor`)

| Öncelik | Kural |
|---|---|
| 200 | GET/HEAD/POST/PUT/PATCH/DELETE/OPTIONS dışı method → 403 |
| 1000–1080 | OWASP CRS 4.22, PL1: sqli, xss, lfi, rfi, rce, generic, protocolattack, sessionfixation, scannerdetection → 403. Dosya yükleme uçları (`POST …/assets`, `…/source-image`) gövde-tabanlı setlerden ve protocolattack'tan muaf (multipart gövdesi 921120'ye takılıyordu). `password` alanı sqli/xss/lfi/rfi/rce/generic setlerinden muaf (`'` veya `";` içeren şifreler 942540'a takılıyordu) |
| 3000–3001 | Yalnızca Cloudflare IPv4 aralıkları: `CF-Connecting-IP` başına 1200 istek/dk (aşan 429), 3000/2 dk aşan 10 dk ban |
| default | 403 |

Ayrıca: Adaptive Protection (L7 DDoS), JSON parsing STANDARD, VERBOSE log.

Yanlış pozitif ararken:

```bash
gcloud logging read 'resource.type="http_load_balancer" AND jsonPayload.enforcedSecurityPolicy.outcome="DENY"' \
  --project feast-temp-services-0 --limit 20 \
  --format='table(timestamp,httpRequest.requestMethod,httpRequest.requestUrl,jsonPayload.enforcedSecurityPolicy.priority,jsonPayload.enforcedSecurityPolicy.preconfiguredExprIds)'
```

Bir kuralı geçici olarak yalnızca loglamak için: `gcloud compute security-policies rules update <öncelik> --security-policy feast-lens-armor --preview`.

Origin yalnızca Cloudflare IP'leriyle sınırlı; zone'a özel bir header kontrolü yok (başka bir Cloudflare hesabı da origin'e proxy'leyebilir). Eklemek için: Cloudflare Transform Rule ile `X-Lens-Origin-Auth` = `feast-lens-origin-auth` secret'ı, ardından Cloud Armor'a öncelik 100'de `!has(request.headers['x-lens-origin-auth']) || request.headers['x-lens-origin-auth'] != '<secret>'` → deny-403.

Cloudflare IP aralıkları değişirse (https://www.cloudflare.com/ips-v4) 3000/3001 kurallarının `--src-ip-ranges` değerini güncelle.

## Cloudflare (feast.tr zone'u)

1. DNS `CNAME _acme-challenge.lens` → `552552b7-36cb-4de2-98ec-3bcf7a7d1e57.2.authorize.certificatemanager.goog` — **DNS only** (gri bulut). Sertifika yenilemesi için kalıcı kalmalı.
2. DNS `A lens` → `34.54.100.211` — **Proxied** (turuncu bulut).
3. SSL modu en az **Full** olmalı (Flexible'da origin'e HTTP gider, 521). Zone geneli farklıysa Rules → Configuration Rules ile yalnızca bu host için Full (strict).
4. SSL/TLS → Edge Certificates: Always Use HTTPS açık, Minimum TLS 1.2.

## Operasyon

```bash
# Kabuk
gcloud compute ssh feast-lens-vm --zone europe-west3-b --project feast-temp-services-0 --tunnel-through-iap
# Uygulama logları (Docker gcplogs sürücüsü)
gcloud logging read 'logName:"gcplogs-docker-driver"' --project feast-temp-services-0 --limit 50 --format='value(jsonPayload.data)'
# Ortam değişkeni değiştirmek: yeni sürüm ekle, sonra deploy.sh veya VM'de `sudo google_metadata_script_runner startup`
gcloud secrets versions add feast-lens-env --data-file=prod.env --project feast-temp-services-0
```
