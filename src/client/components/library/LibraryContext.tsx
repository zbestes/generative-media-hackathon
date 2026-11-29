import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { CheckCircle2, Info } from 'lucide-react';
import { MAX_ASSET_BYTES, MAX_REFERENCES, assetKindFromMime } from '../../../shared/schemas';
import type { AssetDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import type { LibraryItem } from '../../lib/library';
import { queryClient, queryKeys } from '../../lib/queries';
import { useErrorText } from '../../lib/useErrorText';
import { cn } from '../ui';

/**
 * İçerik paneli ile üretim editörleri arasındaki köprü:
 *  - sürüklenen öğeyi tüm drop alanlarına duyurur (vurgulama için)
 *  - "aktif editör" kaydını tutar (tıkla-ekle ve mobil kullanım için)
 *  - dosya yüklemeyi tek yerden yönetir
 */

export type AddResult = 'added' | 'duplicate' | 'limit' | 'rejected';

interface Target {
  id: string;
  label: () => string;
  accept: (item: LibraryItem) => AddResult;
  /** Hedefin kendi öğe sınırı (bildirimde gösterilir) */
  limit?: number;
}

interface Notice {
  id: number;
  text: string;
  tone: 'success' | 'info';
}

interface LibraryContextValue {
  dragging: LibraryItem | null;
  setDragging: (item: LibraryItem | null) => void;
  activeTarget: { id: string; label: string } | null;
  registerTarget: (target: Target) => () => void;
  activateTarget: (id: string) => void;
  addToActive: (item: LibraryItem) => void;
  uploadFiles: (files: FileList | File[]) => Promise<AssetDTO[]>;
  uploading: boolean;
  notify: (text: string, tone?: Notice['tone']) => void;
  /** `limit`: alanın kendi sınırı (verilmezse genel referans sınırı) */
  reportAdd: (result: AddResult, item: LibraryItem, limit?: number) => void;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

export function LibraryProvider({ projectId, children }: { projectId: string; children: ReactNode }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const targets = useRef(new Map<string, Target>());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [dragging, setDragging] = useState<LibraryItem | null>(null);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const notify = useCallback((text: string, tone: Notice['tone'] = 'success') => {
    setNotice({ id: Date.now(), text, tone });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2400);
    return () => clearTimeout(timer);
  }, [notice]);

  // Sürükleme sayfa dışında bitse bile vurguyu temizle.
  useEffect(() => {
    if (!dragging) return;
    const clear = () => setDragging(null);
    window.addEventListener('dragend', clear);
    window.addEventListener('drop', clear);
    return () => {
      window.removeEventListener('dragend', clear);
      window.removeEventListener('drop', clear);
    };
  }, [dragging]);

  const registerTarget = useCallback((target: Target) => {
    targets.current.set(target.id, target);
    setActiveId((current) => current ?? target.id);
    return () => {
      targets.current.delete(target.id);
      setActiveId((current) => (current === target.id ? (targets.current.keys().next().value ?? null) : current));
    };
  }, []);

  const reportAdd = useCallback(
    (result: AddResult, item: LibraryItem, limit = MAX_REFERENCES) => {
      if (result === 'added') notify(t('library.added', { name: item.label }));
      else if (result === 'duplicate') notify(t('library.alreadyAdded', { name: item.label }), 'info');
      else if (result === 'limit') notify(t('library.limitReached', { count: limit }), 'info');
      else if (result === 'rejected') notify(t('library.imageOnly'), 'info');
    },
    [notify, t],
  );

  const addToActive = useCallback(
    (item: LibraryItem) => {
      const target = activeId ? targets.current.get(activeId) : undefined;
      if (!target) {
        notify(t('library.noTarget'), 'info');
        return;
      }
      reportAdd(target.accept(item), item, target.limit);
    },
    [activeId, notify, reportAdd, t],
  );

  const uploadFiles = useCallback(
    async (fileList: FileList | File[]): Promise<AssetDTO[]> => {
      const files = Array.from(fileList).filter((file) => assetKindFromMime(file.type) && file.size <= MAX_ASSET_BYTES);
      if (files.length === 0) {
        notify(t('errors.UNSUPPORTED_FILE_TYPE'), 'info');
        return [];
      }
      const form = new FormData();
      files.forEach((file) => form.append('files', file));
      setUploading(true);
      try {
        const { assets } = await api<{ assets: AssetDTO[] }>(`/projects/${projectId}/assets`, { method: 'POST', body: form });
        await queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
        return assets;
      } catch (err) {
        notify(errorText(err) ?? t('errors.UPLOAD_ERROR'), 'info');
        return [];
      } finally {
        setUploading(false);
      }
    },
    [errorText, notify, projectId, t],
  );

  const activeTarget = activeId && targets.current.has(activeId) ? { id: activeId, label: targets.current.get(activeId)!.label() } : null;

  const value: LibraryContextValue = {
    dragging,
    setDragging,
    activeTarget,
    registerTarget,
    activateTarget: setActiveId,
    addToActive,
    uploadFiles,
    uploading,
    notify,
    reportAdd,
  };

  return (
    <LibraryContext.Provider value={value}>
      {children}
      {notice && (
        <div
          key={notice.id}
          role="status"
          className={cn(
            'fixed bottom-6 left-1/2 z-[90] flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold shadow-xl',
            notice.tone === 'success' ? 'bg-ink text-white' : 'bg-white text-ink ring-1 ring-ink/10',
          )}
        >
          {notice.tone === 'success' ? <CheckCircle2 className="size-4 text-brand" /> : <Info className="size-4 text-brand" />}
          {notice.text}
        </div>
      )}
    </LibraryContext.Provider>
  );
}

export function useLibrary(): LibraryContextValue {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error('useLibrary must be used inside <LibraryProvider>');
  return ctx;
}

/** Kütüphaneden öğe kabul eden bir editörü (drop + tıkla-ekle hedefi) kaydeder. */
export function useLibraryTarget(label: string, accept: (item: LibraryItem) => AddResult, limit?: number) {
  const id = useId();
  const { registerTarget, activateTarget, activeTarget, dragging } = useLibrary();
  const acceptRef = useRef(accept);
  const labelRef = useRef(label);

  useLayoutEffect(() => {
    acceptRef.current = accept;
    labelRef.current = label;
  });

  useEffect(
    () => registerTarget({ id, label: () => labelRef.current, accept: (item) => acceptRef.current(item), limit }),
    [id, registerTarget, limit],
  );

  return useMemo(
    () => ({ isActive: activeTarget?.id === id, activate: () => activateTarget(id), dragging }),
    [activeTarget?.id, activateTarget, dragging, id],
  );
}
