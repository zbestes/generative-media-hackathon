import { Stamp, Store } from 'lucide-react';
import { MAX_VENUE_IMAGES } from '../../../shared/schemas';
import type { AssetDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { UploadGroup } from '../branding/UploadGroup';
import type { WizardImage } from './state';

interface Props {
  projectId: string;
  venue: WizardImage[];
  logo: WizardImage | null;
  onChange: (patch: { venue?: WizardImage[]; logo?: WizardImage | null }) => void;
}

const toImage = (asset: AssetDTO): WizardImage => ({ assetId: asset.id, url: asset.mediaUrl, name: asset.name });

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
      />
    </div>
  );
}
