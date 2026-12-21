import { describe, expect, it } from 'vitest';

import type { ExportedFile } from '../service-worker-plan.mts';
import { planServiceWorker } from '../service-worker-plan.mts';

/**
 * One exported file, its digest stated as a word a test can change.
 */
const file = (path: string, digest = 'a'): ExportedFile => ({ path, digest });

/**
 * A small whole export: every required file, one hashed chunk, two
 * samples, and the service worker a previous build left standing.
 */
const whole: readonly ExportedFile[] = [
  file('sw.js'),
  file('samples/acoustic-kit/snare.wav'),
  file('index.html'),
  file('_next/static/chunks/abc.js'),
  file('manifest.webmanifest'),
  file('worklet/kvadrat-worklet.js'),
  file('demos/soda-pop-heart.json'),
  file('demos/square-heart.json'),
  file('samples/acoustic-kit/kick.wav'),
  file('icons/icon-512.png'),
];

describe('the service worker plan over a static export', () => {
  it('separates the samples from the shell, sorted, and never precaches itself', () => {
    const plan = planServiceWorker(whole);
    expect(plan.kind).toBe('planned');
    if (plan.kind === 'planned') {
      expect(plan.sampleUrls).toEqual([
        'samples/acoustic-kit/kick.wav',
        'samples/acoustic-kit/snare.wav',
      ]);
      expect(plan.shellUrls).toEqual([
        '_next/static/chunks/abc.js',
        'demos/soda-pop-heart.json',
        'demos/square-heart.json',
        'icons/icon-512.png',
        'index.html',
        'manifest.webmanifest',
        'worklet/kvadrat-worklet.js',
      ]);
      expect(plan.shellCache).toMatch(/^kvadrat-shell-[0-9a-f]{16}$/);
      expect(plan.sampleCache).toMatch(/^kvadrat-samples-[0-9a-f]{16}$/);
    }
  });

  it('is the same plan whatever order the export was walked in', () => {
    expect(planServiceWorker([...whole].reverse())).toEqual(planServiceWorker(whole));
  });

  it('renames the shell cache when any shell file changes, and keeps the samples', () => {
    const before = planServiceWorker(whole);
    const after = planServiceWorker(
      whole.map((entry) =>
        entry.path === 'worklet/kvadrat-worklet.js' ? file(entry.path, 'b') : entry,
      ),
    );
    expect(before.kind).toBe('planned');
    expect(after.kind).toBe('planned');
    if (before.kind === 'planned' && after.kind === 'planned') {
      expect(after.shellCache).not.toBe(before.shellCache);
      expect(after.sampleCache).toBe(before.sampleCache);
    }
  });

  it('renames the sample cache when a sample changes, and keeps the shell', () => {
    const before = planServiceWorker(whole);
    const after = planServiceWorker(
      whole.map((entry) =>
        entry.path === 'samples/acoustic-kit/kick.wav' ? file(entry.path, 'b') : entry,
      ),
    );
    if (before.kind === 'planned' && after.kind === 'planned') {
      expect(after.sampleCache).not.toBe(before.sampleCache);
      expect(after.shellCache).toBe(before.shellCache);
    } else {
      expect.unreachable('a whole export is planned');
    }
  });

  it('renames a cache when a file is added or renamed, not only when bytes change', () => {
    const before = planServiceWorker(whole);
    const renamed = planServiceWorker(
      whole.map((entry) =>
        entry.path === '_next/static/chunks/abc.js'
          ? file('_next/static/chunks/def.js', entry.digest)
          : entry,
      ),
    );
    if (before.kind === 'planned' && renamed.kind === 'planned') {
      expect(renamed.shellCache).not.toBe(before.shellCache);
    } else {
      expect.unreachable('a whole export is planned');
    }
  });

  it('refuses an export missing a required file, naming every one', () => {
    const plan = planServiceWorker(
      whole.filter((entry) => entry.path !== 'index.html' && entry.path !== 'manifest.webmanifest'),
    );
    expect(plan).toEqual({ kind: 'refused', missing: ['index.html', 'manifest.webmanifest'] });
  });

  it('refuses an export with no samples at all, rather than an offline page without a kit', () => {
    const plan = planServiceWorker(whole.filter((entry) => !entry.path.startsWith('samples/')));
    expect(plan).toEqual({ kind: 'refused', missing: ['samples/'] });
  });
});
