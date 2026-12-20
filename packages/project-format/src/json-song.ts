import type { ChordSlot } from '@kvadrat/domain/music';
import { barTicks, DRUM_SOUNDS } from '@kvadrat/domain/music';
import type { Envelope, PresetSlotState } from '@kvadrat/domain/preset';
import { defaultMixer } from '@kvadrat/domain/preset';
import type { DurationTicks, Identifier, PresetSlot, Tick } from '@kvadrat/domain/primitives';
import { isDurationTicks, isIdentifier, isPresetSlot, isTick } from '@kvadrat/domain/primitives';
import type { Clip, Placement, Project, Track } from '@kvadrat/domain/project';
import { createProject, MAX_SONG_BARS, PRESET_SLOT_COUNT } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import { parseTrackIndex, TRACK_COUNT } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { checkChordChain, parseChordBar } from './chord-notation.ts';
import { parseDrumLane } from './drum-notation.ts';
import type { FactoryPresetCatalog } from './factory-catalog.ts';
import { FACTORY_PRESET_SLOTS } from './factory-catalog.ts';
import type { ErrorPath, ParseResult } from './json-errors.ts';
import { fieldPath, indexPath, namedIndexPath, sequenceResults } from './json-errors.ts';
import type {
  DocumentClip,
  DocumentOverride,
  DocumentSection,
  DocumentTrack,
  SongDocument,
} from './json-structural.ts';
import { parseSongDocument } from './json-structural.ts';
import { isRecord, parseJsonDocument } from './json-syntax.ts';
import { parseNoteNotation } from './note-notation.ts';
import type { SongError } from './song-errors.ts';
import { jsonTypeName, semanticError, syntaxError } from './song-errors.ts';

/**
 * The edit distance between two names, for closest-name suggestions. A
 * mistyped clip is the ordinary agent mistake, and the message is the
 * whole correction loop, so the parser spends a small dynamic program on
 * naming what the author probably meant.
 */
const editDistance = (a: string, b: string): number =>
  Array.from({ length: a.length }, (_, index) => a.charAt(index)).reduce<readonly number[]>(
    (row, character, i) =>
      Array.from({ length: b.length }, (_, index) => b.charAt(index)).reduce<readonly number[]>(
        (next, other, j) => [
          ...next,
          Math.min(
            (row[j + 1] ?? 0) + 1,
            (next[j] ?? 0) + 1,
            (row[j] ?? 0) + (character === other ? 0 : 1),
          ),
        ],
        [i + 1],
      ),
    Array.from({ length: b.length + 1 }, (_, index) => index),
  )[b.length] ?? Math.max(a.length, b.length);

/**
 * The closest known names to a stated one, nearest first, ties by name so
 * the message is deterministic. `within` bounds the distance where a far
 * name would be a guess rather than a suggestion.
 */
const closestNames = (
  name: string,
  known: readonly string[],
  limit: number,
  within: number,
): readonly string[] =>
  known
    .map((candidate) => ({ candidate, distance: editDistance(name, candidate) }))
    .filter(({ distance }) => distance <= within)
    .toSorted((x, y) =>
      x.distance !== y.distance
        ? x.distance - y.distance
        : x.candidate < y.candidate
          ? -1
          : 1,
    )
    .slice(0, limit)
    .map(({ candidate }) => candidate);

/**
 * A value proven by an empty error list. Reaching the throw is a parser
 * bug, not bad input.
 */
const proven = <Value>(value: Option<Value>): Value => {
  if (O.isNone(value)) {
    throw new Error('A proven song value was absent');
  }
  return value.value;
};

/**
 * The first track of an id, absent when none is listed. A duplicated id
 * is its own error; references read the first, so they stay meaningful.
 */
const trackNamed = (document: SongDocument, id: Identifier): Option<DocumentTrack> =>
  O.fromNullable(document.tracks.find((track) => track.id === id));

/**
 * The clip of a name, absent when none is defined.
 */
const clipNamed = (document: SongDocument, id: Identifier): Option<DocumentClip> =>
  O.fromNullable(document.clips.find((clip) => clip.id === id));

/**
 * One clip's notation read under the song meter, into a domain clip. Lanes
 * are read in kit layout order, so the project does not depend on the
 * order an author stated the sounds in.
 */
const readClip = (document: SongDocument, clip: DocumentClip): ParseResult<SongError, Clip> => {
  const path = fieldPath('clips', clip.id);
  if (clip.content.kind === 'note') {
    const notes = parseNoteNotation(
      { path, timeSignature: document.timeSignature, bars: clip.bars },
      clip.content.notes,
    );
    return E.isRight(notes)
      ? E.right({ kind: 'note', id: clip.id, bars: clip.bars, notes: notes.right })
      : notes;
  }
  const lanes = sequenceResults(
    [...clip.content.lanes]
      .toSorted((a, b) => DRUM_SOUNDS.indexOf(a.sound) - DRUM_SOUNDS.indexOf(b.sound))
      .map(({ sound, lane }) =>
        parseDrumLane(
          {
            path: fieldPath(fieldPath(path, 'steps'), sound),
            timeSignature: document.timeSignature,
            bars: clip.bars,
            sound,
          },
          lane,
        ),
      ),
  );
  return E.isRight(lanes)
    ? E.right({ kind: 'drum', id: clip.id, bars: clip.bars, hits: lanes.right.flat() })
    : lanes;
};

/**
 * One section's stated chords read bar by bar, absent when it states
 * none. The array's length and the continuation chain are whole-song
 * rules, judged with the rest.
 */
const readChords = (
  document: SongDocument,
  section: DocumentSection,
): Option<ParseResult<SongError, readonly (readonly ChordSlot[])[]>> =>
  O.map((bars: readonly string[]) =>
    sequenceResults(
      bars.map((text, index) =>
        parseChordBar(
          {
            path: indexPath(fieldPath(section.path, 'chords'), index),
            timeSignature: document.timeSignature,
          },
          text,
        ),
      ),
    ),
  )(section.chords);

/**
 * Track uniqueness: an id stated twice, and more than one drum track.
 */
const trackErrors = (document: SongDocument): readonly SongError[] => {
  const duplicates = document.tracks.flatMap((track, index) =>
    document.tracks.findIndex((candidate) => candidate.id === track.id) === index
      ? []
      : [
          semanticError(namedIndexPath('tracks', index, track.id), {
            kind: 'duplicate-track-id' as const,
            id: track.id,
          }),
        ],
  );
  const drums = document.tracks.filter((track) => track.voice.kind === 'drums');
  return [
    ...duplicates,
    ...(drums.length > 1
      ? [
          semanticError('tracks', {
            kind: 'multiple-drum-tracks' as const,
            tracks: drums.map((track) => track.id),
          }),
        ]
      : []),
  ];
};

/**
 * An envelope loop that points at or past its frames, where one is stated.
 */
const loopError = <Value>(path: ErrorPath, envelope: Option<Envelope<Value>>): readonly SongError[] =>
  O.isSome(envelope) &&
  O.isSome(envelope.value.loopStart) &&
  envelope.value.loopStart.value >= envelope.value.values.length
    ? [
        semanticError(path, {
          kind: 'envelope-loop-out-of-range',
          loopStart: envelope.value.loopStart.value,
          frames: envelope.value.values.length,
        }),
      ]
    : [];

/**
 * Preset rules: a custom name shadowing the factory set, envelope loops
 * outside their frames, and a track naming a preset nobody defined, with
 * the closest known names because the factory list is long.
 */
const presetErrors = (
  catalog: FactoryPresetCatalog,
  document: SongDocument,
): readonly SongError[] => {
  const factory = catalog.presets.map((preset) => preset.name);
  const custom = document.presets.map((preset) => preset.name);
  const known = [...factory, ...custom.filter((name) => !factory.includes(name))];
  return [
    ...document.presets.flatMap((preset) => {
      const path = fieldPath('presets', preset.name);
      return [
        ...(factory.includes(preset.name)
          ? [semanticError(path, { kind: 'preset-shadows-factory' as const, name: preset.name })]
          : []),
        ...loopError(fieldPath(path, 'volumeEnvelope'), preset.volumeEnvelope),
        ...loopError(fieldPath(path, 'pitchEnvelope'), preset.pitchEnvelope),
        ...(preset.voice.kind === 'pulse'
          ? loopError(fieldPath(path, 'dutyEnvelope'), preset.voice.dutyEnvelope)
          : []),
      ];
    }),
    ...document.tracks.flatMap((track, index) =>
      track.voice.kind === 'chip' && !known.includes(track.voice.preset)
        ? [
            semanticError(fieldPath(namedIndexPath('tracks', index, track.id), 'preset'), {
              kind: 'unknown-preset' as const,
              name: track.voice.preset,
              suggestions: closestNames(track.voice.preset, known, 3, Number.MAX_SAFE_INTEGER),
            }),
          ]
        : [],
    ),
  ];
};

/**
 * One reference judged: the track exists, the clip exists, and the clip
 * kind is the track's. Both names are judged even when one is unknown,
 * and the kind only when both are known.
 */
const referenceErrors = (
  document: SongDocument,
  path: ErrorPath,
  trackId: Identifier,
  clipId: Identifier,
): readonly SongError[] => {
  const track = trackNamed(document, trackId);
  const clip = clipNamed(document, clipId);
  return [
    ...(O.isNone(track)
      ? [
          semanticError(path, {
            kind: 'unknown-track' as const,
            name: trackId,
            suggestions: closestNames(trackId, document.tracks.map((t) => t.id), 1, 3),
          }),
        ]
      : []),
    ...(O.isNone(clip)
      ? [
          semanticError(path, {
            kind: 'unknown-clip' as const,
            name: clipId,
            suggestions: closestNames(clipId, document.clips.map((c) => c.id), 1, 3),
          }),
        ]
      : []),
    ...(O.isSome(track) &&
    O.isSome(clip) &&
    (track.value.voice.kind === 'drums') !== (clip.value.content.kind === 'drum')
      ? [
          semanticError(path, {
            kind: 'wrong-clip-kind' as const,
            clip: clipId,
            clipKind: clip.value.content.kind,
            track: trackId,
          }),
        ]
      : []),
  ];
};

/**
 * The bars an override covers: its clip's bars, or the one bar a `null`
 * silences. Absent when the clip is unknown, which is its own error.
 */
const overrideBars = (
  document: SongDocument,
  clip: Option<Identifier>,
): Option<number> =>
  O.isNone(clip) ? O.some(1) : O.map((found: DocumentClip) => found.bars)(clipNamed(document, clip.value));

/**
 * One section's overrides judged: references, fit inside the section, and
 * overlap on a track. An override past the section end still has a span,
 * so overlap is judged with it rather than after it is fixed.
 */
const overrideErrors = (
  document: SongDocument,
  section: DocumentSection,
  overrides: readonly DocumentOverride[] = section.overrides,
  ownerPath: ErrorPath = section.path,
): readonly SongError[] => {
  const spans = overrides.map((override, index) => ({
    override,
    index,
    path: indexPath(fieldPath(ownerPath, 'overrides'), index),
    bars: overrideBars(document, override.clip),
  }));
  const fit = spans.flatMap(({ override, path, bars }) => [
    ...(O.isSome(override.clip)
      ? referenceErrors(document, path, override.track, override.clip.value)
      : O.isNone(trackNamed(document, override.track))
        ? [
            semanticError(path, {
              kind: 'unknown-track' as const,
              name: override.track,
              suggestions: closestNames(override.track, document.tracks.map((t) => t.id), 1, 3),
            }),
          ]
        : []),
    ...(override.bar > section.bars
      ? [
          semanticError(path, {
            kind: 'override-outside-section' as const,
            bar: override.bar,
            sectionBars: section.bars,
          }),
        ]
      : O.isSome(bars) && O.isSome(override.clip) && override.bar - 1 + bars.value > section.bars
        ? [
            semanticError(path, {
              kind: 'override-past-section-end' as const,
              bar: override.bar,
              clip: override.clip.value,
              clipBars: bars.value,
              sectionBars: section.bars,
            }),
          ]
        : []),
  ]);
  const overlaps = spans.flatMap((first) =>
    spans.flatMap((second) =>
      second.index > first.index &&
      second.override.track === first.override.track &&
      O.isSome(first.bars) &&
      O.isSome(second.bars) &&
      second.override.bar < first.override.bar + first.bars.value &&
      first.override.bar < second.override.bar + second.bars.value
        ? [
            semanticError(second.path, {
              kind: 'overrides-overlap' as const,
              track: first.override.track,
              firstBar: Math.min(first.override.bar, second.override.bar),
              secondBar: Math.max(first.override.bar, second.override.bar),
            }),
          ]
        : [],
    ),
  );
  return [...fit, ...overlaps];
};

/**
 * Chord rules: one string per section bar, and the continuation chain in
 * song order. The chain runs only when every stated bar read, because a
 * bar that did not read has no first slot to judge.
 */
const chordErrors = (
  document: SongDocument,
  chords: readonly Option<ParseResult<SongError, readonly (readonly ChordSlot[])[]>>[],
): readonly SongError[] => {
  const lengths = document.sections.flatMap((section) =>
    O.isSome(section.chords) && section.chords.value.length !== section.bars
      ? [
          semanticError(fieldPath(section.path, 'chords'), {
            kind: 'chords-length-mismatch' as const,
            bars: section.bars,
            chordBars: section.chords.value.length,
          }),
        ]
      : [],
  );
  const allRead = chords.every((stated) => O.isNone(stated) || E.isRight(stated.value));
  const chain = allRead
    ? document.sections.flatMap((section, index) => {
        const stated = chords[index] ?? O.none;
        return checkChordChain([
          {
            chordsPath: fieldPath(section.path, 'chords'),
            bars:
              O.isSome(stated) && E.isRight(stated.value) ? O.some(stated.value.right) : O.none,
          },
        ]);
      })
    : [];
  return [...lengths, ...chain];
};


/**
 * Sequence rules: section names unique (the sequence names parts), every
 * instance naming a defined section, its overrides judged against that
 * section, and silenced tracks known, stated once, and not overridden.
 */
const sequenceErrors = (document: SongDocument): readonly SongError[] => [
  ...document.sections.flatMap((section, index) =>
    document.sections.findIndex((candidate) => candidate.name === section.name) === index
      ? []
      : [semanticError(section.path, { kind: 'duplicate-section-name' as const, name: section.name })],
  ),
  ...(O.isNone(document.sequence)
    ? []
    : document.sequence.value.flatMap((instance) => {
        const section = document.sections.find((candidate) => candidate.name === instance.section);
        return section === undefined
          ? [
              semanticError(instance.path, {
                kind: 'unknown-section' as const,
                name: instance.section,
                suggestions: closestNames(
                  instance.section,
                  document.sections.map((candidate) => candidate.name),
                  1,
                  3,
                ),
              }),
            ]
          : [
              ...overrideErrors(document, section, instance.overrides, instance.path),
              ...instance.silencedTracks.flatMap((track, index) => [
                ...(O.isNone(trackNamed(document, track))
                  ? [
                      semanticError(indexPath(fieldPath(instance.path, 'silencedTracks'), index), {
                        kind: 'unknown-track' as const,
                        name: track,
                        suggestions: closestNames(track, document.tracks.map((t) => t.id), 1, 3),
                      }),
                    ]
                  : []),
                ...(instance.silencedTracks.indexOf(track) === index
                  ? []
                  : [
                      semanticError(indexPath(fieldPath(instance.path, 'silencedTracks'), index), {
                        kind: 'duplicate-silenced-track' as const,
                        track,
                      }),
                    ]),
              ]),
              ...instance.overrides
                .filter((override) => instance.silencedTracks.includes(override.track))
                .map((override) =>
                  semanticError(instance.path, {
                    kind: 'override-on-silenced-track' as const,
                    track: override.track,
                  }),
                ),
            ];
      })),
];

/**
 * Every whole-song semantic error of `docs/json-format.md` section 9,
 * collected together: notation arithmetic, tracks, presets, chords,
 * references and kinds in sections, overrides, and scenes, override fit
 * and overlap, and the 512-bar song. Clips and presets defined but never
 * used are material, not errors.
 */
const semanticErrors = (
  catalog: FactoryPresetCatalog,
  document: SongDocument,
  clips: readonly ParseResult<SongError, Clip>[],
  chords: readonly Option<ParseResult<SongError, readonly (readonly ChordSlot[])[]>>[],
): readonly SongError[] => {
  const totalBars =
    O.isNone(document.sequence)
      ? document.sections.reduce((total, section) => total + section.bars, 0)
      : document.sequence.value.reduce(
          (total, instance) =>
            total +
            (document.sections.find((section) => section.name === instance.section)?.bars ?? 0),
          0,
        );
  return [
    ...clips.flatMap((clip) => (E.isLeft(clip) ? clip.left : [])),
    ...chords.flatMap((stated) =>
      O.isSome(stated) && E.isLeft(stated.value) ? stated.value.left : [],
    ),
    ...trackErrors(document),
    ...sequenceErrors(document),
    ...presetErrors(catalog, document),
    ...chordErrors(document, chords),
    ...document.sections.flatMap((section) => [
      ...section.clips.flatMap((assignment) =>
        referenceErrors(
          document,
          fieldPath(fieldPath(section.path, 'clips'), assignment.track),
          assignment.track,
          assignment.clip,
        ),
      ),
      ...overrideErrors(document, section),
    ]),
    ...document.scenes.flatMap((scene) =>
      scene.clips.flatMap((assignment) =>
        referenceErrors(
          document,
          fieldPath(fieldPath(scene.path, 'clips'), assignment.track),
          assignment.track,
          assignment.clip,
        ),
      ),
    ),
    ...(totalBars > MAX_SONG_BARS
      ? [semanticError(O.isSome(document.sequence) ? 'sequence' : 'sections', { kind: 'song-too-long' as const, bars: totalBars, max: MAX_SONG_BARS })]
      : []),
  ];
};

/**
 * A bar span within a section, half-open, from zero. Expansion is bar
 * arithmetic because JSON states bars; ticks appear only at the end.
 */
type Span = { readonly start: number; readonly end: number };

/**
 * One piece of an expanded arrangement, before ids and ticks: a clip on a
 * track at an absolute bar, beginning `offsetBars` into the clip.
 */
type Piece = {
  readonly track: number;
  readonly clip: Identifier;
  readonly startBar: number;
  readonly offsetBars: number;
  readonly lengthBars: number;
};

/**
 * A span with another span cut out of it: what sounds before an override
 * and what resumes after it, either possibly nothing.
 */
const cutOut = (span: Span, cut: Span): readonly Span[] => [
  ...(span.start < Math.min(span.end, cut.start)
    ? [{ start: span.start, end: Math.min(span.end, cut.start) }]
    : []),
  ...(Math.max(span.start, cut.end) < span.end
    ? [{ start: Math.max(span.start, cut.end), end: span.end }]
    : []),
];

/**
 * One track of one section expanded exactly as `docs/json-format.md`
 * section 11 states: one piece per base repetition, the last truncated
 * at the section end, repetitions split around overrides so the base
 * resumes at the position it would have reached, an override clip in
 * full, a `null` override as a gap, and overrides alone where there is
 * no base clip. Every piece is at least a bar, which is why a 512-bar
 * song on eight tracks cannot pass the domain's placement bound.
 */
const expandTrack = (
  document: SongDocument,
  section: DocumentSection,
  sectionStartBar: number,
  trackIndex: number,
  trackId: Identifier,
): readonly Piece[] => {
  const overrides = section.overrides
    .filter((override) => override.track === trackId)
    .map((override) => ({
      span: {
        start: override.bar - 1,
        end: override.bar - 1 + proven(overrideBars(document, override.clip)),
      },
      clip: override.clip,
    }))
    .toSorted((a, b) => a.span.start - b.span.start);
  const base = section.clips.find((assignment) => assignment.track === trackId);
  const basePieces: readonly Piece[] =
    base === undefined
      ? []
      : (() => {
          const clip = proven(clipNamed(document, base.clip));
          const repetitions = Array.from(
            { length: Math.ceil(section.bars / clip.bars) },
            (_, index) => index * clip.bars,
          );
          return repetitions.flatMap((repetition) =>
            overrides
              .reduce<readonly Span[]>(
                (spans, override) => spans.flatMap((span) => cutOut(span, override.span)),
                [{ start: repetition, end: Math.min(repetition + clip.bars, section.bars) }],
              )
              .map((span) => ({
                track: trackIndex,
                clip: clip.id,
                startBar: sectionStartBar + span.start,
                offsetBars: span.start - repetition,
                lengthBars: span.end - span.start,
              })),
          );
        })();
  const overridePieces = overrides.flatMap(({ span, clip }) =>
    O.isSome(clip)
      ? [
          {
            track: trackIndex,
            clip: clip.value,
            startBar: sectionStartBar + span.start,
            offsetBars: 0,
            lengthBars: span.end - span.start,
          },
        ]
      : [],
  );
  return [...basePieces, ...overridePieces].toSorted((a, b) => a.startBar - b.startBar);
};

/**
 * Brands a tick expansion arithmetic has proven.
 */
const tickOf = (value: number): Tick => {
  if (!isTick(value)) {
    throw new Error(`Proven tick was not a tick: ${String(value)}`);
  }
  return value;
};

/**
 * Brands a duration expansion arithmetic has proven positive.
 */
const durationOf = (value: number): DurationTicks => {
  if (!isDurationTicks(value)) {
    throw new Error(`Proven duration was not a duration: ${String(value)}`);
  }
  return value;
};

/**
 * A track index within the eight.
 */
const trackIndexOf = (value: number): TrackIndex => {
  const parsed = parseTrackIndex(value);
  if (E.isLeft(parsed)) {
    throw new Error(`Proven track index was not one: ${String(value)}`);
  }
  return parsed.right;
};

/**
 * The whole arrangement as placements. Ids are `p-1`, `p-2`, and so on in
 * expansion order — section by section, track by track, then by start —
 * so importing the same song always assigns the same ids, whatever order
 * its object keys were stated in. They are a project detail and never
 * appear in JSON; an edit in the app keeps the ids it has, and a later
 * import is a new project, not the same one renamed.
 */
const definitionPlacements = (
  document: SongDocument,
): readonly (readonly Placement[])[] => {
  const bar = barTicks(document.timeSignature);
  const perSection = document.sections.map((section) =>
    document.tracks.flatMap((track, trackIndex) =>
      expandTrack(document, section, 0, trackIndex, track.id),
    ),
  );
  const counts = perSection.map((pieces) => pieces.length);
  return perSection.map((pieces, sectionIndex) =>
    pieces.map((piece, index) => {
      const before = counts.slice(0, sectionIndex).reduce((total, n) => total + n, 0);
      const id = `p-${String(before + index + 1)}`;
      if (!isIdentifier(id)) {
        throw new Error(`Placement id was not an identifier: ${id}`);
      }
      return {
        id,
        track: trackIndexOf(piece.track),
        clip: piece.clip,
        start: tickOf(piece.startBar * bar),
        offset: tickOf(piece.offsetBars * bar),
        length: durationOf(piece.lengthBars * bar),
      };
    }),
  );
};

/** A generated section or instance id. */
const generatedId = (prefix: string, index: number): Identifier => {
  const id = `${prefix}-${String(index + 1)}`;
  if (!isIdentifier(id)) {
    throw new Error(`Generated id was not an identifier: ${id}`);
  }
  return id;
};

/**
 * The slot a preset name takes: its catalog place, or its place among the
 * custom presets sorted by name, beyond the factory set. Sorted, so the
 * project does not depend on key order.
 */
const presetSlotOf = (
  catalog: FactoryPresetCatalog,
  document: SongDocument,
  name: Identifier,
): PresetSlot => {
  const factory = catalog.presets.findIndex((preset) => preset.name === name);
  const custom = [...document.presets]
    .toSorted((a, b) => (a.name < b.name ? -1 : 1))
    .findIndex((preset) => preset.name === name);
  const slot = factory >= 0 ? factory : FACTORY_PRESET_SLOTS + custom;
  if (!isPresetSlot(slot)) {
    throw new Error(`Proven preset slot was not one: ${String(slot)}`);
  }
  return slot;
};

/**
 * All 256 preset slots: the injected factory catalog, empty factory slots
 * beyond it, custom presets sorted by name from slot 64, and the rest
 * empty.
 */
const presetSlots = (
  catalog: FactoryPresetCatalog,
  document: SongDocument,
): readonly PresetSlotState[] => {
  const custom = [...document.presets].toSorted((a, b) => (a.name < b.name ? -1 : 1));
  return Array.from({ length: PRESET_SLOT_COUNT }, (_, slot) => {
    const preset =
      slot < FACTORY_PRESET_SLOTS ? catalog.presets[slot] : custom[slot - FACTORY_PRESET_SLOTS];
    return preset === undefined ? { kind: 'empty' as const } : { kind: 'occupied' as const, preset };
  });
};

/**
 * An id for a padded track position that no listed or padded track has:
 * `track-2`, or `track-2-2` where the author took the plain name.
 */
const paddedId = (position: number, taken: readonly string[], attempt: number): Identifier => {
  const candidate =
    attempt === 1 ? `track-${String(position + 1)}` : `track-${String(position + 1)}-${String(attempt)}`;
  if (taken.includes(candidate)) {
    return paddedId(position, taken, attempt + 1);
  }
  if (!isIdentifier(candidate)) {
    throw new Error(`Padded track id was not an identifier: ${candidate}`);
  }
  return candidate;
};

/**
 * The eight tracks of the project: the listed ones in order, preset names
 * resolved to slots, and unlisted positions as empty chip tracks of role
 * `other` on slot 0 with default mixer settings. A padded track is never
 * a drum track, because a song may have none and import does not invent
 * one.
 */
const tracks = (catalog: FactoryPresetCatalog, document: SongDocument): readonly Track[] => {
  const listed = document.tracks.map((track, index): Track =>
    track.voice.kind === 'drums'
      ? {
          kind: 'drums',
          index: trackIndexOf(index),
          id: track.id,
          name: track.name,
          mixer: track.mixer,
        }
      : {
          kind: 'chip',
          index: trackIndexOf(index),
          id: track.id,
          name: track.name,
          role: track.voice.role,
          preset: presetSlotOf(catalog, document, track.voice.preset),
          mixer: track.mixer,
        },
  );
  const slotZero = 0;
  if (!isPresetSlot(slotZero)) {
    throw new Error('Slot zero was not a preset slot');
  }
  return Array.from({ length: TRACK_COUNT - listed.length }, (_, extra) => extra).reduce<
    readonly Track[]
  >(
    (all) => {
      const position = all.length;
      return [
        ...all,
        {
          kind: 'chip',
          index: trackIndexOf(position),
          id: paddedId(position, all.map((track) => track.id), 1),
          name: O.none,
          role: 'other',
          preset: slotZero,
          mixer: defaultMixer(),
        },
      ];
    },
    listed,
  );
};

/**
 * A stated chord bar as one slot per beat, as import stores it: a one-slot
 * bar states its slot on the first beat and continues it, so the chord
 * lane has one shape whatever spelling the author used.
 */
const beatSlots = (document: SongDocument, bar: readonly ChordSlot[]): readonly ChordSlot[] => {
  const only = bar[0];
  return bar.length === 1 && only !== undefined
    ? [
        only,
        ...Array.from(
          { length: document.timeSignature.numerator - 1 },
          (): ChordSlot => ({ kind: 'continuation' }),
        ),
      ]
    : bar;
};

/**
 * A document with no errors as a project, through `createProject` as the
 * final gate. A domain refusal here is unreachable by design and is
 * reported as data naming itself a bug, never thrown at a shell.
 */
const toProject = (
  catalog: FactoryPresetCatalog,
  document: SongDocument,
  clips: readonly Clip[],
  chords: readonly Option<readonly (readonly ChordSlot[])[]>[],
): ParseResult<SongError, Project> => {
  const project = createProject({
    title: document.title,
    author: document.author,
    comment: document.comment,
    tempo: document.tempo,
    timeSignature: document.timeSignature,
    key: document.key,
    swing: document.swing,
    drumKit: document.drumKit,
    tracks: tracks(catalog, document),
    clips: [...clips].toSorted((a, b) => (a.id < b.id ? -1 : 1)),
    sectionDefinitions: document.sections.map((section, index) => ({
      id: generatedId('section', index),
      name: section.name,
      bars: section.bars,
      chords: O.map((bars: readonly (readonly ChordSlot[])[]) =>
        bars.map((bar) => beatSlots(document, bar)),
      )(chords[index] ?? O.none),
      placements: definitionPlacements(document)[index] ?? [],
    })),
    sequence: (O.isSome(document.sequence)
      ? document.sequence.value
      : document.sections.map((section) => ({
          path: section.path,
          section: section.name,
          name: O.none,
          overrides: [],
          silencedTracks: [],
        }))
    ).map((instance, index) => ({
      id: generatedId('instance', index),
      section: generatedId(
        'section',
        document.sections.findIndex((section) => section.name === instance.section),
      ),
      name: instance.name,
      overrides: instance.overrides.map((override) => ({
        track: trackIndexOf(document.tracks.findIndex((track) => track.id === override.track)),
        bar: override.bar,
        clip: override.clip,
      })),
      silencedTracks: instance.silencedTracks.map((track) =>
        trackIndexOf(document.tracks.findIndex((candidate) => candidate.id === track)),
      ),
    })),
    scenes: document.scenes.map((scene) => ({
      name: scene.name,
      clips: scene.clips
        .map((assignment) => ({
          track: trackIndexOf(document.tracks.findIndex((track) => track.id === assignment.track)),
          clip: assignment.clip,
        }))
        .toSorted((a, b) => a.track - b.track),
    })),
    presets: presetSlots(catalog, document),
    effects: document.effects,
  });
  return E.isRight(project)
    ? project
    : E.left([semanticError('document', { kind: 'domain-rejected', error: project.left })]);
};

/**
 * A structurally sound document through notation, semantics, expansion,
 * and the domain gate. Notation token syntax is structural: where any of
 * it fails, the notation errors are the answer and whole-song semantics
 * do not run on music that does not read. Otherwise every semantic error
 * is collected together.
 */
const importDocument = (
  catalog: FactoryPresetCatalog,
  document: SongDocument,
): ParseResult<SongError, Project> => {
  const clips = document.clips.map((clip) => readClip(document, clip));
  const chords = document.sections.map((section) => readChords(document, section));
  const notationErrors = [
    ...clips.flatMap((clip) => (E.isLeft(clip) ? clip.left : [])),
    ...chords.flatMap((stated) => (O.isSome(stated) && E.isLeft(stated.value) ? stated.value.left : [])),
  ];
  if (notationErrors.some((error) => error.layer === 'structural')) {
    const first = notationErrors[0];
    if (first === undefined) {
      throw new Error('Structural notation errors were empty');
    }
    return E.left([first, ...notationErrors.slice(1)]);
  }
  const errors = semanticErrors(catalog, document, clips, chords);
  const first = errors[0];
  if (first !== undefined) {
    return E.left([first, ...errors.slice(1)]);
  }
  return toProject(
    catalog,
    document,
    clips.flatMap((clip) => (E.isRight(clip) ? [clip.right] : [])),
    chords.map((stated) =>
      O.isSome(stated) && E.isRight(stated.value) ? O.some(stated.value.right) : O.none,
    ),
  );
};

/**
 * Imports an already-decoded JSON value: structural shape, notation,
 * whole-song semantics, expansion to free placements, and the domain
 * gate. The factory preset catalog is injected because the 64 factory
 * presets are M2; see {@link FactoryPresetCatalog}.
 *
 * A value has already lost what only bytes can say — duplicate keys, the
 * 4 MiB bound, UTF-8 — so a shell reading a file uses
 * {@link parseJsonSongBytes}. This entry point is for a shell that
 * already holds a value, and for fuzzing the layers past syntax.
 */
export const parseJsonSongValue = (
  catalog: FactoryPresetCatalog,
  value: unknown,
): ParseResult<SongError, Project> => {
  if (!isRecord(value)) {
    return E.left([
      syntaxError('document', { kind: 'document-not-object', found: jsonTypeName(value) }),
    ]);
  }
  const document = parseSongDocument(value);
  return E.isRight(document) ? importDocument(catalog, document.right) : document;
};

/**
 * Imports a JSON song file whole: the syntax layer of
 * `docs/json-format.md` section 8 (at most 4 MiB, UTF-8, one object, no
 * duplicate keys), then structure, notation, semantics, and expansion.
 * Pure: bytes in, a project or every error out, no file system.
 */
export const parseJsonSongBytes = (
  catalog: FactoryPresetCatalog,
  bytes: Uint8Array,
): ParseResult<SongError, Project> => {
  const document = parseJsonDocument(bytes);
  return E.isRight(document) ? parseJsonSongValue(catalog, document.right) : document;
};

/**
 * Imports a JSON song stated as text, through the bytes entry point so
 * the size bound and duplicate keys are judged exactly as in a file.
 */
export const parseJsonSongText = (
  catalog: FactoryPresetCatalog,
  text: string,
): ParseResult<SongError, Project> => parseJsonSongBytes(catalog, new TextEncoder().encode(text));
