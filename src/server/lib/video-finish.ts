import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { renderLogoCard } from './logo-card';
import { renderTextOverlay, type TextBlock } from './text-overlay';

/**
 * Bitmiş video: model çıktısının üstüne Türkçe kanca yazısı ve bitiş kartı bindirilir. Video modelleri yazı
 * çizemediği için yazı sonradan eklenir; kısa video rehberleri kancanın ilk saniyelerde, yazının arayüzün kapatmadığı
 * güvenli alanda durmasını önerir (TikTok creative best practices: "UI safe zone", saniyede 5-10 kelime).
 *  - Kanca yazısı: 0.15 sn'den itibaren yaklaşık 2.6 sn, karenin üstten %30'unda (Instagram üst çubuğunun altında).
 *  - Bitiş kartı: son 1.8 sn, restoranın adı karenin %62'sinde (alt çubuğun üstünde).
 * ffmpeg'in drawtext filtresi her derlemede yok (freetype); yazı PNG olarak çizilip `overlay` ile bindirilir.
 */
export interface FinishSpec {
  hook?: string | null;
  endCard?: string | null;
  /** Bitiş kartının zemin rengi (#rrggbb, restoranın marka rengi); yoksa koyu */
  endCardColor?: string | null;
  /** Bitiş kartı olarak logo (mutlak dosya yolu); verilirse endCard metni yerine basılır (lib/logo-card.ts) */
  endCardLogo?: string | null;
}

export interface FinishWindow {
  start: number;
  end: number;
}

const HOOK_START = 0.15;
const HOOK_LENGTH = 2.6;
const END_CARD_LENGTH = 1.8;
const RUN_TIMEOUT_MS = 180_000;

/** Yazıların zaman pencereleri; kısa videoda kanca ve bitiş kartı çakışmaz. */
export function finishPlan(duration: number): { hook: FinishWindow; endCard: FinishWindow } {
  const hookEnd = Math.min(HOOK_START + HOOK_LENGTH, duration * 0.45);
  const endStart = Math.max(duration - END_CARD_LENGTH, duration * 0.6);
  return {
    hook: { start: HOOK_START, end: Number(hookEnd.toFixed(2)) },
    endCard: { start: Number(endStart.toFixed(2)), end: Number(duration.toFixed(2)) },
  };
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

const probeSchema = z.object({
  streams: z.array(z.object({ width: z.number().int().positive(), height: z.number().int().positive() })).min(1),
  format: z.object({ duration: z.coerce.number().positive() }),
});

export async function probeVideo(input: string, ffprobe = 'ffprobe'): Promise<{ width: number; height: number; duration: number }> {
  const out = await run(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', input]);
  const parsed = probeSchema.parse(JSON.parse(out));
  return { width: parsed.streams[0].width, height: parsed.streams[0].height, duration: parsed.format.duration };
}

const HOOK_STYLE: Omit<TextBlock, 'text'> = { centerY: 0.3, size: 0.072, background: '#111111', backgroundOpacity: 0.62, color: '#ffffff' };
const END_CARD_STYLE: Omit<TextBlock, 'text' | 'background'> = { centerY: 0.62, size: 0.085, backgroundOpacity: 0.92, color: '#ffffff' };

/**
 * `input` videosuna yazıları bindirip `output`a yazar. Yazı yoksa hiçbir şey yapmaz ve false döner.
 * Ses akışı olduğu gibi kopyalanır; görüntü H.264 / yuv420p olarak yeniden kodlanır (Instagram ve iOS uyumlu).
 */
export async function finishVideo(opts: {
  input: string;
  output: string;
  spec: FinishSpec;
  ffmpeg?: string;
  ffprobe?: string;
}): Promise<boolean> {
  const hook = opts.spec.hook?.trim();
  const endCard = opts.spec.endCard?.trim();
  const endCardLogo = opts.spec.endCardLogo?.trim();
  if (!hook && !endCard && !endCardLogo) return false;

  const { width, height, duration } = await probeVideo(opts.input, opts.ffprobe);
  const plan = finishPlan(duration);
  const dir = await mkdtemp(path.join(tmpdir(), 'feast-lens-finish-'));
  try {
    const layers: Array<{ file: string; window: FinishWindow }> = [];
    if (hook) {
      const file = path.join(dir, 'hook.png');
      await writeFile(file, await renderTextOverlay(width, height, [{ ...HOOK_STYLE, text: hook }]));
      layers.push({ file, window: plan.hook });
    }
    if (endCardLogo) {
      const file = path.join(dir, 'end.png');
      await writeFile(file, await renderLogoCard(width, height, endCardLogo, opts.spec.endCardColor));
      layers.push({ file, window: plan.endCard });
    } else if (endCard) {
      const file = path.join(dir, 'end.png');
      const background = opts.spec.endCardColor ?? '#111111';
      await writeFile(file, await renderTextOverlay(width, height, [{ ...END_CARD_STYLE, background, text: endCard }]));
      layers.push({ file, window: plan.endCard });
    }

    const inputs = layers.flatMap((layer) => ['-loop', '1', '-i', layer.file]);
    let previous = '[0:v]';
    const filters = layers.map((layer, i) => {
      const label = i === layers.length - 1 ? '[v]' : `[v${i}]`;
      const filter = `${previous}[${i + 1}:v]overlay=0:0:enable='between(t,${layer.window.start},${layer.window.end})'${label}`;
      previous = label;
      return filter;
    });
    await run(opts.ffmpeg ?? 'ffmpeg', [
      '-y', '-v', 'error',
      '-i', opts.input,
      ...inputs,
      '-filter_complex', filters.join(';'),
      '-map', '[v]', '-map', '0:a?',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-c:a', 'copy',
      '-shortest', '-movflags', '+faststart',
      opts.output,
    ]);
    return true;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
