import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { DomainError } from './errors.ts';
import type { ChordQuality, ChordSlot, Key } from './music.ts';
import { isPitchClass } from './music.ts';
import type { Identifier } from './primitives.ts';
import { parseBarCount, parseIdentifier } from './primitives.ts';
import type { Project, ProjectData, SectionDefinition, SectionInstance } from './project.ts';
import type { TrackIndex } from './track-index.ts';

/**
 * A structure template (ADR 0044): the second slice of
 * `docs/future.md` section 2. One named song shape - parts with
 * names and bar counts, and a sequence that reuses them the way the
 * model already expresses reuse (ADR 0028) - applied as one command,
 * `apply-structure-template`, through the same pure reading in the
 * web dialog and `kvadrat template` in the CLI.
 *
 * The rules it keeps:
 *
 * - Structure only, or structure plus a suggested chord lane. A
 *   template writes section definitions and sequence instances -
 *   no clips, no placements, no notes. The one exception it states
 *   is the model's own: a dropped chorus is the chorus instance
 *   with the rhythm tracks silenced (the drum track and the bass
 *   and arpeggio roles, by role, never by position), which is an
 *   instance exception, not a part and not a copy.
 * - Suggested chords are stated as scale degrees, read against the
 *   project's key - C major where the song states none - one
 *   whole-bar slot per bar. Degrees are the template's whole
 *   harmony: a progression a person replaces, in a lane that is
 *   ordinary data like any other. `empty` states no lane at all.
 * - Nothing a person wrote is discarded quietly. Where any part
 *   already holds a placement, the whole template is refused by
 *   name (`template-would-discard`, naming the first such part):
 *   replacing the arrangement would orphan that music's home.
 *   Unplaced clips are not the arrangement and stay, untouched,
 *   as do tracks, presets, scenes, and the song's stated key.
 * - Deterministic, like the draft: the same project and request
 *   always build the same skeleton, identifiers derived as the
 *   first free names of each part's own shape in the project as it
 *   stands, so applying a template twice to two copies of one
 *   project cannot drift.
 */

/** A named song shape a template can state. */
export type StructureTemplate = 'pop-form' | 'aaba' | 'technopop-form';

/** Every structure template, in the order screens and the CLI state them. */
export const STRUCTURE_TEMPLATES: readonly StructureTemplate[] = [
  'pop-form',
  'aaba',
  'technopop-form',
];

/**
 * What a template states about harmony: no chord lane, or the
 * template's suggested progression in the song's key.
 */
export type TemplateHarmony = 'empty' | 'suggested';

/** One template asked for whole: the shape, and its harmony rule. */
export type StructureTemplateRequest = {
  readonly template: StructureTemplate;
  readonly harmony: TemplateHarmony;
};

/** One part of a shape: its slug, its shown name, its bars, its degrees. */
type PartShape = {
  readonly slug: string;
  readonly name: string;
  readonly bars: number;
  readonly degrees: readonly number[];
};

/** One appearance of a part in a shape's sequence. */
type InstanceShape = {
  readonly part: string;
  readonly label: Option<string>;
  readonly dropped: 'sounding' | 'dropped-chorus';
};

/** One whole shape: its parts, and the sequence over them. */
type Shape = {
  readonly parts: readonly PartShape[];
  readonly sequence: readonly InstanceShape[];
};

/** An appearance that sounds whole. */
const sounds = (part: string): InstanceShape => ({
  part,
  label: O.none,
  dropped: 'sounding',
});

/** An appearance under a stated label. */
const labelled = (part: string, label: string): InstanceShape => ({
  part,
  label: O.some(label),
  dropped: 'sounding',
});

/**
 * The three shapes. Progressions are scale degrees, one per bar,
 * stated for the part's own length: a part's degree list is read
 * cyclically over its bars, so a four-bar loop over eight bars is
 * stated once. The pop form is the shape `docs/future.md` names;
 * AABA is the 32-bar standard; the technopop form reuses its intro
 * as its outro, because that is what the form does.
 */
const SHAPES: Readonly<Record<StructureTemplate, Shape>> = {
  'pop-form': {
    parts: [
      { slug: 'intro', name: 'Intro', bars: 4, degrees: [1] },
      { slug: 'verse', name: 'Verse', bars: 8, degrees: [1, 5, 6, 4] },
      { slug: 'pre-chorus', name: 'Pre-chorus', bars: 4, degrees: [4, 4, 5, 5] },
      { slug: 'chorus', name: 'Chorus', bars: 8, degrees: [1, 5, 6, 4] },
      { slug: 'bridge', name: 'Bridge', bars: 8, degrees: [6, 4, 1, 5] },
    ],
    sequence: [
      sounds('intro'),
      sounds('verse'),
      sounds('pre-chorus'),
      sounds('chorus'),
      sounds('verse'),
      sounds('pre-chorus'),
      sounds('chorus'),
      sounds('bridge'),
      { part: 'chorus', label: O.some('Dropped chorus'), dropped: 'dropped-chorus' },
      labelled('chorus', 'Final chorus'),
    ],
  },
  aaba: {
    parts: [
      { slug: 'part-a', name: 'A', bars: 8, degrees: [1, 5, 6, 4] },
      { slug: 'part-b', name: 'B', bars: 8, degrees: [4, 4, 1, 5] },
    ],
    sequence: [sounds('part-a'), sounds('part-a'), sounds('part-b'), sounds('part-a')],
  },
  'technopop-form': {
    parts: [
      { slug: 'intro', name: 'Intro', bars: 4, degrees: [1] },
      { slug: 'verse', name: 'Verse', bars: 8, degrees: [1, 5, 6, 4] },
      { slug: 'chorus', name: 'Chorus', bars: 8, degrees: [1, 5, 6, 4] },
      { slug: 'breakdown', name: 'Breakdown', bars: 8, degrees: [6, 6, 4, 4, 1, 1, 5, 5] },
    ],
    sequence: [
      sounds('intro'),
      sounds('verse'),
      sounds('chorus'),
      sounds('verse'),
      sounds('chorus'),
      sounds('breakdown'),
      labelled('chorus', 'Final chorus'),
      labelled('intro', 'Outro'),
    ],
  },
};

/** Semitone offsets of the natural scale, degree 1 first. */
const MAJOR_OFFSETS: readonly number[] = [0, 2, 4, 5, 7, 9, 11];

/** The chord quality each major degree carries, degree 1 first. */
const MAJOR_QUALITIES: readonly ChordQuality[] = [
  'major',
  'm',
  'm',
  'major',
  'major',
  'm',
  'dim',
];

/** Semitone offsets of the natural minor scale, degree 1 first. */
const MINOR_OFFSETS: readonly number[] = [0, 2, 3, 5, 7, 8, 10];

/**
 * The chord quality each minor degree carries, degree 1 first. The
 * fifth degree is a dominant seventh: minor songs lean on the major
 * five chord, and stating it as a seventh says that plainly.
 */
const MINOR_QUALITIES: readonly ChordQuality[] = [
  'm',
  'dim',
  'major',
  'm',
  '7',
  'major',
  'major',
];

/** Unwraps a value proven by construction; the throw is a programmer bug. */
const proven = <T>(either: Either<unknown, T>): T => {
  if (E.isLeft(either)) {
    throw new Error(`Proven template value was rejected: ${JSON.stringify(either.left)}`);
  }
  return either.right;
};

/**
 * One degree of a key as a chord slot: root and quality from the
 * key's own scale, stated whole-bar. Degrees cycle, so degree 8 of
 * a part is degree 1 again.
 */
const degreeSlot = (key: Key, degree: number): ChordSlot => {
  const index = (degree - 1) % 7;
  const offsets = key.mode === 'major' ? MAJOR_OFFSETS : MINOR_OFFSETS;
  const qualities = key.mode === 'major' ? MAJOR_QUALITIES : MINOR_QUALITIES;
  const root = (key.root + (offsets[index] ?? 0)) % 12;
  if (!isPitchClass(root)) {
    throw new Error(`Template root out of range: ${String(root)}`);
  }
  return {
    kind: 'chord',
    chord: { root, quality: qualities[index] ?? 'major', bass: O.none },
  };
};

/** The identifier a counter states for a name: the name, then the name numbered. */
const candidateId = (name: string, n: number): string =>
  n === 1 ? name : `${name}-${String(n)}`;

/** The first counter whose candidate a taken list does not hold. */
const firstFree = (taken: readonly string[], name: string, n: number): number =>
  taken.includes(candidateId(name, n)) ? firstFree(taken, name, n + 1) : n;

/**
 * The first free identifier of a shape: the name itself where free,
 * else the name under a counter, in the order the project stands.
 */
const freeId = (taken: readonly string[], name: string): Identifier =>
  proven(parseIdentifier(candidateId(name, firstFree(taken, name, 1))));

/**
 * The tracks a dropped chorus silences: the drum track, and the
 * chip tracks carrying the bass and arpeggio roles, in track order.
 * Roles, never positions (ADR 0043's rule, kept here).
 */
const droppedTracks = (project: Project): readonly TrackIndex[] =>
  project.tracks.flatMap((track) =>
    track.kind === 'drums' || track.role === 'bass' || track.role === 'arp'
      ? [track.index]
      : [],
  );

/**
 * A project with one template applied, as data, or the named
 * refusal. Only the arrangement is replaced: section definitions
 * and the sequence are the template's, and everything else in the
 * project - title, key, tracks, clips, scenes, presets - stands as
 * it was. Revalidation in `applyCommand` judges the result whole.
 */
export const templateProjectData = (
  project: Project,
  request: StructureTemplateRequest,
): Either<DomainError, ProjectData> => {
  const occupied = project.sectionDefinitions.find((section) => section.placements.length > 0);
  if (occupied !== undefined) {
    return E.left({ kind: 'template-would-discard', section: occupied.id });
  }
  const shape = SHAPES[request.template];
  const key: Key = O.isSome(project.key) ? project.key.value : { root: 0, mode: 'major' };
  const standing = [
    ...project.clips.map((clip) => clip.id),
    ...project.tracks.map((track) => track.id),
    ...project.sectionDefinitions.map((section) => section.id),
    ...project.sequence.map((instance) => instance.id),
  ];
  const partIds = shape.parts.reduce<ReadonlyMap<string, Identifier>>((ids, part) => {
    const id = freeId([...standing, ...ids.values()], part.slug);
    return new Map([...ids, [part.slug, id]]);
  }, new Map());
  const definitions: readonly SectionDefinition[] = shape.parts.map((part) => {
    const id = partIds.get(part.slug);
    if (id === undefined) {
      throw new Error(`Template part has no identifier: ${part.slug}`);
    }
    return {
      id,
      name: part.name,
      bars: proven(parseBarCount(part.bars)),
      chords:
        request.harmony === 'suggested'
          ? O.some(
              Array.from({ length: part.bars }, (_, bar) => [
                degreeSlot(key, part.degrees[bar % part.degrees.length] ?? 1),
              ]),
            )
          : O.none,
      placements: [],
    };
  });
  const silenced = droppedTracks(project);
  const sequence = shape.sequence.reduce<readonly SectionInstance[]>(
    (instances, appearance, index) => {
      const section = partIds.get(appearance.part);
      if (section === undefined) {
        throw new Error(`Template appearance has no part: ${appearance.part}`);
      }
      const id = freeId(
        [...standing, ...partIds.values(), ...instances.map((made) => made.id)],
        `instance-${String(index + 1)}`,
      );
      return [
        ...instances,
        {
          id,
          section,
          name: appearance.label,
          overrides: [],
          silencedTracks: appearance.dropped === 'dropped-chorus' ? silenced : [],
        },
      ];
    },
    [],
  );
  return E.right({ ...project, sectionDefinitions: definitions, sequence });
};
