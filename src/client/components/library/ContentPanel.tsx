import { useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  ChefHat,
  ChevronLeft,
  CloudUpload,
  Film,
  MousePointerClick,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import { ASSET_MIME_TYPES, type AssetKind } from '../../../shared/schemas';
import type { ProjectDetailDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { buildLibrary, hasFiles, thumbUrl, writeDragItem, type LibraryItem } from '../../lib/library';
import { queryClient, queryKeys, useBrandingGenerations, useSocialGenerations } from '../../lib/queries';
import { useKindLabel } from '../hub/useHubData';
import { Button, cn } from '../ui';
import { useLibrary } from './LibraryContext';

export type LibraryTab = 'menu' | 'uploads' | 'generated';
type KindFilter = 'all' | AssetKind;

export const LIBRARY_TABS: Array<{ id: LibraryTab; icon: LucideIcon }> = [
  { id: 'menu', icon: UtensilsCrossed },
  { id: 'uploads', icon: CloudUpload },
  { id: 'generated', icon: Sparkles },
];

const ACCEPT = Object.values(ASSET_MIME_TYPES).flat().join(',');

interface ContentPanelProps {
  project: ProjectDetailDTO;
  tab: LibraryTab;
  onTabChange: (tab: LibraryTab) => void;
  onCollapse?: () => void;
  className?: string;
}

export function ContentPanel({ project, tab, onTabChange, onCollapse, className }: ContentPanelProps) {
  const { t } = useI18n();
  const { uploadFiles, uploading, activeTarget } = useLibrary();
  const fileInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<KindFilter>('all');
  const [fileOver, setFileOver] = useState(false);
  const dragDepth = useRef(0);

  // Sosyal medya ve marka üretimleri de referans olarak kullanılabilsin.
  const kindLabel = useKindLabel();
  const social = useSocialGenerations(project.id);
  const branding = useBrandingGenerations(project.id);
  const library = useMemo(
    () => buildLibrary(project, kindLabel, [...(social.data ?? []), ...(branding.data ?? [])]),
    [branding.data, kindLabel, project, social.data],
  );

  const tabLabels: Record<LibraryTab, string> = {
    menu: t('library.tabMenu'),
    uploads: t('library.tabUploads'),
    generated: t('library.tabGenerated'),
  };

  const items = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return library[tab].filter(
      (item) =>
        (tab === 'menu' || filter === 'all' || item.kind === filter) &&
        (!q || `${item.label} ${item.sublabel ?? ''}`.toLocaleLowerCase().includes(q)),
    );
  }, [filter, library, query, tab]);

  const startUpload = async (files: FileList | File[]) => {
    const created = await uploadFiles(files);
    if (created.length) onTabChange('uploads');
  };

  // Masaüstünden dosya sürüklenince tüm panel yükleme alanına dönüşür.
  const fileDrag = {
    onDragEnter: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      dragDepth.current += 1;
      setFileOver(true);
    },
    onDragOver: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    },
    onDragLeave: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setFileOver(false);
    },
    onDrop: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth.current = 0;
      setFileOver(false);
      void startUpload(e.dataTransfer.files);
    },
  };

  const filters: Array<{ id: KindFilter; label: string }> = [
    { id: 'all', label: t('library.filterAll') },
    { id: 'image', label: t('library.filterImage') },
    { id: 'video', label: t('library.filterVideo') },
    { id: 'audio', label: t('library.filterAudio') },
  ];

  return (
    <section
      aria-label={t('library.title')}
      className={cn('relative flex min-h-0 flex-col rounded-2xl bg-white shadow-sm ring-1 ring-ink/8', className)}
      {...fileDrag}
    >
      {/* Başlık + yükleme + arama */}
      <div className="space-y-3 border-b border-ink/8 p-4">
        <h2 className="text-base font-extrabold tracking-tight">{t('library.title')}</h2>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) void startUpload(e.target.files);
            e.target.value = '';
          }}
        />
        <Button
          className="w-full"
          icon={<CloudUpload className="size-4" />}
          loading={uploading}
          onClick={() => fileInput.current?.click()}
        >
          {uploading ? t('library.uploading') : t('library.upload')}
        </Button>
        <label className="relative block">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink/35" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('library.search')}
            className="h-9 w-full rounded-xl bg-surface pr-3 pl-9 text-sm ring-1 ring-ink/8 outline-none placeholder:text-ink/35 focus:ring-2 focus:ring-brand"
          />
        </label>
      </div>

      {/* Sekmeler */}
      <div role="tablist" className="flex gap-1 border-b border-ink/8 px-2">
        {LIBRARY_TABS.map(({ id }) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            onClick={() => onTabChange(id)}
            className={cn(
              '-mb-px flex flex-1 items-center justify-center gap-1.5 border-b-[3px] px-1 py-2.5 text-sm font-bold transition-colors',
              tab === id ? 'border-brand text-ink' : 'border-transparent text-ink-muted hover:text-ink',
            )}
          >
            {tabLabels[id]}
            <span className="rounded-full bg-ink/5 px-1.5 text-[10px] text-ink-muted tabular-nums">{library[id].length}</span>
          </button>
        ))}
      </div>

      {tab !== 'menu' && (
        <div className="flex gap-1.5 overflow-x-auto px-4 pt-3">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={cn(
                'shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition',
                filter === f.id ? 'bg-ink text-white' : 'bg-surface text-ink-muted ring-1 ring-ink/8 hover:text-ink',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {/* Öğe ızgarası (masonry) */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {items.length === 0 ? (
          <PanelEmpty tab={tab} searching={Boolean(query.trim()) || filter !== 'all'} onUpload={() => fileInput.current?.click()} />
        ) : (
          <div className="columns-2 gap-2">
            {items.map((item) => (
              <LibraryTile key={item.key} item={item} projectId={project.id} />
            ))}
          </div>
        )}
      </div>

      {/* Aktif hedef / ipucu */}
      <div className="flex items-start gap-2 border-t border-ink/8 px-4 py-3 text-xs text-ink-muted">
        <MousePointerClick className="mt-px size-3.5 shrink-0 text-brand" />
        <span>
          {activeTarget ? (
            <>
              <span className="font-semibold text-ink">{t('library.activeTarget', { name: activeTarget.label })}</span>
              <span className="block">{t('library.dragHint')}</span>
            </>
          ) : (
            t('library.noTarget')
          )}
        </span>
      </div>

      {/* Canva'daki gibi sağ kenarda daraltma tutamacı */}
      {onCollapse && (
        <button
          type="button"
          onClick={onCollapse}
          aria-label={t('library.collapse')}
          title={t('library.collapse')}
          className="absolute top-1/2 -right-4 z-10 hidden h-16 w-8 -translate-y-1/2 place-items-center rounded-full bg-white text-ink shadow-md ring-1 ring-ink/10 hover:text-brand lg:grid"
        >
          <ChevronLeft className="size-4" />
        </button>
      )}

      {fileOver && (
        <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-2xl border-2 border-dashed border-brand bg-brand-soft/90">
          <div className="flex flex-col items-center gap-2 text-brand">
            <CloudUpload className="size-8" />
            <span className="text-sm font-bold">{t('library.dropToUpload')}</span>
          </div>
        </div>
      )}
    </section>
  );
}

function PanelEmpty({ tab, searching, onUpload }: { tab: LibraryTab; searching: boolean; onUpload: () => void }) {
  const { t } = useI18n();
  if (searching) return <p className="py-10 text-center text-sm text-ink/40">{t('library.noResults')}</p>;
  if (tab === 'uploads') {
    return (
      <button
        type="button"
        onClick={onUpload}
        className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-ink/15 px-4 py-10 text-center transition hover:border-brand hover:bg-brand-soft/40"
      >
        <CloudUpload className="size-7 text-brand" />
        <span className="text-sm font-bold">{t('library.emptyUploads')}</span>
        <span className="text-xs text-ink-muted">{t('library.emptyUploadsHint')}</span>
        <span className="text-[11px] text-ink/40">{t('library.uploadHint')}</span>
      </button>
    );
  }
  return (
    <p className="py-10 text-center text-sm text-ink/40">{tab === 'menu' ? t('library.emptyMenu') : t('library.emptyGenerated')}</p>
  );
}

// ---------------------------------------------------------------------------
// Tek öğe
// ---------------------------------------------------------------------------

function LibraryTile({ item, projectId }: { item: LibraryItem; projectId: string }) {
  const { t } = useI18n();
  const { setDragging, addToActive } = useLibrary();
  const videoRef = useRef<HTMLVideoElement>(null);

  const remove = useMutation({
    mutationFn: () => api(`/projects/${projectId}/assets/${item.ref.id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) }),
  });

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      addToActive(item);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      onDragStart={(e) => {
        writeDragItem(e, item);
        setDragging(item);
      }}
      onDragEnd={() => setDragging(null)}
      onClick={() => addToActive(item)}
      onKeyDown={onKeyDown}
      onMouseEnter={() => void videoRef.current?.play().catch(() => undefined)}
      onMouseLeave={() => videoRef.current?.pause()}
      title={`${item.label} — ${t('library.addToEditor')}`}
      className={cn(
        'group relative mb-2 block w-full cursor-grab break-inside-avoid overflow-hidden rounded-xl bg-surface ring-1 ring-ink/8 select-none',
        'hover:shadow-md hover:ring-2 hover:ring-brand focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none active:cursor-grabbing',
        remove.isPending && 'opacity-40',
      )}
    >
      <TileMedia item={item} videoRef={videoRef} />

      {/* Alt etiket */}
      <div
        className={cn(
          'pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/80 to-transparent px-2 pt-6 pb-1.5 text-white transition-opacity',
          item.source === 'product' || item.kind === 'audio' ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
        )}
      >
        <p className="truncate text-xs font-semibold">{item.label}</p>
        {item.sublabel && <p className="truncate text-[10px] text-white/70">{item.sublabel}</p>}
      </div>

      {/* Hover aksiyonları */}
      <div className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <TileAction label={t('library.addToEditor')} onClick={() => addToActive(item)}>
          <Plus className="size-3.5" />
        </TileAction>
        {item.source === 'upload' && (
          <TileAction label={t('library.delete')} onClick={() => window.confirm(t('library.deleteConfirm')) && remove.mutate()}>
            <Trash2 className="size-3.5" />
          </TileAction>
        )}
      </div>

      {item.kind === 'video' && (
        <span className="pointer-events-none absolute top-1.5 left-1.5 grid size-6 place-items-center rounded-md bg-ink/70 text-white">
          <Film className="size-3.5" />
        </span>
      )}
    </div>
  );
}

function TileAction({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      draggable={false}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="grid size-7 place-items-center rounded-lg bg-white/95 text-ink shadow hover:bg-brand hover:text-white"
    >
      {children}
    </button>
  );
}

function TileMedia({ item, videoRef }: { item: LibraryItem; videoRef: RefObject<HTMLVideoElement | null> }) {
  const { t } = useI18n();

  if (!item.url || item.kind === null) {
    return (
      <div className="flex aspect-square flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-surface to-ink/5 p-3 pb-10 text-ink/30">
        <ChefHat className="size-7" />
        <span className="text-[10px] font-semibold tracking-wide uppercase">{t('library.noImage')}</span>
      </div>
    );
  }
  if (item.kind === 'video') {
    return <video ref={videoRef} src={item.url} muted loop playsInline preload="metadata" className="block w-full" draggable={false} />;
  }
  if (item.kind === 'audio') return <AudioTile url={item.url} />;
  return (
    <img
      src={thumbUrl(item.url)!}
      alt={item.label}
      loading="lazy"
      decoding="async"
      draggable={false}
      className={cn('checker block w-full', item.source === 'product' && 'aspect-square object-cover')}
    />
  );
}

function AudioTile({ url }: { url: string }) {
  const { t } = useI18n();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);

  return (
    <div className="relative flex h-28 items-center justify-center bg-gradient-to-br from-ink to-ink-soft pb-6">
      <Music className="absolute top-3 left-3 size-4 text-white/30" />
      <audio ref={audioRef} src={url} preload="none" onEnded={() => setPlaying(false)} onPause={() => setPlaying(false)} />
      <button
        type="button"
        draggable={false}
        aria-label={playing ? t('library.pause') : t('library.play')}
        onClick={(e) => {
          e.stopPropagation();
          const audio = audioRef.current;
          if (!audio) return;
          if (audio.paused) {
            void audio.play().then(() => setPlaying(true)).catch(() => undefined);
          } else {
            audio.pause();
          }
        }}
        className="grid size-10 place-items-center rounded-full bg-brand text-white shadow-lg transition hover:scale-105"
      >
        {playing ? <Pause className="size-4" /> : <Play className="ml-0.5 size-4" />}
      </button>
    </div>
  );
}

/** Panel daraltıldığında görünen ince ikon şeridi. */
export function ContentPanelRail({ onOpen }: { onOpen: (tab: LibraryTab) => void }) {
  const { t } = useI18n();
  const labels: Record<LibraryTab, string> = {
    menu: t('library.tabMenu'),
    uploads: t('library.tabUploads'),
    generated: t('library.tabGenerated'),
  };
  return (
    <nav aria-label={t('library.title')} className="flex flex-col items-center gap-1 rounded-2xl bg-white py-3 shadow-sm ring-1 ring-ink/8">
      {LIBRARY_TABS.map(({ id, icon: Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => onOpen(id)}
          title={labels[id]}
          className="flex w-full flex-col items-center gap-1 px-1 py-2 text-[10px] font-semibold text-ink-muted hover:text-brand"
        >
          <span className="grid size-9 place-items-center rounded-xl bg-surface ring-1 ring-ink/8">
            <Icon className="size-4" />
          </span>
          {labels[id]}
        </button>
      ))}
    </nav>
  );
}
