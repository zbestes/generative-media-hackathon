import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { env, falMode } from '../config/env';
import { getCatalogModel } from '../config/models';
import { db } from '../db/client';
import { generations, type Generation, type Project, type VideoSegmentEdit } from '../db/schema';
import { providerForUser } from './fal/user-key';
import { HttpError } from '../lib/http-error';
import { absMediaPath, isRemoteUrl, removeMedia } from '../lib/storage';
import { extractFrame, mediaToolsAvailable, spliceSegment, trimRange, videoInfo } from '../lib/video-edit';
import { finishVideo } from '../lib/video-finish';
import type { SocialBrief, VideoOverlay } from '../../shared/schemas';
import { SOCIAL_END_CARD_TEXT_MAX } from '../../shared/social';
import { resolveReferences } from './assets.service';
import { buildSegmentPrompt } from './prompts';

/**
 * Sosyal medya videosu düzenleme: kullanıcı beğenmediği aralığı seçer ve
 *  - kesebilir ('trim'): aralık görüntü ve sesten çıkarılır; yapay zekâ yok, ücretsiz, anında;
 *  - yeniden ürettirebilir ('regenerate'): aralığın hemen önceki ve sonraki kareleri başlangıç/bitiş karesi olarak
 *    MiniMax H3 Max reference-to-video'ya verilir, yalnızca o saniyeler üretilir (ücret saniye başına) ve parça
 *    yerine yerleştirilir. Ses kaynaktan aynen korunur.
 * Düzenleme her zaman yazısız ham video üzerinde yapılır; Türkçe yazı ve bitiş kartı (lib/video-finish) sonra yeniden
 * basılır. Her düzenleme yeni bir üretim (sürüm) olur; kaynak silinmez.
 */

/** H3 Max'in üretebildiği en kısa parça ~0.92 sn; yuvarlak sınır. */
export const MIN_REGENERATE_SECONDS = 1;
/** Uzun aralıklar için bütün videoyu yeniden üretmek daha anlamlı. */
export const MAX_REGENERATE_SECONDS = 8;
/** Kesmeden sonra en az bu kadar video kalmalı. */
const MIN_LEFT_SECONDS = 1;
const SEGMENT_MODEL_KEY = 'minimax-h3-max-ref2v';

const tools = () => ({ ffmpeg: env.FFMPEG_PATH, ffprobe: env.FFPROBE_PATH });

/**
 * Sosyal medya videosunun bitiş kartı, sahibin seçimine göre: restoran adı (hattın varsayılanı), kendi yazdığı metin,
 * yüklediği logo ya da hiçbiri. Logo seçilip yüklenmemişse bitiş kartı konmaz (yanlış ad basılmasın).
 */
export function applySocialEndCard(overlay: VideoOverlay, brief: SocialBrief, projectId: string): VideoOverlay {
  const choice = brief.video?.endCard ?? 'restaurant_name';
  if (choice === 'restaurant_name') return overlay;
  if (choice === 'none') return { ...overlay, endCard: null, endCardLogo: null };
  if (choice === 'custom') {
    const text = brief.video?.endCardText?.trim().slice(0, SOCIAL_END_CARD_TEXT_MAX);
    return { ...overlay, endCard: text || null, endCardLogo: null };
  }
  const logoRefs = brief.references.filter((ref) => ref.role === 'logo' && ref.type === 'asset');
  const logo = resolveReferences(projectId, logoRefs.map(({ type, id }) => ({ type, id }))).find(
    (ref) => ref.media && !isRemoteUrl(ref.media) && ref.mimeType?.startsWith('image/'),
  );
  return { ...overlay, endCard: null, endCardLogo: logo?.media ?? null };
}

/** Basılacak yazılar: logo yolu media klasörüne relatiftir, ffmpeg için mutlak yola çevrilir. */
export function finishSpecFor(overlay: VideoOverlay) {
  return overlay.endCardLogo ? { ...overlay, endCardLogo: absMediaPath(overlay.endCardLogo) } : overlay;
}

export function segmentLength(segment: Pick<VideoSegmentEdit, 'start' | 'end'>): number {
  return Number((segment.end - segment.start).toFixed(2));
}

/** Bir video üretiminin sakladığı ek dosyalar: ham (yazısız) video ve düzenlemenin sınır kareleri. */
export function editArtifacts(gen: Pick<Generation, 'outputPath' | 'segment'>): string[] {
  const files: string[] = [];
  if (gen.outputPath?.endsWith('-final.mp4')) files.push(gen.outputPath.replace(/-final\.mp4$/, '.mp4'));
  if (gen.segment?.startFrame) files.push(gen.segment.startFrame);
  if (gen.segment?.endFrame) files.push(gen.segment.endFrame);
  return files;
}

/**
 * Düzenlemenin kaynağı: yazısız ham video. Yazı basılmış videolarda ham dosya `<id>.mp4` olarak saklanır; ham dosyası
 * olmayan eski üretimlerde yazılı video kullanılır ve yazı yeniden basılmaz (iki kez görünmesin diye).
 */
function editSource(parent: Generation): { sourcePath: string; overlayBaked: boolean } {
  if (parent.kind !== 'social_video' || parent.status !== 'completed' || !parent.outputPath || !parent.mimeType?.startsWith('video/')) {
    throw new HttpError(409, 'VIDEO_NOT_EDITABLE', 'Only completed social media videos can be edited');
  }
  if (parent.outputPath.endsWith('-final.mp4')) {
    const raw = parent.outputPath.replace(/-final\.mp4$/, '.mp4');
    if (existsSync(absMediaPath(raw))) return { sourcePath: raw, overlayBaked: false };
    return { sourcePath: parent.outputPath, overlayBaked: true };
  }
  return { sourcePath: parent.outputPath, overlayBaked: parent.segment?.overlayBaked ?? false };
}

async function requireTools(): Promise<void> {
  if (!(await mediaToolsAvailable(tools()))) {
    throw new HttpError(503, 'VIDEO_EDIT_UNAVAILABLE', 'ffmpeg and ffprobe are needed on the server to edit videos');
  }
}

function checkRange(start: number, end: number, duration: number, mode: VideoSegmentEdit['mode']): void {
  const length = end - start;
  const valid =
    start >= 0 &&
    end <= duration + 0.05 &&
    length > 0 &&
    (mode === 'trim'
      ? length >= 0.2 && duration - length >= MIN_LEFT_SECONDS
      : length >= MIN_REGENERATE_SECONDS && length <= MAX_REGENERATE_SECONDS);
  if (!valid) throw new HttpError(400, 'INVALID_VIDEO_RANGE', `Invalid range ${start}-${end} for a ${duration.toFixed(2)} s video (${mode})`);
}

/** Bitmiş videonun yazıları kaynakla aynıdır; ham dosya saklanır, yazılı sürüm çıktı olur. */
async function finishLikeParent(parent: Generation, rawPath: string, id: string, overlayBaked: boolean): Promise<string> {
  const overlay = parent.videoOptions?.overlay;
  if (overlayBaked || !overlay) return rawPath;
  const finalPath = `generated/${parent.projectId}/${id}-final.mp4`;
  const done = await finishVideo({ input: absMediaPath(rawPath), output: absMediaPath(finalPath), spec: finishSpecFor(overlay), ...tools() });
  return done ? finalPath : rawPath;
}

/** Seçilen aralığı keser ve sonucu hemen tamamlanmış yeni bir sürüm olarak kaydeder. */
export async function trimVideo(project: Project, parent: Generation, start: number, end: number): Promise<Generation> {
  const { sourcePath, overlayBaked } = editSource(parent);
  await requireTools();
  const info = await videoInfo(absMediaPath(sourcePath), tools());
  checkRange(start, end, info.duration, 'trim');

  const id = randomUUID();
  const rawPath = `generated/${project.id}/${id}.mp4`;
  await trimRange({ input: absMediaPath(sourcePath), output: absMediaPath(rawPath), start, end, ...tools() });
  const outputPath = await finishLikeParent(parent, rawPath, id, overlayBaked);
  return db
    .insert(generations)
    .values({
      id,
      projectId: project.id,
      kind: parent.kind,
      mode: parent.mode,
      request: parent.request,
      videoOptions: parent.videoOptions,
      prompt: parent.prompt,
      references: parent.references,
      modelKey: parent.modelKey,
      modelId: parent.modelId,
      status: 'completed',
      outputPath,
      mimeType: 'video/mp4',
      segment: { mode: 'trim', parentId: parent.id, start, end, sourcePath, overlayBaked },
      startedAt: new Date(),
      completedAt: new Date(),
    })
    .returning()
    .get();
}

/**
 * Seçilen aralığı yeniden ürettirir: sınır karelerini çıkarır ve yalnızca o saniyeler için H3 Max üretimini kuyruğa
 * alır. Worker (generation.service) çıktıyı spliceEditedSegment ile kaynağa yerleştirir ve yazıyı yeniden basar.
 */
export async function regenerateVideoSegment(
  project: Project,
  parent: Generation,
  start: number,
  end: number,
  note?: string,
): Promise<Generation> {
  // Parça fal'da yeniden üretilir: live modda kullanıcının kendi anahtarı yoksa 409 FAL_KEY_REQUIRED.
  providerForUser(project.userId);
  const { sourcePath, overlayBaked } = editSource(parent);
  await requireTools();
  const info = await videoInfo(absMediaPath(sourcePath), tools());
  checkRange(start, end, info.duration, 'regenerate');

  const id = randomUUID();
  const startFrame = `generated/${project.id}/${id}-start.png`;
  const endFrame = `generated/${project.id}/${id}-end.png`;
  // Başlangıç karesi aralıktan hemen önce, bitiş karesi hemen sonra: yeni parça iki uçtan da dikişsiz bağlanır.
  await extractFrame(absMediaPath(sourcePath), Math.max(0, start - 0.04), absMediaPath(startFrame), tools());
  await extractFrame(absMediaPath(sourcePath), end, absMediaPath(endFrame), tools());

  const model = getCatalogModel(SEGMENT_MODEL_KEY)!;
  const segment: VideoSegmentEdit = { mode: 'regenerate', parentId: parent.id, start, end, sourcePath, overlayBaked, startFrame, endFrame, note };
  const prompt = buildSegmentPrompt({ durationSec: segmentLength(segment), note });
  const aspectRatio = parent.request.mode === 'advanced' ? parent.request.aspectRatio : '9:16';
  return db
    .insert(generations)
    .values({
      id,
      projectId: project.id,
      kind: parent.kind,
      mode: 'advanced',
      // Model açıkça seçilir: başlangıç ve bitiş karesini birlikte alan uç bu (config/models.ts).
      request: { mode: 'advanced', prompt, references: [], aspectRatio, useSourceImage: false, modelKey: model.key },
      // Ses kaynaktan korunur; yazılar kaynağınkiyle aynı basılır.
      videoOptions: parent.videoOptions ? { ...parent.videoOptions, withAudio: false } : null,
      prompt,
      modelKey: model.key,
      modelId: falMode === 'mock' ? `mock/${model.key}` : model.endpointId,
      status: 'queued',
      segment,
    })
    .returning()
    .get();
}

/** Worker: üretilen parçayı kaynağın aralığına yerleştirir; sonuç ham video olarak `<id>.mp4`'e yazılır. */
export async function spliceEditedSegment(
  gen: Generation,
  downloaded: { relPath: string; mimeType: string },
): Promise<{ relPath: string; mimeType: string }> {
  const segment = gen.segment!;
  const rawPath = `generated/${gen.projectId}/${gen.id}.mp4`;
  const segmentPath = downloaded.relPath === rawPath ? `generated/${gen.projectId}/${gen.id}-part.mp4` : downloaded.relPath;
  if (segmentPath !== downloaded.relPath) {
    const { rename } = await import('node:fs/promises');
    await rename(absMediaPath(downloaded.relPath), absMediaPath(segmentPath));
  }
  try {
    await spliceSegment({
      input: absMediaPath(segment.sourcePath),
      segment: absMediaPath(segmentPath),
      output: absMediaPath(rawPath),
      start: segment.start,
      end: segment.end,
      ...tools(),
    });
  } finally {
    await removeMedia(segmentPath);
  }
  return { relPath: rawPath, mimeType: 'video/mp4' };
}
