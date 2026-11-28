import type { ThemeId } from '../../../shared/themes';
import type { ProductDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { Plate } from '../Plate';
import { Ticket } from '../Ticket';
import { Leader } from '../ui';
import { StepHeading } from './StepHeading';
import { productPhoto } from './state';

interface GenerateStepProps {
  products: ProductDTO[];
  themeId: ThemeId;
  /** Görünüm adımında eklenen restoran görseli sayısı ve logo */
  venueCount?: number;
  hasLogo?: boolean;
}

/** Adım 4: sipariş fişi biçiminde özet. Asıl "oluştur" butonu sayfanın alt çubuğundadır. */
export function GenerateStep({ products, themeId, venueCount = 0, hasLogo = false }: GenerateStepProps) {
  const { t } = useI18n();
  const withPhoto = products.filter((p) => productPhoto(p)).length;

  const rows: Array<[string, string]> = [
    [t('wizard.generate.dishes'), String(products.length)],
    [t('wizard.generate.withPhoto'), String(withPhoto)],
    [t('wizard.generate.fromScratch'), String(products.length - withPhoto)],
    [t('wizard.generate.style'), t(`themes.${themeId}.name`)],
    ...(venueCount > 0 ? ([[t('wizard.generate.venue'), String(venueCount)]] as Array<[string, string]>) : []),
    ...(hasLogo ? ([[t('wizard.generate.logo'), t('wizard.generate.logoAdded')]] as Array<[string, string]>) : []),
  ];

  return (
    <div className="flex flex-col gap-6">
      <StepHeading title={t('wizard.generate.title')} body={t('wizard.generate.body')} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
          {products.map((product) => (
            <li key={product.id} className="flex flex-col items-center gap-1.5 text-center">
              <Plate src={productPhoto(product)?.url} alt={product.name} className="size-16" />
              <span className="line-clamp-2 text-xs leading-tight">{product.name}</span>
            </li>
          ))}
        </ul>

        <Ticket title={t('wizard.generate.ticket')} className="h-fit bg-surface">
          {rows.map(([label, value]) => (
            <span key={label} className="flex items-baseline gap-2">
              <span className="text-ink-muted">{label}</span>
              <Leader />
              <span className="max-w-[60%] truncate text-right">{value}</span>
            </span>
          ))}
          <span className="mt-2 flex items-baseline gap-2 border-t border-dashed border-ink/30 pt-2 font-semibold">
            {t('wizard.generate.images')}
            <Leader />
            {products.length}
          </span>
        </Ticket>
      </div>
    </div>
  );
}
