import { describe, expect, it } from 'vitest';

import { APP_REVISION, APP_VERSION, buildStampOf, shortRevisionOf } from '../src/state/version';

/**
 * The build stamp the header states: the release version and the
 * revision it was built from, so a screenshot or a report can name
 * the exact build. The revision is the build's short commit hash
 * where the build stated one, and the word `dev` where none stood -
 * never a guess, and never a hash restated by hand.
 */
describe('the build revision', () => {
  it('shortens a full commit hash to its first seven characters', () => {
    expect(shortRevisionOf('9de93fb559acc351e6da1e7d4b2fafffeb0b8e4c')).toBe('9de93fb');
  });

  it('lowercases an uppercase hash and trims the space around it', () => {
    expect(shortRevisionOf('  9DE93FB559AC  ')).toBe('9de93fb');
  });

  it('keeps a hash already stated short', () => {
    expect(shortRevisionOf('abc1234')).toBe('abc1234');
  });

  it('states dev where no revision stood', () => {
    expect(shortRevisionOf(undefined)).toBe('dev');
    expect(shortRevisionOf('')).toBe('dev');
    expect(shortRevisionOf('   ')).toBe('dev');
  });

  it('states dev for a value too short to name a commit', () => {
    expect(shortRevisionOf('abc123')).toBe('dev');
  });

  it('states dev for a value that is not a hash at all', () => {
    expect(shortRevisionOf('release-one')).toBe('dev');
    expect(shortRevisionOf('zzzzzzz')).toBe('dev');
  });

  it('states the stamp as the version with the revision beside it', () => {
    expect(buildStampOf('0.1.0', '9de93fb')).toBe('0.1.0 (9de93fb)');
    expect(buildStampOf('0.1.0', 'dev')).toBe('0.1.0 (dev)');
  });

  it('carries a revision this build can state', () => {
    expect(APP_VERSION.length).toBeGreaterThan(0);
    expect(shortRevisionOf(APP_REVISION)).toBe(APP_REVISION);
  });
});
