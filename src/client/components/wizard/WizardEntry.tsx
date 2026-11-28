import { ArrowRight, Megaphone, Wand2 } from 'lucide-react';
import { Link } from 'react-router';
import { useI18n } from '../../i18n';
import { buttonClass } from '../ui';
import { loadCampaignWizardState } from './campaignState';
import { loadWizardState } from './state';

/**
 * Proje sayfasında sihirbaza giriş kartı; aktif sekmeye göre menü fotoğrafı veya kampanya sihirbazını açar.
 * Yarım kalmış bir sihirbaz varsa "devam et" der.
 */
export function WizardEntry({ projectId, kind }: { projectId: string; kind: 'menu' | 'campaign' }) {
  const { t } = useI18n();
  const isMenu = kind === 'menu';
  const inProgress = isMenu ? loadWizardState(projectId) !== null : loadCampaignWizardState(projectId) !== null;
  const Icon = isMenu ? Wand2 : Megaphone;

  return (
    <section className="flex flex-col gap-4 rounded-lg bg-night p-5 text-white sm:flex-row sm:items-center sm:p-6">
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-brand text-ink">
        <Icon className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-mono text-xs tracking-[0.08em] text-night-muted uppercase">{t('wizard.entryEyebrow')}</p>
        <h2 className="text-xl font-medium tracking-[-0.03em]">{isMenu ? t('wizard.entryTitle') : t('campaignWizard.entryTitle')}</h2>
        <p className="mt-1 max-w-2xl text-sm text-night-muted">{isMenu ? t('wizard.entryBody') : t('campaignWizard.entryBody')}</p>
      </div>
      <Link
        to={`/app/projects/${projectId}/${isMenu ? 'wizard' : 'campaign-wizard'}`}
        className={buttonClass('primary', 'lg', 'self-start sm:self-center')}
      >
        {inProgress ? t('wizard.entryResume') : t('wizard.entryCta')}
        <ArrowRight className="size-4" />
      </Link>
    </section>
  );
}
