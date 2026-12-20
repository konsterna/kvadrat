import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { DomainError } from './errors.ts';
import type {
  ChipRole,
  ChordSlot,
  DrumKit,
  DrumSound,
  Key,
  TimeSignature,
} from './music.ts';
import { barTicks, DEFAULT_TIME_SIGNATURE, parseTimeSignature } from './music.ts';
import type { Effects, MixerSettings, PresetSlotState } from './preset.ts';
import {
  defaultEffects,
  defaultMixer,
  parseArpeggio,
  parseDutyEnvelope,
  parsePitchEnvelope,
  parseVibrato,
  parseVolumeEnvelope,
} from './preset.ts';
import type {
  BarCount,
  BarNumber,
  DurationTicks,
  Identifier,
  Pitch,
  PresetSlot,
  Swing,
  Tempo,
  Tick,
  Velocity,
} from './primitives.ts';
import {
  codePointLength,
  isDurationTicks,
  isIdentifier,
  isTick,
  parseBarCount,
  parseIdentifier,
  parsePresetSlot,
  parseSwing,
  parseTempo,
} from './primitives.ts';
import type { TrackIndex } from './track-index.ts';
import { parseTrackIndex, TRACK_COUNT } from './track-index.ts';

/**
 * The most clips one project holds. Zero is allowed here, unlike in
 * JSON, which requires 1 to 256: a fresh project in the app has no
 * clips yet, and the domain must be able to say so. The JSON layer is
 * stricter at its own boundary, and export of an empty project is that
 * layer's refusal to make, not a state the domain forbids.
 */
export const MAX_CLIPS = 256;

/** The most bars one clip holds. Placements, not clips, carry long spans. */
export const MAX_CLIP_BARS = 32;

/** The most sections one song holds. A song always has at least one. */
export const MAX_SECTIONS = 64;

/** The most section instances one song sequence holds: one bar each at the song limit. */
export const MAX_SEQUENCE = 512;

/** The longest song, in bars, across all of its sections. */
export const MAX_SONG_BARS = 512;

/**
 * The most placements one project holds. Every bar of a 512-bar song
 * placed separately on all eight tracks is exactly this many, so a
 * song of ordinary length has room for far finer blocks than bars,
 * and a corrupt or hostile file still meets a bound.
 */
export const MAX_PLACEMENTS = 4096;

/** The most Loop mode scenes one project holds. */
export const MAX_SCENES = 32;

/** The preset slots every project carries, factory presets included. */
export const PRESET_SLOT_COUNT = 256;

/**
 * One pitched note inside a clip: pitch, start in ticks from the clip
 * start, length in ticks, and velocity. Whether it lies inside its clip
 * depends on the song meter, so that is a project rule, checked by
 * {@link createProject}, not a property of the note.
 */
export type Note = {
  readonly pitch: Pitch;
  readonly start: Tick;
  readonly duration: DurationTicks;
  readonly velocity: Velocity;
};

/**
 * One drum hit inside a clip. A hit has no duration: the sound rings as
 * the kit made it, and only its start, in ticks from the clip start,
 * must lie inside the clip.
 */
export type DrumHit = {
  readonly sound: DrumSound;
  readonly start: Tick;
  readonly velocity: Velocity;
};

/**
 * Reusable musical material belonging to a track kind. Editing a clip
 * changes every placement and scene that uses it; a variation is a new
 * clip. An empty clip is legal: it is material about to be written.
 */
export type Clip =
  | {
      readonly kind: 'note';
      readonly id: Identifier;
      readonly bars: BarCount;
      readonly notes: readonly Note[];
    }
  | {
      readonly kind: 'drum';
      readonly id: Identifier;
      readonly bars: BarCount;
      readonly hits: readonly DrumHit[];
    };

/**
 * One of the eight tracks. A chip track plays notes through a preset
 * slot and carries a role as guidance; the drum track plays drum sounds
 * through the project kit, so it has neither a preset nor a chip role
 * to get wrong. The preset slot may be empty: factory presets arrive
 * with the sound engine, and an empty slot is a state, not an error.
 */
export type Track =
  | {
      readonly kind: 'chip';
      readonly index: TrackIndex;
      readonly id: Identifier;
      readonly name: Option<string>;
      readonly role: ChipRole;
      readonly preset: PresetSlot;
      readonly mixer: MixerSettings;
    }
  | {
      readonly kind: 'drums';
      readonly index: TrackIndex;
      readonly id: Identifier;
      readonly name: Option<string>;
      readonly mixer: MixerSettings;
    };

/**
 * A clip put on a track in a scene. One track holds at most one
 * assignment in each scene. The arrangement does not use assignments:
 * it is made of {@link Placement}s.
 */
export type ClipAssignment = {
  readonly track: TrackIndex;
  readonly clip: Identifier;
};

/**
 * One clip placed inside a section definition (ADR 0028), or, in an
 * {@link ExpandedPlacement}, on the expanded song timeline. In a
 * definition `start` is relative to the section start; any tick, any
 * tick: snapping to bars and beats is a screen behavior, never a domain
 * rule. `offset` is how many ticks into the clip playback begins and
 * `length` how many ticks play, so both ends trim, and a placement is
 * one contiguous window of one clip.
 *
 * What a valid project adds, checked by {@link createProject} because
 * it depends on the meter, the clip, and the song: ids are unique,
 * `offset + length` stays inside the clip, so there is no looping
 * inside a placement and repetition is more placements, the placement
 * ends by the section end (placements are closed inside their
 * section), and placements on one track never overlap, though
 * touching end to start is allowed. Notes and hits start inside the
 * placement window; drum ring-out, envelope release, and effect tails
 * may sound past the section boundary, while a written note duration
 * is truncated at the placement end (see `timeline.ts`).
 *
 * That is exactly enough to say what JSON import must expand to: a
 * repeated base clip as one placement per repetition, its last
 * repetition truncated through `length`, a fill replacing bars as a
 * placement of its own, the base resuming mid-clip through `offset`,
 * and a silenced bar as a gap with nothing placed.
 */
export type Placement = {
  readonly id: Identifier;
  readonly track: TrackIndex;
  readonly clip: Identifier;
  readonly start: Tick;
  readonly offset: Tick;
  readonly length: DurationTicks;
};

/**
 * The name, bars, and chord lane of one section instance in song order,
 * derived from the sequence: a reading of the song for screens and the
 * chord lane, never stored. `chords` is one bar of slots per section
 * bar, or `none` when the progression is unstated. A definition's chord
 * lane is self-contained (its first slot is never a continuation), so a
 * part means the same music wherever it is sequenced.
 */
export type Section = {
  readonly name: string;
  readonly bars: BarCount;
  readonly chords: Option<readonly (readonly ChordSlot[])[]>;
};

/**
 * A reusable section part (ADR 0028, Reason Blocks style): a stable id,
 * a name, bars, a self-contained chord lane, and placements relative to
 * the section start, closed inside it. Clips carry no sound; the track a
 * placement names owns the preset or kit. Editing a definition changes
 * every instance of it; there are no copies.
 */
export type SectionDefinition = {
  readonly id: Identifier;
  readonly name: string;
  readonly bars: BarCount;
  readonly chords: Option<readonly (readonly ChordSlot[])[]>;
  readonly placements: readonly Placement[];
};

/**
 * One per-instance exception: from a 1-based bar of the section, one
 * track plays a named clip in full (for the clip's own bars) instead of
 * the definition's material, or is silent for exactly that bar where
 * `clip` is none. Overrides on one track of one instance never overlap,
 * and an override fits inside the section.
 */
export type InstanceOverride = {
  readonly track: TrackIndex;
  readonly bar: BarNumber;
  readonly clip: Option<Identifier>;
};

/**
 * One appearance of a section definition in the song sequence. `name`
 * is an optional label for this appearance ("chorus-2"); absent, the
 * definition's name shows. `silencedTracks` drops whole tracks for this
 * instance only (the dropped chorus), and `overrides` replace or
 * silence bars; neither touches the definition or any other instance.
 */
export type SectionInstance = {
  readonly id: Identifier;
  readonly section: Identifier;
  readonly name: Option<string>;
  readonly overrides: readonly InstanceOverride[];
  readonly silencedTracks: readonly TrackIndex[];
};

/** Where an expanded placement came from: the definition, or an instance exception. */
export type PlacementOrigin = 'section' | 'instance-override';

/**
 * One placement on the expanded absolute timeline. `id` is a derived,
 * project-unique `x-<n>` in expansion order (a definition placement
 * sounds once per instance, so its own id cannot name one sounding);
 * `source` is the definition placement it came from, none for a clip an
 * override put there. Derived data: never stored in a file.
 */
export type ExpandedPlacement = Placement & {
  readonly instance: Identifier;
  readonly source: Option<Identifier>;
  readonly origin: PlacementOrigin;
};

/** The canonical arrangement: section parts, and the song as a sequence of instances. */
export type Arrangement = {
  readonly sectionDefinitions: readonly SectionDefinition[];
  readonly sequence: readonly SectionInstance[];
};

/**
 * One Loop mode scene over the same clips and tracks as the
 * arrangement. Scenes never affect the arrangement.
 */
export type Scene = {
  readonly name: string;
  readonly clips: readonly ClipAssignment[];
};

/**
 * Everything a project holds, before the invariants are checked. This
 * is what format parsers build and what commands transform;
 * {@link createProject} is the only way onward to a {@link Project}.
 * One tempo, one meter, and one drum kit per song in version 1. The
 * key is guidance for people and agents; it never rewrites notes.
 * Placements are one flat list; a track's blocks are a view over it,
 * never a second model to keep in step.
 */
export type ProjectData = {
  readonly title: string;
  readonly author: Option<string>;
  readonly comment: Option<string>;
  readonly tempo: Tempo;
  readonly timeSignature: TimeSignature;
  readonly key: Option<Key>;
  readonly swing: Swing;
  readonly drumKit: DrumKit;
  readonly tracks: readonly Track[];
  readonly clips: readonly Clip[];
  readonly sectionDefinitions: readonly SectionDefinition[];
  readonly sequence: readonly SectionInstance[];
  readonly scenes: readonly Scene[];
  readonly presets: readonly PresetSlotState[];
  readonly effects: Effects;
};

declare const projectBrand: unique symbol;

/**
 * A project whose invariants hold: a legal meter, eight tracks with
 * unique indexes and ids and at most one drum track, preset values
 * their parsers accept, counts inside their limits, every
 * reference resolving to a clip of the right kind, notes and hits
 * inside their clips under the song meter, a sound chord chain, and
 * placements with unique ids that fit their clip and the song without
 * overlapping on a track. Construct it only through
 * {@link createProject} or {@link createEmptyProject}; code that holds
 * a `Project` never re-checks any of this.
 */
export type Project = ProjectData & {
  /** The instances in song order as markers, derived by {@link createProject}. */
  readonly sections: readonly Section[];
  /** The expanded absolute timeline, derived by {@link expandSequence}. */
  readonly placements: readonly ExpandedPlacement[];
  readonly [projectBrand]: 'Project';
};

/**
 * The first error of a list of checks, in the order stated, so the
 * reported error is deterministic and the most structural one wins.
 */
const firstError = (checks: readonly Option<DomainError>[]): Option<DomainError> =>
  checks.find(O.isSome) ?? O.none;

/**
 * A text field that must say something, within its length. Length is
 * counted in Unicode code points ({@link codePointLength}), as JSON
 * Schema counts it, so the domain and the schema refuse the same title.
 */
const requiredTextError = (field: string, value: string, max: number): Option<DomainError> => {
  const length = codePointLength(value);
  return length === 0
    ? O.some({ kind: 'empty', field })
    : length > max
      ? O.some({ kind: 'too-long', field, length, max })
      : O.none;
};

/**
 * An optional text field: absent is fine, present must say something.
 */
const optionalTextError = (
  field: string,
  value: Option<string>,
  max: number,
): Option<DomainError> =>
  pipe(
    value,
    O.chain((text) => requiredTextError(field, text, max)),
  );

/**
 * The first repeated value of a list, as a duplicate error.
 */
const duplicateError = (field: string, values: readonly string[]): Option<DomainError> =>
  pipe(
    values.find((value, index) => values.indexOf(value) !== index),
    O.fromNullable,
    O.map((value): DomainError => ({ kind: 'duplicate', field, value })),
  );

/**
 * The track at an index, if the data has one. In a valid project every
 * track index resolves, because eight unique indexes are all of them.
 */
const trackAt = (data: ProjectData, index: TrackIndex): Option<Track> =>
  O.fromNullable(data.tracks.find((track) => track.index === index));

/**
 * The clip an identifier names, if the data has one.
 */
const clipNamed = (data: ProjectData, clip: Identifier): Option<Clip> =>
  O.fromNullable(data.clips.find((candidate) => candidate.id === clip));

/**
 * Whether a clip belongs on a track: drum clips on the drum track,
 * note clips on chip tracks.
 */
const kindMatches = (track: Track, clip: Clip): boolean =>
  track.kind === 'drums' ? clip.kind === 'drum' : clip.kind === 'note';

/**
 * One reference to a clip on a track: the track and clip must exist,
 * and the kinds must match.
 */
const referenceError = (
  data: ProjectData,
  track: TrackIndex,
  clip: Identifier,
): Option<DomainError> =>
  pipe(
    trackAt(data, track),
    O.match(
      (): Option<DomainError> =>
        O.some({ kind: 'not-found', field: 'track', value: String(track) }),
      (found) =>
        pipe(
          clipNamed(data, clip),
          O.match(
            (): Option<DomainError> =>
              O.some({ kind: 'not-found', field: 'clip', value: clip }),
            (named) =>
              kindMatches(found, named)
                ? O.none
                : O.some({ kind: 'wrong-clip-kind', track, clip }),
          ),
        ),
    ),
  );

/**
 * The assignments of a scene: at most one clip per track, and every
 * reference sound.
 */
const assignmentsError = (
  data: ProjectData,
  clips: readonly ClipAssignment[],
): Option<DomainError> =>
  firstError([
    duplicateError(
      'scene.clips.track',
      clips.map((assignment) => String(assignment.track)),
    ),
    ...clips.map((assignment) => referenceError(data, assignment.track, assignment.clip)),
  ]);

/**
 * The eight tracks: count, unique indexes and ids, at most one drum
 * track (a song may have none), and names that fit.
 */
const tracksError = (data: ProjectData): Option<DomainError> =>
  firstError([
    data.tracks.length === TRACK_COUNT
      ? O.none
      : O.some({ kind: 'track-count', count: data.tracks.length }),
    duplicateError(
      'track.index',
      data.tracks.map((track) => String(track.index)),
    ),
    duplicateError(
      'track.id',
      data.tracks.map((track) => track.id),
    ),
    data.tracks.filter((track) => track.kind === 'drums').length > 1
      ? O.some({ kind: 'multiple-drum-tracks' })
      : O.none,
    ...data.tracks.map((track) => optionalTextError('track.name', track.name, 60)),
  ]);

/**
 * One clip under the song meter: at most 32 bars, every note ending by
 * the clip end, every hit starting before it.
 */
const clipError = (data: ProjectData, clip: Clip): Option<DomainError> => {
  const clipTicks = clip.bars * barTicks(data.timeSignature);
  return firstError([
    clip.bars > MAX_CLIP_BARS
      ? O.some({
          kind: 'out-of-range',
          field: 'clip.bars',
          value: clip.bars,
          min: 1,
          max: MAX_CLIP_BARS,
        })
      : O.none,
    clip.kind === 'note'
      ? clip.notes.some((note) => note.start + note.duration > clipTicks)
        ? O.some({ kind: 'note-outside-clip', clip: clip.id })
        : O.none
      : clip.hits.some((hit) => hit.start >= clipTicks)
        ? O.some({ kind: 'hit-outside-clip', clip: clip.id })
        : O.none,
  ]);
};

/**
 * The chord bars of one section: exactly one bar per section bar, and
 * each bar one slot for the whole bar or one slot per beat, where the
 * beat count is the meter numerator. There is no other slot count.
 */
const chordBarsError = (data: ProjectData, section: SectionDefinition): Option<DomainError> =>
  pipe(
    section.chords,
    O.chain((bars) =>
      firstError([
        bars.length === section.bars
          ? O.none
          : O.some({
              kind: 'invalid-project',
              reason: 'section chords must have exactly one bar per section bar',
            }),
        ...bars.map((bar): Option<DomainError> =>
          bar.length === 1 || bar.length === data.timeSignature.numerator
            ? O.none
            : O.some({ kind: 'chord-slot-count', slots: bar.length }),
        ),
      ]),
    ),
  );

/**
 * A definition's chord lane is self-contained: its first stated slot is a
 * real chord or no chord, never a continuation reaching into whatever
 * instance happens to precede it. Continuation still runs across bars
 * inside the definition.
 */
const chordChainError = (section: SectionDefinition): Option<DomainError> =>
  pipe(
    section.chords,
    O.chain((bars) =>
      bars[0]?.[0]?.kind === 'continuation'
        ? O.some<DomainError>({ kind: 'chord-chain-broken' })
        : O.none,
    ),
  );

/** The definition an identifier names, if the data has one. */
const definitionNamed = (data: ProjectData, id: Identifier): Option<SectionDefinition> =>
  O.fromNullable(data.sectionDefinitions.find((section) => section.id === id));

/** The bars an override spans: its clip's bars, or one silent bar. */
const overrideBars = (data: ProjectData, override: InstanceOverride): number =>
  pipe(
    override.clip,
    O.chain((clip) => clipNamed(data, clip)),
    O.match(
      () => 1,
      (clip) => clip.bars,
    ),
  );

/**
 * One definition placement: a sound reference, its window inside its
 * clip, and its span closed inside its section.
 */
const placementError = (
  data: ProjectData,
  section: SectionDefinition,
  placement: Placement,
): Option<DomainError> => {
  const reference = referenceError(data, placement.track, placement.clip);
  if (O.isSome(reference)) {
    return reference;
  }
  return firstError([
    pipe(
      clipNamed(data, placement.clip),
      O.chain((clip) =>
        placement.offset + placement.length <= clip.bars * barTicks(data.timeSignature)
          ? O.none
          : O.some({
              kind: 'placement-outside-clip' as const,
              placement: placement.id,
              clip: placement.clip,
            }),
      ),
    ),
    placement.start + placement.length <= section.bars * barTicks(data.timeSignature)
      ? O.none
      : O.some({ kind: 'placement-outside-song', placement: placement.id }),
  ]);
};

/**
 * Placements on one track of one definition must not overlap; touching
 * end to start is allowed. Sorted by track, start, and id, only neighbors
 * need judging.
 */
const placementsOverlapError = (placements: readonly Placement[]): Option<DomainError> => {
  const sorted = placements.toSorted((a, b) => {
    const byTrack = a.track - b.track;
    const byStart = a.start - b.start;
    return byTrack !== 0 ? byTrack : byStart !== 0 ? byStart : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  const neighbors = sorted.flatMap((placement, index) => {
    const next = sorted[index + 1];
    return next === undefined ? [] : [{ placement, next }];
  });
  return pipe(
    neighbors.find(
      ({ placement, next }) =>
        next.track === placement.track && next.start < placement.start + placement.length,
    ),
    O.fromNullable,
    O.map(
      ({ placement, next }): DomainError => ({
        kind: 'placements-overlap',
        track: placement.track,
        first: placement.id,
        second: next.id,
      }),
    ),
  );
};

/** One instance override: a sound reference, inside the section, not on a silenced track. */
const overrideError = (
  data: ProjectData,
  section: SectionDefinition,
  instance: SectionInstance,
  override: InstanceOverride,
): Option<DomainError> =>
  firstError([
    O.isNone(trackAt(data, override.track))
      ? O.some({ kind: 'not-found', field: 'track', value: String(override.track) })
      : O.none,
    pipe(
      override.clip,
      O.chain((clip) => referenceError(data, override.track, clip)),
    ),
    override.bar - 1 + overrideBars(data, override) <= section.bars
      ? O.none
      : O.some({
          kind: 'invalid-project',
          reason: 'an instance override must fit inside its section',
        }),
    instance.silencedTracks.includes(override.track)
      ? O.some({
          kind: 'invalid-project',
          reason: 'an instance override cannot name a silenced track',
        })
      : O.none,
  ]);

/** Overrides on one track of one instance must not overlap. */
const overridesOverlapError = (
  data: ProjectData,
  instance: SectionInstance,
): Option<DomainError> => {
  const sorted = instance.overrides.toSorted((a, b) => (a.track !== b.track ? a.track - b.track : a.bar - b.bar));
  return sorted.some((override, index) => {
    const next = sorted[index + 1];
    return (
      next?.track === override.track &&
      next.bar < override.bar + overrideBars(data, override)
    );
  })
    ? O.some({
        kind: 'invalid-project',
        reason: 'instance overrides on one track must not overlap',
      })
    : O.none;
};

/** One sequence instance: its definition exists, its exceptions are sound. */
const instanceError = (data: ProjectData, instance: SectionInstance): Option<DomainError> =>
  pipe(
    definitionNamed(data, instance.section),
    O.match(
      (): Option<DomainError> =>
        O.some({ kind: 'not-found', field: 'section', value: instance.section }),
      (section) =>
        firstError([
          optionalTextError('section.name', instance.name, 60),
          duplicateError(
            'instance.silencedTracks',
            instance.silencedTracks.map((track) => String(track)),
          ),
          ...instance.silencedTracks.map((track) =>
            O.isNone(trackAt(data, track))
              ? O.some<DomainError>({ kind: 'not-found', field: 'track', value: String(track) })
              : O.none,
          ),
          ...instance.overrides.map((override) => overrideError(data, section, instance, override)),
          overridesOverlapError(data, instance),
        ]),
    ),
  );

/** Brands a number or name this module has proven; reaching the throw is a programmer bug. */
const provenTick = (value: number): Tick => {
  if (!isTick(value)) {
    throw new Error(`Proven tick was not a tick: ${String(value)}`);
  }
  return value;
};

/** Brands a proven positive length. */
const provenDuration = (value: number): DurationTicks => {
  if (!isDurationTicks(value)) {
    throw new Error(`Proven duration was not a duration: ${String(value)}`);
  }
  return value;
};

/** Brands a generated identifier of a stated shape. */
const provenId = (value: string): Identifier => {
  if (!isIdentifier(value)) {
    throw new Error(`Generated id was not an identifier: ${value}`);
  }
  return value;
};

/** The absolute start tick of every sequence instance, in song order. */
export const instanceStartTicks = (data: ProjectData): readonly Tick[] =>
  data.sequence.reduce<readonly Tick[]>((starts, _instance, index) => {
    const before = data.sequence
      .slice(0, index)
      .reduce(
        (total, earlier) =>
          total +
          pipe(
            definitionNamed(data, earlier.section),
            O.match(
              () => 0,
              (section) => section.bars,
            ),
          ),
        0,
      );
    return [...starts, provenTick(before * barTicks(data.timeSignature))];
  }, []);

/** One piece of an instance being expanded, in section-relative ticks. */
type Piece = {
  readonly track: TrackIndex;
  readonly clip: Identifier;
  readonly start: number;
  readonly offset: number;
  readonly length: number;
  readonly source: Option<Identifier>;
  readonly origin: PlacementOrigin;
};

/**
 * A piece with one interval cut out of its track: nothing, the piece
 * whole, one trimmed side, or both sides with the later side resuming at
 * the clip offset it would have reached. A cut piece is instance-shaped,
 * so its origin says so.
 */
const cutPiece = (piece: Piece, track: TrackIndex, from: number, to: number): readonly Piece[] => {
  const end = piece.start + piece.length;
  return piece.track !== track || to <= piece.start || from >= end
    ? [piece]
    : [
        ...(from > piece.start
          ? [{ ...piece, length: from - piece.start, origin: 'instance-override' as const }]
          : []),
        ...(to < end
          ? [
              {
                ...piece,
                start: to,
                offset: piece.offset + (to - piece.start),
                length: end - to,
                origin: 'instance-override' as const,
              },
            ]
          : []),
      ];
};

/** The pieces of one instance: the definition, minus silences, cut and filled by overrides. */
const instancePieces = (
  data: ProjectData,
  section: SectionDefinition,
  instance: SectionInstance,
): readonly Piece[] => {
  const bar = barTicks(data.timeSignature);
  const base: readonly Piece[] = section.placements
    .filter((placement) => !instance.silencedTracks.includes(placement.track))
    .map((placement) => ({
      track: placement.track,
      clip: placement.clip,
      start: placement.start,
      offset: placement.offset,
      length: placement.length,
      source: O.some(placement.id),
      origin: 'section' as const,
    }));
  const cut = instance.overrides.reduce<readonly Piece[]>(
    (pieces, override) =>
      pieces.flatMap((piece) =>
        cutPiece(
          piece,
          override.track,
          (override.bar - 1) * bar,
          (override.bar - 1 + overrideBars(data, override)) * bar,
        ),
      ),
    base,
  );
  const filled = instance.overrides.flatMap((override) =>
    pipe(
      override.clip,
      O.match(
        (): readonly Piece[] => [],
        (clip): readonly Piece[] => [
          {
            track: override.track,
            clip,
            start: (override.bar - 1) * bar,
            offset: 0,
            length: overrideBars(data, override) * bar,
            source: O.none,
            origin: 'instance-override' as const,
          },
        ],
      ),
    ),
  );
  return [...cut, ...filled].toSorted((a, b) => (a.track !== b.track ? a.track - b.track : a.start - b.start));
};

/**
 * The song expanded: every instance's definition placements at absolute
 * ticks, silenced tracks dropped, overrides cutting the definition's
 * material out of their bars (the rest resuming at the offset it would
 * have reached) and putting their clip, or silence, in its place. Pure
 * and sample-exact by construction: ticks only, no rounding, and the
 * renderer consumes exactly this. Order is instance, then track, then
 * start; ids are `x-<n>` in that order.
 */
export const expandSequence = (data: ProjectData): readonly ExpandedPlacement[] => {
  const starts = instanceStartTicks(data);
  return data.sequence
    .flatMap((instance, index) =>
      pipe(
        definitionNamed(data, instance.section),
        O.match(
          (): readonly { readonly instance: SectionInstance; readonly at: number; readonly piece: Piece }[] => [],
          (section) =>
            instancePieces(data, section, instance).map((piece) => ({
              instance,
              at: starts[index] ?? 0,
              piece,
            })),
        ),
      ),
    )
    .map(({ instance, at, piece }, index): ExpandedPlacement => ({
      id: provenId(`x-${String(index + 1)}`),
      track: piece.track,
      clip: piece.clip,
      start: provenTick(at + piece.start),
      offset: provenTick(piece.offset),
      length: provenDuration(piece.length),
      instance: instance.id,
      source: piece.source,
      origin: piece.origin,
    }));
};

/**
 * Section parts from markers and absolute placements, one definition and
 * one instance per marker (`section-<n>`, `instance-<n>`), each placement
 * made relative to the marker it starts in. A placement crossing its
 * section's end stays crossing, so {@link createProject} refuses it by
 * name rather than this function repairing it. For format layers and
 * tests that state a song flat; the canonical model is the result.
 */
export const arrangementFromAbsolute = (
  timeSignature: TimeSignature,
  sections: readonly Section[],
  placements: readonly Placement[],
): Arrangement => {
  const bar = barTicks(timeSignature);
  const starts = sections.map(
    (_, index) => sections.slice(0, index).reduce((total, s) => total + s.bars, 0) * bar,
  );
  /** The marker a placement starts in: the last one starting at or before it. */
  const homeOf = (placement: Placement): number =>
    starts.reduce((home, start, index) => (start <= placement.start ? index : home), 0);
  return {
    sectionDefinitions: sections.map((section, index) => ({
      id: provenId(`section-${String(index + 1)}`),
      name: section.name,
      bars: section.bars,
      chords: section.chords,
      placements: placements
        .filter((placement) => homeOf(placement) === index)
        .map((placement) => ({
          ...placement,
          start: provenTick(placement.start - (starts[index] ?? 0)),
        })),
    })),
    sequence: sections.map((_, index) => ({
      id: provenId(`instance-${String(index + 1)}`),
      section: provenId(`section-${String(index + 1)}`),
      name: O.none,
      overrides: [],
      silencedTracks: [],
    })),
  };
};

/**
 * The error a parser returned, if it returned one, for checks that
 * judge a value already sitting in project data.
 */
const errorOf = (either: Either<DomainError, unknown>): Option<DomainError> =>
  E.isLeft(either) ? O.some(either.left) : O.none;

/**
 * One preset slot: an occupied slot's envelopes, arpeggio, and vibrato
 * judged through the same parsers a format layer uses. Those values
 * are bare numbers inside their records rather than brands, so a
 * literal can state what no parser would accept, and the project
 * boundary is where that stops being possible. A value that came
 * through the parsers passes unchanged, with the parser's own error
 * when it does not.
 */
const presetError = (slot: PresetSlotState): Option<DomainError> =>
  slot.kind === 'empty'
    ? O.none
    : firstError([
        slot.preset.voice.kind === 'pulse'
          ? pipe(
              slot.preset.voice.dutyEnvelope,
              O.chain((envelope) =>
                errorOf(parseDutyEnvelope(envelope.values, envelope.loopStart)),
              ),
            )
          : O.none,
        pipe(
          slot.preset.volumeEnvelope,
          O.chain((envelope) =>
            errorOf(parseVolumeEnvelope(envelope.values, envelope.loopStart)),
          ),
        ),
        pipe(
          slot.preset.pitchEnvelope,
          O.chain((envelope) =>
            errorOf(parsePitchEnvelope(envelope.values, envelope.loopStart)),
          ),
        ),
        pipe(
          slot.preset.arpeggio,
          O.chain((arpeggio) =>
            errorOf(parseArpeggio(arpeggio.semitones, arpeggio.framesPerStep)),
          ),
        ),
        pipe(
          slot.preset.vibrato,
          O.chain((vibrato) =>
            errorOf(parseVibrato(vibrato.delayFrames, vibrato.rateHz, vibrato.depthCents)),
          ),
        ),
      ]);

/**
 * Every invariant of a project whose meter is already legal, as the
 * first error that breaks one. Counts and structure come before
 * references, so a report names the most structural problem rather
 * than a consequence of it. The list is evaluated whole, which is why
 * the meter is judged before this runs: a bar length derived from an
 * illegal numerator is not a duration at all.
 */
const projectErrorUnderLegalMeter = (data: ProjectData): Option<DomainError> =>
  firstError([
    requiredTextError('title', data.title, 120),
    optionalTextError('author', data.author, 120),
    pipe(
      data.comment,
      O.chain((comment) => {
        const length = codePointLength(comment);
        return length > 2000
          ? O.some({ kind: 'too-long', field: 'comment', length, max: 2000 })
          : O.none;
      }),
    ),
    tracksError(data),
    data.presets.length === PRESET_SLOT_COUNT
      ? O.none
      : O.some({ kind: 'preset-slot-count', count: data.presets.length }),
    duplicateError(
      'preset.name',
      data.presets.flatMap((slot) => (slot.kind === 'occupied' ? [slot.preset.name] : [])),
    ),
    ...data.presets.map((slot) => presetError(slot)),
    data.clips.length <= MAX_CLIPS
      ? O.none
      : O.some({ kind: 'clip-count', count: data.clips.length }),
    duplicateError(
      'clip.id',
      data.clips.map((clip) => clip.id),
    ),
    ...data.clips.map((clip) => clipError(data, clip)),
    data.sectionDefinitions.length >= 1 && data.sectionDefinitions.length <= MAX_SECTIONS
      ? O.none
      : O.some({ kind: 'section-count', count: data.sectionDefinitions.length }),
    data.sequence.length >= 1 && data.sequence.length <= MAX_SEQUENCE
      ? O.none
      : O.some({ kind: 'section-count', count: data.sequence.length }),
    duplicateError(
      'section.id',
      data.sectionDefinitions.map((section) => section.id),
    ),
    duplicateError(
      'instance.id',
      data.sequence.map((instance) => instance.id),
    ),
    pipe(
      data.sequence.reduce(
        (total, instance) =>
          total +
          pipe(
            definitionNamed(data, instance.section),
            O.match(
              () => 0,
              (section) => section.bars,
            ),
          ),
        0,
      ),
      (bars) => (bars <= MAX_SONG_BARS ? O.none : O.some({ kind: 'song-too-long', bars })),
    ),
    data.scenes.length <= MAX_SCENES
      ? O.none
      : O.some({ kind: 'scene-count', count: data.scenes.length }),
    pipe(
      data.sectionDefinitions.reduce((total, section) => total + section.placements.length, 0),
      (count) => (count <= MAX_PLACEMENTS ? O.none : O.some({ kind: 'placement-count', count })),
    ),
    ...data.sectionDefinitions.map((section) => requiredTextError('section.name', section.name, 60)),
    ...data.scenes.map((scene) => requiredTextError('scene.name', scene.name, 60)),
    ...data.sectionDefinitions.map((section) => chordBarsError(data, section)),
    ...data.sectionDefinitions.map((section) => chordChainError(section)),
    ...data.scenes.map((scene) => assignmentsError(data, scene.clips)),
    duplicateError(
      'placement.id',
      data.sectionDefinitions.flatMap((section) => section.placements.map((placement) => placement.id)),
    ),
    ...data.sectionDefinitions.flatMap((section) =>
      section.placements.map((placement) => placementError(data, section, placement)),
    ),
    ...data.sectionDefinitions.map((section) => placementsOverlapError(section.placements)),
    ...data.sequence.map((instance) => instanceError(data, instance)),
  ]);

/**
 * Every invariant of a project, as the first error that breaks one.
 * The meter comes before everything else and short-circuits it: its
 * numerator is a bare number rather than a brand, so project data can
 * state a meter no parser would accept, and no clip, chord, or
 * placement can be measured until a bar has a length.
 */
const projectError = (data: ProjectData): Option<DomainError> =>
  pipe(
    errorOf(parseTimeSignature(data.timeSignature.numerator, data.timeSignature.denominator)),
    O.alt(() => projectErrorUnderLegalMeter(data)),
  );

/**
 * Type predicate that carries the project brand without an assertion:
 * the data is a project exactly when no invariant is broken.
 */
const isProject = (
  data: ProjectData & {
    readonly sections: readonly Section[];
    readonly placements: readonly ExpandedPlacement[];
  },
): data is Project => O.isNone(projectError(data));

/** The instances as markers in song order, an instance label over the definition name. */
const derivedSections = (data: ProjectData): readonly Section[] =>
  data.sequence.flatMap((instance) =>
    pipe(
      definitionNamed(data, instance.section),
      O.match(
        (): readonly Section[] => [],
        (section) => [
          {
            name: pipe(
              instance.name,
              O.getOrElse(() => section.name),
            ),
            bars: section.bars,
            chords: section.chords,
          },
        ],
      ),
    ),
  );

/**
 * Checks project data against every invariant, returning the project or
 * the first error as data. Nothing is repaired, padded, trimmed, or
 * guessed: a dangling reference, a note outside its clip, a placement
 * outside its clip or the song, and two placements overlapping on a
 * track are all rejections.
 *
 * The domain is deliberately looser than JSON in one place: zero clips
 * are allowed, because a fresh project is empty. See {@link MAX_CLIPS}.
 */
export const createProject = (data: ProjectData): Either<DomainError, Project> => {
  const error = projectError(data);
  if (O.isSome(error)) {
    return E.left(error.value);
  }
  const whole = {
    ...data,
    sections: derivedSections(data),
    placements: expandSequence(data),
  };
  if (!isProject(whole)) {
    throw new Error('Project data passed and failed the same invariants');
  }
  return E.right(whole);
};

/**
 * Unwraps a literal this module states as a documented default.
 * Reaching the throw is a programmer bug, not bad input.
 */
const proven = <T>(either: Either<unknown, T>): T => {
  if (E.isLeft(either)) {
    throw new Error(`Proven default was rejected: ${JSON.stringify(either.left)}`);
  }
  return either.right;
};

/**
 * A fresh project: seven chip tracks in role order and the drum track
 * last, one four-bar section marker, no clips, placements, or scenes,
 * 256 empty preset slots (factory presets are the sound engine's to fill), 4/4 at
 * 120 BPM, no swing, the acoustic kit, and the documented mixer and
 * effect defaults. Chip tracks point at preset slot 0 until a preset is
 * chosen. Only the title can fail.
 */
export const createEmptyProject = (title: string): Either<DomainError, Project> => {
  const roles: readonly ChipRole[] = ['lead', 'harmony', 'arp', 'bass', 'pad', 'noise', 'other'];
  return createProject({
    title,
    author: O.none,
    comment: O.none,
    tempo: proven(parseTempo(120)),
    timeSignature: DEFAULT_TIME_SIGNATURE,
    key: O.none,
    swing: proven(parseSwing(0)),
    drumKit: 'acoustic',
    tracks: [
      ...roles.map(
        (role, index): Track => ({
          kind: 'chip',
          index: proven(parseTrackIndex(index)),
          id: proven(parseIdentifier(role)),
          name: O.none,
          role,
          preset: proven(parsePresetSlot(0)),
          mixer: defaultMixer(),
        }),
      ),
      {
        kind: 'drums',
        index: proven(parseTrackIndex(TRACK_COUNT - 1)),
        id: proven(parseIdentifier('drums')),
        name: O.none,
        mixer: defaultMixer(),
      },
    ],
    clips: [],
    sectionDefinitions: [
      {
        id: proven(parseIdentifier('section-1')),
        name: 'Section 1',
        bars: proven(parseBarCount(4)),
        chords: O.none,
        placements: [],
      },
    ],
    sequence: [
      {
        id: proven(parseIdentifier('instance-1')),
        section: proven(parseIdentifier('section-1')),
        name: O.none,
        overrides: [],
        silencedTracks: [],
      },
    ],
    scenes: [],
    presets: Array.from({ length: PRESET_SLOT_COUNT }, (): PresetSlotState => ({ kind: 'empty' })),
    effects: defaultEffects(),
  });
};
