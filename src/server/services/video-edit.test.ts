import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { before, test } from 'node:test';

// env.ts import anında okunur: geçici veri klasörü ve mock fal ile hermetik çalış.
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'feast-lens-test-'));
process.env.FAL_API_MODE = 'mock';

const { db, runMigrations } = await import('../db/client');
const { generations, projects, users } = await import('../db/schema');
const { absMediaPath } = await import('../lib/storage');
const { videoInfo } = await import('../lib/video-edit');
const { regenerateVideoSegment, spliceEditedSegment, trimVideo, editArtifacts } = await import('./video-edit.service');
const { getCatalogModel } = await import('../config/models');
const { HttpError } = await import('../lib/http-error');

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync('ffprobe', ['-version']).status === 0;
const skip = !hasFfmpeg && 'ffmpeg not installed';
const restaurant = {
  id: 'r', name: 'Köz', description: null, cuisine: null, logoUrl: null, coverImageUrl: null, address: null, phone: null,
  openingHours: [], menuTheme: { primaryColor: null, secondaryColor: null, fontFamily: null, style: null }, socials: {},
};

function clip(relPath: string, seconds: number, withAudio = true) {
  const file = absMediaPath(relPath);
  mkdirSync(path.dirname(file), { recursive: true });
  const args = ['-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc=size=360x640:rate=25:duration=${seconds}`];
  if (withAudio) args.push('-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`);
  args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', ...(withAudio ? ['-c:a', 'aac'] : []), '-shortest', file);
  assert.equal(spawnSync('ffmpeg', args).status, 0);
}

function insertVideo(id: string, outputPath: string, overlay = true) {
  return db
    .insert(generations)
    .values({
      id, projectId: 'p1', kind: 'social_video', mode: 'advanced', status: 'completed', outputPath, mimeType: 'video/mp4',
      prompt: 'p', modelKey: 'minimax-h3-max-ref2v', modelId: 'mock/minimax-h3-max-ref2v',
      request: { mode: 'advanced', prompt: 'p', references: [], aspectRatio: '9:16', useSourceImage: false },
      videoOptions: { durationSec: 5, withAudio: true, overlay: overlay ? { hook: 'Haftanın lezzeti', endCard: 'Köz', endCardColor: null } : undefined },
    })
    .returning()
    .get();
}

before(() => {
  runMigrations();
  db.insert(users).values({ id: 'u1', email: 'a@b.c', name: 'Aa', passwordHash: 'x' }).run();
  db.insert(projects).values({ id: 'p1', userId: 'u1', name: 'P', feastApiKeyEnc: 'v1:x', feastApiKeyHint: 'h', restaurant }).run();
});

const project = () => db.select().from(projects).get()!;

test('cutting a range makes a new finished version from the raw video', { skip }, async () => {
  clip('generated/p1/v1.mp4', 6);
  clip('generated/p1/v1-final.mp4', 6);
  const parent = insertVideo('v1', 'generated/p1/v1-final.mp4');
  const trimmed = await trimVideo(project(), parent, 2, 3.5);
  assert.equal(trimmed.status, 'completed');
  assert.equal(trimmed.segment?.mode, 'trim');
  assert.equal(trimmed.segment?.sourcePath, 'generated/p1/v1.mp4', 'edits use the raw video, not the one with text');
  assert.ok(trimmed.outputPath?.endsWith('-final.mp4'), 'the Turkish text is burned in again');
  assert.ok(existsSync(absMediaPath(trimmed.outputPath!.replace('-final.mp4', '.mp4'))), 'the new raw video is kept for later edits');
  assert.ok(Math.abs((await videoInfo(absMediaPath(trimmed.outputPath!))).duration - 4.5) < 0.2);
  assert.deepEqual(editArtifacts(trimmed), [trimmed.outputPath!.replace('-final.mp4', '.mp4')]);
});

test('recreating a range queues only those seconds with both edge frames', { skip }, async () => {
  clip('generated/p1/v2.mp4', 6);
  clip('generated/p1/v2-final.mp4', 6);
  const parent = insertVideo('v2', 'generated/p1/v2-final.mp4');
  const queued = await regenerateVideoSegment(project(), parent, 2, 4.5, 'peynir uzasın');
  assert.equal(queued.status, 'queued');
  assert.equal(queued.modelKey, 'minimax-h3-max-ref2v');
  assert.equal(queued.request.mode === 'advanced' && queued.request.modelKey, 'minimax-h3-max-ref2v');
  assert.ok(queued.segment?.startFrame && existsSync(absMediaPath(queued.segment.startFrame)));
  assert.ok(queued.segment?.endFrame && existsSync(absMediaPath(queued.segment.endFrame)));
  assert.ok(queued.prompt.startsWith('A 2.5-second shot'));
  assert.ok(queued.prompt.includes('peynir uzasın') && !queued.prompt.includes('"'));

  // Worker: modelin döndürdüğü parça (farklı süre, sessiz) kaynağın aralığına yerleştirilir.
  clip(`generated/p1/${queued.id}.mp4`, 2, false);
  const spliced = await spliceEditedSegment(queued, { relPath: `generated/p1/${queued.id}.mp4`, mimeType: 'video/mp4' });
  const info = await videoInfo(absMediaPath(spliced.relPath));
  assert.ok(Math.abs(info.duration - 6) < 0.2, `duration ${info.duration}`);
  assert.equal(info.hasAudio, true, 'the original soundtrack is kept');
});

test('the H3 model receives the edge frames as first and last frame', () => {
  const input = getCatalogModel('minimax-h3-max-ref2v')!.buildInput({
    prompt: 'p', aspectRatio: '9:16', durationSec: 2.5, startFrameUrl: 'https://x/start.png', endFrameUrl: 'https://x/end.png',
  });
  assert.equal(input.image_url, 'https://x/start.png');
  assert.equal(input.end_image_url, 'https://x/end.png');
  assert.equal(input.duration, 2.5);
  // fal: "At least one reference image, video, or audio must be provided" (kareler referans sayılmaz).
  assert.deepEqual(input.reference_image_urls, ['https://x/start.png', 'https://x/end.png']);
  const withDish = getCatalogModel('minimax-h3-max-ref2v')!.buildInput({
    prompt: 'p', aspectRatio: '9:16', referenceImageUrls: ['https://x/dish.png'], startFrameUrl: 'https://x/start.png',
  });
  assert.deepEqual(withDish.reference_image_urls, ['https://x/dish.png'], 'real references are kept when there are any');
  assert.equal(getCatalogModel('minimax-h3-max-ref2v')!.buildInput({ prompt: 'p', aspectRatio: '9:16' }).reference_image_urls, undefined);
});

test("fal's validation reason is kept in the error message", async () => {
  const { errorMessage } = await import('../lib/http-error');
  const err = Object.assign(new Error('Unprocessable Entity'), {
    body: { detail: [{ msg: 'Value error, At least one reference image, video, or audio must be provided' }] },
  });
  assert.equal(errorMessage(err), 'Unprocessable Entity: Value error, At least one reference image, video, or audio must be provided');
  assert.equal(errorMessage(new Error('plain')), 'plain');
});

test('invalid ranges and non-video sources are refused', { skip }, async () => {
  clip('generated/p1/v3.mp4', 5);
  const parent = insertVideo('v3', 'generated/p1/v3.mp4', false);
  const code = (err: unknown) => (err instanceof HttpError ? err.code : String(err));
  await assert.rejects(regenerateVideoSegment(project(), parent, 1, 1.5), (e) => code(e) === 'INVALID_VIDEO_RANGE', 'shorter than 1 s');
  await assert.rejects(regenerateVideoSegment(project(), parent, 0, 9), (e) => code(e) === 'INVALID_VIDEO_RANGE', 'past the end');
  await assert.rejects(trimVideo(project(), parent, 0, 4.5), (e) => code(e) === 'INVALID_VIDEO_RANGE', 'nothing left');
  const image = { ...parent, mimeType: 'image/svg+xml' };
  await assert.rejects(trimVideo(project(), image, 1, 2), (e) => code(e) === 'VIDEO_NOT_EDITABLE');
  // Ham dosyası olmayan, yazısı gömülü eski video: düzenlenir ama yazı yeniden basılmaz.
  clip('generated/p1/old-final.mp4', 5);
  const old = insertVideo('old', 'generated/p1/old-final.mp4');
  const edited = await trimVideo(project(), old, 1, 2);
  assert.equal(edited.segment?.overlayBaked, true);
  assert.ok(!edited.outputPath?.endsWith('-final.mp4'));
});
