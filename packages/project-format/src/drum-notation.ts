import type { DrumSound, TimeSignature } from '@kvadrat/domain/music';
import { barTicks } from '@kvadrat/domain/music';
import type { BarCount, Tick, Velocity } from '@kvadrat/domain/primitives';
import { isTick, isVelocity } from '@kvadrat/domain/primitives';
import type { DrumHit } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { ErrorPath, NotationError, ParseResult } from './json-errors.ts';
import { indexPath, notationError, resultOrErrors, sequenceResults } from './json-errors.ts';

/**
 * What one drum lane is judged against: where it is, the song meter, the
 * clip's bars, and the sound the lane plays.
 */
export type DrumLaneContext = {
  readonly path: ErrorPath;
  readonly timeSignature: TimeSignature;
  readonly bars: BarCount;
  readonly sound: DrumSound;
};

/**
 * The two legal lengths of one bar of steps.
 */
export type DrumStepsPerBar = {
  readonly sixteenths: number;
  readonly thirtySeconds: number;
};

/**
 * The steps in one bar, by formula and never by a table of known meters:
 * `numerator * 16 / denominator` sixteenths, or twice that in
 * thirty-seconds. The extremes are legal and defined: `1/8` is a two-step
 * bar, and `32/2` in thirty-seconds is the schema's 512 characters.
 */
export const drumStepsPerBar = (signature: TimeSignature): DrumStepsPerBar => {
  const sixteenths = (signature.numerator * 16) / signature.denominator;
  return { sixteenths, thirtySeconds: sixteenths * 2 };
};

/**
 * Brands a tick a step position has already proven. Reaching the throw is a
 * programmer bug, not bad input.
 */
const tickOfProven = (value: number): Tick => {
  if (!isTick(value)) {
    throw new Error(`Proven tick was not a tick: ${String(value)}`);
  }
  return value;
};

/**
 * Brands a velocity this module states itself.
 */
const velocityOfProven = (value: number): Velocity => {
  if (!isVelocity(value)) {
    throw new Error(`Proven velocity was not a velocity: ${String(value)}`);
  }
  return value;
};

/**
 * What one step character sounds: accent, normal, and ghost are velocities,
 * not separate sounds, and a rest is absent. Anything else is not a step.
 */
const stepVelocity = (character: string): Option<Option<Velocity>> => {
  switch (character) {
    case '>':
      return O.some(O.some(velocityOfProven(127)));
    case 'x':
      return O.some(O.some(velocityOfProven(100)));
    case 'o':
      return O.some(O.some(velocityOfProven(55)));
    case '.':
      return O.some(O.none);
    default:
      return O.none;
  }
};

/**
 * The characters of a lane grouped into step tokens (ADR 0048): a
 * step is one opener character, and a hit opener may carry one
 * velocity suffix, `!` and its digits, which belongs to that step
 * alone (`x!118`). Grouping is structural: a `!` with no hit before
 * it, or a digit outside a suffix, opens its own group, which the
 * token judge then names as the bad step it is.
 */
const stepGroups = (characters: readonly string[]): readonly string[] =>
  characters.reduce<readonly string[]>((groups, character) => {
    const last = groups[groups.length - 1];
    const absorbs =
      last !== undefined &&
      ((character === '!' && last.length === 1 && 'x>o'.includes(last)) ||
        ('0123456789'.includes(character) && last.includes('!')));
    return absorbs
      ? [...groups.slice(0, -1), last + character]
      : [...groups, character];
  }, []);

/**
 * One step token judged: its velocity, a rest's absence, or the
 * errors it carries. A suffix states any velocity 1 to 127 under the
 * same spelling rules as note velocity (no leading zeros, at most
 * three digits, judged before any number parse of the whole); the
 * token's character still states which step it is, and the suffix
 * overrides its level, so `>!118` is an accented step at 118.
 */
const stepToken = (
  path: ErrorPath,
  token: string,
  stepIndex: number,
): { readonly velocity: Option<Option<Velocity>>; readonly errors: readonly NotationError[] } => {
  const [character, suffix, ...extra] = token.split('!');
  if (character === undefined || extra.length > 0) {
    return {
      velocity: O.none,
      errors: [
        notationError(path, {
          kind: 'invalid-step-character',
          character: character ?? '',
          stepIndex,
        }),
      ],
    };
  }
  const base = stepVelocity(character);
  if (O.isNone(base)) {
    return {
      velocity: O.none,
      errors: [notationError(path, { kind: 'invalid-step-character', character, stepIndex })],
    };
  }
  if (suffix === undefined) {
    return { velocity: base, errors: [] };
  }
  const stated =
    suffix.length >= 1 && suffix.length <= 3 ? Number(suffix) : 0;
  const valid =
    suffix.length >= 1 &&
    suffix.length <= 3 &&
    Array.from(suffix).every((digit) => '0123456789'.includes(digit)) &&
    !(suffix.length > 1 && suffix.startsWith('0')) &&
    isVelocity(stated);
  return valid
    ? { velocity: O.some(O.some(velocityOfProven(stated))), errors: [] }
    : {
        velocity: O.none,
        errors: [
          notationError(path, { kind: 'invalid-velocity', token, written: suffix }),
        ],
      };
};

/**
 * One bar of steps at its bar's start. Tokens are structural and
 * checked before the count, because a string of the wrong alphabet
 * has no meaningful length; the count is of step tokens, suffixes
 * included in their step, semantic, the sixteenth or thirty-second
 * count of the meter, and the resolution is read from the count
 * alone.
 */
const parseStepString = (
  context: DrumLaneContext,
  path: ErrorPath,
  barIndex: number,
  text: string,
): ParseResult<NotationError, readonly DrumHit[]> => {
  const groups = stepGroups(Array.from(text));
  const judged = groups.map((token, stepIndex) => stepToken(path, token, stepIndex));
  const tokenErrors = judged.flatMap((entry) => entry.errors);
  const steps = drumStepsPerBar(context.timeSignature);
  const countErrors =
    groups.length === steps.sixteenths || groups.length === steps.thirtySeconds
      ? []
      : [
          notationError(path, {
            kind: 'step-count-mismatch',
            steps: groups.length,
            sixteenths: steps.sixteenths,
            thirtySeconds: steps.thirtySeconds,
            timeSignature: context.timeSignature,
          }),
        ];
  const errors = tokenErrors.length > 0 ? tokenErrors : countErrors;
  if (errors.length > 0) {
    return resultOrErrors(errors, []);
  }
  const bar = barTicks(context.timeSignature);
  const stepTicks = bar / groups.length;
  const hits = judged.flatMap((entry, stepIndex) =>
    O.isSome(entry.velocity) && O.isSome(entry.velocity.value)
      ? [
          {
            sound: context.sound,
            start: tickOfProven(barIndex * bar + stepIndex * stepTicks),
            velocity: entry.velocity.value.value,
          },
        ]
      : [],
  );
  return E.right(hits);
};

/**
 * Parses one drum lane into domain hits, clip-relative ticks at PPQ 480.
 *
 * One string repeats every bar of the clip. An array has one string per bar,
 * exactly the clip's bars, and its errors name the bar by index in the path.
 * Lanes in one clip may mix sixteenths and thirty-seconds, and so may the
 * bars of one lane, because resolution is a property of a string. Bad bars
 * are collected together; an array of the wrong length is that one error,
 * since which string belongs to which bar is then unknowable.
 */
export const parseDrumLane = (
  context: DrumLaneContext,
  lane: string | readonly string[],
): ParseResult<NotationError, readonly DrumHit[]> => {
  if (typeof lane === 'string') {
    const oneBar = parseStepString(context, context.path, 0, lane);
    if (E.isLeft(oneBar)) {
      return oneBar;
    }
    const bar = barTicks(context.timeSignature);
    return E.right(
      Array.from({ length: context.bars }, (_, barIndex) => barIndex).flatMap((barIndex) =>
        oneBar.right.map((hit) => ({ ...hit, start: tickOfProven(hit.start + barIndex * bar) })),
      ),
    );
  }
  if (lane.length !== context.bars) {
    return E.left([
      notationError(context.path, {
        kind: 'lane-bar-count-mismatch',
        bars: context.bars,
        strings: lane.length,
      }),
    ]);
  }
  const bars = sequenceResults(
    lane.map((text, barIndex) =>
      parseStepString(context, indexPath(context.path, barIndex), barIndex, text),
    ),
  );
  return E.isLeft(bars) ? bars : E.right(bars.right.flat());
};
