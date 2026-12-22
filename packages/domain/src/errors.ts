/**
 * Every expected way domain input can be wrong, as data.
 *
 * Parsers and commands return these in an `Either`; they never throw for
 * an expected failure, and they never repair, round, or guess. Each
 * variant keeps the offending value and the bound it broke, so a shell
 * can write an actionable message in musical units (the standard in
 * `docs/json-format.md` section 10) without re-deriving anything.
 *
 * The variants fall in three groups:
 *
 * - Primitive fields: `out-of-range`, `not-an-integer`,
 *   `invalid-identifier`, `invalid-time-signature`,
 *   `invalid-duty-cycle`, `empty`, and `too-long`. `field` names the
 *   domain field (`tempo`, `volumeEnvelope.values`), never a file path;
 *   format layers add their own paths around the error.
 * - References: `duplicate`, `not-found`, and `wrong-clip-kind`, where
 *   `value` or `clip` is the identifier as written and `track` is the
 *   track index, so the message can name what the author wrote.
 * - Project invariants: one specific variant per rule (track count,
 *   drum track, preset slots, sections, song length, placements
 *   inside their clip and the song and never overlapping on a track,
 *   the chord chain, clip and scene counts, notes and hits inside their
 *   clip, envelope loops). `invalid-project` and `invalid-envelope`
 *   exist only for a structural rule that has no variant of its own yet;
 *   a rule that recurs earns a specific variant instead of a new reason
 *   string, because shells cannot match on prose.
 *
 * Adding a variant is a compile error at every exhaustive `switch`, by
 * design.
 */
export type DomainError =
  | {
      readonly kind: 'out-of-range';
      readonly field: string;
      readonly value: number;
      readonly min: number;
      readonly max: number;
    }
  | { readonly kind: 'not-an-integer'; readonly field: string; readonly value: number }
  | { readonly kind: 'invalid-identifier'; readonly value: string }
  | {
      readonly kind: 'invalid-time-signature';
      readonly numerator: number;
      readonly denominator: number;
    }
  | { readonly kind: 'invalid-duty-cycle'; readonly value: number }
  | { readonly kind: 'empty'; readonly field: string }
  | {
      readonly kind: 'too-long';
      readonly field: string;
      readonly length: number;
      readonly max: number;
    }
  | { readonly kind: 'duplicate'; readonly field: string; readonly value: string }
  | { readonly kind: 'not-found'; readonly field: string; readonly value: string }
  | { readonly kind: 'wrong-clip-kind'; readonly track: number; readonly clip: string }
  | { readonly kind: 'track-count'; readonly count: number }
  | { readonly kind: 'multiple-drum-tracks' }
  | { readonly kind: 'preset-slot-count'; readonly count: number }
  | { readonly kind: 'section-count'; readonly count: number }
  | { readonly kind: 'song-too-long'; readonly bars: number }
  | { readonly kind: 'placement-count'; readonly count: number }
  | { readonly kind: 'placement-outside-song'; readonly placement: string }
  | {
      readonly kind: 'placement-outside-clip';
      readonly placement: string;
      readonly clip: string;
    }
  | {
      readonly kind: 'placements-overlap';
      readonly track: number;
      readonly first: string;
      readonly second: string;
    }
  | { readonly kind: 'chord-chain-broken' }
  | { readonly kind: 'chord-slot-count'; readonly slots: number }
  | { readonly kind: 'note-outside-clip'; readonly clip: string }
  | { readonly kind: 'hit-outside-clip'; readonly clip: string }
  | { readonly kind: 'clip-count'; readonly count: number }
  | { readonly kind: 'scene-count'; readonly count: number }
  | {
      readonly kind: 'envelope-loop-out-of-range';
      readonly loopStart: number;
      readonly length: number;
    }
  | { readonly kind: 'invalid-envelope'; readonly reason: string }
  | { readonly kind: 'draft-no-chords'; readonly section: string }
  | { readonly kind: 'draft-no-parts' }
  | { readonly kind: 'draft-no-track'; readonly part: string }
  | { readonly kind: 'draft-track-occupied'; readonly part: string; readonly track: number }
  | { readonly kind: 'draft-section-too-long'; readonly section: string; readonly bars: number }
  | { readonly kind: 'template-would-discard'; readonly section: string }
  | { readonly kind: 'pattern-does-not-fit'; readonly pattern: string }
  | { readonly kind: 'invalid-project'; readonly reason: string };
