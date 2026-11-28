import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromeForPath } from './routes';

const cases: [string, ReturnType<typeof chromeForPath>][] = [
  ['/', { tab: 'home', title: null, isRoot: true, isFlow: false }],
  ['/login', { tab: 'studio', title: 'nav.login', isRoot: true, isFlow: false }],
  ['/register', { tab: 'studio', title: 'nav.register', isRoot: false, isFlow: false }],
  ['/app', { tab: 'studio', title: 'nav.projects', isRoot: true, isFlow: false }],
  ['/app/projects/new', { tab: 'studio', title: 'nav.newProject', isRoot: false, isFlow: false }],
  ['/app/projects/p1/social', { tab: 'studio', title: 'nav.project', isRoot: false, isFlow: true }],
  ['/app/projects/p1/wizard', { tab: 'studio', title: 'nav.project', isRoot: false, isFlow: true }],
  ['/app/projects/p1/campaign-wizard', { tab: 'studio', title: 'nav.project', isRoot: false, isFlow: true }],
  ['/app/projects/p1/branding', { tab: 'studio', title: 'nav.project', isRoot: false, isFlow: true }],
  ['/app/projects/p1/menu', { tab: 'studio', title: 'nav.project', isRoot: false, isFlow: false }],
  ['/nope', { tab: 'home', title: null, isRoot: false, isFlow: false }],
];

for (const [path, expected] of cases) {
  test(`chrome for ${path}`, () => assert.deepEqual(chromeForPath(path), expected));
}
