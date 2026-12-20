import type { Command } from '@kvadrat/domain/commands';
import type { DrumSound, TimeSignature } from '@kvadrat/domain/music';
import { barTicks, beatTicks, DRUM_SOUNDS } from '@kvadrat/domain/music';
import type { DurationTicks, Tick, Velocity } from '@kvadrat/domain/primitives';
import { isDurationTicks, isVelocity, PPQ } from '@kvadrat/domain/primitives';
import type { Clip, DrumHit } from '@kvadrat/domain/project';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { tickOfProven } from '../arrange/geometry';

/**
 * The pure step sequencer: the grid a drum clip is read on, what a
 * cell holds, and the one command a paint or erase gesture means.
 * No DOM, no React, no clock, so every sentence here is tested
 * without a browser, and the component only turns pointers and keys
 * into these readings.
 *
 * One domain fact shapes the whole module: a hit may stand at any
 * tick, at any velocity from 1 to 127, and two hits of one sound may
 * share a tick. JSON writes sixteenths and thirty-seconds at accent,
 * normal, and ghost, but a binary project, a future import, or a
 * hand-built clip owes the grid nothing. So the grid is a reading,
 * never a repair: a hit off the stated resolution is reported in the
 * step it falls in and in the clip's off-grid list, a custom velocity
 * states its number, stacked hits state their count, and no gesture
 * here touches a hit whose exact tick and sound it did not name.
 * Painting a cell replaces exactly the hits standing on that cell;
 * the triplet hat beside it survives every drag.
 */

/** One drum clip, the only kind the sequencer opens. */
export type DrumClip = Extract<Clip, { readonly kind: 'drum' }>;

/**
 * The grid a clip is read on: sixteenths, the JSON default and the
 * rhythm-machine step, or thirty-seconds for rolls and fills. The
 * same two resolutions a JSON step string may state, so the screen
 * and the composition language say the same thing.
 */
export type StepResolution = 'sixteenth' | 'thirty-second';

/**
 * How hard a step is struck, as the composition language states it:
 * accent, normal, and ghost are velocities, not separate sounds.
 */
export type HitLevel = 'accent' | 'normal' | 'ghost';

/** What the brush does: strike at a level, or erase. */
export type StepBrush = HitLevel | 'erase';

/** The domain command replacing a clip whole, one gesture's edit. */
export type ReplaceClipCommand = Extract<Command, { readonly kind: 'replace-clip' }>;

/** A drum edit: the clip it made and the one command stating it. */
export type DrumEdit = { readonly clip: DrumClip; readonly command: ReplaceClipCommand };

/** Bars on one sequencer page: a pattern a hand can read whole. */
export const BARS_PER_PAGE = 2;

/**
 * Brands a duration a formula here has already proven. Reaching the
 * throw is a programmer bug, not bad input.
 */
const durationOfProven = (value: number): DurationTicks => {
  if (!isDurationTicks(value)) {
    throw new Error(`Proven duration was not a duration: ${String(value)}`);
  }
  return value;
};

/**
 * Brands a velocity this module states itself. Reaching the throw is
 * a programmer bug.
 */
const velocityOfProven = (value: number): Velocity => {
  if (!isVelocity(value)) {
    throw new Error(`Proven velocity was not a velocity: ${String(value)}`);
  }
  return value;
};

/**
 * One step in ticks at PPQ 480: 120 a sixteenth, 60 a thirty-second,
 * whatever the meter, because a step is a note value and the meter
 * only says how many a bar holds.
 */
export const stepTicks = (resolution: StepResolution): DurationTicks =>
  durationOfProven(resolution === 'sixteenth' ? PPQ / 4 : PPQ / 8);

/**
 * Steps in one bar, by formula and never by a table of known meters:
 * the domain bar over the step, whole for every legal meter - 16 in
 * 4/4, 26 sixteenths in 13/8, 2 in 1/8 - the same count a JSON step
 * string of that resolution must state.
 */
export const stepsPerBar = (signature: TimeSignature, resolution: StepResolution): number =>
  barTicks(signature) / stepTicks(resolution);

/** Steps in a whole clip at a resolution. */
export const clipStepCount = (
  signature: TimeSignature,
  clip: DrumClip,
  resolution: StepResolution,
): number => clip.bars * stepsPerBar(signature, resolution);

/**
 * One step of a clip: its index from the clip start, its tick, the
 * 1-based bar it stands in, its index inside that bar, and how the
 * grid weighs it - a bar opening, a beat, an eighth between beats,
 * or a plain step - so the screen shades by music, not by counting.
 */
export type StepPosition = {
  readonly step: number;
  readonly tick: Tick;
  readonly bar: number;
  readonly stepInBar: number;
  readonly emphasis: 'bar' | 'beat' | 'eighth' | 'step';
};

/**
 * How the grid weighs one tick. An eighth is 240 ticks in every
 * meter; a beat is the denominator unit, so in 13/8 every second
 * sixteenth is a beat and no step is merely an eighth.
 */
const emphasisOf = (signature: TimeSignature, tick: number): StepPosition['emphasis'] =>
  tick % barTicks(signature) === 0
    ? 'bar'
    : tick % beatTicks(signature) === 0
      ? 'beat'
      : tick % (PPQ / 2) === 0
        ? 'eighth'
        : 'step';

/** Every step of a clip at a resolution, in order. */
export const stepPositions = (
  signature: TimeSignature,
  clip: DrumClip,
  resolution: StepResolution,
): readonly StepPosition[] => {
  const perBar = stepsPerBar(signature, resolution);
  const ticks = stepTicks(resolution);
  return Array.from({ length: clipStepCount(signature, clip, resolution) }, (_, step) => ({
    step,
    tick: tickOfProven(step * ticks),
    bar: Math.floor(step / perBar) + 1,
    stepInBar: step % perBar,
    emphasis: emphasisOf(signature, step * ticks),
  }));
};

/**
 * One page of a clip: its index, the 1-based bar it opens on, and how
 * many bars it holds - {@link BARS_PER_PAGE}, or what the clip has
 * left. Paging is a screen reading; the clip and its loop are whole.
 */
export type StepPage = {
  readonly page: number;
  readonly firstBar: number;
  readonly bars: number;
};

/** The pages a clip reads in, two bars at a time. */
export const stepPages = (clip: DrumClip): readonly StepPage[] =>
  Array.from({ length: Math.ceil(clip.bars / BARS_PER_PAGE) }, (_, page) => ({
    page,
    firstBar: page * BARS_PER_PAGE + 1,
    bars: Math.min(BARS_PER_PAGE, clip.bars - page * BARS_PER_PAGE),
  }));

/**
 * The steps on one page. A page past either end reads as the nearest
 * page that stands, so a clip shrunk under the screen never leaves
 * it showing nothing.
 */
export const positionsOnPage = (
  signature: TimeSignature,
  clip: DrumClip,
  resolution: StepResolution,
  page: number,
): readonly StepPosition[] => {
  const pages = stepPages(clip);
  const held = pages[Math.min(Math.max(0, Math.trunc(page)), pages.length - 1)];
  if (held === undefined) {
    return [];
  }
  return stepPositions(signature, clip, resolution).filter(
    (position) => position.bar >= held.firstBar && position.bar < held.firstBar + held.bars,
  );
};

/**
 * The step a fractional clip tick stands in, absent before the clip,
 * at or past its end, or where the tick is not a number. What the
 * playhead lights: the player's fractional tick, read through the
 * placement, never a second clock.
 */
export const stepAtClipTick = (
  signature: TimeSignature,
  clip: DrumClip,
  resolution: StepResolution,
  tick: number,
): Option<number> =>
  Number.isFinite(tick) && tick >= 0 && tick < clip.bars * barTicks(signature)
    ? O.some(Math.floor(tick / stepTicks(resolution)))
    : O.none;

/** The twelve sounds as a screen names them, in the shared layout. */
const SOUND_LABELS: Readonly<Record<DrumSound, string>> = {
  kick: 'Kick',
  snare: 'Snare',
  clap: 'Clap',
  rim: 'Rim',
  hat: 'Hat',
  'open-hat': 'Open hat',
  'tom-high': 'Tom high',
  'tom-mid': 'Tom mid',
  'tom-low': 'Tom low',
  crash: 'Crash',
  ride: 'Ride',
  shaker: 'Shaker',
};

/** One sound's screen name; the domain name stays the file's. */
export const soundLabel = (sound: DrumSound): string => SOUND_LABELS[sound];

/**
 * The velocity a level strikes at: accent 127, normal 100, ghost 55,
 * the JSON step characters' own numbers, so a pattern written here
 * exports as the characters it looks like.
 */
export const levelVelocity = (level: HitLevel): Velocity =>
  velocityOfProven(level === 'accent' ? 127 : level === 'normal' ? 100 : 55);

/**
 * The level a velocity reads as, or `custom` where it is none of the
 * three: a velocity of 80 is music somebody stated, and the screen
 * shows its number rather than rounding it into a level.
 */
export const velocityLevel = (velocity: Velocity): HitLevel | 'custom' =>
  velocity === levelVelocity('accent')
    ? 'accent'
    : velocity === levelVelocity('normal')
      ? 'normal'
      : velocity === levelVelocity('ghost')
        ? 'ghost'
        : 'custom';

/**
 * What one cell holds at its exact tick: nothing, one hit with its
 * level and velocity, or stacked hits whole - the domain allows two
 * hits of one sound on one tick, and the cell says so instead of
 * showing whichever came first.
 */
export type CellState =
  | { readonly kind: 'empty' }
  | { readonly kind: 'hit'; readonly level: HitLevel | 'custom'; readonly velocity: Velocity }
  | { readonly kind: 'multiple'; readonly hits: readonly DrumHit[] };

/** The hits standing at one exact sound and tick, in clip order. */
const hitsAt = (clip: DrumClip, sound: DrumSound, tick: Tick): readonly DrumHit[] =>
  clip.hits.filter((hit) => hit.sound === sound && hit.start === tick);

/** What one cell holds at its exact tick. */
export const cellStateAt = (clip: DrumClip, sound: DrumSound, tick: Tick): CellState => {
  const hits = hitsAt(clip, sound, tick);
  const first = hits[0];
  if (first === undefined) {
    return { kind: 'empty' };
  }
  return hits.length === 1
    ? { kind: 'hit', level: velocityLevel(first.velocity), velocity: first.velocity }
    : { kind: 'multiple', hits };
};

/**
 * The hits a resolution's grid does not name: every hit whose tick is
 * not a step of it, in clip order. At sixteenths a thirty-second
 * roll stands here and resolves by switching resolution; a triplet
 * stands here at both, kept and listed, never silently lost.
 */
export const offGridHits = (clip: DrumClip, resolution: StepResolution): readonly DrumHit[] =>
  clip.hits.filter((hit) => hit.start % stepTicks(resolution) !== 0);

/**
 * One cell as shown: what stands on its exact tick, and the off-grid
 * hits of that sound falling inside its span, so a step can mark the
 * music between its lines without claiming to edit it.
 */
export type CellView = { readonly state: CellState; readonly offGrid: readonly DrumHit[] };

/** One cell as shown, off-grid neighbors included. */
export const cellView = (
  clip: DrumClip,
  sound: DrumSound,
  position: StepPosition,
  resolution: StepResolution,
): CellView => ({
  state: cellStateAt(clip, sound, position.tick),
  offGrid: offGridHits(clip, resolution).filter(
    (hit) =>
      hit.sound === sound &&
      hit.start > position.tick &&
      hit.start < position.tick + stepTicks(resolution),
  ),
});

/**
 * What one gesture does to every cell it crosses: paint at a level,
 * or erase. Read once from the cell the press landed on, so a drag
 * never flips between writing and clearing as it crosses hits.
 */
export type GestureMode =
  | { readonly kind: 'paint'; readonly level: HitLevel }
  | { readonly kind: 'erase' };

/**
 * The gesture a press means. The erase brush erases. A level brush
 * on a cell already holding exactly that level erases, which is the
 * toggle a rhythm machine owes a hand; on anything else - empty,
 * another level, a custom velocity, a stack - it paints, so a press
 * never deletes music the brush did not write.
 */
export const gestureModeFor = (
  clip: DrumClip,
  sound: DrumSound,
  tick: Tick,
  brush: StepBrush,
): GestureMode => {
  if (brush === 'erase') {
    return { kind: 'erase' };
  }
  const state = cellStateAt(clip, sound, tick);
  return state.kind === 'hit' && state.level === brush
    ? { kind: 'erase' }
    : { kind: 'paint', level: brush };
};

/** One cell a gesture names: a sound at an exact clip tick. */
export type StepCell = { readonly sound: DrumSound; readonly tick: Tick };

/** A clip and the command stating it, where it differs from the clip given. */
const editWhereChanged = (before: DrumClip, after: DrumClip): Option<DrumEdit> =>
  JSON.stringify(before.hits) === JSON.stringify(after.hits) && before.bars === after.bars
    ? O.none
    : O.some({ clip: after, command: { kind: 'replace-clip', clip: after } });

/**
 * One paint or erase gesture over the cells it crossed, as one
 * replace-clip command, absent where nothing changed - an erase drag
 * over silence is not an undo step. Cells are deduplicated and cells
 * past the clip end ignored, exactly the hits on the named cells are
 * replaced or removed, and every other hit keeps its place and order:
 * off-grid, custom, and stacked music the gesture did not name is
 * untouched by construction. Painted hits land after the kept ones,
 * in tick order, then layout order, so the same drag always states
 * the same clip however the pointer wandered.
 */
export const stepGestureEdit = (
  signature: TimeSignature,
  clip: DrumClip,
  mode: GestureMode,
  cells: readonly StepCell[],
): Option<DrumEdit> => {
  const end = clip.bars * barTicks(signature);
  const named = cells
    .filter((cell) => cell.tick < end)
    .filter(
      (cell, index, all) =>
        all.findIndex((other) => other.sound === cell.sound && other.tick === cell.tick) ===
        index,
    )
    .toSorted(
      (a, b) =>
        a.tick !== b.tick
          ? a.tick - b.tick
          : DRUM_SOUNDS.indexOf(a.sound) - DRUM_SOUNDS.indexOf(b.sound),
    );
  const kept = clip.hits.filter(
    (hit) => !named.some((cell) => cell.sound === hit.sound && cell.tick === hit.start),
  );
  const painted: readonly DrumHit[] =
    mode.kind === 'paint'
      ? named.map((cell) => ({
          sound: cell.sound,
          start: cell.tick,
          velocity: levelVelocity(mode.level),
        }))
      : [];
  // A paint that restates every cell exactly as it stood is no edit,
  // order included: the hits are compared as the sets they sound as.
  /** Hits as one comparable line, order aside. */
  const standing = (hits: readonly DrumHit[]): string =>
    hits
      .map((hit) => `${hit.sound}@${String(hit.start)}:${String(hit.velocity)}`)
      .toSorted()
      .join(' ');
  const after: DrumClip = { ...clip, hits: [...kept, ...painted] };
  return standing(clip.hits) === standing(after.hits)
    ? O.none
    : O.some({ clip: after, command: { kind: 'replace-clip', clip: after } });
};

/**
 * One step toggled with the brush: the gesture a key press means,
 * read by {@link gestureModeFor} and stated by {@link stepGestureEdit},
 * absent where nothing changed.
 */
export const toggleStep = (
  signature: TimeSignature,
  clip: DrumClip,
  sound: DrumSound,
  tick: Tick,
  brush: StepBrush,
): Option<DrumEdit> =>
  stepGestureEdit(signature, clip, gestureModeFor(clip, sound, tick, brush), [
    { sound, tick },
  ]);

/**
 * One stated hit deleted, the first exact match of sound, tick, and
 * velocity, absent where none stands. What the off-grid list deletes
 * with: a hit the grid cannot name is still a hit a person can remove,
 * one at a time, as its own undoable command.
 */
export const deleteHit = (clip: DrumClip, hit: DrumHit): Option<DrumEdit> => {
  const index = clip.hits.findIndex(
    (candidate) =>
      candidate.sound === hit.sound &&
      candidate.start === hit.start &&
      candidate.velocity === hit.velocity,
  );
  return index < 0
    ? O.none
    : editWhereChanged(clip, {
        ...clip,
        hits: clip.hits.filter((_, position) => position !== index),
      });
};

/**
 * The cell the keyboard stands on: a row in layout order and a step
 * of the clip. The grid is real buttons with one tab stop, so focus
 * is data the arrows move, not a tab through hundreds of steps.
 */
export type CellFocus = { readonly soundIndex: number; readonly step: number };

/** The steps a page shows, first and last, both inclusive. */
export type FocusBounds = { readonly firstStep: number; readonly lastStep: number };

/**
 * Focus after one navigation key, clamped to the twelve sounds and
 * the steps on the page: an arrow at an edge stays, home and end
 * state the page's ends, and no key here changes the page - paging
 * is its own control, so an arrow never surprises a hand with a
 * different pattern.
 */
export const moveCellFocus = (
  focus: CellFocus,
  key: 'left' | 'right' | 'up' | 'down' | 'home' | 'end',
  bounds: FocusBounds,
): CellFocus => {
  /** A step held on the page. */
  const step = (value: number): number =>
    Math.min(Math.max(value, bounds.firstStep), bounds.lastStep);
  /** A row held in the twelve sounds. */
  const row = (value: number): number => Math.min(Math.max(value, 0), DRUM_SOUNDS.length - 1);
  switch (key) {
    case 'left':
      return { ...focus, step: step(focus.step - 1) };
    case 'right':
      return { ...focus, step: step(focus.step + 1) };
    case 'up':
      return { ...focus, soundIndex: row(focus.soundIndex - 1) };
    case 'down':
      return { ...focus, soundIndex: row(focus.soundIndex + 1) };
    case 'home':
      return { ...focus, step: bounds.firstStep };
    case 'end':
      return { ...focus, step: bounds.lastStep };
  }
};
