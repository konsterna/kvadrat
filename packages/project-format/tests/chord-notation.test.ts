import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import type { ChordBarContext } from '../src/chord-notation.ts';
import { checkChordChain, parseChordBar } from '../src/chord-notation.ts';
import { notationError } from '../src/json-errors.ts';
import { rightOf } from './notation-fixtures.ts';

const FOUR_FOUR = { numerator: 4, denominator: 4 } as const;

/**
 * A 4/4 chord bar context.
 */
const context = (overrides: Partial<ChordBarContext> = {}): ChordBarContext => ({
  path: 'sections[0] ("intro").chords[1]',
  timeSignature: FOUR_FOUR,
  ...overrides,
});

describe('parseChordBar', () => {
  it('keeps one slot for the whole bar as written, continuation and N.C. included', () => {
    expect(rightOf(parseChordBar(context(), 'Am7'))).toEqual([
      { kind: 'chord', chord: { root: 9, quality: 'm7', bass: O.none } },
    ]);
    expect(rightOf(parseChordBar(context(), '.'))).toEqual([{ kind: 'continuation' }]);
    expect(rightOf(parseChordBar(context(), 'N.C.'))).toEqual([{ kind: 'no-chord' }]);
  });

  it('reads one slot per beat, with continuation and a slash bass', () => {
    expect(rightOf(parseChordBar(context(), 'Am . F .')).map((slot) => slot.kind)).toEqual([
      'chord',
      'continuation',
      'chord',
      'continuation',
    ]);
    expect(rightOf(parseChordBar(context(), 'C/E . Gsus4 G'))[0]).toEqual({
      kind: 'chord',
      chord: { root: 0, quality: 'major', bass: O.some(4) },
    });
    expect(rightOf(parseChordBar(context(), 'N.C. . . .')).map((slot) => slot.kind)).toEqual([
      'no-chord',
      'continuation',
      'continuation',
      'continuation',
    ]);
  });

  it('uses the denominator unit in compound and odd meters', () => {
    const sixEight = context({ timeSignature: { numerator: 6, denominator: 8 } });
    expect(rightOf(parseChordBar(sixEight, 'Am . . F . .'))).toHaveLength(6);
    expect(E.isLeft(parseChordBar(sixEight, 'Am F'))).toBe(true);
    const sevenEight = context({ timeSignature: { numerator: 7, denominator: 8 } });
    expect(rightOf(parseChordBar(sevenEight, 'Am . . . F . .'))).toHaveLength(7);
    const oneFour = context({ timeSignature: { numerator: 1, denominator: 4 } });
    expect(rightOf(parseChordBar(oneFour, 'Am'))).toHaveLength(1);
    const twoTwo = context({ timeSignature: { numerator: 2, denominator: 2 } });
    expect(rightOf(parseChordBar(twoTwo, 'Am F'))).toHaveLength(2);
  });

  it('rejects a slot count that is neither one nor the numerator, exactly', () => {
    expect(parseChordBar(context(), 'Am F')).toEqual(
      E.left([
        notationError('sections[0] ("intro").chords[1]', {
          kind: 'chord-slot-count-mismatch',
          text: 'Am F',
          slots: 2,
          timeSignature: FOUR_FOUR,
        }),
      ]),
    );
    expect(E.isLeft(parseChordBar(context(), 'C . G'))).toBe(true);
    expect(E.isLeft(parseChordBar(context(), 'C . G . Am'))).toBe(true);
  });

  it('rejects garbage slots and spacing the schema pattern rejects', () => {
    expect(parseChordBar(context(), 'Am xyz F .')).toEqual(
      E.left([
        notationError('sections[0] ("intro").chords[1]', {
          kind: 'invalid-chord-slot',
          token: 'xyz',
          slotIndex: 1,
        }),
      ]),
    );
    const bad = ['', ' Am', 'Am ', 'Am\t. F .', 'Cxyz', 'N.C', 'am'];
    bad.forEach((text) => {
      expect(E.isLeft(parseChordBar(context(), text))).toBe(true);
    });
    // More than one space between slots is what the schema allows.
    expect(rightOf(parseChordBar(context(), 'Am  .   F .'))).toHaveLength(4);
  });
});

describe('checkChordChain', () => {
  const chord = [{ kind: 'chord', chord: { root: 9, quality: 'm', bass: O.none } }] as const;
  const continuation = [{ kind: 'continuation' }] as const;
  const noChord = [{ kind: 'no-chord' }] as const;

  it('carries a chord, and no chord, across bars and sections', () => {
    expect(
      checkChordChain([
        { chordsPath: 'sections[0].chords', bars: O.some([chord, continuation]) },
        { chordsPath: 'sections[1].chords', bars: O.some([continuation, noChord]) },
        { chordsPath: 'sections[2].chords', bars: O.some([continuation]) },
      ]),
    ).toEqual([]);
  });

  it('rejects a song opening on a continuation', () => {
    expect(
      checkChordChain([{ chordsPath: 'sections[0].chords', bars: O.some([continuation]) }]),
    ).toEqual([
      notationError('sections[0].chords[0]', {
        kind: 'chord-continuation-without-previous',
        reason: 'first-in-song',
      }),
    ]);
  });

  it('breaks the chain at a section that states no chords', () => {
    expect(
      checkChordChain([
        { chordsPath: 'sections[0].chords', bars: O.some([chord]) },
        { chordsPath: 'sections[1].chords', bars: O.none },
        { chordsPath: 'sections[2].chords', bars: O.some([continuation]) },
      ]),
    ).toEqual([
      notationError('sections[2].chords[0]', {
        kind: 'chord-continuation-without-previous',
        reason: 'after-unstated-section',
      }),
    ]);
  });

  it('collects every broken chain, and an unstated opening section breaks it too', () => {
    const errors = checkChordChain([
      { chordsPath: 'sections[0].chords', bars: O.none },
      { chordsPath: 'sections[1].chords', bars: O.some([continuation]) },
      { chordsPath: 'sections[2].chords', bars: O.none },
      { chordsPath: 'sections[3].chords', bars: O.some([continuation]) },
    ]);
    expect(errors.map((error) => error.path)).toEqual([
      'sections[1].chords[0]',
      'sections[3].chords[0]',
    ]);
  });
});
