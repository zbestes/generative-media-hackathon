import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  ChefHat,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Download,
  ExternalLink,
  Film,
  LayoutGrid,
  Loader2,
  Maximize2,
  Minimize2,
  MousePointerClick,
  Music,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { ASSET_MIME_TYPES, type AssetKind } from '../../../shared/schemas';
import type { GenerationDTO, ProjectDetailDTO } from '../../../shared/types';
import { useI18n, type TKey } from '../../i18n';
import { formatDateTime } from '../../lib/format';
import { thumbUrl, writeDragItem } from '../../lib/library';
import { useLibrary } from '../library/LibraryContext';
import { Button, Leader, cn } from '../ui';
import { useHubData, type HubItem, type HubTab } from './useHubData';
import { useWindowFileDrop } from './useWindowFileDrop';

/**
 * İçerik merkezi: projenin bütün içeriği (menü fotoğrafları, yüklemeler, tüm üretimler) tek yerde.
 *  - dock:   sağ kenarda ince sekme (sihirbazların alt çubuklarını kapatmaz)
 *  - widget: sağda yüzen pencere; öğeler editörlere sürüklenebilir
 *  - full:   tam ekran galeri (arama, tür filtresi, güne göre gruplar)
 * Sayfanın herhangi bir yerine bırakılan dosyalar içerik merkezine yüklenir.
 */

type HubMode = 'dock' | 'widget' | 'full';
type KindFilter = 'all' | AssetKind;

const MODE_KEY = 'fl_hub_mode';
const ACCEPT = Object.values(ASSET_MIME_TYPES).flat().join(',');

const TABS: Array<{ id: HubTab; label: TKey }> = [
  { id: 'all', label: 'hub.tabAll' },
  { id: 'generated', label: 'library.tabGenerated' },
  { id: 'uploads', label: 'library.tabUploads' },
  { id: 'menu', label: 'library.tabMenu' },
];

const KIND_FILTERS: Array<{ id: KindFilter; label: TKey }> = [
  { id: 'all', label: 'library.filterAll' },
  { id: 'image', label: 'library.filterImage' },
  { id: 'video', label: 'library.filterVideo' },
  { id: 'audio', label: 'library.filterAudio' },
];

function readMode(): HubMode {
  try {
    return localStorage.getItem(MODE_KEY) === 'widget' ? 'widget' : 'dock';
  } catch {
    return 'dock';
  }
}

function saveMode(mode: HubMode): void {
  try {
    // Tam ekran kalıcı değil: sayfa yenilenince pencere olarak açılır.
    localStorage.setItem(MODE_KEY, mode === 'dock' ? 'dock' : 'widget');
  } catch {
    // yoksay
  }
}

export function ContentHub({ project }: { project: ProjectDetailDTO }) {
  const { t } = useI18n();
  const { uploadFiles, uploading, notify } = useLibrary();
  const { lists, pending, kindLabel } = useHubData(project);
  const fileInput = useRef<HTMLInputElement>(null);

  const [mode, setModeState] = useState<HubMode>(readMode);
  const [tab, setTab] = useState<HubTab>('all');
  const [kind, setKind] = useState<KindFilter>('all');
  const [query, setQuery] = useState('');
  const [previewKey, setPreviewKey] = useState<string | null>(null);

  const setMode = useCallback((next: HubMode) => {
    setModeState(next);
    saveMode(next);
  }, []);

  const upload = useCallback(
    async (files: FileList | File[]) => {
      const created = await uploadFiles(files);
      if (!created.length) return;
      notify(t('hub.uploaded', { count: created.length }));
      // Yüklenenler görünsün: yüklemeler sekmesi, filtresiz; kapalıysa pencere açılır.
      setTab('uploads');
      setKind('all');
      setQuery('');
      setModeState((current) => {
        const next = current === 'dock' ? 'widget' : current;
        saveMode(next);
        return next;
      });
    },
    [notify, t, uploadFiles],
  );

  const dropActive = useWindowFileDrop((files) => void upload(files));

  const items = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return lists[tab].filter(
      (item) =>
        (kind === 'all' || item.kind === kind) &&
        (!q || `${item.label} ${item.sublabel ?? ''} ${item.prompt ?? ''}`.toLocaleLowerCase().includes(q)),
    );
  }, [kind, lists, query, tab]);

  const showPending = (tab === 'all' || tab === 'generated') && !query.trim() && kind !== 'audio' ? pending : [];
  const previewIndex = previewKey ? items.findIndex((item) => item.key === previewKey) : -1;
  const total = lists.all.length;

  // Esc: önce önizleme, sonra tam ekran kapanır.
  useEffect(() => {
    if (mode !== 'full' && previewKey === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (previewKey !== null) setPreviewKey(null);
      else setMode('widget');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, previewKey, setMode]);

  // Tam ekran / önizleme açıkken arka sayfa kaymasın.
  useEffect(() => {
    if (mode !== 'full' && previewKey === null) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mode, previewKey]);

  const view: HubViewProps = {
    project,
    items,
    pending: showPending,
    kindLabel,
    counts: { all: lists.all.length, generated: lists.generated.length, uploads: lists.uploads.length, menu: lists.menu.length },
    pendingCount: pending.length,
    tab,
    onTab: setTab,
    kind,
    onKind: setKind,
    query,
    onQuery: setQuery,
    uploading,
    onUpload: () => fileInput.current?.click(),
    onPreview: (item) => setPreviewKey(item.key),
    onMode: setMode,
  };

  return (
    <>
      <input
        ref={fileInput}
        type="file"
        multiple
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void upload(e.target.files);
          e.target.value = '';
        }}
      />

      {mode === 'dock' && <HubDock items={lists.all} total={total} pendingCount={pending.length} onOpen={() => setMode('widget')} />}
      {mode === 'widget' && <HubWidget {...view} />}
      {mode === 'full' && <HubFullScreen {...view} />}

      {previewIndex >= 0 && (
        <HubLightbox
          items={items}
          index={previewIndex}
          onIndex={(next) => setPreviewKey(items[next]?.key ?? null)}
          onClose={() => setPreviewKey(null)}
        />
      )}

      {dropActive && <DropOverlay />}
    </>
  );
}

interface HubViewProps {
  project: ProjectDetailDTO;
  items: HubItem[];
  pending: GenerationDTO[];
  kindLabel: (kind: GenerationDTO['kind']) => string;
  counts: Record<HubTab, number>;
  pendingCount: number;
  tab: HubTab;
  onTab: (tab: HubTab) => void;
  kind: KindFilter;
  onKind: (kind: KindFilter) => void;
  query: string;
  onQuery: (query: string) => void;
  uploading: boolean;
  onUpload: () => void;
  onPreview: (item: HubItem) => void;
  onMode: (mode: HubMode) => void;
}

// ---------------------------------------------------------------------------
// Kapalı hal: sağ kenarda sekme
// ---------------------------------------------------------------------------

function HubDock({ items, total, pendingCount, onOpen }: { items: HubItem[]; total: number; pendingCount: number; onOpen: () => void }) {
  const { t } = useI18n();
  const thumbs = items.filter((item) => item.url && item.kind === 'image').slice(0, 3);

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t('hub.open')}
      title={t('hub.open')}
      className="group fixed top-1/2 right-0 z-40 flex -translate-y-1/2 flex-col items-center gap-3 rounded-l-lg bg-night px-2 py-4 text-white shadow-xl ring-1 ring-white/10 transition-[padding] hover:bg-night-soft hover:pr-3"
    >
      <LayoutGrid className="size-4 text-brand" />
      {thumbs.length > 0 && (
        <span className="flex flex-col -space-y-3 max-sm:hidden">
          {thumbs.map((item) => (
            <img
              key={item.key}
              src={thumbUrl(item.url)!}
              alt=""
              decoding="async"
              draggable={false}
              className="size-9 rounded-sm object-cover ring-2 ring-night transition-transform group-hover:-translate-x-0.5"
            />
          ))}
        </span>
      )}
      <span className="rotate-180 font-mono text-[11px] tracking-[0.14em] uppercase [writing-mode:vertical-rl]">{t('hub.title')}</span>
      <span className="font-mono text-[11px] text-night-muted tabular-nums">{total}</span>
      {pendingCount > 0 && (
        <span className="relative flex size-2.5" title={t('hub.pending', { count: pendingCount })}>
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand opacity-75" />
          <span className="relative inline-flex size-2.5 rounded-full bg-brand" />
        </span>
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Pencere
// ---------------------------------------------------------------------------

function HubWidget(props: HubViewProps) {
  const { t } = useI18n();
  const { items, pending, counts, pendingCount, tab, onTab, uploading, onUpload, onPreview, onMode, kindLabel } = props;

  return (
    <section
      aria-label={t('hub.title')}
      className="fixed inset-x-2 top-20 bottom-2 z-40 flex flex-col overflow-hidden rounded-lg bg-white shadow-2xl ring-1 ring-ink/10 sm:inset-x-auto sm:top-24 sm:right-4 sm:bottom-24 sm:w-[400px]"
    >
      <header className="flex items-center gap-2 bg-night py-2.5 pr-2 pl-4 text-white">
        <LayoutGrid className="size-4 shrink-0 text-brand" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold">{t('hub.title')}</h2>
          <p className="truncate font-mono text-[11px] text-night-muted">
            {t('hub.count', { count: counts.all })}
            {pendingCount > 0 && <span className="text-white"> · {t('hub.pending', { count: pendingCount })}</span>}
          </p>
        </div>
        <HeaderButton label={t('hub.upload')} onClick={onUpload}>
          {uploading ? <Loader2 className="size-4 animate-spin" /> : <CloudUpload className="size-4" />}
        </HeaderButton>
        <HeaderButton label={t('hub.expand')} onClick={() => onMode('full')}>
          <Maximize2 className="size-4" />
        </HeaderButton>
        <HeaderButton label={t('hub.close')} onClick={() => onMode('dock')}>
          <X className="size-4" />
        </HeaderButton>
      </header>

      <HubTabs counts={counts} tab={tab} onTab={onTab} compact />

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {items.length === 0 && pending.length === 0 ? (
          <HubEmpty filtered={counts[tab] > 0} onUpload={onUpload} compact />
        ) : (
          <div className="grid grid-cols-3 gap-1.5">
            {pending.map((gen) => (
              <PendingTile key={gen.id} label={kindLabel(gen.kind)} square />
            ))}
            {items.map((item) => (
              <HubTile key={item.key} item={item} square onPreview={() => onPreview(item)} />
            ))}
          </div>
        )}
      </div>

      <HubFooter />
    </section>
  );
}

// ---------------------------------------------------------------------------
// Tam ekran
// ---------------------------------------------------------------------------

function HubFullScreen(props: HubViewProps) {
  const { t, locale } = useI18n();
  const { project, items, pending, counts, pendingCount, tab, onTab, kind, onKind, query, onQuery, uploading, onUpload, onPreview, onMode, kindLabel } =
    props;
  const groups = useMemo(() => (tab === 'menu' ? [{ label: null, items }] : groupByDay(items, locale, t)), [items, locale, t, tab]);

  return (
    <div role="dialog" aria-modal="true" aria-label={t('hub.title')} className="fixed inset-0 z-[60] flex flex-col bg-white">
      <header className="bg-night text-white">
        <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-6">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-ink">
            <LayoutGrid className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-xl font-medium tracking-[-0.03em]">{t('hub.title')}</h2>
            <p className="truncate font-mono text-xs text-night-muted">
              {project.restaurant.name} · {t('hub.count', { count: counts.all })}
              {pendingCount > 0 && <span className="text-white"> · {t('hub.pending', { count: pendingCount })}</span>}
            </p>
          </div>

          <label className="relative order-last w-full sm:order-none sm:ml-auto sm:w-80">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-night-muted" />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              placeholder={t('hub.search')}
              className="h-10 w-full rounded-lg bg-night-soft pr-3 pl-9 text-sm text-white ring-1 ring-white/10 outline-none placeholder:text-night-muted focus:ring-2 focus:ring-brand"
            />
          </label>

          <div className="ml-auto flex items-center gap-1 sm:ml-0">
            <Button size="md" icon={<CloudUpload className="size-4" />} loading={uploading} onClick={onUpload}>
              {t('hub.upload')}
            </Button>
            <HeaderButton label={t('hub.minimize')} onClick={() => onMode('widget')} large>
              <Minimize2 className="size-4" />
            </HeaderButton>
            <HeaderButton label={t('hub.close')} onClick={() => onMode('dock')} large>
              <X className="size-5" />
            </HeaderButton>
          </div>
        </div>
      </header>

      <div className="border-b border-line">
        <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-end justify-between gap-x-6 gap-y-2 px-4 sm:px-6">
          <HubTabs counts={counts} tab={tab} onTab={onTab} />
          <div className="flex gap-1.5 overflow-x-auto pb-2.5">
            {KIND_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onKind(f.id)}
                aria-pressed={kind === f.id}
                className={cn(
                  'h-8 shrink-0 rounded-full px-3.5 text-xs font-semibold transition-colors',
                  kind === f.id ? 'bg-ink text-white' : 'bg-surface text-ink-muted hover:text-ink',
                )}
              >
                {t(f.label)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-10 px-4 py-8 sm:px-6">
          {pending.length > 0 && (
            <section>
              <GroupHeading label={t('hub.generating')} count={pending.length} />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
                {pending.map((gen) => (
                  <PendingTile key={gen.id} label={kindLabel(gen.kind)} square />
                ))}
              </div>
            </section>
          )}

          {items.length === 0 && pending.length === 0 ? (
            <HubEmpty filtered={counts[tab] > 0} onUpload={onUpload} />
          ) : (
            groups.map((group) => (
              <section key={group.label ?? 'all'}>
                {group.label && <GroupHeading label={group.label} count={group.items.length} />}
                <div className="columns-2 gap-3 sm:columns-3 lg:columns-4 xl:columns-5 2xl:columns-6">
                  {group.items.map((item) => (
                    <HubTile key={item.key} item={item} onPreview={() => onPreview(item)} className="mb-3" />
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      </div>

      <HubFooter wide />
    </div>
  );
}

function GroupHeading({ label, count }: { label: string; count: number }) {
  return (
    <h3 className="mb-4 flex items-baseline gap-3 font-mono text-xs tracking-[0.08em] text-ink-muted uppercase">
      <span className="font-semibold text-ink">{label}</span>
      <Leader />
      <span className="tabular-nums">{count}</span>
    </h3>
  );
}

/** Sıralı listeyi gün başlıklarına böler (Bugün, Dün, 12 Kasım…). */
function groupByDay(items: HubItem[], locale: string, t: (key: TKey) => string): Array<{ label: string | null; items: HubItem[] }> {
  const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const today = startOfDay(new Date());
  const thisYear = new Date().getFullYear();
  const groups: Array<{ label: string; items: HubItem[] }> = [];
  for (const item of items) {
    const date = new Date(item.createdAt);
    const days = Math.round((today - startOfDay(date)) / 86_400_000);
    const label =
      days === 0
        ? t('hub.today')
        : days === 1
          ? t('hub.yesterday')
          : new Intl.DateTimeFormat(locale, {
              day: 'numeric',
              month: 'long',
              year: date.getFullYear() === thisYear ? undefined : 'numeric',
            }).format(date);
    const last = groups.at(-1);
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}

// ---------------------------------------------------------------------------
// Ortak parçalar
// ---------------------------------------------------------------------------

function HubTabs({ counts, tab, onTab, compact = false }: { counts: Record<HubTab, number>; tab: HubTab; onTab: (tab: HubTab) => void; compact?: boolean }) {
  const { t } = useI18n();
  return (
    <div role="tablist" className={cn('flex gap-1', compact ? 'border-b border-line px-2' : '-mb-px overflow-x-auto')}>
      {TABS.map(({ id, label }) => (
        <button
          key={id}
          role="tab"
          type="button"
          aria-selected={tab === id}
          onClick={() => onTab(id)}
          className={cn(
            '-mb-px flex shrink-0 items-center gap-1.5 border-b-[3px] font-semibold transition-colors',
            compact ? 'flex-1 justify-center px-1 py-2.5 text-xs' : 'px-3 py-3 text-sm',
            tab === id ? 'border-brand text-ink' : 'border-transparent text-ink-muted hover:text-ink',
          )}
        >
          {t(label)}
          <span className="rounded-full bg-ink/5 px-1.5 font-mono text-[10px] text-ink-muted tabular-nums">{counts[id]}</span>
        </button>
      ))}
    </div>
  );
}

function HeaderButton({ label, onClick, large = false, children }: { label: string; onClick: () => void; large?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        'grid shrink-0 place-items-center rounded-lg text-night-muted transition-colors hover:bg-white/10 hover:text-white',
        large ? 'size-10' : 'size-8',
      )}
    >
      {children}
    </button>
  );
}

function HubFooter({ wide = false }: { wide?: boolean }) {
  const { t } = useI18n();
  const { activeTarget } = useLibrary();
  return (
    <footer className="border-t border-line bg-surface">
      <div
        className={cn(
          'flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 font-mono text-[11px] text-ink-muted',
          wide ? 'mx-auto w-full max-w-[1600px] px-4 sm:px-6' : 'px-4',
        )}
      >
        <CloudUpload className="size-3.5 shrink-0 text-brand" />
        <span>{t('hub.footerDrop')}</span>
        <span aria-hidden>·</span>
        <MousePointerClick className="size-3.5 shrink-0 text-brand" />
        <span>{activeTarget ? t('hub.addTo', { name: activeTarget.label }) : t('hub.footerDrag')}</span>
      </div>
    </footer>
  );
}

function HubEmpty({ filtered, onUpload, compact = false }: { filtered: boolean; onUpload: () => void; compact?: boolean }) {
  const { t } = useI18n();
  if (filtered) return <p className="py-16 text-center text-sm text-ink-muted">{t('hub.noResults')}</p>;
  return (
    <button
      type="button"
      onClick={onUpload}
      className={cn(
        'tabletop flex w-full flex-col items-center gap-3 rounded-lg border-2 border-dashed border-ink/15 text-center transition-colors hover:border-brand',
        compact ? 'px-4 py-12' : 'px-6 py-24',
      )}
    >
      <span className="grid size-16 place-items-center rounded-full bg-white text-brand ring-1 ring-ink/10">
        <CloudUpload className="size-6" />
      </span>
      <span className="bg-white px-2 text-lg font-medium tracking-[-0.02em]">{t('hub.empty')}</span>
      <span className="max-w-sm bg-white px-2 text-sm text-ink-muted">{t('hub.emptyHint')}</span>
      <span className="bg-white px-2 font-mono text-[11px] text-ink/40">{t('hub.dropHint')}</span>
    </button>
  );
}

function PendingTile({ label, square = false }: { label: string; square?: boolean }) {
  const { t } = useI18n();
  return (
    <div
      className={cn(
        'relative flex flex-col items-center justify-center gap-2 overflow-hidden rounded-lg bg-surface p-2 text-center ring-1 ring-ink/8',
        square ? 'aspect-square' : 'aspect-[4/5]',
      )}
    >
      <span className="absolute inset-0 animate-pulse bg-gradient-to-br from-transparent via-ink/5 to-transparent" />
      <Loader2 className="relative size-5 animate-spin text-brand" />
      <span className="relative font-mono text-[10px] leading-tight text-ink-muted">{t('hub.generating')}</span>
      <span className="relative line-clamp-2 text-[11px] font-semibold leading-tight">{label}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Öğe
// ---------------------------------------------------------------------------

function HubTile({ item, square = false, onPreview, className }: { item: HubItem; square?: boolean; onPreview: () => void; className?: string }) {
  const { t } = useI18n();
  const { setDragging, addToActive, activeTarget } = useLibrary();
  const videoRef = useRef<HTMLVideoElement>(null);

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
      onClick={onPreview}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPreview();
        }
      }}
      onMouseEnter={() => void videoRef.current?.play().catch(() => undefined)}
      onMouseLeave={() => videoRef.current?.pause()}
      title={item.label}
      className={cn(
        // Halka geçişsiz değişir: geçiş, karoyu (ve görseli) her karede yeniden boyatırdı.
        'group relative block w-full cursor-grab break-inside-avoid overflow-hidden rounded-lg bg-surface ring-1 ring-ink/8 select-none',
        'hover:ring-2 hover:ring-brand focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none active:cursor-grabbing',
        className,
      )}
    >
      <TileMedia item={item} square={square} videoRef={videoRef} />

      <div
        className={cn(
          'pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/80 to-transparent text-white transition-opacity',
          square ? 'px-1.5 pt-5 pb-1' : 'px-2.5 pt-8 pb-2',
          item.source === 'product' || item.kind === 'audio' ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
        )}
      >
        <p className={cn('truncate font-semibold', square ? 'text-[10px]' : 'text-xs')}>{item.label}</p>
        {!square && item.sublabel && <p className="truncate text-[10px] text-white/70">{item.sublabel}</p>}
      </div>

      {item.kind === 'video' && (
        <span className="pointer-events-none absolute top-1.5 left-1.5 grid size-6 place-items-center rounded-sm bg-ink/70 text-white">
          <Film className="size-3.5" />
        </span>
      )}

      <div className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        {activeTarget && (
          <TileAction label={t('hub.addToEditor')} onClick={() => addToActive(item)}>
            <Plus className="size-3.5" />
          </TileAction>
        )}
        {!square && item.url && (
          <a
            href={item.url}
            download
            draggable={false}
            onClick={(e) => e.stopPropagation()}
            aria-label={t('hub.download')}
            title={t('hub.download')}
            className="grid size-7 place-items-center rounded-lg bg-white/95 text-ink shadow hover:bg-brand"
          >
            <Download className="size-3.5" />
          </a>
        )}
      </div>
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
      className="grid size-7 place-items-center rounded-lg bg-white/95 text-ink shadow hover:bg-brand"
    >
      {children}
    </button>
  );
}

function TileMedia({ item, square, videoRef }: { item: HubItem; square: boolean; videoRef: RefObject<HTMLVideoElement | null> }) {
  const { t } = useI18n();
  const fit = square ? 'aspect-square object-cover' : item.source === 'product' ? 'aspect-square object-cover' : '';

  if (!item.url || item.kind === null) {
    return (
      <div className="flex aspect-square flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-surface to-ink/5 p-3 text-ink/30">
        <ChefHat className="size-6" />
        {!square && <span className="text-[10px] font-semibold tracking-wide uppercase">{t('library.noImage')}</span>}
      </div>
    );
  }
  if (item.kind === 'video') {
    return <video ref={videoRef} src={item.url} muted loop playsInline preload="metadata" draggable={false} className={cn('block w-full', fit)} />;
  }
  if (item.kind === 'audio') {
    return (
      <div className={cn('flex items-center justify-center bg-gradient-to-br from-night to-night-soft text-white/70', square ? 'aspect-square' : 'h-28')}>
        <Music className="size-6" />
      </div>
    );
  }
  return (
    <img
      src={thumbUrl(item.url)!}
      alt={item.label}
      loading="lazy"
      decoding="async"
      draggable={false}
      className={cn('checker block w-full', fit)}
    />
  );
}

// ---------------------------------------------------------------------------
// Önizleme
// ---------------------------------------------------------------------------

function HubLightbox({ items, index, onIndex, onClose }: { items: HubItem[]; index: number; onIndex: (index: number) => void; onClose: () => void }) {
  const { t, locale } = useI18n();
  const { addToActive, activeTarget } = useLibrary();
  const item = items[index];
  const hasPrev = index > 0;
  const hasNext = index < items.length - 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && hasPrev) onIndex(index - 1);
      if (e.key === 'ArrowRight' && hasNext) onIndex(index + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasNext, hasPrev, index, onIndex]);

  if (!item) return null;
  const sourceLabel = t(`hub.source.${item.source}`);

  return (
    <div role="dialog" aria-modal="true" aria-label={item.label} className="fixed inset-0 z-[70] flex flex-col bg-night/95 text-white lg:flex-row">
      <div className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center p-4 sm:p-12" onClick={onClose}>
        <span className="absolute top-4 left-4 font-mono text-xs text-night-muted tabular-nums">
          {index + 1} / {items.length}
        </span>

        <div onClick={(e) => e.stopPropagation()} className="flex max-h-full max-w-full items-center justify-center">
          <LightboxMedia item={item} />
        </div>

        {hasPrev && (
          <NavButton label={t('hub.previous')} onClick={() => onIndex(index - 1)} className="left-3 sm:left-5">
            <ChevronLeft className="size-5" />
          </NavButton>
        )}
        {hasNext && (
          <NavButton label={t('hub.next')} onClick={() => onIndex(index + 1)} className="right-3 sm:right-5">
            <ChevronRight className="size-5" />
          </NavButton>
        )}
      </div>

      <aside className="flex max-h-[45vh] shrink-0 flex-col gap-5 overflow-y-auto border-t border-white/10 bg-night-soft p-5 sm:p-6 lg:max-h-none lg:w-[360px] lg:border-t-0 lg:border-l">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[11px] tracking-[0.1em] text-night-muted uppercase">{sourceLabel}</p>
            <h3 className="mt-1 text-xl leading-tight font-medium tracking-[-0.02em] break-words">{item.label}</h3>
            {item.sublabel && <p className="mt-1 text-sm text-night-muted">{item.sublabel}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('hub.close')}
            title={t('hub.close')}
            className="grid size-9 shrink-0 place-items-center rounded-lg text-night-muted hover:bg-white/10 hover:text-white"
          >
            <X className="size-5" />
          </button>
        </div>

        <dl className="flex flex-col gap-1 border-y border-dashed border-white/15 py-3 font-mono text-xs">
          <div className="flex gap-2">
            <dt className="text-night-muted">{t('hub.created')}</dt>
            <span aria-hidden className="min-w-4 grow -translate-y-1 border-b border-dotted border-white/20" />
            <dd className="tabular-nums">{formatDateTime(item.createdAt, locale)}</dd>
          </div>
        </dl>

        {item.prompt && (
          <div className="flex min-h-0 flex-col gap-2">
            <p className="font-mono text-[11px] tracking-[0.1em] text-night-muted uppercase">{t('hub.prompt')}</p>
            <p className="max-h-48 overflow-y-auto text-xs leading-relaxed whitespace-pre-wrap text-white/80">{item.prompt}</p>
          </div>
        )}

        <div className="mt-auto flex flex-col gap-2">
          {activeTarget ? (
            <Button icon={<Plus className="size-4" />} onClick={() => addToActive(item)} className="w-full">
              {t('hub.addToEditor')}
            </Button>
          ) : (
            <p className="text-xs text-night-muted">{t('hub.noTarget')}</p>
          )}
          {item.url && (
            <div className="flex gap-2">
              <a
                href={item.url}
                download
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-white text-sm font-semibold text-ink transition-colors hover:bg-surface"
              >
                <Download className="size-4" />
                {t('hub.download')}
              </a>
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer"
                aria-label={t('hub.openOriginal')}
                title={t('hub.openOriginal')}
                className="grid size-10 place-items-center rounded-xl text-night-muted ring-1 ring-white/15 transition-colors ring-inset hover:text-white"
              >
                <ExternalLink className="size-4" />
              </a>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

function LightboxMedia({ item }: { item: HubItem }) {
  const { t } = useI18n();
  if (!item.url || item.kind === null) {
    return (
      <div className="grid size-64 place-items-center rounded-full bg-white/5 text-white/30">
        <div className="flex flex-col items-center gap-2">
          <ChefHat className="size-10" />
          <span className="text-xs font-semibold tracking-wide uppercase">{t('library.noImage')}</span>
        </div>
      </div>
    );
  }
  if (item.kind === 'video') {
    return <video key={item.url} src={item.url} controls autoPlay loop playsInline className="max-h-[calc(100vh-6rem)] max-w-full rounded-lg" />;
  }
  if (item.kind === 'audio') {
    return (
      <div className="flex w-[min(28rem,80vw)] flex-col items-center gap-6 rounded-lg bg-white/5 p-10">
        <Music className="size-10 text-brand" />
        <audio key={item.url} src={item.url} controls autoPlay className="w-full" />
      </div>
    );
  }
  return <img key={item.url} src={item.url} alt={item.label} className="checker max-h-[calc(100vh-6rem)] max-w-full rounded-lg object-contain" />;
}

function NavButton({ label, onClick, className, children }: { label: string; onClick: () => void; className?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={label}
      title={label}
      className={cn(
        'absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20',
        className,
      )}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Sayfa genelinde bırakma katmanı
// ---------------------------------------------------------------------------

/** Tıklamaları engellemez: altındaki yerel drop alanları (ürün kaynağı, editör) çalışmaya devam eder. */
function DropOverlay() {
  const { t } = useI18n();
  return (
    <div className="pointer-events-none fixed inset-0 z-[80] border-4 border-dashed border-brand bg-brand/5">
      <div className="absolute top-24 left-1/2 flex -translate-x-1/2 items-center gap-4 rounded-lg bg-night px-6 py-4 text-white shadow-2xl">
        <span className="grid size-11 place-items-center rounded-full bg-brand text-ink">
          <CloudUpload className="size-5" />
        </span>
        <div>
          <p className="text-base font-medium">{t('hub.dropTitle')}</p>
          <p className="font-mono text-[11px] text-night-muted">{t('hub.dropHint')}</p>
        </div>
      </div>
    </div>
  );
}
