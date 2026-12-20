import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { ChordSlot, TimeSignature } from '../src/music.ts';
import {
  barTicks,
  barsToTicks,
  DRUM_SOUNDS,
  parsePitchClass,
  parseTimeSignature,
} from '../src/music.ts';
import { parseVolumeEnvelope } from '../src/preset.ts';
import {
  addDuration,
  parseIdentifier,
  parsePan,
  parsePitch,
  parseTempo,
  parseTick,
} from '../src/primitives.ts';
import type { Clip, Placement, Project, Section } from '../src/project.ts';
import { createProject } from '../src/project.ts';
import { resolveTimeline } from '../src/timeline.ts';
import {
  drumClip,
  durationOf,
  emptyData,
  id,
  noteClip,
  noteOf,
  placementOf,
  projectOf,
  sectionOf,
  tickOf,
  trackIndex,
  unwrap,
} from './project-fixtures.ts';
import {
  acceptedProjectViolations,
  LEGAL_METERS,
  placementViolations,
  propertyRuns,
  sectionViolations,
} from './verification-support.ts';

/**
 * Property verification, `docs/verification.md` propositions P1 to
 * P8. These extend the properties beside the code they specify, which
 * already cover two placements on one track, trimmed chip placements
 * in 4/4, bar formulas, and tick addition: here a whole generated
 * project in any meter, acceptance judged against an oracle written
 * from the specification, the chord chain, clip boundaries, scene
 * assignments, and parsers under arbitrary input.
 *
 * A property test searches for a counterexample. Passing one is
 * evidence over the generated space at the stated seed and run count,
 * never a proof, and the generator is part of the statement: each
 * one below says what it can and cannot produce.
 */

/** A generated fraction, 0 to 1000, mapped onto a bound by a builder. */
const permille = fc.integer({ min: 0, max: 1000 });

/** A permille of an inclusive bound, whole ticks throughout. */
const within = (value: number, bound: number): number =>
  bound <= 0 ? 0 : Math.floor((value / 1000) * bound);

/**
 * One generated note or hit, as fractions of its clip so the same
 * specification is inside a clip in any meter.
 */
type EventSpec = {
  readonly start: number;
  readonly length: number;
  readonly pitch: number;
  readonly sound: number;
};

/** Events as fractions of a clip, pitches and sounds in range. */
const eventSpecs = fc.array(
  fc.record({
    start: permille,
    length: permille,
    pitch: fc.integer({ min: 12, max: 119 }),
    sound: fc.integer({ min: 0, max: DRUM_SOUNDS.length - 1 }),
  }),
  { maxLength: 8 },
);

/** A note clip whose notes are inside it by construction. */
const builtNoteClip = (
  name: string,
  bars: number,
  bar: number,
  events: readonly EventSpec[],
): Clip =>
  noteClip(
    name,
    bars,
    events.map((event) => {
      const start = within(event.start, bars * bar - 1);
      return noteOf(start, 1 + within(event.length, bars * bar - start - 1), event.pitch);
    }),
  );

/** A drum clip whose hits start inside it by construction. */
const builtDrumClip = (bars: number, bar: number, events: readonly EventSpec[]): Clip =>
  drumClip(
    'drums-a',
    bars,
    events.map(
      (event) =>
        [DRUM_SOUNDS[event.sound] ?? 'kick', within(event.start, bars * bar - 1)] as const,
    ),
  );

/**
 * One generated section: its length, whether and how it states
 * chords, what it states first, and whether it tries to continue the
 * section before it.
 */
type SectionSpec = {
  readonly bars: number;
  readonly chords: 'none' | 'bar' | 'beats';
  readonly state: 'chord' | 'no-chord';
  readonly first: 'state' | 'continue';
  readonly root: number;
};

/**
 * Sections with a sound chord chain by construction: a section may
 * open with a continuation only when the section before it stated
 * chords, later bars and beats continue or restate, and an unstated
 * section breaks the chain for the next one.
 */
const builtSections = (
  signature: TimeSignature,
  specs: readonly SectionSpec[],
): readonly Section[] =>
  specs.reduce<{ readonly sections: readonly Section[]; readonly carrying: boolean }>(
    (fold, spec, index) => {
      const section = sectionOf(`Section ${String(index + 1)}`, spec.bars);
      if (spec.chords === 'none') {
        return { sections: [...fold.sections, section], carrying: false };
      }
      const stated: ChordSlot =
        spec.state === 'chord'
          ? {
              kind: 'chord',
              chord: { root: unwrap(parsePitchClass(spec.root)), quality: 'm7', bass: O.none },
            }
          : { kind: 'no-chord' };
      const opening: ChordSlot =
        spec.first === 'continue' && fold.carrying ? { kind: 'continuation' } : stated;
      const slotsPerBar = spec.chords === 'bar' ? 1 : signature.numerator;
      const bars = Array.from({ length: spec.bars }, (_, barIndex) =>
        Array.from({ length: slotsPerBar }, (_, slotIndex): ChordSlot =>
          barIndex === 0 && slotIndex === 0
            ? opening
            : slotIndex === 0 && barIndex % 2 === 1
              ? stated
              : { kind: 'continuation' },
        ),
      );
      return {
        sections: [...fold.sections, { ...section, chords: O.some(bars) }],
        carrying: true,
      };
    },
    { sections: [], carrying: false },
  ).sections;

/**
 * A whole valid project in any of the 96 meters: one to three
 * sections, three note clips and a drum clip with arbitrary content,
 * placements in distinct bar cells of distinct tracks (so no two can
 * overlap however they are trimmed, which is also the limit of this
 * generator: a placement never crosses a bar here, and the oracle
 * property below is the one that generates those), and sometimes a
 * scene. Building it through `createProject` means a generator bug
 * fails loudly instead of weakening the property.
 */
const validProject = fc
  .record({
    signature: fc.constantFrom(...LEGAL_METERS),
    sections: fc.array(
      fc.record({
        bars: fc.integer({ min: 2, max: 6 }),
        chords: fc.constantFrom('none' as const, 'bar' as const, 'beats' as const),
        state: fc.constantFrom('chord' as const, 'no-chord' as const),
        first: fc.constantFrom('state' as const, 'continue' as const),
        root: fc.integer({ min: 0, max: 11 }),
      }),
      { minLength: 1, maxLength: 3 },
    ),
    clips: fc.array(
      fc.record({ bars: fc.integer({ min: 1, max: 2 }), events: eventSpecs }),
      { minLength: 4, maxLength: 4 },
    ),
    cells: fc.uniqueArray(
      fc.record({
        cell: fc.integer({ min: 0, max: 8 * 18 - 1 }),
        jitter: permille,
        length: permille,
        offset: permille,
        clip: fc.integer({ min: 0, max: 2 }),
      }),
      { selector: (spec) => spec.cell, maxLength: 24 },
    ),
    scene: fc.constantFrom('scene' as const, 'no-scene' as const),
    tempo: fc.integer({ min: 40, max: 240 }),
    drumKit: fc.constantFrom('acoustic' as const, 'electronic' as const),
  })
  .map((spec): Project => {
    const bar = barTicks(spec.signature);
    const sections = builtSections(spec.signature, spec.sections);
    const songBarCount = sections.reduce((total, section) => total + section.bars, 0);
    const noteClips = spec.clips
      .slice(0, 3)
      .map((clip, index) => builtNoteClip(`note-${String(index)}`, clip.bars, bar, clip.events));
    const drums = builtDrumClip(spec.clips[3]?.bars ?? 1, bar, spec.clips[3]?.events ?? []);
    const clips = [...noteClips, drums];
    const placements = spec.cells.flatMap((cell, index): readonly Placement[] => {
      const track = Math.floor(cell.cell / 18);
      const barIndex = cell.cell % 18;
      if (barIndex >= songBarCount) {
        return [];
      }
      const clip = track === 7 ? drums : (noteClips[cell.clip] ?? drums);
      const start = barIndex * bar + within(cell.jitter, bar - 1);
      const length =
        1 + within(cell.length, Math.min(barIndex * bar + bar - start, clip.bars * bar) - 1);
      return [
        placementOf(
          `p-${String(index)}`,
          track,
          clip.id,
          start,
          length,
          within(cell.offset, clip.bars * bar - length),
        ),
      ];
    });
    return projectOf({
      ...emptyData(),
      tempo: unwrap(parseTempo(spec.tempo)),
      timeSignature: spec.signature,
      drumKit: spec.drumKit,
      clips,
      sections,
      placements,
      scenes:
        spec.scene === 'scene'
          ? [
              {
                name: 'Verse',
                clips: [
                  { track: trackIndex(0), clip: id('note-0') },
                  { track: trackIndex(7), clip: id('drums-a') },
                ],
              },
            ]
          : [],
    });
  });

describe('P1: a generated project in any meter satisfies every proposition', () => {
  it('is sorted, inside the song, non-overlapping, tiled, and revalidates', async () => {
    await fc.assert(
      fc.property(validProject, (project) => {
        expect(acceptedProjectViolations(project)).toEqual([]);
        expect(E.isRight(createProject(project))).toBe(true);
        // Resolution is a function: the same project, the same
        // timeline, every time, which a render and an export rely on.
        expect(resolveTimeline(project)).toEqual(resolveTimeline(project));
      }),
      propertyRuns(20261220, 150),
    );
  }, 30_000);
});

/** Meters whose bars are close enough that tick generators stay musical. */
const musicalMeter = fc.constantFrom(
  ...LEGAL_METERS.filter(
    (signature) => barTicks(signature) >= 1200 && barTicks(signature) <= 2880,
  ),
);

describe('P2: placements are accepted exactly when the specification allows them', () => {
  it('matches an oracle over duplicates, references, windows, and overlaps', async () => {
    const clipBars = new Map([
      ['note-a', 2],
      ['note-b', 1],
      ['drums-a', 2],
    ]);
    await fc.assert(
      fc.property(
        musicalMeter,
        fc.array(
          fc.record({
            name: fc.integer({ min: 0, max: 7 }),
            track: fc.integer({ min: 0, max: 7 }),
            clip: fc.oneof(
              { weight: 6, arbitrary: fc.constantFrom('matching-a' as const, 'matching-b' as const) },
              { weight: 1, arbitrary: fc.constant('wrong' as const) },
              { weight: 1, arbitrary: fc.constant('missing' as const) },
            ),
            bar: fc.integer({ min: 0, max: 8 }),
            jitter: fc.integer({ min: 0, max: 1100 }),
            length: permille,
            offset: permille,
          }),
          { maxLength: 6 },
        ),
        (signature, specs) => {
          const bar = barTicks(signature);
          const placements = specs.map((spec) => {
            const drums = spec.track === 7;
            const clip =
              spec.clip === 'missing'
                ? 'missing'
                : spec.clip === 'wrong'
                  ? drums
                    ? 'note-a'
                    : 'drums-a'
                  : drums
                    ? 'drums-a'
                    : spec.clip === 'matching-a'
                      ? 'note-a'
                      : 'note-b';
            return placementOf(
              `p-${String(spec.name)}`,
              spec.track,
              clip,
              spec.bar * bar + within(spec.jitter, bar),
              1 + within(spec.length, Math.floor(bar * 1.5)),
              within(spec.offset, 2 * bar),
            );
          });
          const data = {
            ...emptyData(),
            timeSignature: signature,
            clips: [noteClip('note-a', 2), noteClip('note-b', 1), drumClip('drums-a', 2)],
            sections: [sectionOf('Verse', 8)],
            placements,
          };
          const ids = placements.map((placement) => placement.id);
          const allowed =
            new Set(ids).size === ids.length &&
            placements.every((placement) => {
              const bars = clipBars.get(placement.clip);
              return (
                bars !== undefined &&
                (placement.track === 7) === (placement.clip === 'drums-a') &&
                placement.offset + placement.length <= bars * bar &&
                placement.start + placement.length <= 8 * bar
              );
            }) &&
            placements.every((placement, index) =>
              placements
                .slice(index + 1)
                .every(
                  (other) =>
                    other.track !== placement.track ||
                    placement.start + placement.length <= other.start ||
                    other.start + other.length <= placement.start,
                ),
            );
          const result = createProject(data);
          expect(E.isRight(result)).toBe(allowed);
          // The same data earns the same answer, error included.
          expect(createProject(data)).toEqual(result);
          if (E.isRight(result)) {
            expect(placementViolations(result.right)).toEqual([]);
          }
        },
      ),
      propertyRuns(20261221, 300),
    );
  }, 30_000);
});

describe('P3: the chord chain', () => {
  it('accepts a continuation exactly when a state is carried into it', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(...LEGAL_METERS),
        fc.array(
          fc.record({
            bars: fc.integer({ min: 1, max: 3 }),
            opening: fc.constantFrom(
              'none' as const,
              'chord' as const,
              'no-chord' as const,
              'continuation' as const,
            ),
          }),
          { minLength: 1, maxLength: 4 },
        ),
        (signature, specs) => {
          /** The opening slot a specification names. */
          const slotOf = (opening: string): ChordSlot =>
            opening === 'chord'
              ? { kind: 'chord', chord: { root: 9, quality: 'm', bass: O.none } }
              : opening === 'no-chord'
                ? { kind: 'no-chord' }
                : { kind: 'continuation' };
          const sections = specs.map((spec, index) => ({
            ...sectionOf(`Section ${String(index + 1)}`, spec.bars),
            chords:
              spec.opening === 'none'
                ? O.none
                : O.some(
                    Array.from({ length: spec.bars }, (_, barIndex): readonly ChordSlot[] => [
                      barIndex === 0 ? slotOf(spec.opening) : { kind: 'continuation' },
                    ]),
                  ),
          }));
          const sound = specs.reduce<{ readonly carrying: boolean; readonly sound: boolean }>(
            (fold, spec) => ({
              carrying: spec.opening !== 'none',
              sound: fold.sound && (spec.opening !== 'continuation' || fold.carrying),
            }),
            { carrying: false, sound: true },
          ).sound;
          const result = createProject({ ...emptyData(), timeSignature: signature, sections });
          expect(E.isRight(result)).toBe(sound);
          if (E.isLeft(result)) {
            expect(result.left).toEqual({ kind: 'chord-chain-broken' });
          }
          if (E.isRight(result)) {
            expect(sectionViolations(result.right)).toEqual([]);
          }
        },
      ),
      propertyRuns(20261222, 200),
    );
  }, 30_000);
});

describe('P4: clip boundaries', () => {
  it('accepts a note exactly when it ends by the clip end, a hit when it starts inside', async () => {
    await fc.assert(
      fc.property(
        musicalMeter,
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 0, max: 1300 }),
        permille,
        (signature, bars, startPermille, lengthPermille) => {
          const clipTicks = bars * barTicks(signature);
          const start = within(startPermille, clipTicks);
          const length = 1 + within(lengthPermille, clipTicks);
          const base = { ...emptyData(), timeSignature: signature };
          const note = createProject({
            ...base,
            clips: [noteClip('note-a', bars, [noteOf(start, length)])],
          });
          expect(E.isRight(note)).toBe(start + length <= clipTicks);
          if (E.isLeft(note)) {
            expect(note.left).toEqual({ kind: 'note-outside-clip', clip: 'note-a' });
          }
          const hit = createProject({
            ...base,
            clips: [drumClip('drums-a', bars, [['kick', start]])],
          });
          expect(E.isRight(hit)).toBe(start < clipTicks);
          if (E.isLeft(hit)) {
            expect(hit.left).toEqual({ kind: 'hit-outside-clip', clip: 'drums-a' });
          }
        },
      ),
      propertyRuns(20261223, 200),
    );
  }, 30_000);
});

describe('P5: scene assignments', () => {
  it('accepts at most one clip per track, of the right kind, that exists', async () => {
    await fc.assert(
      fc.property(
        fc.array(
          fc.record({
            track: fc.integer({ min: 0, max: 7 }),
            clip: fc.constantFrom('note-a', 'drums-a', 'missing'),
          }),
          { maxLength: 6 },
        ),
        (specs) => {
          const result = createProject({
            ...emptyData(),
            clips: [noteClip('note-a', 1), drumClip('drums-a', 1)],
            scenes: [
              {
                name: 'Verse',
                clips: specs.map((spec) => ({
                  track: trackIndex(spec.track),
                  clip: id(spec.clip),
                })),
              },
            ],
          });
          const allowed =
            new Set(specs.map((spec) => spec.track)).size === specs.length &&
            specs.every(
              (spec) =>
                spec.clip !== 'missing' && (spec.track === 7) === (spec.clip === 'drums-a'),
            );
          expect(E.isRight(result)).toBe(allowed);
        },
      ),
      propertyRuns(20261224, 200),
    );
  }, 30_000);
});

describe('P6: tick and duration arithmetic', () => {
  it('adds durations exactly, in any order, and monotonically', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.integer({ min: 1, max: 10_000_000 }),
        fc.integer({ min: 1, max: 10_000_000 }),
        (tick, first, second) => {
          const start = tickOf(tick);
          expect(addDuration(addDuration(start, durationOf(first)), durationOf(second))).toBe(
            tick + first + second,
          );
          expect(addDuration(addDuration(start, durationOf(second)), durationOf(first))).toBe(
            tick + first + second,
          );
          expect(addDuration(start, durationOf(first))).toBeGreaterThan(tick);
          if (first < second) {
            expect(addDuration(start, durationOf(first))).toBeLessThan(
              addDuration(start, durationOf(second)),
            );
          }
        },
      ),
      propertyRuns(20261225, 200),
    );
  }, 30_000);

  it('saturates at the last safe tick instead of losing whole ticks', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 1, max: 1_000_000 }),
        (below, duration) => {
          const tick = tickOf(Number.MAX_SAFE_INTEGER - below);
          const sum = addDuration(tick, durationOf(duration));
          expect(Number.isSafeInteger(sum)).toBe(true);
          expect(sum).toBe(
            duration <= below
              ? Number.MAX_SAFE_INTEGER - below + duration
              : Number.MAX_SAFE_INTEGER,
          );
          // Saturated stays saturated.
          expect(addDuration(tickOf(Number.MAX_SAFE_INTEGER), durationOf(duration))).toBe(
            Number.MAX_SAFE_INTEGER,
          );
        },
      ),
      propertyRuns(20261226, 100),
    );
  }, 30_000);

  it('adds bars additively and is total for any count a caller states', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(...LEGAL_METERS),
        fc.integer({ min: 0, max: 512 }),
        fc.integer({ min: 0, max: 512 }),
        fc.double(),
        (signature, first, second, stated) => {
          expect(barsToTicks(signature, first + second)).toBe(
            barsToTicks(signature, first) + barsToTicks(signature, second),
          );
          const total = barsToTicks(signature, stated);
          expect(Number.isSafeInteger(total)).toBe(true);
          expect(total).toBeGreaterThanOrEqual(0);
          expect(
            total === Number.MAX_SAFE_INTEGER || total % barTicks(signature) === 0,
          ).toBe(true);
        },
      ),
      propertyRuns(20261227, 200),
    );
  }, 30_000);
});

describe('P7: parsers under arbitrary input', () => {
  it('returns data for any number, and a value only inside the bound', async () => {
    await fc.assert(
      fc.property(
        fc.oneof(fc.double(), fc.integer(), fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY)),
        fc.oneof(fc.double(), fc.integer()),
        (value, other) => {
          const tempo = parseTempo(value);
          if (E.isRight(tempo)) {
            expect(Number.isSafeInteger(tempo.right)).toBe(true);
            expect(tempo.right).toBeGreaterThanOrEqual(40);
            expect(tempo.right).toBeLessThanOrEqual(240);
          }
          const tick = parseTick(value);
          if (E.isRight(tick)) {
            expect(tick.right).toBeGreaterThanOrEqual(0);
          }
          const pan = parsePan(value);
          if (E.isRight(pan)) {
            expect(Math.abs(pan.right)).toBeLessThanOrEqual(100);
          }
          const pitch = parsePitch(value);
          if (E.isRight(pitch)) {
            expect(pitch.right).toBeGreaterThanOrEqual(12);
            expect(pitch.right).toBeLessThanOrEqual(119);
          }
          const signature = parseTimeSignature(value, other);
          if (E.isRight(signature)) {
            expect(LEGAL_METERS).toContainEqual(signature.right);
          }
        },
      ),
      propertyRuns(20261228, 300),
    );
  }, 30_000);

  it('accepts an identifier exactly when it matches the stated pattern', async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (value) => {
        expect(E.isRight(parseIdentifier(value))).toBe(/^[a-z][a-z0-9-]{0,31}$/.test(value));
      }),
      propertyRuns(20261229, 300),
    );
  }, 30_000);
});

describe('P8: envelope parsing', () => {
  it('accepts in-range frames, copies them, and refuses one frame outside', async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 15 }), { minLength: 1, maxLength: 128 }),
        fc.integer({ min: 0, max: 1000 }),
        fc.constantFrom(-1, 16, 1.5),
        (values, atPermille, outside) => {
          const at = within(atPermille, values.length - 1);
          const parsed = unwrap(parseVolumeEnvelope(values, O.some(at)));
          expect(parsed.values).toEqual(values);
          // A copy: later caller mutation cannot reach into the domain.
          values[at] = (values[at] ?? 0) === 15 ? 0 : 15;
          expect(parsed.values[at]).not.toBe(values[at]);
          const broken = parsed.values.map((value, index) => (index === at ? outside : value));
          expect(E.isLeft(parseVolumeEnvelope(broken, O.none))).toBe(true);
        },
      ),
      propertyRuns(20261230, 100),
    );
  }, 30_000);
});
