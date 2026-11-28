import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { probeVideo } from './video-finish';

/**
 * Video düzenleme için ffmpeg işlemleri (services/video-edit.service):
 *  - extractFrame:   bir anın tek karesini PNG olarak çıkarır (yeniden üretimin başlangıç/bitiş karesi)
 *  - trimRange:      [start, end) aralığını görüntü ve sesten birlikte keser
 *  - spliceSegment:  [start, end) aralığının görüntüsünü yeni üretilen parçayla değiştirir; ses kaynaktan aynen
 *                    korunur (müzikte kopma olmaz), yeni parça kaynağın boyutuna ve süresine uydurulur
 * Çıktı H.264 / yuv420p / 30 fps (Instagram ve iOS uyumlu); yazı bindirme ayrıca yapılır (lib/video-finish.ts).
 */

const RUN_TIMEOUT_MS = 180_000;
const FPS = 30;

export interface MediaTools {
  ffmpeg?: string;
  ffprobe?: string;
}

function run(binary: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), RUN_TIMEOUT_MS);
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-2000);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout);
      else reject(new Error(`${path.basename(binary)} exited with ${signal ?? code}: ${stderr.trim().split('\n').slice(-3).join(' | ')}`));
    });
  });
}

/** ffmpeg ve ffprobe çalışıyor mu (yerelde kurulu olmayabilir; Docker imajında var). */
export async function mediaToolsAvailable(tools: MediaTools = {}): Promise<boolean> {
  try {
    await run(tools.ffmpeg ?? 'ffmpeg', ['-version']);
    await run(tools.ffprobe ?? 'ffprobe', ['-version']);
    return true;
  } catch {
    return false;
  }
}

export interface VideoInfo {
  width: number;
  height: number;
  duration: number;
  hasAudio: boolean;
}

export async function videoInfo(input: string, tools: MediaTools = {}): Promise<VideoInfo> {
  const { width, height, duration } = await probeVideo(input, tools.ffprobe);
  const audio = await run(tools.ffprobe ?? 'ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', input]);
  return { width, height, duration, hasAudio: audio.trim().length > 0 };
}

const ENCODE = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
const fixed = (n: number) => n.toFixed(3);

/** `time` anındaki kareyi PNG olarak yazar (sona çok yakınsa son kare alınır). */
export async function extractFrame(input: string, time: number, output: string, tools: MediaTools = {}): Promise<void> {
  const { duration } = await probeVideo(input, tools.ffprobe);
  // Sona çok yakın bir anda ffmpeg hata vermeden kare yazmayabilir: en geç son 0.1 sn'den alınır.
  const at = Math.max(0, Math.min(time, duration - 0.1));
  await run(tools.ffmpeg ?? 'ffmpeg', ['-y', '-v', 'error', '-ss', fixed(at), '-i', input, '-frames:v', '1', '-update', '1', output]);
  if (!existsSync(output)) throw new Error(`No frame could be extracted at ${fixed(at)} s`);
}

/** Görüntü parçaları: [0, start) ve [end, sonu) — boş olanlar atlanır. */
function keptParts(start: number, end: number, duration: number): Array<{ from: number; to: number | null }> {
  const parts: Array<{ from: number; to: number | null }> = [];
  if (start > 0.05) parts.push({ from: 0, to: start });
  if (end < duration - 0.05) parts.push({ from: end, to: null });
  return parts;
}

const trimArgs = (from: number, to: number | null) => (to === null ? `start=${fixed(from)}` : `start=${fixed(from)}:end=${fixed(to)}`);

/** [start, end) aralığını keser; ses de aynı yerden kesilir. */
export async function trimRange(opts: { input: string; output: string; start: number; end: number } & MediaTools): Promise<void> {
  const info = await videoInfo(opts.input, opts);
  const parts = keptParts(opts.start, opts.end, info.duration);
  if (parts.length === 0) throw new Error('Nothing would be left of the video');
  const filters: string[] = [];
  const concatInputs: string[] = [];
  parts.forEach((part, i) => {
    filters.push(`[0:v]trim=${trimArgs(part.from, part.to)},setpts=PTS-STARTPTS,fps=${FPS},setsar=1[v${i}]`);
    concatInputs.push(`[v${i}]`);
    if (info.hasAudio) {
      filters.push(`[0:a]atrim=${trimArgs(part.from, part.to)},asetpts=PTS-STARTPTS[a${i}]`);
      concatInputs.push(`[a${i}]`);
    }
  });
  filters.push(`${concatInputs.join('')}concat=n=${parts.length}:v=1:a=${info.hasAudio ? 1 : 0}[v]${info.hasAudio ? '[a]' : ''}`);
  await run(opts.ffmpeg ?? 'ffmpeg', [
    '-y', '-v', 'error', '-i', opts.input,
    '-filter_complex', filters.join(';'),
    '-map', '[v]', ...(info.hasAudio ? ['-map', '[a]', '-c:a', 'aac'] : []),
    ...ENCODE, opts.output,
  ]);
}

/**
 * [start, end) aralığının görüntüsünü `segment` videosuyla değiştirir. Yeni parça kaynağın boyutuna kırpılıp ölçeklenir,
 * tam olarak aralık süresine uydurulur (kısaysa son karesi uzatılır). Ses kaynaktan kesintisiz korunur.
 */
export async function spliceSegment(
  opts: { input: string; segment: string; output: string; start: number; end: number } & MediaTools,
): Promise<void> {
  const info = await videoInfo(opts.input, opts);
  const length = opts.end - opts.start;
  const size = `scale=${info.width}:${info.height}:force_original_aspect_ratio=increase,crop=${info.width}:${info.height},setsar=1`;
  const filters: string[] = [];
  const order: string[] = [];
  if (opts.start > 0.05) {
    filters.push(`[0:v]trim=end=${fixed(opts.start)},setpts=PTS-STARTPTS,fps=${FPS},${size}[before]`);
    order.push('[before]');
  }
  filters.push(
    `[1:v]${size},fps=${FPS},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=${fixed(length)},trim=end=${fixed(length)},setpts=PTS-STARTPTS[middle]`,
  );
  order.push('[middle]');
  if (opts.end < info.duration - 0.05) {
    filters.push(`[0:v]trim=start=${fixed(opts.end)},setpts=PTS-STARTPTS,fps=${FPS},${size}[after]`);
    order.push('[after]');
  }
  filters.push(`${order.join('')}concat=n=${order.length}:v=1:a=0[v]`);
  await run(opts.ffmpeg ?? 'ffmpeg', [
    '-y', '-v', 'error', '-i', opts.input, '-i', opts.segment,
    '-filter_complex', filters.join(';'),
    '-map', '[v]', ...(info.hasAudio ? ['-map', '0:a', '-c:a', 'copy'] : []),
    ...ENCODE, '-shortest', opts.output,
  ]);
}
