import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromeForPath } from './routes';

const cases: [string, ReturnType<typeof chromeForPath>][] = [
  ['/', { tab: 'home', title: null, isRoot: true }],
  ['/listings', { tab: 'listings', title: 'nav.listings', isRoot: true }],
  ['/listings/', { tab: 'listings', title: 'nav.listings', isRoot: true }],
  ['/listings/new', { tab: 'post', title: 'nav.newListing', isRoot: true }],
  ['/listings/abc', { tab: 'listings', title: 'nav.listing', isRoot: false }],
  ['/listings/abc/manage', { tab: 'listings', title: 'nav.listing', isRoot: false }],
  ['/login', { tab: 'studio', title: 'nav.login', isRoot: true }],
  ['/register', { tab: 'studio', title: 'nav.register', isRoot: false }],
  ['/app', { tab: 'studio', title: 'nav.projects', isRoot: true }],
  ['/app/projects/new', { tab: 'studio', title: 'nav.newProject', isRoot: false }],
  ['/app/projects/p1/social', { tab: 'studio', title: 'nav.project', isRoot: false }],
  ['/nope', { tab: 'home', title: null, isRoot: false }],
];

for (const [path, expected] of cases) {
  test(`chrome for ${path}`, () => assert.deepEqual(chromeForPath(path), expected));
}
