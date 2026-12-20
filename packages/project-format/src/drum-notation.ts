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
 * One bar of steps at its bar's start. Characters are structural and checked
 * before the count, because a string of the wrong alphabet has no meaningful
 * length; the count is semantic, the sixteenth or thirty-second count of
 * the meter, and the resolution is read from the length alone.
 */
const parseStepString = (
  context: DrumLaneContext,
  path: ErrorPath,
  barIndex: number,
  text: string,
): ParseResult<NotationError, readonly DrumHit[]> => {
  const characters = Array.from(text);
  const characterErrors = characters.flatMap((character, stepIndex) =>
    O.isNone(stepVelocity(character))
      ? [notationError(path, { kind: 'invalid-step-character', character, stepIndex })]
      : [],
  );
  const steps = drumStepsPerBar(context.timeSignature);
  const countErrors =
    characters.length === steps.sixteenths || characters.length === steps.thirtySeconds
      ? []
      : [
          notationError(path, {
            kind: 'step-count-mismatch',
            steps: characters.length,
            sixteenths: steps.sixteenths,
            thirtySeconds: steps.thirtySeconds,
            timeSignature: context.timeSignature,
          }),
        ];
  const errors = characterErrors.length > 0 ? characterErrors : countErrors;
  if (errors.length > 0) {
    return resultOrErrors(errors, []);
  }
  const bar = barTicks(context.timeSignature);
  const stepTicks = bar / characters.length;
  const hits = characters.flatMap((character, stepIndex) => {
    const velocity = stepVelocity(character);
    return O.isSome(velocity) && O.isSome(velocity.value)
      ? [
          {
            sound: context.sound,
            start: tickOfProven(barIndex * bar + stepIndex * stepTicks),
            velocity: velocity.value.value,
          },
        ]
      : [];
  });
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
