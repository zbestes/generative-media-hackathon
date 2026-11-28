import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { finishPlan, finishVideo, probeVideo } from './video-finish';

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync('ffprobe', ['-version']).status === 0;

test('the hook sits in the first seconds and the end card in the last, never overlapping', () => {
  const five = finishPlan(5.1);
  assert.deepEqual(five.hook, { start: 0.15, end: 2.29 });
  assert.equal(five.endCard.end, 5.1);
  assert.ok(five.hook.end < five.endCard.start);
  const ten = finishPlan(10);
  assert.equal(ten.hook.end, 2.75);
  assert.equal(ten.endCard.start, 8.2);
});

test('without any text the video is left untouched', async () => {
  assert.equal(await finishVideo({ input: '/nonexistent.mp4', output: '/nonexistent-out.mp4', spec: { hook: ' ', endCard: null } }), false);
});

/** Çıktıdan tek kare çeker, ham RGB olarak. */
function frameAt(file: string, seconds: number): Buffer {
  const result = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(seconds), '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  return result.stdout;
}

test('a real clip gets the Turkish hook early, the end card late, and keeps its audio', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'finish-test-'));
  const input = path.join(dir, 'in.mp4');
  const output = path.join(dir, 'out.mp4');
  // 4 sn, 270x480 düz yeşil video + sinüs sesi.
  const made = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x2a6e3a:s=270x480:d=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', input]);
  assert.equal(made.status, 0, made.stderr.toString());

  const done = await finishVideo({ input, output, spec: { hook: 'Sesini açın: Adana', endCard: 'Köz Ocakbaşı', endCardColor: '#d7263d' } });
  assert.equal(done, true);

  const probe = await probeVideo(output);
  assert.equal(probe.width, 270);
  assert.ok(Math.abs(probe.duration - 4) < 0.3, `duration ${probe.duration}`);
  const streams = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', output]).stdout.toString();
  assert.ok(streams.includes('audio'), 'audio is kept');

  const raw = frameAt(input, 1);
  const hookFrame = frameAt(output, 1);
  const lateFrame = frameAt(output, 3.6);
  const middle = frameAt(output, 2.2);
  const differs = (a: Buffer, b: Buffer) => a.length === b.length && a.some((value, i) => Math.abs(value - b[i]) > 40);
  assert.ok(differs(raw, hookFrame), 'hook text is drawn at 1 s');
  assert.ok(!differs(raw, middle), 'nothing is drawn between hook and end card');
  assert.ok(differs(raw, lateFrame), 'end card is drawn at the end');
  assert.ok(readFileSync(output).length > 1000);
});
