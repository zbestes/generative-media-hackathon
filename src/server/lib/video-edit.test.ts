import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { extractFrame, spliceSegment, trimRange, videoInfo } from './video-edit';

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync('ffprobe', ['-version']).status === 0;
const dir = mkdtempSync(path.join(tmpdir(), 'feast-lens-video-edit-'));

/** Sentetik test videosu: renkli desen + sinüs sesi. */
function makeClip(name: string, seconds: number, size = '360x640', withAudio = true): string {
  const file = path.join(dir, name);
  const args = ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc=size=${size}:rate=25:duration=${seconds}`];
  if (withAudio) args.push('-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`);
  args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', ...(withAudio ? ['-c:a', 'aac'] : []), '-shortest', file);
  assert.equal(spawnSync('ffmpeg', args).status, 0);
  return file;
}

test('cutting a range shortens both picture and sound', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const source = makeClip('source.mp4', 6);
  const output = path.join(dir, 'trimmed.mp4');
  await trimRange({ input: source, output, start: 2, end: 3.5 });
  const info = await videoInfo(output);
  assert.ok(Math.abs(info.duration - 4.5) < 0.15, `duration ${info.duration}`);
  assert.equal(info.hasAudio, true);
  assert.equal(info.width, 360);
});

test('a regenerated part replaces the range with the original sound kept', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const source = makeClip('source2.mp4', 6);
  // Model çıktısı farklı boyutta ve biraz kısa olabilir: kaynağa uydurulur.
  const segment = makeClip('segment.mp4', 1.5, '480x480', false);
  const output = path.join(dir, 'spliced.mp4');
  await spliceSegment({ input: source, segment, output, start: 2, end: 4 });
  const info = await videoInfo(output);
  assert.ok(Math.abs(info.duration - 6) < 0.15, `duration ${info.duration}`);
  assert.equal(info.width, 360);
  assert.equal(info.height, 640);
  assert.equal(info.hasAudio, true, 'the original soundtrack is kept');
});

test('a range at the very start or end also works', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const source = makeClip('source3.mp4', 5);
  const segment = makeClip('segment3.mp4', 2, '360x640', false);
  const head = path.join(dir, 'head.mp4');
  await spliceSegment({ input: source, segment, output: head, start: 0, end: 2 });
  assert.ok(Math.abs((await videoInfo(head)).duration - 5) < 0.15);
  const tail = path.join(dir, 'tail.mp4');
  await trimRange({ input: source, output: tail, start: 3.5, end: 5 });
  assert.ok(Math.abs((await videoInfo(tail)).duration - 3.5) < 0.15);
});

test('frames are extracted at the range edges', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const source = makeClip('source4.mp4', 4);
  const frame = path.join(dir, 'frame.png');
  await extractFrame(source, 3.99, frame);
  assert.ok(existsSync(frame));
});

test('a logo can be burned in as the end card', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const { finishVideo } = await import('./video-finish');
  const sharp = (await import('sharp')).default;
  const source = makeClip('logo-source.mp4', 4);
  const logo = path.join(dir, 'logo.png');
  await sharp({ create: { width: 200, height: 80, channels: 4, background: { r: 220, g: 40, b: 40, alpha: 1 } } }).png().toFile(logo);
  const output = path.join(dir, 'logo-final.mp4');
  const done = await finishVideo({ input: source, output, spec: { hook: null, endCard: null, endCardLogo: logo, endCardColor: '#7C2D12' } });
  assert.equal(done, true);
  const info = await videoInfo(output);
  assert.ok(Math.abs(info.duration - 4) < 0.15);
  assert.equal(info.hasAudio, true);
});
