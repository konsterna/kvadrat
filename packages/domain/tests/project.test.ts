import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { ProjectData, Section } from '../src/project.ts';
import { createEmptyProject, createProject, MAX_PLACEMENTS } from '../src/project.ts';
import {
  aMinor,
  drumClip,
  emptyData,
  fMajor,
  id,
  noteClip,
  noteOf,
  parts,
  placementOf,
  sectionOf,
  trackIndex,
  unwrap,
  withPlacements as replaced,
} from './project-fixtures.ts';

/** The empty project with one section replaced, plus optional clips. */
const withSection = (section: Section, clips: ProjectData['clips'] = []): ProjectData => ({
  ...emptyData(),
  clips,
  ...parts([section]),
});

/** One 4/4 bar in ticks, the meter every fixture here uses. */
const BAR = 1920;

/** A lead clip placed whole at the start of a four-bar song. */
const placed = (): ProjectData =>
  replaced(withSection(sectionOf('Verse', 4), [noteClip('lead-a', 2, [noteOf(0, 480)])]), [
    placementOf('lead-1', 0, 'lead-a', 0, 2 * BAR),
  ]);

describe('createEmptyProject', () => {
  it('is eight tracks, drums last, one section, no clips or placements, 256 empty preset slots', () => {
    const project = unwrap(createEmptyProject('New Song'));
    expect(project.tracks).toHaveLength(8);
    expect(project.tracks.map((track) => track.kind)).toEqual([
      'chip',
      'chip',
      'chip',
      'chip',
      'chip',
      'chip',
      'chip',
      'drums',
    ]);
    expect(project.tracks.map((track) => track.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(project.clips).toEqual([]);
    expect(project.scenes).toEqual([]);
    expect(project.placements).toEqual([]);
    expect(project.sections).toHaveLength(1);
    expect(project.presets).toHaveLength(256);
    expect(project.presets.every((slot) => slot.kind === 'empty')).toBe(true);
    expect(project.timeSignature).toEqual({ numerator: 4, denominator: 4 });
    expect(project.tempo).toBe(120);
    expect(project.swing).toBe(0);
    expect(project.drumKit).toBe('acoustic');
    expect(project.key).toEqual(O.none);
  });

  it('still rejects an unusable title', () => {
    expect(createEmptyProject('')).toEqual(E.left({ kind: 'empty', field: 'title' }));
  });
});

describe('createProject counts and metadata', () => {
  it('accepts a song with clips, chords, placements, and a scene', () => {
    const data: ProjectData = {
      ...placed(),
      clips: [noteClip('lead-a', 2, [noteOf(0, 480)]), drumClip('drums-a', 1, [['kick', 0]])],
      ...parts(
        [
          {
            ...sectionOf('Verse', 4),
          chords: O.some([[aMinor], [{ kind: 'continuation' }], [aMinor, { kind: 'continuation' }, fMajor, { kind: 'continuation' }], [{ kind: 'no-chord' }]]),
          },
        ],
        // Repetition is more placements, touching end to start; the lead
        // is silent for the last bar because nothing is placed there.
        [
        placementOf('lead-1', 0, 'lead-a', 0, 2 * BAR),
        placementOf('lead-2', 0, 'lead-a', 2 * BAR, BAR),
        placementOf('drums-1', 7, 'drums-a', 0, BAR),
          placementOf('drums-2', 7, 'drums-a', BAR, BAR),
        ],
      ),
      scenes: [{ name: 'Chorus', clips: [{ track: trackIndex(0), clip: id('lead-a') }] }],
    };
    expect(E.isRight(createProject(data))).toBe(true);
  });

  it('allows zero clips, which JSON does not: a fresh project is empty', () => {
    expect(E.isRight(createProject(emptyData()))).toBe(true);
  });

  it('rejects title, author, and comment outside their lengths exactly', () => {
    expect(createProject({ ...emptyData(), title: '' })).toEqual(
      E.left({ kind: 'empty', field: 'title' }),
    );
    expect(createProject({ ...emptyData(), title: 'x'.repeat(121) })).toEqual(
      E.left({ kind: 'too-long', field: 'title', length: 121, max: 120 }),
    );
    expect(createProject({ ...emptyData(), author: O.some('x'.repeat(121)) })).toEqual(
      E.left({ kind: 'too-long', field: 'author', length: 121, max: 120 }),
    );
    expect(createProject({ ...emptyData(), comment: O.some('x'.repeat(2001)) })).toEqual(
      E.left({ kind: 'too-long', field: 'comment', length: 2001, max: 2000 }),
    );
  });

  it('rejects every count over its limit exactly', () => {
    const base = emptyData();
    expect(createProject({ ...base, tracks: base.tracks.slice(0, 7) })).toEqual(
      E.left({ kind: 'track-count', count: 7 }),
    );
    expect(createProject({ ...base, presets: base.presets.slice(0, 255) })).toEqual(
      E.left({ kind: 'preset-slot-count', count: 255 }),
    );
    expect(
      createProject({
        ...base,
        clips: Array.from({ length: 257 }, (_, index) => noteClip(`clip-${String(index)}`, 1)),
      }),
    ).toEqual(E.left({ kind: 'clip-count', count: 257 }));
    expect(createProject({ ...base, ...parts([]) })).toEqual(
      E.left({ kind: 'section-count', count: 0 }),
    );
    expect(
      createProject({
        ...base,
        ...parts(Array.from({ length: 65 }, (_, index) => sectionOf(`S${String(index)}`, 1))),
      }),
    ).toEqual(E.left({ kind: 'section-count', count: 65 }));
    expect(
      createProject({
        ...base,
        ...parts(Array.from({ length: 9 }, (_, index) => sectionOf(`S${String(index)}`, 64))),
      }),
    ).toEqual(E.left({ kind: 'song-too-long', bars: 576 }));
    expect(
      createProject({
        ...base,
        scenes: Array.from({ length: 33 }, (_, index) => ({
          name: `Scene ${String(index)}`,
          clips: [],
        })),
      }),
    ).toEqual(E.left({ kind: 'scene-count', count: 33 }));
    expect(MAX_PLACEMENTS).toBe(4096);
    expect(
      createProject({
        ...base,
        clips: [noteClip('lead-a', 1)],
        ...parts(
          [sectionOf('Verse', 4)],
          Array.from({ length: 4097 }, (_, index) =>
            placementOf(`p-${String(index)}`, 0, 'lead-a', 0, BAR),
          ),
        ),
      }),
    ).toEqual(E.left({ kind: 'placement-count', count: 4097 }));
  });

  it('accepts exactly 512 bars and 256 clips', () => {
    expect(
      E.isRight(
        createProject({
          ...emptyData(),
          clips: Array.from({ length: 256 }, (_, index) => noteClip(`clip-${String(index)}`, 1)),
          ...parts(Array.from({ length: 8 }, (_, index) => sectionOf(`S${String(index)}`, 64))),
        }),
      ),
    ).toBe(true);
  });
});

describe('createProject tracks and clips', () => {
  it('rejects duplicate track indexes, duplicate track ids, and two drum tracks', () => {
    const base = emptyData();
    const first = base.tracks[0];
    const drums = base.tracks[7];
    if (first === undefined || drums === undefined) {
      throw new Error('the empty project has eight tracks');
    }
    expect(
      createProject({
        ...base,
        tracks: base.tracks.map((track, index) =>
          index === 1 ? { ...track, index: first.index } : track,
        ),
      }),
    ).toEqual(E.left({ kind: 'duplicate', field: 'track.index', value: '0' }));
    expect(
      createProject({
        ...base,
        tracks: base.tracks.map((track, index) =>
          index === 1 ? { ...track, id: first.id } : track,
        ),
      }),
    ).toEqual(E.left({ kind: 'duplicate', field: 'track.id', value: first.id }));
    expect(
      createProject({
        ...base,
        tracks: base.tracks.map((track, index) =>
          index === 6 ? { ...drums, index: track.index, id: id('drums-2') } : track,
        ),
      }),
    ).toEqual(E.left({ kind: 'multiple-drum-tracks' }));
  });

  it('allows a project with no drum track at all', () => {
    const base = emptyData();
    const first = base.tracks[0];
    if (first?.kind !== 'chip') {
      throw new Error('the first track is a chip track');
    }
    expect(
      E.isRight(
        createProject({
          ...base,
          tracks: base.tracks.map((track, index) =>
            index === 7 ? { ...first, index: track.index, id: id('extra') } : track,
          ),
        }),
      ),
    ).toBe(true);
  });

  it('rejects duplicate clip ids and clips over 32 bars', () => {
    expect(
      createProject({ ...emptyData(), clips: [noteClip('lead-a', 1), noteClip('lead-a', 2)] }),
    ).toEqual(E.left({ kind: 'duplicate', field: 'clip.id', value: 'lead-a' }));
    expect(createProject({ ...emptyData(), clips: [noteClip('lead-a', 33)] })).toEqual(
      E.left({ kind: 'out-of-range', field: 'clip.bars', value: 33, min: 1, max: 32 }),
    );
  });

  it('rejects notes and hits outside their clip, by the time signature', () => {
    // One 4/4 bar is 1920 ticks: a note ending at 1920 fits, 1921 does not.
    expect(
      E.isRight(createProject({ ...emptyData(), clips: [noteClip('a', 1, [noteOf(1440, 480)])] })),
    ).toBe(true);
    expect(
      createProject({ ...emptyData(), clips: [noteClip('a', 1, [noteOf(1440, 481)])] }),
    ).toEqual(E.left({ kind: 'note-outside-clip', clip: 'a' }));
    expect(
      createProject({ ...emptyData(), clips: [noteClip('a', 1, [noteOf(1920, 1)])] }),
    ).toEqual(E.left({ kind: 'note-outside-clip', clip: 'a' }));
    expect(createProject({ ...emptyData(), clips: [drumClip('d', 1, [['kick', 1920]])] })).toEqual(
      E.left({ kind: 'hit-outside-clip', clip: 'd' }),
    );
    expect(
      E.isRight(createProject({ ...emptyData(), clips: [drumClip('d', 1, [['kick', 1919]])] })),
    ).toBe(true);
  });

  it('rejects duplicate occupied preset names', () => {
    const preset = {
      kind: 'occupied',
      preset: {
        name: id('square-lead'),
        voice: { kind: 'triangle' },
        volumeEnvelope: O.none,
        pitchEnvelope: O.none,
        arpeggio: O.none,
        vibrato: O.none,
      },
    } as const;
    expect(
      createProject({
        ...emptyData(),
        presets: emptyData().presets.map((slot, index) => (index < 2 ? preset : slot)),
      }),
    ).toEqual(E.left({ kind: 'duplicate', field: 'preset.name', value: 'square-lead' }));
  });
});

describe('createProject references', () => {
  it('rejects a placement naming an unknown clip or the wrong kind', () => {
    expect(
      createProject(replaced(placed(), [placementOf('lead-1', 0, 'missing', 0, BAR)])),
    ).toEqual(E.left({ kind: 'not-found', field: 'clip', value: 'missing' }));
    expect(
      createProject(replaced(placed(), [placementOf('lead-1', 7, 'lead-a', 0, BAR)])),
    ).toEqual(E.left({ kind: 'wrong-clip-kind', track: 7, clip: 'lead-a' }));
    expect(
      createProject({
        ...replaced(emptyData(), [placementOf('drums-1', 0, 'drums-a', 0, BAR)]),
        clips: [drumClip('drums-a', 1)],
      }),
    ).toEqual(E.left({ kind: 'wrong-clip-kind', track: 0, clip: 'drums-a' }));
  });

  it('checks scene assignments: references, one clip per track, names', () => {
    expect(
      createProject({
        ...emptyData(),
        scenes: [{ name: 'Chorus', clips: [{ track: trackIndex(0), clip: id('missing') }] }],
      }),
    ).toEqual(E.left({ kind: 'not-found', field: 'clip', value: 'missing' }));
    expect(
      createProject({
        ...emptyData(),
        clips: [noteClip('lead-a', 1), noteClip('lead-b', 1)],
        scenes: [
          {
            name: 'Chorus',
            clips: [
              { track: trackIndex(0), clip: id('lead-a') },
              { track: trackIndex(0), clip: id('lead-b') },
            ],
          },
        ],
      }),
    ).toEqual(E.left({ kind: 'duplicate', field: 'scene.clips.track', value: '0' }));
    expect(
      createProject({ ...emptyData(), scenes: [{ name: '', clips: [] }] }),
    ).toEqual(E.left({ kind: 'empty', field: 'scene.name' }));
    expect(createProject(withSection(sectionOf('x'.repeat(61), 4)))).toEqual(
      E.left({ kind: 'too-long', field: 'section.name', length: 61, max: 60 }),
    );
  });
});

describe('createProject chords', () => {
  it('rejects a chords array that is not one bar per section bar', () => {
    expect(
      createProject(withSection({ ...sectionOf('Verse', 4), chords: O.some([[aMinor]]) })),
    ).toEqual(
      E.left({
        kind: 'invalid-project',
        reason: 'section chords must have exactly one bar per section bar',
      }),
    );
  });

  it('rejects a slot count that is neither 1 nor the numerator', () => {
    expect(
      createProject(
        withSection({
          ...sectionOf('Verse', 2),
          chords: O.some([[aMinor], [aMinor, fMajor]]),
        }),
      ),
    ).toEqual(E.left({ kind: 'chord-slot-count', slots: 2 }));
    expect(
      createProject(withSection({ ...sectionOf('Verse', 1), chords: O.some([[]]) })),
    ).toEqual(E.left({ kind: 'chord-slot-count', slots: 0 }));
  });

  it('the first chord of the song cannot be a continuation', () => {
    expect(
      createProject(
        withSection({ ...sectionOf('Intro', 1), chords: O.some([[{ kind: 'continuation' }]]) }),
      ),
    ).toEqual(E.left({ kind: 'chord-chain-broken' }));
    expect(
      E.isRight(
        createProject(
          withSection({
            ...sectionOf('Intro', 2),
            chords: O.some([[{ kind: 'no-chord' }], [{ kind: 'continuation' }]]),
          }),
        ),
      ),
    ).toBe(true);
  });

  it('a part is self-contained: continuation never crosses into a definition', () => {
    const stated = { ...sectionOf('Verse', 1), chords: O.some([[aMinor]]) };
    const continuing = {
      ...sectionOf('Chorus', 1),
      chords: O.some([[{ kind: 'continuation' } as const]]),
    };
    // ADR 0028: a chorus means the same music wherever it is sequenced,
    // so its first slot cannot reach into the previous instance.
    expect(createProject({ ...emptyData(), ...parts([stated, continuing]) })).toEqual(
      E.left({ kind: 'chord-chain-broken' }),
    );
    expect(
      createProject({
        ...emptyData(),
        ...parts([stated, sectionOf('Break', 1), continuing]),
      }),
    ).toEqual(E.left({ kind: 'chord-chain-broken' }));
  });
});

describe('createProject placements', () => {
  /** A four-bar song, a two-bar lead clip and a fill, with the given placements. */
  const withPlacements = (placements: Parameters<typeof parts>[1]): ProjectData => ({
    ...emptyData(),
    clips: [noteClip('lead-a', 2), noteClip('lead-fill', 1), drumClip('drums-a', 1)],
    ...parts([sectionOf('Verse', 4)], placements),
  });

  it('a placement starts at any tick but is closed inside its section', () => {
    // ADR 0028: placements live in a part, so one crossing its end is
    // refused; the domain still does not snap inside the part.
    const data: ProjectData = {
      ...withPlacements([]),
      ...parts(
        [sectionOf('Intro', 2), sectionOf('Verse', 2)],
        [placementOf('lead-1', 0, 'lead-a', BAR + 123, 2 * BAR)],
      ),
    };
    expect(createProject(data)).toEqual(
      E.left({ kind: 'placement-outside-song', placement: 'lead-1' }),
    );
    expect(
      E.isRight(
        createProject(withPlacements([placementOf('lead-1', 0, 'lead-a', 480, 480)])),
      ),
    ).toBe(true);
  });

  it('placement ids are unique across the whole song', () => {
    expect(
      createProject(
        withPlacements([
          placementOf('lead-1', 0, 'lead-a', 0, BAR),
          placementOf('lead-1', 1, 'lead-a', 2 * BAR, BAR),
        ]),
      ),
    ).toEqual(E.left({ kind: 'duplicate', field: 'placement.id', value: 'lead-1' }));
  });

  it('a placement must fit inside the song the sections add up to', () => {
    // Ending exactly at the song end fits; one tick more does not, and
    // neither does starting at or past the end.
    expect(
      E.isRight(
        createProject(withPlacements([placementOf('lead-1', 0, 'lead-a', 2 * BAR, 2 * BAR)])),
      ),
    ).toBe(true);
    expect(
      createProject(withPlacements([placementOf('lead-1', 0, 'lead-a', 2 * BAR + 1, 2 * BAR)])),
    ).toEqual(E.left({ kind: 'placement-outside-song', placement: 'lead-1' }));
    expect(
      createProject(withPlacements([placementOf('lead-1', 0, 'lead-a', 4 * BAR, 1)])),
    ).toEqual(E.left({ kind: 'placement-outside-song', placement: 'lead-1' }));
    // The song length is the sum of the section bars, not any one section.
    expect(
      E.isRight(
        createProject({
          ...withPlacements([]),
          ...parts(
            [sectionOf('Intro', 2), sectionOf('Verse', 4)],
            [placementOf('lead-1', 0, 'lead-a', 4 * BAR, 2 * BAR)],
          ),
        }),
      ),
    ).toBe(true);
  });

  it('offset plus length must stay inside the clip: no looping in a placement', () => {
    // Trimmed at both ends, ending exactly at the clip end.
    expect(
      E.isRight(
        createProject(withPlacements([placementOf('lead-1', 0, 'lead-a', 0, BAR, BAR)])),
      ),
    ).toBe(true);
    expect(
      createProject(withPlacements([placementOf('lead-1', 0, 'lead-a', 0, BAR + 1, BAR)])),
    ).toEqual(
      E.left({ kind: 'placement-outside-clip', placement: 'lead-1', clip: 'lead-a' }),
    );
    expect(
      createProject(withPlacements([placementOf('lead-1', 0, 'lead-a', 0, 1, 2 * BAR)])),
    ).toEqual(
      E.left({ kind: 'placement-outside-clip', placement: 'lead-1', clip: 'lead-a' }),
    );
    // A placement longer than its clip is the same error, not a repeat:
    // repetition is written as more placements.
    expect(
      createProject(withPlacements([placementOf('drums-1', 7, 'drums-a', 0, 2 * BAR)])),
    ).toEqual(
      E.left({ kind: 'placement-outside-clip', placement: 'drums-1', clip: 'drums-a' }),
    );
  });

  it('the clip bound follows the time signature', () => {
    // One bar is 1440 ticks in 3/4, so a whole 4/4 bar no longer fits.
    const data: ProjectData = {
      ...withPlacements([placementOf('lead-1', 0, 'lead-fill', 0, BAR)]),
      timeSignature: { numerator: 3, denominator: 4 },
    };
    expect(createProject(data)).toEqual(
      E.left({ kind: 'placement-outside-clip', placement: 'lead-1', clip: 'lead-fill' }),
    );
  });

  it('placements on one track must not overlap; touching and other tracks may', () => {
    expect(
      createProject(
        withPlacements([
          placementOf('lead-1', 0, 'lead-a', 0, 2 * BAR),
          placementOf('fill-1', 0, 'lead-fill', 2 * BAR - 1, BAR),
        ]),
      ),
    ).toEqual(
      E.left({ kind: 'placements-overlap', track: 0, first: 'lead-1', second: 'fill-1' }),
    );
    // One inside another, stated in the other list order: the error
    // names them in song order either way.
    expect(
      createProject(
        withPlacements([
          placementOf('fill-1', 0, 'lead-fill', 480, 480),
          placementOf('lead-1', 0, 'lead-a', 0, 2 * BAR),
        ]),
      ),
    ).toEqual(
      E.left({ kind: 'placements-overlap', track: 0, first: 'lead-1', second: 'fill-1' }),
    );
    expect(
      createProject(
        withPlacements([
          placementOf('lead-1', 0, 'lead-a', 0, BAR),
          placementOf('lead-2', 0, 'lead-a', 0, BAR),
        ]),
      ),
    ).toEqual(
      E.left({ kind: 'placements-overlap', track: 0, first: 'lead-1', second: 'lead-2' }),
    );
    expect(
      E.isRight(
        createProject(
          withPlacements([
            placementOf('lead-1', 0, 'lead-a', 0, 2 * BAR),
            placementOf('fill-1', 0, 'lead-fill', 2 * BAR, BAR),
            placementOf('lead-2', 1, 'lead-a', 0, 2 * BAR),
            placementOf('drums-1', 7, 'drums-a', BAR, BAR),
          ]),
        ),
      ),
    ).toBe(true);
  });

  it('accepts exactly 4096 placements: every bar of 512, on every track', () => {
    const data: ProjectData = {
      ...emptyData(),
      clips: [noteClip('lead-a', 1), drumClip('drums-a', 1)],
      ...parts(
        Array.from({ length: 8 }, (_, index) => sectionOf(`S${String(index)}`, 64)),
        Array.from({ length: 8 }, (_, track) => track).flatMap((track) =>
        Array.from({ length: 512 }, (_, bar) =>
          placementOf(
            `p-${String(track)}-${String(bar)}`,
            track,
            track === 7 ? 'drums-a' : 'lead-a',
            bar * BAR,
            BAR,
          ),
        ),
        ),
      ),
    };
    expect(data.sectionDefinitions.flatMap((section) => section.placements)).toHaveLength(
      MAX_PLACEMENTS,
    );
    expect(E.isRight(createProject(data))).toBe(true);
  });

  it('two placements on one track are accepted exactly when they do not overlap', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 6000 }),
        fc.integer({ min: 1, max: 1920 }),
        fc.integer({ min: 0, max: 6000 }),
        fc.integer({ min: 1, max: 1920 }),
        (firstStart, firstLength, secondStart, secondLength) => {
          const result = createProject({
            ...withPlacements([]),
            ...parts(
              [sectionOf('Verse', 8)],
              [
                placementOf('lead-1', 0, 'lead-a', firstStart, firstLength),
                placementOf('lead-2', 0, 'lead-a', secondStart, secondLength),
              ],
            ),
          });
          const overlaps =
            firstStart < secondStart + secondLength && secondStart < firstStart + firstLength;
          if (overlaps) {
            expect(E.isLeft(result) && result.left.kind).toBe('placements-overlap');
          } else {
            expect(E.isRight(result)).toBe(true);
          }
        },
      ),
    );
  }, 30_000);
});
