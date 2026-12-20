import type { ChordSlot, TimeSignature } from '@kvadrat/domain/music';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { ErrorPath, NotationError, ParseResult } from './json-errors.js';
import { indexPath, notationError, resultOrErrors } from './json-errors.js';
import { parseChordSymbol } from './musical-names.js';

/**
 * What one chord bar is judged against: where it is, and the song meter,
 * whose numerator is the beat count a bar's slots are counted in.
 */
export type ChordBarContext = {
  readonly path: ErrorPath;
  readonly timeSignature: TimeSignature;
};

/**
 * One slot as written: a chord symbol, `.` continuing the previous state, or
 * `N.C.` stating no chord. Absent when the token is none of those.
 */
const slotOf = (path: ErrorPath, token: string): Option<ChordSlot> => {
  if (token === '.') {
    return O.some({ kind: 'continuation' });
  }
  if (token === 'N.C.') {
    return O.some({ kind: 'no-chord' });
  }
  const symbol = parseChordSymbol(path, token);
  return E.isRight(symbol) ? O.some({ kind: 'chord', chord: symbol.right }) : O.none;
};

/**
 * Parses one bar of chords into domain slots, as written: one slot covering
 * the whole bar, or one slot per beat, where a beat is the denominator unit
 * of the meter and the count is its numerator — six eighth-note slots in
 * `6/8`, thirteen in `13/8`, two half-note slots in `2/2`. There is no other
 * slot count: `"Am F"` in `4/4` is an error, not half a bar each, because one
 * spelling per rhythm is what makes the strings unambiguous.
 *
 * Slots are separated by spaces, exactly as the schema pattern states;
 * garbage slots are collected before the count is judged. Whether a
 * continuation has anything to continue is not a property of one bar, and
 * is {@link checkChordChain}'s rule.
 */
export const parseChordBar = (
  context: ChordBarContext,
  text: string,
): ParseResult<NotationError, readonly ChordSlot[]> => {
  // Code units, deliberately: every whitespace character is one code
  // unit, so nothing is gained by decomposing the text further.
  const otherWhitespace = Array.from({ length: text.length }, (_, index) =>
    text.charAt(index),
  ).some((character) => character !== ' ' && character.trim() === '');
  if (text === '' || text.startsWith(' ') || text.endsWith(' ') || otherWhitespace) {
    return E.left([
      notationError(context.path, { kind: 'invalid-chord-slot', token: text, slotIndex: 0 }),
    ]);
  }
  const tokens = text.split(' ').filter((token) => token !== '');
  const read = tokens.map((token) => slotOf(context.path, token));
  const slotErrors = tokens.flatMap((token, slotIndex) =>
    O.isNone(read[slotIndex] ?? O.none)
      ? [notationError(context.path, { kind: 'invalid-chord-slot', token, slotIndex })]
      : [],
  );
  if (slotErrors.length > 0) {
    return resultOrErrors(slotErrors, []);
  }
  const countErrors =
    tokens.length === 1 || tokens.length === context.timeSignature.numerator
      ? []
      : [
          notationError(context.path, {
            kind: 'chord-slot-count-mismatch',
            text,
            slots: tokens.length,
            timeSignature: context.timeSignature,
          }),
        ];
  return resultOrErrors(
    countErrors,
    read.flatMap((slot) => (O.isSome(slot) ? [slot.value] : [])),
  );
};

/**
 * One section's stated chords, for the continuation chain: the path of its
 * `chords` field, and its bars of slots, absent when the section states no
 * chords. The whole-song parser supplies these in song order, with the
 * section names already in the paths.
 */
export type ChordChainSection = {
  readonly chordsPath: ErrorPath;
  readonly bars: Option<readonly (readonly ChordSlot[])[]>;
};

/**
 * What a continuation would carry into the next section: a state, nothing
 * because the song has not stated chords yet, or nothing because an unstated
 * section broke the chain. The two nothings stay distinct because their
 * messages differ.
 */
type ChainState = 'carrying' | 'song-start' | 'broken';

/**
 * The continuation chain in song order, as every error it breaks.
 *
 * Continuation runs across bar and section boundaries, and `N.C.` is a state
 * like any chord, so only the first slot of a stated section can dangle:
 * every later continuation has the slot before it. The very first chord slot
 * of the song must be a real chord or `N.C.`, and a section that omits
 * `chords` breaks the chain, so the next stated section must again start
 * with a real chord or `N.C.` rather than reaching back across unstated
 * bars. A stated section with no bars states nothing and is the caller's
 * length error, not a chain error; it neither carries nor breaks.
 */
export const checkChordChain = (
  sections: readonly ChordChainSection[],
): readonly NotationError[] =>
  sections.reduce<{ readonly state: ChainState; readonly errors: readonly NotationError[] }>(
    (fold, section) => {
      if (O.isNone(section.bars)) {
        return { state: 'broken', errors: fold.errors };
      }
      const first = section.bars.value[0]?.[0];
      if (first === undefined) {
        return fold;
      }
      if (first.kind !== 'continuation' || fold.state === 'carrying') {
        return { state: 'carrying', errors: fold.errors };
      }
      return {
        state: 'carrying',
        errors: [
          ...fold.errors,
          notationError(indexPath(section.chordsPath, 0), {
            kind: 'chord-continuation-without-previous',
            reason: fold.state === 'song-start' ? 'first-in-song' : 'after-unstated-section',
          }),
        ],
      };
    },
    { state: 'song-start', errors: [] },
  ).errors;
