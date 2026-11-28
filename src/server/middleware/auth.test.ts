import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

// env.ts import anında okunur: geçici veri klasörü, mock fal ve mock feast ile hermetik çalış.
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'feast-lens-auth-test-'));
process.env.FAL_API_MODE = 'mock';
process.env.FEAST_API_MODE = 'mock';
process.env.CORS_ORIGINS = 'capacitor://localhost';

const { runMigrations } = await import('../db/client');
const { createApp } = await import('../app');

let base = '';
let close: () => void = () => {};

before(async () => {
  runMigrations();
  const server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  close = () => server.close();
});
after(() => close());

const credentials = { email: 'chef@example.com', name: 'Chef', password: 'correct-horse-1' };

async function register(headers: Record<string, string>) {
  const res = await fetch(`${base}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ ...credentials, email: `${crypto.randomUUID()}@example.com` }),
  });
  assert.equal(res.status, 201);
  return (await res.json()) as { user: { id: string }; token?: string };
}

test('web clients never receive the session token in the body', async () => {
  const body = await register({});
  assert.equal(body.token, undefined);
});

test('the iOS client receives a token that authenticates as a Bearer header', async () => {
  const body = await register({ 'X-Feast-Client': 'ios' });
  assert.equal(typeof body.token, 'string');

  const me = await fetch(`${base}/auth/me`, { headers: { Authorization: `Bearer ${body.token}` } });
  assert.deepEqual(((await me.json()) as { user: { id: string } }).user.id, body.user.id);
});

test('a forged Bearer token is treated as anonymous and cannot reach protected routes', async () => {
  const headers = { Authorization: 'Bearer not-a-real-jwt' };
  const me = await fetch(`${base}/auth/me`, { headers });
  assert.deepEqual(await me.json(), { user: null });
  const projects = await fetch(`${base}/projects`, { headers });
  assert.equal(projects.status, 401);
});

test('CORS allows the app WebView origin and refuses any other origin', async () => {
  const preflight = (origin: string) =>
    fetch(`${base}/auth/me`, {
      method: 'OPTIONS',
      headers: { Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' },
    });

  const allowed = await preflight('capacitor://localhost');
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'capacitor://localhost');
  assert.match(allowed.headers.get('access-control-allow-headers') ?? '', /Authorization/);
  // Cookie'ler kökenler arası taşınmaz: web oturumu için CSRF yüzeyi açılmamalı.
  assert.equal(allowed.headers.get('access-control-allow-credentials'), null);

  const refused = await preflight('https://evil.example');
  assert.equal(refused.headers.get('access-control-allow-origin'), null);
});
