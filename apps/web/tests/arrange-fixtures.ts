import type { ChordSlot, PitchClass, TimeSignature } from '@kvadrat/domain/music';
import { parsePitchClass, parseTimeSignature } from '@kvadrat/domain/music';
import type { DurationTicks, Identifier, Tick } from '@kvadrat/domain/primitives';
import {
  parseBarCount,
  parseDurationTicks,
  parseIdentifier,
  parseTick,
} from '@kvadrat/domain/primitives';
import type { Placement, Project, Section } from '@kvadrat/domain/project';
import { createEmptyProject, arrangementFromAbsolute, createProject } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import { parseTrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';

/**
 * Fixtures for the pure arrange geometry and gesture tests: branded
 * values through the domain parsers, one placement shape varied by
 * record, and a small valid project with two sections and a stated
 * progression, so lane tests judge a project the domain accepted
 * rather than a shape invented beside it.
 */

/** Unwraps a fixture value its parser must accept; a refusal is a fixture bug. */
export const unwrap = <L, R>(either: Either<L, R>): R => {
  if (E.isLeft(either)) {
    throw new Error(`Fixture value was refused: ${JSON.stringify(either.left)}`);
  }
  return either.right;
};

/** One tick, through the parser. */
export const tickOf = (value: number): Tick => unwrap(parseTick(value));

/** One positive duration in ticks, through the parser. */
export const durationOf = (value: number): DurationTicks => unwrap(parseDurationTicks(value));

/** One identifier, through the parser. */
export const idOf = (value: string): Identifier => unwrap(parseIdentifier(value));

/** One track index, through the parser. */
export const trackOf = (value: number): TrackIndex => unwrap(parseTrackIndex(value));

/** One meter, through the parser. */
export const meterOf = (numerator: number, denominator: number): TimeSignature =>
  unwrap(parseTimeSignature(numerator, denominator));

/** One pitch class, through the parser. */
export const pitchClassOf = (value: number): PitchClass => unwrap(parsePitchClass(value));

/** The 4/4 most examples are read in: 480 ticks a beat, 1920 a bar. */
export const FOUR_FOUR: TimeSignature = meterOf(4, 4);

/** Every legal meter: numerators 1 to 32 over 2, 4, and 8, enumerated. */
export const ALL_METERS: readonly TimeSignature[] = [2, 4, 8].flatMap((denominator) =>
  Array.from({ length: 32 }, (_, index) => meterOf(index + 1, denominator)),
);

/**
 * One placement from plain numbers: clip `riff` on a stated track, so a
 * test varies exactly the span it is judging.
 */
export const placementOf = (span: {
  readonly start: number;
  readonly offset: number;
  readonly length: number;
  readonly track?: number;
}): Placement => ({
  id: idOf('block-1'),
  track: trackOf(span.track ?? 0),
  clip: idOf('riff'),
  start: tickOf(span.start),
  offset: tickOf(span.offset),
  length: durationOf(span.length),
});

/** A stated chord slot with no slash bass. */
const chord = (root: number, quality: 'major' | 'm7'): ChordSlot => ({
  kind: 'chord',
  chord: { root: pitchClassOf(root), quality, bass: O.none },
});

/**
 * Two sections in 4/4: a four-bar intro stating C for a bar, A minor
 * seven entering on beat three of bar two and continuing, no chord for
 * bar four, then a two-bar outro that states nothing. Six bars, 11520
 * ticks, and every chord lane presentation in one song.
 */
export const laneProject = (): Project => {
  const sections: readonly Section[] = [
    {
      name: 'Intro',
      bars: unwrap(parseBarCount(4)),
      chords: O.some([
        [chord(0, 'major')],
        [{ kind: 'continuation' }, { kind: 'continuation' }, chord(9, 'm7'), { kind: 'continuation' }],
        [{ kind: 'continuation' }],
        [{ kind: 'no-chord' }],
      ]),
    },
    { name: 'Outro', bars: unwrap(parseBarCount(2)), chords: O.none },
  ];
  const empty = unwrap(createEmptyProject('Lanes'));
  return unwrap(createProject({ ...empty, ...arrangementFromAbsolute(empty.timeSignature, sections, []) }));
};
