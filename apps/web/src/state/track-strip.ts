import type { MixerState } from '@kvadrat/domain/preset';

import type { WindowSize } from './compact-controls';

/**
 * Where the track headers stand (ADR 0041), judged purely from the
 * size axis of ADR 0039. A wide window keeps the header column it
 * always had, sticky beside the timeline, each track named beside
 * its lane. A small window cannot afford that column: measured at
 * 390 pixels it stood 160 wide, 42 percent of the timeline, and
 * the music beside it showed about two and a third bars. Small,
 * the headers leave the column and stand above the timeline as a
 * strip of two rows of four chips, and the timeline keeps a slim
 * gutter - the track's color and number - so one time axis still
 * runs under all eight lanes, full width. The hand decides none
 * of this: a mouse in a narrow window gets the strip at the
 * compact density, a finger the same strip at a finger's targets.
 */

/**
 * The gutter a small timeline keeps, in pixels: a track's color
 * edge and its number, nothing pressed. The stylesheets state the
 * same 28 at the same 48rem, because the canvas width, the loop
 * column, and the playhead are counted from this edge and a
 * stylesheet alone would leave all three standing where the old
 * column ended.
 */
export const TRACK_GUTTER_PIXELS = 28;

/** Where a surface's track headers stand: a column, or the strip above. */
export const trackHeaderPresentation = (size: WindowSize): 'strip' | 'column' =>
  size === 'small' ? 'strip' : 'column';

/**
 * The header edge a timeline is counted from, in pixels: the
 * gutter small, and wide the column that surface always stated -
 * Song names a track and its sound beside mute and solo, a part
 * names the track alone, so their wide columns differ and neither
 * is this module's to flatten.
 *
 * @param size - The size axis, layout alone.
 * @param columnPixels - The surface's own wide column, in pixels.
 * @returns The pixels before the music begins.
 */
export const headerPixelsFor = (size: WindowSize, columnPixels: number): number =>
  trackHeaderPresentation(size) === 'strip' ? TRACK_GUTTER_PIXELS : columnPixels;

/**
 * A track's standing on its chip, as the letter its toggle always
 * carried: mute and solo are never color alone, and a track
 * simply on states no badge, because eight badges standing always
 * would say less than one standing where it matters.
 */
export const mixerBadge = (state: MixerState): 'M' | 'S' | undefined =>
  state === 'muted' ? 'M' : state === 'solo' ? 'S' : undefined;

/** What a chip is named from: the track whole, and what its press does. */
export type TrackChipWords = {
  readonly number: number;
  readonly name: string;
  readonly detail: string;
  readonly state: MixerState;
  readonly press: string;
};

/**
 * A chip's accessible name, whole: the number and name its face
 * truncates, the detail the column used to state under them, the
 * standing where one stands, and what the press opens. The face is
 * a short word in a quarter of a phone; the name owes the rest.
 */
export const trackChipLabel = (words: TrackChipWords): string =>
  `Track ${String(words.number)} ${words.name}, ${words.detail}` +
  `${words.state === 'on' ? '' : `, ${words.state}`}. ${words.press}`;
