import type { ThemeId } from '../../../shared/themes';
import { useI18n } from '../../i18n';
import { ThemePicker } from '../generation/ThemePicker';
import { Field, Input } from '../ui';
import { StepHeading } from './StepHeading';

interface StyleStepProps {
  themeId: ThemeId;
  note: string;
  restaurantSwatch?: [string, string];
  onChange: (patch: { themeId?: ThemeId; note?: string }) => void;
}

/** Adım 3: görünüm (tema) ve isteğe bağlı kısa not. Model, prompt gibi teknik ayar yok. */
export function StyleStep({ themeId, note, restaurantSwatch, onChange }: StyleStepProps) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-6">
      <StepHeading title={t('wizard.style.title')} body={t('wizard.style.body')} />
      <ThemePicker value={themeId} onChange={(value) => value && onChange({ themeId: value })} restaurantSwatch={restaurantSwatch} />
      <Field label={t('wizard.style.note')} optional={t('common.optional')} htmlFor="wizard-note" className="max-w-xl">
        <Input
          id="wizard-note"
          value={note}
          maxLength={300}
          onChange={(e) => onChange({ note: e.target.value })}
          placeholder={t('wizard.style.notePlaceholder')}
        />
      </Field>
    </div>
  );
}
