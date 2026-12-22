import { describe, expect, it } from 'vitest';

import type { AppNotice, QueuedNotice } from '../src/state/notices';
import {
  noticeDismissMillisOf,
  noticeSurfaceOf,
  queueNotice,
  unqueueNotice,
} from '../src/state/notices';

/**
 * The notice routing propositions (ADR 0045): a notice's weight
 * alone decides its surface and its lifetime - information and a
 * surface refusal are snackbars that dismiss themselves, an error
 * the person must act on is a dialog that waits - and the queue
 * that carries the snackbars is bounded and honest about repeats.
 */

const info: AppNotice = { kind: 'info', message: 'Autosave restored.' };
const warning: AppNotice = { kind: 'warning', message: 'That clip is used by a section.' };
const error: AppNotice = { kind: 'error', message: 'The stored autosave could not be read.' };

/** One standing snackbar as the queue holds it: an id and its notice. */
const queued = (id: number, notice: AppNotice): QueuedNotice => ({ id, notice });

describe('noticeSurfaceOf', () => {
  it('sends information to a snackbar', () => {
    expect(noticeSurfaceOf(info)).toBe('snackbar');
  });

  it('sends a surface refusal, a warning, to a snackbar', () => {
    expect(noticeSurfaceOf(warning)).toBe('snackbar');
  });

  it('sends an error the person must act on to a dialog', () => {
    expect(noticeSurfaceOf(error)).toBe('dialog');
  });
});

describe('noticeDismissMillisOf', () => {
  it('dismisses information soonest', () => {
    expect(noticeDismissMillisOf(info)).toBe(4_000);
  });

  it('keeps a warning standing longer than information', () => {
    expect(noticeDismissMillisOf(warning)).toBe(8_000);
  });

  it('never dismisses a dialog notice by a timer', () => {
    expect(noticeDismissMillisOf(error)).toBeUndefined();
  });
});

describe('queueNotice', () => {
  it('appends a notice at the foot of the queue, under the next id', () => {
    expect(queueNotice([queued(1, info)], warning)).toEqual([queued(1, info), queued(2, warning)]);
  });

  it('starts the ids at one on an empty queue', () => {
    expect(queueNotice([], info)).toEqual([queued(1, info)]);
  });

  it('states a repeat of the standing notice once, not twice', () => {
    const standing = [queued(1, warning)];
    expect(queueNotice(standing, warning)).toEqual(standing);
  });

  it('states a repeat of the newest notice once, not twice', () => {
    const standing = [queued(1, info), queued(2, warning)];
    expect(queueNotice(standing, warning)).toEqual(standing);
  });

  it('keeps a different message standing beside the same words in another kind', () => {
    const standing = [queued(1, info)];
    expect(queueNotice(standing, { kind: 'warning', message: info.message })).toEqual([
      queued(1, info),
      queued(2, { kind: 'warning', message: info.message }),
    ]);
  });

  it('drops the oldest when a fourth would stand', () => {
    const standing = [queued(1, info), queued(2, warning), queued(3, info)];
    expect(queueNotice(standing, { kind: 'info', message: 'Exported song.wav.' })).toEqual([
      queued(2, warning),
      queued(3, info),
      queued(4, { kind: 'info', message: 'Exported song.wav.' }),
    ]);
  });

  it('never queues a dialog notice', () => {
    expect(queueNotice([queued(1, info)], error)).toEqual([queued(1, info)]);
  });
});

describe('unqueueNotice', () => {
  it('removes the notice named, leaving the rest in order', () => {
    expect(unqueueNotice([queued(1, info), queued(2, warning), queued(3, info)], 2)).toEqual([
      queued(1, info),
      queued(3, info),
    ]);
  });

  it('leaves the queue standing when the id names nothing in it', () => {
    const standing = [queued(1, info)];
    expect(unqueueNotice(standing, 9)).toEqual(standing);
  });
});
