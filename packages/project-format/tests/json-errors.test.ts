import * as E from 'fp-ts/lib/Either.js';
import { describe, expect, it } from 'vitest';

import type { NotationErrorDetail } from '../src/json-errors.ts';
import {
  describeDurationTicks,
  fieldPath,
  indexPath,
  namedIndexPath,
  notationError,
  renderNotationError,
  renderNotationErrors,
  sequenceResults,
} from '../src/json-errors.ts';

const FOUR_FOUR = { numerator: 4, denominator: 4 } as const;

describe('error paths', () => {
  it('builds the paths the specification examples use', () => {
    expect(fieldPath('clips', 'bass-a')).toBe('clips.bass-a');
    expect(indexPath('sections', 2)).toBe('sections[2]');
    expect(fieldPath(indexPath(namedIndexPath('sections', 2, 'chorus'), 0), 'x')).toBe(
      'sections[2] ("chorus")[0].x',
    );
    expect(indexPath(fieldPath(namedIndexPath('sections', 2, 'chorus'), 'overrides'), 0)).toBe(
      'sections[2] ("chorus").overrides[0]',
    );
    expect(namedIndexPath('tracks', 3, 'drums')).toBe('tracks[3] ("drums")');
  });
});

describe('notationError', () => {
  it('derives the validation layer from the detail, so the two cannot disagree', () => {
    expect(notationError('clips.a', { kind: 'invalid-token', token: 'H4', tokenIndex: 0 }).layer).toBe(
      'structural',
    );
    expect(notationError('clips.a', { kind: 'tie-after-rest', bar: 1 }).layer).toBe('semantic');
  });
});

describe('describeDurationTicks', () => {
  it('names musical values first, and falls back to ticks only when nothing names it', () => {
    expect(describeDurationTicks(0)).toBe('no time');
    expect(describeDurationTicks(1920)).toBe('a whole note');
    expect(describeDurationTicks(720)).toBe('a dotted quarter note');
    expect(describeDurationTicks(240)).toBe('an eighth note');
    expect(describeDurationTicks(160)).toBe('an eighth-note triplet');
    expect(describeDurationTicks(2400)).toBe('5 quarter notes');
    expect(describeDurationTicks(1680)).toBe('7 eighth notes');
    expect(describeDurationTicks(600)).toBe('5 sixteenth notes');
    expect(describeDurationTicks(300)).toBe('5 thirty-second notes');
    expect(describeDurationTicks(20)).toBe('20 ticks');
  });
});

describe('renderNotationError', () => {
  /**
   * One rendered message, exactly as an author or agent reads it.
   */
  const rendered = (path: string, detail: NotationErrorDetail): string =>
    renderNotationError(notationError(path, detail));

  it('renders every variant at the specification specificity', () => {
    expect(rendered('clips.a', { kind: 'empty-notation' })).toBe(
      'clips.a [structural]: the notation is empty; write the music, or a rest such as ". 1n".',
    );
    expect(rendered('clips.a', { kind: 'invalid-token', token: 'H4', tokenIndex: 0 })).toBe(
      'clips.a [structural]: "H4" (token 1) is not valid note notation. Events are pitches like "F#4", chords like "C4+E4", "." for a rest, "-" for a tie, and "|" for a bar line, with an optional duration such as "8n".',
    );
    expect(rendered('clips.a', { kind: 'unexpected-duration', token: '8n', tokenIndex: 0 })).toBe(
      'clips.a [structural]: "8n" (token 1) is a duration with no event before it. A duration follows the event it belongs to, as in "C4 8n".',
    );
    expect(
      rendered('clips.a', { kind: 'invalid-velocity', token: 'C4!128', written: '128' }),
    ).toBe(
      'clips.a [structural]: "C4!128" has velocity "!128"; velocity is 1 to 127, with 100 the default.',
    );
    expect(rendered('clips.a', { kind: 'too-many-pitches', token: 'C4+D4', count: 9 })).toBe(
      'clips.a [structural]: "C4+D4" has 9 pitches; a chord holds at most 8.',
    );
    expect(rendered('clips.a', { kind: 'pitch-out-of-range', token: 'Cb0', name: 'Cb0' })).toBe(
      'clips.a [semantic]: "Cb0" in "Cb0" sounds outside C0 to B8 once the accidental is applied.',
    );
    expect(rendered('clips.a', { kind: 'duplicate-pitch', token: 'C4+B#3', name: 'B#3' })).toBe(
      'clips.a [semantic]: "C4+B#3" sounds "B#3" twice; duplicate pitches in one chord are an error.',
    );
    expect(rendered('clips.a', { kind: 'tie-without-previous', bar: 1 })).toBe(
      'clips.a [semantic]: a tie "-" in bar 1 has no previous pitched event in the clip to extend.',
    );
    expect(rendered('clips.a', { kind: 'tie-after-rest', bar: 2 })).toBe(
      'clips.a [semantic]: a tie "-" in bar 2 follows a rest; a tie extends a pitched event, so state the pitch again instead.',
    );
    expect(
      rendered('clips.a', {
        kind: 'misplaced-bar-line',
        bar: 1,
        timeSignature: FOUR_FOUR,
        differenceTicks: 240,
      }),
    ).toBe(
      'clips.a [semantic]: the bar line closing bar 1 is an eighth note too late in 4/4 (240 ticks past the bar boundary). Bar lines must fall exactly on a bar boundary.',
    );
    expect(
      rendered('clips.a', {
        kind: 'misplaced-bar-line',
        bar: 1,
        timeSignature: FOUR_FOUR,
        differenceTicks: -240,
      }),
    ).toBe(
      'clips.a [semantic]: the bar line closing bar 1 is an eighth note too early in 4/4 (240 ticks before the bar boundary). Bar lines must fall exactly on a bar boundary.',
    );
    expect(
      rendered('clips.bass-a', {
        kind: 'clip-length-mismatch',
        bars: 1,
        timeSignature: FOUR_FOUR,
        expectedTicks: 1920,
        actualTicks: 2160,
        firstBar: 1,
      }),
    ).toBe(
      'clips.bass-a [semantic]: bar 1 is an eighth note too long: 1 bar in 4/4 is 1920 ticks, but the notation adds up to 2160 ticks. Remove an eighth note, or change "bars" if the clip should be longer.',
    );
    expect(
      rendered('clips.a', {
        kind: 'clip-length-mismatch',
        bars: 2,
        timeSignature: FOUR_FOUR,
        expectedTicks: 3840,
        actualTicks: 3600,
        firstBar: 1,
      }),
    ).toBe(
      'clips.a [semantic]: bars 1-2 are an eighth note too short: 2 bars in 4/4 is 3840 ticks, but the notation adds up to 3600 ticks. Add an eighth note, or change "bars" if the clip should be shorter.',
    );
    expect(
      rendered('clips.a', {
        kind: 'clip-length-mismatch',
        bars: 2,
        timeSignature: FOUR_FOUR,
        expectedTicks: 3840,
        actualTicks: 4080,
        firstBar: 3,
      }),
    ).toBe(
      'clips.a [semantic]: the notation past bar 2 is an eighth note too long: 2 bars in 4/4 is 3840 ticks, but the notation adds up to 4080 ticks. Remove an eighth note, or change "bars" if the clip should be longer.',
    );
    expect(rendered('timeSignature', { kind: 'invalid-time-signature', text: '4/3' })).toBe(
      'timeSignature [structural]: "4/3" is not a time signature. Write "<numerator>/<denominator>" with a numerator of 1 to 32 and a denominator of 2, 4, or 8, as in "7/8".',
    );
    expect(rendered('clips.a', { kind: 'invalid-pitch-name', text: 'H4' })).toBe(
      'clips.a [structural]: "H4" is not a pitch name. Pitches are A to G, an optional "#" or "b", and an octave of 0 to 8, as in "F#4".',
    );
    expect(rendered('key', { kind: 'invalid-key-name', text: 'A' })).toBe(
      'key [structural]: "A" is not a key. Write a root and a mode, as in "A minor" or "F# major".',
    );
    expect(rendered('sections[0].chords[0]', { kind: 'invalid-chord-symbol', text: 'Cxyz' })).toBe(
      'sections[0].chords[0] [structural]: "Cxyz" is not a chord symbol. A chord is a root, an optional quality from the version 1 list, and an optional slash bass, as in "F#m7b5" or "C/E".',
    );
    expect(
      rendered('sections[0].chords[0]', { kind: 'invalid-chord-slot', token: 'xyz', slotIndex: 1 }),
    ).toBe(
      'sections[0].chords[0] [structural]: "xyz" (slot 2) is not a chord slot. A slot is a chord symbol like "Am7", "." to continue the previous chord, or "N.C." for no chord.',
    );
    expect(
      rendered('clips.drums-a.steps.hat', {
        kind: 'invalid-step-character',
        character: 'q',
        stepIndex: 2,
      }),
    ).toBe(
      'clips.drums-a.steps.hat [structural]: "q" at step 3 is not a drum step. Steps are "x" normal, ">" accent, "o" ghost, and "." rest.',
    );
    expect(
      rendered('clips.drums-a.steps.hat', {
        kind: 'step-count-mismatch',
        steps: 15,
        sixteenths: 16,
        thirtySeconds: 32,
        timeSignature: FOUR_FOUR,
      }),
    ).toBe(
      'clips.drums-a.steps.hat [semantic]: 15 steps, expected 16 (sixteenths) or 32 (thirty-seconds) in 4/4.',
    );
    expect(
      rendered('clips.drums-a.steps.snare', {
        kind: 'lane-bar-count-mismatch',
        bars: 2,
        strings: 3,
      }),
    ).toBe(
      'clips.drums-a.steps.snare [semantic]: 3 step strings for a 2-bar clip; a lane array has one string per bar, or one string to repeat every bar.',
    );
    expect(
      rendered('sections[0] ("intro").chords[1]', {
        kind: 'chord-slot-count-mismatch',
        text: 'Am F',
        slots: 2,
        timeSignature: FOUR_FOUR,
      }),
    ).toBe(
      'sections[0] ("intro").chords[1] [semantic]: "Am F" has 2 slots; a bar in 4/4 has 1 slot (whole bar) or 4 slots (one per beat). Use "." for beats where the chord continues.',
    );
    expect(
      rendered('sections[0] ("intro").chords[0]', {
        kind: 'chord-continuation-without-previous',
        reason: 'first-in-song',
      }),
    ).toBe(
      'sections[0] ("intro").chords[0] [semantic]: "." continues the previous chord, but this is the first chord of the song. State a chord, or "N.C." for no chord.',
    );
    expect(
      rendered('sections[1].chords[0]', {
        kind: 'chord-continuation-without-previous',
        reason: 'after-unstated-section',
      }),
    ).toBe(
      'sections[1].chords[0] [semantic]: "." continues the previous chord, but the previous section states no chords, so there is nothing to continue. State a chord, or "N.C." for no chord.',
    );
  });

  it('renders collected errors one per line', () => {
    const errors = [
      notationError('clips.a', { kind: 'tie-after-rest', bar: 1 }),
      notationError('clips.b', { kind: 'tie-without-previous', bar: 1 }),
    ] as const;
    expect(renderNotationErrors(errors)).toBe(
      `${renderNotationError(errors[0])}\n${renderNotationError(errors[1])}`,
    );
  });
});

describe('sequenceResults', () => {
  it('collects every independent error, in order, rather than stopping at the first', () => {
    expect(
      sequenceResults([E.right(1), E.left(['a'] as const), E.right(2), E.left(['b', 'c'] as const)]),
    ).toEqual(
      E.left(['a', 'b', 'c']),
    );
    expect(sequenceResults([E.right(1), E.right(2)])).toEqual(E.right([1, 2]));
    expect(sequenceResults([])).toEqual(E.right([]));
  });
});
