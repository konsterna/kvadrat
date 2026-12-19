import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';

import type { ChordSlot, DrumSound } from '../src/music.js';
import type { BarCount, DurationTicks, Identifier, Tick } from '../src/primitives.js';
import {
  parseBarCount,
  parseDurationTicks,
  parseIdentifier,
  parsePitch,
  parseTick,
  parseVelocity,
} from '../src/primitives.js';
import type { Clip, Note, Placement, Project, ProjectData, Section } from '../src/project.js';
import { createEmptyProject, createProject } from '../src/project.js';
import type { TrackIndex } from '../src/track-index.js';
import { parseTrackIndex } from '../src/track-index.js';

/**
 * Unwraps a value a fixture has already established is valid, failing
 * the test loudly instead of hiding a rejection.
 */
export const unwrap = <T>(either: Either<unknown, T>): T => {
  if (E.isLeft(either)) {
    throw new Error(`Expected a valid value, got ${JSON.stringify(either.left)}`);
  }
  return either.right;
};

/** An identifier fixture, parsed like real input. */
export const id = (value: string): Identifier => unwrap(parseIdentifier(value));

/** A bar count fixture, parsed like real input. */
export const barCount = (value: number): BarCount => unwrap(parseBarCount(value));

/** A tick fixture, parsed like real input. */
export const tickOf = (value: number): Tick => unwrap(parseTick(value));

/** A duration in ticks fixture, parsed like real input. */
export const durationOf = (value: number): DurationTicks => unwrap(parseDurationTicks(value));

/** A track index fixture, parsed like real input. */
export const trackIndex = (value: number): TrackIndex => unwrap(parseTrackIndex(value));

/** A note at a tick, for a duration in ticks, at a pitch (middle C by default). */
export const noteOf = (start: number, duration: number, pitch = 60): Note => ({
  pitch: unwrap(parsePitch(pitch)),
  start: unwrap(parseTick(start)),
  duration: unwrap(parseDurationTicks(duration)),
  velocity: unwrap(parseVelocity(100)),
});

/** A note clip fixture. */
export const noteClip = (name: string, bars: number, notes: readonly Note[] = []): Clip => ({
  kind: 'note',
  id: id(name),
  bars: barCount(bars),
  notes,
});

/** A drum clip fixture with hits given as sound and start tick pairs. */
export const drumClip = (
  name: string,
  bars: number,
  hits: readonly (readonly [DrumSound, number])[] = [],
): Clip => ({
  kind: 'drum',
  id: id(name),
  bars: barCount(bars),
  hits: hits.map(([sound, start]) => ({
    sound,
    start: unwrap(parseTick(start)),
    velocity: unwrap(parseVelocity(100)),
  })),
});

/** A section marker fixture: a name, a length, and no chords stated. */
export const sectionOf = (name: string, bars: number): Section => ({
  name,
  bars: barCount(bars),
  chords: O.none,
});

/**
 * A placement fixture: a clip on a track at an absolute start tick,
 * playing `length` ticks from `offset` ticks inside the clip.
 */
export const placementOf = (
  name: string,
  track: number,
  clip: string,
  start: number,
  length: number,
  offset = 0,
): Placement => ({
  id: id(name),
  track: trackIndex(track),
  clip: id(clip),
  start: tickOf(start),
  offset: tickOf(offset),
  length: durationOf(length),
});

/** A minor, as a one-slot chord bar. */
export const aMinor: ChordSlot = {
  kind: 'chord',
  chord: { root: 9, quality: 'm', bass: O.none },
};

/** F major, as a chord slot. */
export const fMajor: ChordSlot = {
  kind: 'chord',
  chord: { root: 5, quality: 'major', bass: O.none },
};

/**
 * The data of a fresh project: seven chip tracks (index 0 is the lead),
 * the drum track at index 7, one section marker, 4/4, so one bar is 1920
 * ticks. Tests spread over this and state only what they exercise.
 */
export const emptyData = (): ProjectData => unwrap(createEmptyProject('Test Song'));

/** A validated project from fixture data, failing loudly when invalid. */
export const projectOf = (data: ProjectData): Project => unwrap(createProject(data));
