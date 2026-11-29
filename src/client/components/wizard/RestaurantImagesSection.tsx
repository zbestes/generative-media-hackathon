import { Stamp, Store } from 'lucide-react';
import { MAX_VENUE_IMAGES } from '../../../shared/schemas';
import type { AssetDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import type { DroppedImage } from '../../lib/library';
import { UploadGroup } from '../branding/UploadGroup';
import type { WizardImage } from './state';

interface Props {
  projectId: string;
  venue: WizardImage[];
  logo: WizardImage | null;
  onChange: (patch: { venue?: WizardImage[]; logo?: WizardImage | null }) => void;
}

const toImage = (asset: AssetDTO): WizardImage => ({ assetId: asset.id, url: asset.mediaUrl, name: asset.name });

/** İçerik merkezinden bırakılan görsel: sunucu restoran görseli/logo olarak menü ürününü kabul etmez (schemas.ts). */
const fromHub = (image: DroppedImage): WizardImage | null =>
  image.type === 'product' ? null : { assetId: image.id, type: image.type, url: image.url, name: image.name };

/**
 * Görünüm adımındaki isteğe bağlı restoran görselleri ve logo. Yüklenen dosyalar projenin içerik kütüphanesine
 * de eklenir. Restoran görseli varsa sahneyi o kurar, seçilen görünüm ışık ve rengi etkiler; logo yalnızca
 * tabak kenarı, bardak veya peçete gibi doğal bir yer varsa kullanılır.
 */
export function RestaurantImagesSection({ projectId, venue, logo, onChange }: Props) {
  const { t } = useI18n();

  return (
    <div className="grid gap-3 md:grid-cols-2">
      <UploadGroup
        projectId={projectId}
        icon={Store}
        title={t('wizard.style.venueTitle')}
        body={t('wizard.style.venueBody')}
        items={venue.map((image) => ({ key: image.assetId, url: image.url, name: image.name }))}
        remaining={MAX_VENUE_IMAGES - venue.length}
        onUploaded={(assets) => onChange({ venue: [...venue, ...assets.map(toImage)].slice(0, MAX_VENUE_IMAGES) })}
        onRemove={(key) => onChange({ venue: venue.filter((image) => image.assetId !== key) })}
        onDropImage={(dropped) => {
          const image = fromHub(dropped);
          if (!image || venue.length >= MAX_VENUE_IMAGES || venue.some((v) => v.assetId === image.assetId)) return;
          onChange({ venue: [...venue, image] });
        }}
      />
      <UploadGroup
        projectId={projectId}
        icon={Stamp}
        title={t('wizard.style.logoTitle')}
        body={t('wizard.style.logoBody')}
        items={logo ? [{ key: logo.assetId, url: logo.url, name: logo.name }] : []}
        remaining={logo ? 0 : 1}
        onUploaded={(assets) => onChange({ logo: assets[0] ? toImage(assets[0]) : logo })}
        onRemove={() => onChange({ logo: null })}
        onDropImage={(dropped) => {
          const image = fromHub(dropped);
          if (image && !logo) onChange({ logo: image });
        }}
      />
    </div>
  );
}
