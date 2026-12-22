import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

import type { DomainError } from './errors.ts';
import type { DrumSound } from './music.ts';
import { beatTicks, DRUM_SOUNDS } from './music.ts';
import type { Identifier } from './primitives.ts';
import { parseBarCount, parseTick, parseVelocity } from './primitives.ts';
import type { Clip, DrumHit, Project, ProjectData } from './project.ts';

/**
 * The drum pattern library (ADR 0046): the third slice of
 * `docs/future.md` section 3. Named grooves and fills, written by
 * hand for this library and stated here as data, that land in a
 * project as one ordinary drum clip through the one command
 * `add-drum-pattern` - in the Clips dialog and `kvadrat pattern`
 * alike. There is no generated layer and no format change: what
 * lands is a clip a person can open in the drum sequencer, edit,
 * place, and undo as the one gesture that added it.
 *
 * The rules it keeps, stated once here:
 *
 * - Patterns are data, and original. Each pattern is a table of hit
 *   specs over the twelve sounds of the shared kit layout, composed
 *   for this library from the common vocabulary of pop drumming -
 *   a backbeat, four on the floor, a tom descent - and imitating no
 *   specific song, artist, or commercial product. A pattern names
 *   sounds, never samples, so it is kit-agnostic by construction:
 *   the acoustic and electronic kits share one layout, and the same
 *   pattern over either kit is the same clip.
 * - Pure and deterministic. The same project and request always add
 *   the same clip; there is no clock, no randomness, and no seed.
 *   The clip's identifier is stated by the shell, as every fresh
 *   identifier in this model is; a name already taken is the
 *   project's own `duplicate` refusal, from revalidation, and the
 *   clip limit is the project's own `clip-count`.
 * - Grooves are stated per beat, the draft's way (ADR 0043): a hit
 *   stands on a beat chosen by role - every beat, the first, the
 *   odd, the even, the middle, the last - at a sixteenth of that
 *   beat, so a groove reads the project's meter whole: six beats
 *   of 6/8 carry six kicks, and no hit is ever dropped or moved to
 *   fit. The tempo changes no tick, as everywhere in the model.
 * - Fills are stated from their ending, because a fill is its
 *   landing: each fill hit counts sixteenths of a beat back from
 *   the pattern's end, so a shorter bar keeps the ending whole and
 *   a longer one grooves longer before it. Where the meter gives
 *   the pattern fewer steps than the fill states, the whole
 *   insertion refuses by name (`pattern-does-not-fit`) rather than
 *   truncating the fill into a different one. A fill ends on the
 *   kick; the crash a fill leads into is the next bar's first hit,
 *   the part's or the person's to state, never smuggled past the
 *   clip's end.
 * - One pattern, one clip, unplaced. The library adds material to
 *   the clip library; placing it on the drum track in a section is
 *   the person's next gesture, with the ordinary placement
 *   commands, exactly as a pattern written by hand is placed.
 *
 * Musical quality is a claim only ears can make. The patterns here
 * are plain, conventional starting points; whether they are good
 * ones is an audition, recorded as owed in
 * `docs/verification/domain.md`, never asserted by a test.
 */

/** A named pattern of the library: grooves first, then the fills. */
export type DrumPatternId =
  | 'four-on-the-floor'
  | 'eight-beat'
  | 'sixteen-beat'
  | 'half-time'
  | 'double-time'
  | 'fill-one-bar'
  | 'fill-two-bars';

/** One pattern as the library states it: its name and its length in bars. */
export type DrumPattern = {
  readonly id: DrumPatternId;
  readonly name: string;
  readonly bars: number;
};

/** Every pattern, in the order screens and the CLI state them. */
export const DRUM_PATTERNS: readonly DrumPattern[] = [
  { id: 'four-on-the-floor', name: 'Four on the floor', bars: 1 },
  { id: 'eight-beat', name: 'Eight beat', bars: 1 },
  { id: 'sixteen-beat', name: 'Sixteen beat', bars: 1 },
  { id: 'half-time', name: 'Half time', bars: 1 },
  { id: 'double-time', name: 'Double time', bars: 1 },
  { id: 'fill-one-bar', name: 'Fill - one bar', bars: 1 },
  { id: 'fill-two-bars', name: 'Fill - two bars', bars: 2 },
];

/** One pattern asked for whole: which pattern, and the clip's stated name. */
export type DrumPatternRequest = {
  readonly pattern: DrumPatternId;
  readonly clip: Identifier;
};

/**
 * A beat of a bar chosen by role, never by a count the meter may not
 * have: every beat, the first, the odd beats, the even beats, the
 * middle beat (the floor of half the bar, beat 2 of 4, beat 3 of 6),
 * or the last.
 */
type BeatRole = 'every' | 'first' | 'odd' | 'even' | 'half' | 'last';

/**
 * One groove hit as data: a beat role in one stated bar of the
 * pattern, a sixteenth of that beat (0 to 3), a sound, a velocity.
 */
type GrooveHit = {
  readonly at: 'beat';
  readonly bar: number;
  readonly beat: BeatRole;
  readonly step: number;
  readonly sound: DrumSound;
  readonly velocity: number;
};

/**
 * One fill hit as data: sixteenths of a beat counted back from the
 * pattern's end (1 is its last step), a sound, a velocity.
 */
type TailHit = {
  readonly at: 'tail';
  readonly stepsFromEnd: number;
  readonly sound: DrumSound;
  readonly velocity: number;
};

/** One hit of a pattern, stated as a groove hit or from the ending. */
type PatternHit = GrooveHit | TailHit;

/** One groove hit stated shortly, the table's own shorthand. */
const groove = (
  bar: number,
  beat: BeatRole,
  step: number,
  sound: DrumSound,
  velocity: number,
): GrooveHit => ({ at: 'beat', bar, beat, step, sound, velocity });

/** One fill hit stated shortly, counted back from the ending. */
const tail = (stepsFromEnd: number, sound: DrumSound, velocity: number): TailHit => ({
  at: 'tail',
  stepsFromEnd,
  sound,
  velocity,
});

/**
 * The last bar of either fill: a snare build doubling in weight, a
 * descent down the toms, and the kick on the final step. Stated once;
 * both fills land the same way, because landing is what a fill is.
 */
const FILL_TAIL: readonly TailHit[] = [
  tail(16, 'snare', 64),
  tail(15, 'snare', 64),
  tail(14, 'snare', 72),
  tail(13, 'snare', 72),
  tail(12, 'snare', 80),
  tail(11, 'snare', 80),
  tail(10, 'snare', 88),
  tail(9, 'snare', 88),
  tail(8, 'tom-high', 96),
  tail(7, 'tom-high', 96),
  tail(6, 'tom-mid', 100),
  tail(5, 'tom-mid', 100),
  tail(4, 'tom-low', 104),
  tail(3, 'tom-low', 104),
  tail(2, 'tom-low', 108),
  tail(1, 'kick', 118),
];

/**
 * Every pattern's hits, as data. A groove hit states its bar - bar
 * 0, the only bar a groove has - and the two-bar fill states its
 * groove in bar 0 and its build from the ending; velocities are the
 * library's first guesses, stated so a test can hold them still.
 */
const PATTERN_HITS: Readonly<Record<DrumPatternId, readonly PatternHit[]>> = {
  'four-on-the-floor': [
    groove(0, 'every', 0, 'kick', 118),
    groove(0, 'odd', 0, 'clap', 104),
    groove(0, 'every', 2, 'open-hat', 78),
    groove(0, 'every', 1, 'hat', 52),
    groove(0, 'every', 3, 'hat', 52),
  ],
  'eight-beat': [
    groove(0, 'first', 0, 'kick', 116),
    groove(0, 'half', 0, 'kick', 116),
    groove(0, 'last', 2, 'kick', 112),
    groove(0, 'odd', 0, 'snare', 110),
    groove(0, 'every', 0, 'hat', 76),
    groove(0, 'every', 2, 'hat', 58),
  ],
  'sixteen-beat': [
    groove(0, 'first', 0, 'kick', 116),
    groove(0, 'half', 2, 'kick', 108),
    groove(0, 'last', 0, 'kick', 112),
    groove(0, 'odd', 0, 'snare', 112),
    groove(0, 'first', 3, 'snare', 38),
    groove(0, 'half', 3, 'snare', 38),
    groove(0, 'every', 0, 'hat', 80),
    groove(0, 'every', 1, 'hat', 52),
    groove(0, 'every', 2, 'hat', 64),
    groove(0, 'every', 3, 'hat', 52),
  ],
  'half-time': [
    groove(0, 'first', 0, 'kick', 118),
    groove(0, 'last', 2, 'kick', 104),
    groove(0, 'half', 0, 'snare', 116),
    groove(0, 'every', 0, 'hat', 72),
    groove(0, 'every', 2, 'hat', 56),
    groove(0, 'every', 1, 'shaker', 36),
    groove(0, 'every', 3, 'shaker', 36),
  ],
  'double-time': [
    groove(0, 'first', 0, 'crash', 100),
    groove(0, 'every', 0, 'kick', 112),
    groove(0, 'every', 2, 'kick', 96),
    groove(0, 'odd', 0, 'snare', 110),
    groove(0, 'every', 0, 'hat', 64),
    groove(0, 'every', 1, 'hat', 48),
    groove(0, 'every', 2, 'hat', 56),
    groove(0, 'every', 3, 'hat', 48),
  ],
  'fill-one-bar': FILL_TAIL,
  'fill-two-bars': [
    groove(0, 'first', 0, 'kick', 116),
    groove(0, 'half', 0, 'kick', 112),
    groove(0, 'odd', 0, 'snare', 108),
    groove(0, 'every', 0, 'hat', 72),
    groove(0, 'every', 2, 'hat', 54),
    ...FILL_TAIL,
  ],
};

/** Unwraps a value proven by construction; the throw is a programmer bug. */
const proven = <T>(either: Either<unknown, T>): T => {
  if (E.isLeft(either)) {
    throw new Error(`Proven pattern value was rejected: ${JSON.stringify(either.left)}`);
  }
  return either.right;
};

/** Whether a beat index of a bar carries a stated role. */
const beatMatches = (role: BeatRole, beat: number, beatsPerBar: number): boolean => {
  switch (role) {
    case 'every':
      return true;
    case 'first':
      return beat === 0;
    case 'odd':
      return beat % 2 === 1;
    case 'even':
      return beat % 2 === 0;
    case 'half':
      return beat === Math.floor(beatsPerBar / 2);
    case 'last':
      return beat === beatsPerBar - 1;
  }
};

/**
 * The pattern the library states under an identifier. The union and
 * the table are stated together, so a miss is a programmer bug, not
 * input to refuse.
 */
const patternNamed = (id: DrumPatternId): DrumPattern => {
  const found = DRUM_PATTERNS.find((pattern) => pattern.id === id);
  if (found === undefined) {
    throw new Error(`The library states no pattern ${id}`);
  }
  return found;
};

/**
 * The clip one pattern states in a project's meter, or the named
 * reason it cannot: a fill whose ending needs more steps than the
 * meter gives the pattern. Hits are ordered by start, then by the
 * kit layout's own order, so the same pattern always states the
 * same clip.
 */
export const drumPatternClip = (
  project: Project,
  pattern: DrumPatternId,
  clip: Identifier,
): Either<DomainError, Clip> => {
  const stated = patternNamed(pattern);
  const beatsPerBar = project.timeSignature.numerator;
  const stepTicks = beatTicks(project.timeSignature) / 4;
  const totalSteps = stated.bars * beatsPerBar * 4;
  const specs = PATTERN_HITS[pattern];
  const tailTooLong = specs.find(
    (spec) => spec.at === 'tail' && spec.stepsFromEnd > totalSteps,
  );
  if (tailTooLong !== undefined) {
    return E.left({ kind: 'pattern-does-not-fit', pattern });
  }
  const hits: readonly DrumHit[] = specs
    .flatMap((spec): readonly DrumHit[] => {
      switch (spec.at) {
        case 'tail':
          return [
            {
              sound: spec.sound,
              start: proven(parseTick((totalSteps - spec.stepsFromEnd) * stepTicks)),
              velocity: proven(parseVelocity(spec.velocity)),
            },
          ];
        case 'beat':
          return Array.from({ length: beatsPerBar }, (_, beat) => beat)
            .filter((beat) => beatMatches(spec.beat, beat, beatsPerBar))
            .map((beat) => ({
              sound: spec.sound,
              start: proven(
                parseTick(((spec.bar * beatsPerBar + beat) * 4 + spec.step) * stepTicks),
              ),
              velocity: proven(parseVelocity(spec.velocity)),
            }));
      }
    })
    .toSorted((a, b) =>
      a.start !== b.start
        ? a.start - b.start
        : DRUM_SOUNDS.indexOf(a.sound) - DRUM_SOUNDS.indexOf(b.sound),
    );
  return E.right({
    kind: 'drum',
    id: clip,
    bars: proven(parseBarCount(stated.bars)),
    hits,
  });
};

/**
 * The project data one library insertion states: the pattern's clip
 * appended to the library, and nothing else - no placement, no
 * track, no kit change. The command revalidates the whole project
 * after this, as every command does, so a name already taken and
 * the clip limit refuse with the project's own errors.
 */
export const drumPatternProjectData = (
  project: Project,
  request: DrumPatternRequest,
): Either<DomainError, ProjectData> =>
  E.map((clip: Clip): ProjectData => ({ ...project, clips: [...project.clips, clip] }))(
    drumPatternClip(project, request.pattern, request.clip),
  );
