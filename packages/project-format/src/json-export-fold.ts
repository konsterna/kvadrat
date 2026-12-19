import type { Identifier } from '@kvadrat/domain/primitives';
import type { Clip } from '@kvadrat/domain/project';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

/**
 * Folding one track of one section back into a base clip and per-bar
 * overrides, the inverse of import expansion. The criterion is exact
 * placement equivalence (ADR 0014): a spelling counts only where
 * expanding it gives the same blocks, clip, start, offset, and length,
 * never merely the same sound. All arithmetic is in bars, because a
 * placement JSON can state is whole bars; the caller refuses the rest
 * by name before folding.
 */

/** One placement in bars relative to its section, ids set aside. */
export type BarPiece = {
  readonly clip: Identifier;
  readonly start: number;
  readonly offset: number;
  readonly length: number;
};

/** One per-bar override: a 1-based bar and a clip, absent for one silent bar. */
export type FoldedOverride = {
  readonly bar: number;
  readonly clip: Option<Identifier>;
};

/** One track of one section in JSON terms: a base clip or none, plus overrides. */
export type FoldedTrack = {
  readonly base: Option<Identifier>;
  readonly overrides: readonly FoldedOverride[];
};

/** One candidate spelling and how much of the section its base clip carries. */
type Solution = {
  readonly overrides: readonly FoldedOverride[];
  readonly baseBars: number;
};

/** Whether two pieces are the same block. */
const samePiece = (a: BarPiece, b: BarPiece): boolean =>
  a.clip === b.clip && a.start === b.start && a.offset === b.offset && a.length === b.length;

/**
 * The pieces a base clip sounds as on a span with no override in it: one
 * piece per repetition the span meets, trimmed to the span, the offset
 * of the position repetition alone would have reached. This is import
 * expansion restated for one span, which is what makes the check exact.
 */
const basePieces = (clip: Clip, start: number, end: number): readonly BarPiece[] =>
  Array.from(
    { length: Math.ceil(end / clip.bars) },
    (_, index) => index * clip.bars,
  ).flatMap((repetition) => {
    const from = Math.max(start, repetition);
    const to = Math.min(end, repetition + clip.bars);
    return from < to
      ? [{ clip: clip.id, start: from, offset: from - repetition, length: to - from }]
      : [];
  });

/** The better of two spellings: fewer overrides, then more base bars. */
const better = (a: Option<Solution>, b: Option<Solution>): Option<Solution> => {
  if (O.isNone(a)) {
    return b;
  }
  if (O.isNone(b)) {
    return a;
  }
  return b.value.overrides.length < a.value.overrides.length ||
    (b.value.overrides.length === a.value.overrides.length &&
      b.value.baseBars > a.value.baseBars)
    ? b
    : a;
};

/** The best of a list of spellings, the first stated winning a tie. */
const best = (solutions: readonly Option<Solution>[]): Option<Solution> =>
  solutions.reduce<Option<Solution>>(better, O.none);

/**
 * One track folded under one base clip, or none, by dynamic programming
 * over bars from the section end. At each bar a spelling states an
 * override (a full clip, or one silent bar under a base), leaves a gap
 * where there is no base, or lets the base sound to a later bar, after
 * which only an override or the section end may follow, because
 * expansion never splits a base run on its own. Fewest overrides wins,
 * which is also what the section override limit is judged against.
 */
const foldUnder = (
  clips: readonly Clip[],
  sectionBars: number,
  pieces: readonly BarPiece[],
  base: Option<Clip>,
): Option<Solution> => {
  /** The piece starting at a bar, where one does. */
  const pieceAt = (bar: number): Option<BarPiece> =>
    O.fromNullable(pieces.find((piece) => piece.start === bar));
  /** The piece sounding at a bar, where one does. */
  const covering = (bar: number): Option<BarPiece> =>
    O.fromNullable(pieces.find((piece) => piece.start <= bar && bar < piece.start + piece.length));
  /** A clip by name. */
  const clipNamed = (id: Identifier): Option<Clip> =>
    O.fromNullable(clips.find((clip) => clip.id === id));

  /** The tables at one bar: any spelling, and one that must override next. */
  type Tables = {
    readonly any: readonly Option<Solution>[];
    readonly afterBase: readonly Option<Solution>[];
  };

  /** One bar's spellings, from the tables of the bars after it. */
  const at = (tables: Tables, bar: number): Tables => {
    /** The spelling from a later bar. */
    const later = (index: number): Option<Solution> => tables.any[index] ?? O.none;
    /** A spelling with one override stated before it. */
    const withOverride = (override: FoldedOverride, rest: Option<Solution>): Option<Solution> =>
      O.map((solution: Solution) => ({
        overrides: [override, ...solution.overrides],
        baseBars: solution.baseBars,
      }))(rest);
    const piece = pieceAt(bar);
    const overrideClip: Option<Solution> = (() => {
      if (O.isNone(piece) || piece.value.offset !== 0) {
        return O.none;
      }
      const clip = clipNamed(piece.value.clip);
      return O.isSome(clip) && piece.value.length === clip.value.bars
        ? withOverride(
            { bar: bar + 1, clip: O.some(piece.value.clip) },
            later(bar + piece.value.length),
          )
        : O.none;
    })();
    const silent: Option<Solution> = O.isNone(covering(bar))
      ? O.isSome(base)
        ? withOverride({ bar: bar + 1, clip: O.none }, later(bar + 1))
        : later(bar + 1)
      : O.none;
    const overrides = [overrideClip, silent];
    const baseRuns: readonly Option<Solution>[] = O.isNone(base)
      ? []
      : Array.from({ length: sectionBars - bar }, (_, index) => bar + index + 1).flatMap((end) => {
          const expected = basePieces(base.value, bar, end);
          const stated = pieces.filter(
            (candidate) => candidate.start >= bar && candidate.start < end,
          );
          const exact =
            expected.length === stated.length &&
            expected.every((pieceOfBase, index) => {
              const found = stated[index];
              return found !== undefined && samePiece(pieceOfBase, found);
            });
          const rest = tables.afterBase[end] ?? O.none;
          return exact && O.isSome(rest)
            ? [
                O.some({
                  overrides: rest.value.overrides,
                  baseBars: rest.value.baseBars + (end - bar),
                }),
              ]
            : [];
        });
    /** A table with this bar stated. */
    const replace = (
      table: readonly Option<Solution>[],
      value: Option<Solution>,
    ): readonly Option<Solution>[] => table.map((entry, index) => (index === bar ? value : entry));
    return {
      any: replace(tables.any, best([...baseRuns, ...overrides])),
      afterBase: replace(tables.afterBase, O.isSome(base) ? best(overrides) : O.none),
    };
  };

  const empty: Solution = { overrides: [], baseBars: 0 };
  const initial: Tables = {
    any: Array.from({ length: sectionBars + 1 }, (_, index) =>
      index === sectionBars ? O.some(empty) : O.none,
    ),
    afterBase: Array.from({ length: sectionBars + 1 }, (_, index) =>
      index === sectionBars ? O.some(empty) : O.none,
    ),
  };
  const tables = Array.from({ length: sectionBars }, (_, index) => sectionBars - index - 1).reduce(
    at,
    initial,
  );
  return tables.any[0] ?? O.none;
};

/**
 * One track of one section folded, absent where no base clip and
 * overrides expand to exactly these pieces. Candidates are the clips
 * the pieces name, in name order, and no base; a base clip no piece
 * names could only be overridden everywhere, which no base states with
 * fewer overrides. Ties keep the earlier candidate, so the spelling is
 * deterministic.
 */
export const foldTrack = (
  clips: readonly Clip[],
  sectionBars: number,
  stated: readonly BarPiece[],
): Option<FoldedTrack> => {
  const pieces = [...stated].toSorted((a, b) => a.start - b.start);
  const named = pieces
    .map((piece) => piece.clip)
    .filter((id, index, all) => all.indexOf(id) === index)
    .toSorted()
    .flatMap((id) => {
      const clip = clips.find((candidate) => candidate.id === id);
      return clip === undefined ? [] : [O.some(clip)];
    });
  const candidates: readonly Option<Clip>[] = [...named, O.none];
  const solutions = candidates.flatMap((base) => {
    const solution = foldUnder(clips, sectionBars, pieces, base);
    return O.isSome(solution) ? [{ base, solution: solution.value }] : [];
  });
  const chosen = solutions.reduce<Option<(typeof solutions)[number]>>((kept, candidate) => {
    if (O.isNone(kept)) {
      return O.some(candidate);
    }
    const betterSolution = better(O.some(kept.value.solution), O.some(candidate.solution));
    return O.isSome(betterSolution) && betterSolution.value === candidate.solution
      ? O.some(candidate)
      : kept;
  }, O.none);
  return O.map((found: (typeof solutions)[number]) => ({
    base: O.map((clip: Clip) => clip.id)(found.base),
    overrides: found.solution.overrides,
  }))(chosen);
};
