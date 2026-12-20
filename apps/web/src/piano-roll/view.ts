import type { Pitch } from '@kvadrat/domain/primitives';
import { isPitch } from '@kvadrat/domain/primitives';

import type { NoteClip } from './geometry';

/**
 * Where the roll first looks and how far it may scroll, purely: the
 * pitch a clip opens centered on, and a scroll offset held inside
 * its span. The drawing shell states pixels; what they mean is here.
 */

/** Middle C, where an empty clip opens. */
const MIDDLE_C = 60;

/** A pitch proven by the clamp that made it. */
const pitchOfProven = (value: number): Pitch => {
  if (!isPitch(value)) {
    throw new Error(`Proven pitch was not a pitch: ${String(value)}`);
  }
  return value;
};

/**
 * The pitch a clip opens centered on: the median note pitch, so one
 * stray high note does not drag the view away from the part, or
 * middle C where the clip is empty.
 */
export const centerPitchOf = (clip: NoteClip): Pitch => {
  const pitches = clip.notes.map((note) => note.pitch).toSorted((a, b) => a - b);
  return pitches[Math.floor(pitches.length / 2)] ?? pitchOfProven(MIDDLE_C);
};

/**
 * A scroll offset in pixels, held between zero and what the content
 * leaves past the viewport; content that fits scrolls nowhere, and
 * a non-finite offset states the start.
 */
export const clampedScrollPixels = (
  offset: number,
  contentPixels: number,
  viewportPixels: number,
): number =>
  Number.isFinite(offset)
    ? Math.min(Math.max(offset, 0), Math.max(0, contentPixels - viewportPixels))
    : 0;
