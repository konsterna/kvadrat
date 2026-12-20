import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { applyCommand } from '../src/commands.ts';
import { parseBarNumber } from '../src/primitives.ts';
import type { Project, SectionInstance } from '../src/project.ts';
import { createProject, expandSequence } from '../src/project.ts';
import { resolveTimeline, songBars } from '../src/timeline.ts';
import {
  barCount,
  drumClip,
  emptyData,
  id,
  noteClip,
  noteOf,
  placementOf,
  projectOf,
  trackIndex,
  unwrap,
} from './project-fixtures.ts';

/** One 4/4 bar in ticks. */
const BAR = 1920;

/** An instance of the chorus, with stated exceptions. */
const instance = (
  name: string,
  extra: Partial<SectionInstance> = {},
): SectionInstance => ({
  id: id(name),
  section: id('chorus'),
  name: O.none,
  overrides: [],
  silencedTracks: [],
  ...extra,
});

/**
 * A chorus part sequenced three times: plain, with a fill and a silent
 * bar, and dropped (drums and lead silenced). The lead clip is two bars
 * placed twice; drums are one bar placed four times.
 */
const song = (): Project =>
  projectOf({
    ...emptyData(),
    clips: [
      noteClip('hook', 2, [noteOf(0, 480, 72), noteOf(BAR, 480, 76)]),
      noteClip('hook-b', 1, [noteOf(0, 480, 79)]),
      drumClip('beat', 1, [['kick', 0]]),
      drumClip('fill', 1, [['snare', 0]]),
    ],
    sectionDefinitions: [
      {
        id: id('chorus'),
        name: 'Chorus',
        bars: barCount(4),
        chords: O.none,
        placements: [
          placementOf('lead-1', 0, 'hook', 0, 2 * BAR),
          placementOf('lead-2', 0, 'hook', 2 * BAR, 2 * BAR),
          ...[0, 1, 2, 3].map((bar) =>
            placementOf(`drums-${String(bar)}`, 7, 'beat', bar * BAR, BAR),
          ),
        ],
      },
    ],
    sequence: [
      instance('i-1'),
      instance('i-2', {
        name: O.some('Chorus 2'),
        overrides: [
          { track: trackIndex(7), bar: unwrap(parseBarNumber(4)), clip: O.some(id('fill')) },
          { track: trackIndex(0), bar: unwrap(parseBarNumber(2)), clip: O.none },
        ],
      }),
      instance('i-3', { silencedTracks: [trackIndex(0), trackIndex(7)] }),
    ],
  });

describe('section parts and the sequence (ADR 0028)', () => {
  it('expands instances at absolute ticks, overrides cutting and filling, silences dropping', () => {
    const project = song();
    expect(songBars(project)).toBe(12);
    expect(project.sections.map((section) => section.name)).toEqual([
      'Chorus',
      'Chorus 2',
      'Chorus',
    ]);
    const events = resolveTimeline(project);
    const notes = events.flatMap((event) =>
      event.kind === 'note' ? [[event.note.start / BAR, event.note.pitch]] : [],
    );
    // Instance 1 whole; instance 2 loses bar 2's lead (the 76 at bar 5)
    // and resumes at the offset it would have reached; instance 3 is the
    // dropped chorus, silent whole.
    expect(notes).toEqual([
      [0, 72],
      [1, 76],
      [2, 72],
      [3, 76],
      [4, 72],
      [6, 72],
      [7, 76],
    ]);
    const hits = events.flatMap((event) =>
      event.kind === 'drum-hit' ? [[event.hit.start / BAR, event.hit.sound]] : [],
    );
    expect(hits).toEqual([
      [0, 'kick'],
      [1, 'kick'],
      [2, 'kick'],
      [3, 'kick'],
      [4, 'kick'],
      [5, 'kick'],
      [6, 'kick'],
      [7, 'snare'],
    ]);
    expect(expandSequence(project)).toEqual(project.placements);
    expect(new Set(project.placements.map((placement) => placement.id)).size).toBe(
      project.placements.length,
    );
  });

  it('editing a definition changes every instance; there are no copies', () => {
    const edited = unwrap(
      applyCommand(song(), {
        kind: 'place-in-section',
        section: id('chorus'),
        placement: placementOf('extra', 1, 'hook-b', 0, BAR),
      }),
    );
    expect(edited.sectionDefinitions).toHaveLength(1);
    expect(
      edited.placements
        .filter((placement) => placement.clip === 'hook-b')
        .map((placement) => placement.start / BAR),
    ).toEqual([0, 4, 8]);
  });

  it('instance commands insert, move, override, silence, and clear', () => {
    const inserted = unwrap(
      applyCommand(song(), {
        kind: 'insert-instance',
        instance: instance('i-0'),
        at: O.some(0),
      }),
    );
    expect(inserted.sequence.map((candidate) => candidate.id)).toEqual([
      'i-0',
      'i-1',
      'i-2',
      'i-3',
    ]);
    const moved = unwrap(
      applyCommand(inserted, { kind: 'move-instance', instance: id('i-0'), to: 3 }),
    );
    expect(moved.sequence.map((candidate) => candidate.id)).toEqual(['i-1', 'i-2', 'i-3', 'i-0']);
    const overridden = unwrap(
      applyCommand(moved, {
        kind: 'set-instance-override',
        instance: id('i-1'),
        override: { track: trackIndex(0), bar: unwrap(parseBarNumber(1)), clip: O.some(id('hook-b')) },
      }),
    );
    expect(overridden.placements[0]).toMatchObject({ clip: 'hook-b', origin: 'instance-override' });
    const cleared = unwrap(
      applyCommand(overridden, {
        kind: 'clear-instance-override',
        instance: id('i-1'),
        track: trackIndex(0),
        bar: unwrap(parseBarNumber(1)),
      }),
    );
    expect(cleared.placements).toEqual(moved.placements);
    const dropped = unwrap(
      applyCommand(cleared, {
        kind: 'set-instance-silence',
        instance: id('i-1'),
        track: trackIndex(7),
        state: 'silenced',
      }),
    );
    expect(
      dropped.placements.filter((placement) => placement.instance === 'i-1' && placement.track === 7),
    ).toEqual([]);
    expect(
      E.isRight(
        applyCommand(dropped, { kind: 'remove-instance', instance: id('i-1') }),
      ),
    ).toBe(true);
  });

  it('refuses overrides past the section, overlapping, on silenced tracks, and unknown parts', () => {
    const project = song();
    /** The project with one stated bad instance. */
    const bad = (extra: Partial<SectionInstance>) =>
      createProject({ ...project, sequence: [instance('i-x', extra)] });
    expect(
      E.isLeft(
        bad({
          overrides: [
            { track: trackIndex(0), bar: unwrap(parseBarNumber(4)), clip: O.some(id('hook')) },
          ],
        }),
      ),
    ).toBe(true);
    expect(
      E.isLeft(
        bad({
          overrides: [
            { track: trackIndex(0), bar: unwrap(parseBarNumber(1)), clip: O.some(id('hook')) },
            { track: trackIndex(0), bar: unwrap(parseBarNumber(2)), clip: O.none },
          ],
        }),
      ),
    ).toBe(true);
    expect(
      E.isLeft(
        bad({
          silencedTracks: [trackIndex(0)],
          overrides: [{ track: trackIndex(0), bar: unwrap(parseBarNumber(1)), clip: O.none }],
        }),
      ),
    ).toBe(true);
    expect(createProject({ ...project, sequence: [{ ...instance('i-x'), section: id('ghost') }] })).toEqual(
      E.left({ kind: 'not-found', field: 'section', value: 'ghost' }),
    );
    // A part still sequenced cannot be removed.
    expect(
      E.isLeft(applyCommand(project, { kind: 'remove-section-definition', section: id('chorus') })),
    ).toBe(true);
  });

  it('a timeline edit of a repeated block edits the part, and an override block is refused', () => {
    const project = song();
    const second = project.placements.find(
      (placement) => placement.instance === 'i-2' && placement.track === 7 && placement.start === 4 * BAR,
    );
    if (second === undefined) {
      throw new Error('the second chorus has drums');
    }
    const removed = unwrap(
      applyCommand(project, { kind: 'remove-placement', placement: second.id }),
    );
    expect(
      removed.placements.filter((placement) => placement.clip === 'beat').map((p) => p.start / BAR),
    ).toEqual([1, 2, 3, 5, 6]);
    const fill = project.placements.find((placement) => placement.clip === 'fill');
    expect(
      fill === undefined
        ? 'missing'
        : applyCommand(project, { kind: 'remove-placement', placement: fill.id }),
    ).toMatchObject({ _tag: 'Left' });
  });

  it('property: expansion never overlaps a track, and instances tile the song', async () => {
    await fc.assert(
      fc.property(
        fc.array(
          fc.record({
            silence: fc.boolean(),
            overrideBar: fc.integer({ min: 1, max: 4 }),
            withClip: fc.boolean(),
          }),
          { minLength: 1, maxLength: 6 },
        ),
        (specs) => {
          const project = projectOf({
            ...song(),
            sequence: specs.map((spec, index) =>
              instance(`i-${String(index)}`, {
                silencedTracks: spec.silence ? [trackIndex(7)] : [],
                overrides: [
                  {
                    track: trackIndex(0),
                    bar: unwrap(parseBarNumber(spec.overrideBar)),
                    clip: spec.withClip ? O.some(id('hook-b')) : O.none,
                  },
                ],
              }),
            ),
          });
          expect(songBars(project)).toBe(4 * specs.length);
          project.placements.forEach((placement) => {
            expect(placement.start + placement.length).toBeLessThanOrEqual(
              songBars(project) * BAR,
            );
            expect(
              project.placements.filter(
                (other) =>
                  other !== placement &&
                  other.track === placement.track &&
                  other.start < placement.start + placement.length &&
                  placement.start < other.start + other.length,
              ),
            ).toEqual([]);
          });
        },
      ),
      { seed: 20261228, numRuns: 100 },
    );
  });
});

describe('instance label and clearing every exception', () => {
  it('sets and clears a label, refusing an instance that is not there', () => {
    const labeled = unwrap(
      applyCommand(song(), { kind: 'set-instance-label', instance: id('i-1'), name: O.some('Final chorus') }),
    );
    expect(labeled.sequence[0]?.name).toEqual(O.some('Final chorus'));
    expect(labeled.sections[0]?.name).toBe('Final chorus');
    expect(labeled.sectionDefinitions[0]?.name).toBe('Chorus');
    const cleared = unwrap(
      applyCommand(labeled, { kind: 'set-instance-label', instance: id('i-1'), name: O.none }),
    );
    expect(cleared.sequence[0]?.name).toEqual(O.none);
    expect(
      applyCommand(song(), { kind: 'set-instance-label', instance: id('missing'), name: O.none }),
    ).toEqual(E.left({ kind: 'not-found', field: 'instance', value: 'missing' }));
  });

  it('clears overrides and silences of one instance in one command, label standing', () => {
    const dropped = unwrap(
      applyCommand(song(), { kind: 'set-instance-silence', instance: id('i-2'), track: trackIndex(1), state: 'silenced' }),
    );
    const cleared = unwrap(
      applyCommand(dropped, { kind: 'clear-instance-exceptions', instance: id('i-2') }),
    );
    expect(cleared.sequence[1]).toMatchObject({ name: O.some('Chorus 2'), overrides: [], silencedTracks: [] });
    // The other instances keep their exceptions whole.
    expect(cleared.sequence[2]?.silencedTracks).toEqual([0, 7]);
    expect(applyCommand(song(), { kind: 'clear-instance-exceptions', instance: id('missing') })).toEqual(
      E.left({ kind: 'not-found', field: 'instance', value: 'missing' }),
    );
  });
});
