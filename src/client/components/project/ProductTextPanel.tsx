import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { FEAST_ALLERGENS, FEAST_BADGES } from '../../../shared/feast';
import type { ProductText } from '../../../shared/schemas';
import type { ProductDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { queryClient, queryKeys } from '../../lib/queries';
import { useErrorText } from '../../lib/useErrorText';
import { Button, ErrorText, Textarea, cn } from '../ui';

interface ProductTextEditorProps {
  text: ProductTextSuggestion;
  /** Anahtar read_write değilse feast'e yazılamaz */
  canWriteFeast: boolean;
}

function toggle<T extends string>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((value) => value !== item) : [...list, item];
}

/**
 * Fotoğraftan açıklama, rozet ve alerjen önerisi. Öneri butonu ürün kartının eylem satırında durur
 * (`suggest`), öneri gelince kartta `ProductTextEditor` açılır.
 */
export function useProductTextSuggestion(projectId: string, product: ProductDTO) {
  const base = `/projects/${projectId}/products/${product.id}`;
  const [draft, setDraft] = useState<ProductText | null>(null);
  const suggest = useMutation({
    mutationFn: () => api<{ suggestion: ProductText }>(`${base}/suggest-text`, { method: 'POST' }),
    onSuccess: ({ suggestion }) => setDraft(suggestion),
  });
  const apply = useMutation({
    mutationFn: (text: ProductText) => api(`${base}/apply-text`, { method: 'POST', body: text }),
    onSuccess: () => {
      setDraft(null);
      return queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
    },
  });
  return { draft, setDraft, suggest, apply, error: suggest.error ?? apply.error };
}

export type ProductTextSuggestion = ReturnType<typeof useProductTextSuggestion>;

/** Önerilen metni düzenletir; kullanıcı onaylayınca feast'e yazar. Öneri yoksa yalnızca hatayı gösterir. */
export function ProductTextEditor({ text, canWriteFeast }: ProductTextEditorProps) {
  const { t, tryT } = useI18n();
  const errorText = useErrorText();
  const { draft, setDraft, apply, error } = text;
  if (!draft && !error) return null;

  const chips = <T extends string>(all: readonly T[], selected: T[], group: 'badges' | 'allergens', onChange: (next: T[]) => void) => (
    <div className="flex flex-wrap gap-1.5">
      {all.map((item) => (
        <button
          key={item}
          type="button"
          aria-pressed={selected.includes(item)}
          onClick={() => onChange(toggle(selected, item))}
          className={cn(
            'rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 transition',
            selected.includes(item) ? 'bg-ink text-white ring-ink' : 'bg-white text-ink-muted ring-ink/15 hover:ring-ink/40',
          )}
        >
          {tryT(`productText.${group}.${item}`, item)}
        </button>
      ))}
    </div>
  );

  return (
    <div className="mt-4 border-t border-ink/8 pt-3">
      {draft && (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold tracking-wider text-ink/40 uppercase">{t('productText.description')}</span>
            <Textarea
              rows={3}
              maxLength={1000}
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            />
          </label>
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold tracking-wider text-ink/40 uppercase">{t('productText.badgesLabel')}</span>
            {chips(FEAST_BADGES, draft.badges, 'badges', (badges) => setDraft({ ...draft, badges }))}
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold tracking-wider text-ink/40 uppercase">{t('productText.allergensLabel')}</span>
            {chips(FEAST_ALLERGENS, draft.allergens, 'allergens', (allergens) => setDraft({ ...draft, allergens }))}
          </div>
          <p className="text-xs text-ink-muted">{t('productText.reviewHint')}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="dark"
              icon={<Send className="size-3.5" />}
              loading={apply.isPending}
              disabled={!canWriteFeast || draft.description.trim().length === 0}
              onClick={() => apply.mutate({ ...draft, description: draft.description.trim() })}
            >
              {t('productText.apply')}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setDraft(null)}>
              {t('common.cancel')}
            </Button>
          </div>
          {!canWriteFeast && <p className="text-xs text-ink-muted">{t('productText.readOnly')}</p>}
        </div>
      )}
      {error && (
        <div className="mt-2">
          <ErrorText>{errorText(error)}</ErrorText>
        </div>
      )}
    </div>
  );
}
