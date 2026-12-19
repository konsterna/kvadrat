import type { BarCount } from '@kvadrat/domain/primitives';
import { parseBarCount } from '@kvadrat/domain/primitives';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

/**
 * The right side of a result a test has already established succeeds.
 * Reaching the throw is the test failing, with the errors in the message.
 */
export const rightOf = <L, A>(result: Either<L, A>): A => {
  if (E.isLeft(result)) {
    throw new Error(`Expected a right, got errors: ${JSON.stringify(result.left)}`);
  }
  return result.right;
};

/**
 * A bar count a test states as a plain number.
 */
export const barsOf = (bars: number): BarCount => rightOf(parseBarCount(bars));
