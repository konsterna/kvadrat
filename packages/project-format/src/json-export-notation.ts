import type { ChordSlot, ChordSymbol, Key, PitchClass, TimeSignature } from '@kvadrat/domain/music';
import { barTicks, DRUM_SOUNDS, isPitchClass } from '@kvadrat/domain/music';
import type { Clip, Note, Project } from '@kvadrat/domain/project';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { JsonExportError } from './json-export-errors.ts';
import { fieldPath } from './json-errors.ts';
import { fractionSpellingOf, NOTATION_DURATIONS } from './musical-names.ts';

/**
 * The notation half of JSON export: notes, drums, chords, and names
 * rendered from domain data, or every reason a clip cannot be spelled.
 * Nothing here quantizes; loss is a separate, explicit transform in
 * `json-export.ts`, so a rendering that succeeds is exact.
 */

/** The first difference that decides an order, for sort comparators. */
export const compareNumbers = (...differences: readonly number[]): number =>
  differences.find((difference) => difference !== 0) ?? 0;

/** The most characters one clip's note notation states, as the schema caps it. */
export const MAX_NOTE_NOTATION = 10000;

/** The most pitches one JSON chord holds. */
const MAX_CHORD_PITCHES = 8;

/** Whether pitch classes are spelled with sharps, or a flat key's Bb, Eb, and Ab. */
type Spelling = 'sharps' | 'flat-key';

/** Pitch class names with sharps, C first. */
const SHARP_NAMES: readonly string[] = [
  'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B',
];

/**
 * Pitch class names in a flat key: sharps except `Bb`, `Eb`, and `Ab`,
 * exactly as `docs/json-format.md` section 4 states. `C#` and `F#` stay
 * sharps; the rule names three flats, not a flat for every black key.
 */
const FLAT_KEY_NAMES: readonly string[] = [
  'C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B',
];

/** One canonical key name and whether its signature is flat. */
type KeyName = { readonly name: string; readonly spelling: Spelling };

/**
 * The canonical name of every key, by root pitch class. The domain keeps
 * only the sounding root, so export chooses once: the ordinary signature
 * (`Db major`, not `C# major`; `F# major` over `Gb major` at six
 * accidentals either way; `Eb minor` over `D# minor`). A key is a flat
 * key for note spelling exactly when its canonical signature has flats.
 */
const KEY_NAMES: Readonly<Record<Key['mode'], readonly KeyName[]>> = {
  major: [
    { name: 'C', spelling: 'sharps' }, { name: 'Db', spelling: 'flat-key' },
    { name: 'D', spelling: 'sharps' }, { name: 'Eb', spelling: 'flat-key' },
    { name: 'E', spelling: 'sharps' }, { name: 'F', spelling: 'flat-key' },
    { name: 'F#', spelling: 'sharps' }, { name: 'G', spelling: 'sharps' },
    { name: 'Ab', spelling: 'flat-key' }, { name: 'A', spelling: 'sharps' },
    { name: 'Bb', spelling: 'flat-key' }, { name: 'B', spelling: 'sharps' },
  ],
  minor: [
    { name: 'C', spelling: 'flat-key' }, { name: 'C#', spelling: 'sharps' },
    { name: 'D', spelling: 'flat-key' }, { name: 'Eb', spelling: 'flat-key' },
    { name: 'E', spelling: 'sharps' }, { name: 'F', spelling: 'flat-key' },
    { name: 'F#', spelling: 'sharps' }, { name: 'G', spelling: 'flat-key' },
    { name: 'G#', spelling: 'sharps' }, { name: 'A', spelling: 'sharps' },
    { name: 'Bb', spelling: 'flat-key' }, { name: 'B', spelling: 'sharps' },
  ],
};

/** The canonical key entry of a stated key. */
const keyNameOf = (key: Key): KeyName => {
  const entry = KEY_NAMES[key.mode][key.root];
  if (entry === undefined) {
    throw new Error('A pitch class had no key name');
  }
  return entry;
};

/** A stated key as JSON spells it: `"Bb major"`, `"F# minor"`. */
export const renderKey = (key: Key): string => `${keyNameOf(key).name} ${key.mode}`;

/** How a song spells pitch classes: its key's, sharps when no key is stated. */
const spellingOf = (key: Option<Key>): Spelling =>
  O.isSome(key) ? keyNameOf(key.value).spelling : 'sharps';

/** One pitch class by name under a spelling. */
const pitchClassName = (spelling: Spelling, pitchClass: PitchClass): string => {
  const name = (spelling === 'flat-key' ? FLAT_KEY_NAMES : SHARP_NAMES)[pitchClass];
  if (name === undefined) {
    throw new Error('A pitch class had no name');
  }
  return name;
};

/** One pitch in scientific pitch notation, `C4` middle C. */
const pitchName = (spelling: Spelling, pitch: number): string => {
  const pitchClass = pitch % 12;
  if (!isPitchClass(pitchClass)) {
    throw new Error('A pitch had no pitch class');
  }
  return `${pitchClassName(spelling, pitchClass)}${String(Math.floor(pitch / 12) - 1)}`;
};

/**
 * Whether a span is spellable. Since format 0.2 (ADR 0048) a span
 * states itself as a fraction of a whole note where no named
 * duration spells it, so every positive whole number of ticks is
 * spellable; before 0.2 only sums of the named durations were, and
 * the unspellable span was an export refusal this function named.
 */
export const isSpellableSpan = (ticks: number): boolean =>
  Number.isSafeInteger(ticks) && ticks > 0;

/**
 * Duration ticks in the order a decomposition prefers them: a whole note
 * before a dotted whole, so two bars of 4/4 are two whole notes, and
 * straight values before the triplets beside them.
 */
const DURATION_PREFERENCE: readonly number[] = [
  1920, 1440, 960, 720, 640, 480, 360, 320, 240, 180, 160, 120, 90, 80, 60, 2880,
];

/**
 * The spelling of one duration: its named spelling where the table
 * states it, otherwise its fraction of a whole note (ADR 0048).
 */
const durationSpelling = (ticks: number): string => {
  const duration = NOTATION_DURATIONS.find((candidate) => candidate.ticks === ticks);
  return duration === undefined ? fractionSpellingOf(ticks) : duration.spelling;
};

/**
 * A span as named durations alone, where a full named decomposition
 * exists: itself where one duration states it, otherwise the
 * preferred named duration that leaves a named rest. Absent where
 * the span needs its fraction spelling.
 */
const namedDecomposition = (ticks: number): readonly number[] | undefined => {
  if (NOTATION_DURATIONS.some((duration) => duration.ticks === ticks)) {
    return [ticks];
  }
  const first = DURATION_PREFERENCE.find(
    (candidate) => candidate < ticks && namedDecomposition(ticks - candidate) !== undefined,
  );
  if (first === undefined) {
    return undefined;
  }
  const rest = namedDecomposition(ticks - first);
  return rest === undefined ? undefined : [first, ...rest];
};

/**
 * A spellable span as durations: its named decomposition where one
 * exists whole, otherwise the span itself, spelled as a fraction —
 * never a named head tied to a fraction tail, which reads as two
 * ideas where one length was meant.
 */
const decompose = (ticks: number): readonly number[] =>
  namedDecomposition(ticks) ?? [ticks];

/** One notation event before durations are spelled: a token at a tick. */
type Event = { readonly token: string; readonly start: number; readonly ticks: number };

/**
 * One segment, a note or a gap, as events. It splits at bar lines where
 * every piece is still spellable, so ordinary music shows its bars, and
 * stays whole where splitting would strand an unspellable piece, because
 * exactness outranks a bar line. A note's later pieces are ties; a gap's
 * are rests.
 */
const segmentEvents = (
  bar: number,
  start: number,
  ticks: number,
  first: string,
  later: string,
): readonly Event[] => {
  const boundaries = Array.from(
    { length: Math.max(0, Math.ceil((start + ticks) / bar) - Math.floor(start / bar) - 1) },
    (_, index) => (Math.floor(start / bar) + index + 1) * bar,
  ).filter((boundary) => boundary > start && boundary < start + ticks);
  const cuts = [start, ...boundaries, start + ticks];
  const pieces = cuts.flatMap((cut, index) => {
    const next = cuts[index + 1];
    return next === undefined ? [] : [{ start: cut, ticks: next - cut }];
  });
  const spans = pieces.every((piece) => isSpellableSpan(piece.ticks))
    ? pieces
    : [{ start, ticks }];
  const events = spans.flatMap((span) =>
    decompose(span.ticks).reduce<readonly Event[]>(
      (all, duration) => [
        ...all,
        {
          token: later,
          start: (all[all.length - 1]?.start ?? span.start - duration) + (all.length === 0 ? duration : (all[all.length - 1]?.ticks ?? 0)),
          ticks: duration,
        },
      ],
      [],
    ),
  );
  return events.map((event, index) => (index === 0 ? { ...event, token: first } : event));
};

/** Events as notation text: bar lines on boundaries, inherited durations omitted. */
const renderEvents = (bar: number, events: readonly Event[]): string =>
  events
    .reduce<{ readonly parts: readonly string[]; readonly previous: Option<number> }>(
      (state, event) => ({
        parts: [
          ...state.parts,
          ...(event.start > 0 && event.start % bar === 0 ? ['|'] : []),
          O.isSome(state.previous) && state.previous.value === event.ticks
            ? event.token
            : `${event.token} ${durationSpelling(event.ticks)}`,
        ],
        previous: O.some(event.ticks),
      }),
      { parts: [], previous: O.none },
    )
    .parts.join(' ');

/** Notes starting together, in start order, pitches ascending inside a group. */
export type NoteGroup = { readonly start: number; readonly notes: readonly Note[] };

/** A clip's notes grouped by start. */
export const noteGroups = (notes: readonly Note[]): readonly NoteGroup[] =>
  [...notes]
    .toSorted((a, b) => compareNumbers(a.start - b.start, a.pitch - b.pitch))
    .reduce<readonly NoteGroup[]>((groups, note) => {
      const last = groups[groups.length - 1];
      return last?.start === note.start
        ? [...groups.slice(0, -1), { start: last.start, notes: [...last.notes, note] }]
        : [...groups, { start: note.start, notes: [note] }];
    }, []);

/** The tick a group stops sounding, its longest note's end. */
const groupEnd = (group: NoteGroup): number =>
  group.notes.reduce((end, note) => Math.max(end, note.start + note.duration), group.start);

/** Distinct values, in first-stated order. */
const distinct = (values: readonly number[]): readonly number[] =>
  values.filter((value, index) => values.indexOf(value) === index);

/** A rendered clip content, or every reason it cannot be spelled. */
export type Rendered<T> = {
  readonly errors: readonly JsonExportError[];
  readonly value: Option<T>;
};

/**
 * One note clip as notation. Representable is exactly what the notation
 * can say: events one at a time, a chord of at most eight distinct
 * pitches sharing a duration and velocity, and every note and gap a sum
 * of legal durations. Every offending group and span is listed.
 */
export const renderNoteClip = (
  signature: TimeSignature,
  key: Option<Key>,
  clip: Extract<Clip, { readonly kind: 'note' }>,
): Rendered<string> => {
  const path = fieldPath('clips', clip.id);
  const bar = barTicks(signature);
  const clipTicks = clip.bars * bar;
  const groups = noteGroups(clip.notes);
  /** One refusal at this clip. */
  const error = (detail: JsonExportError['detail']): JsonExportError => ({ path, detail });
  const groupErrors = groups.flatMap((group) => [
    ...(distinct(group.notes.map((note) => note.duration)).length > 1 ||
    distinct(group.notes.map((note) => note.velocity)).length > 1
      ? [error({ kind: 'chord-notes-differ' as const, start: group.start })]
      : []),
    ...distinct(
      group.notes
        .filter(
          (note, index) => group.notes.findIndex((other) => other.pitch === note.pitch) !== index,
        )
        .map((note) => note.pitch),
    ).map((pitch) => error({ kind: 'duplicate-pitch' as const, start: group.start, pitch })),
    ...(group.notes.length > MAX_CHORD_PITCHES
      ? [
          error({
            kind: 'chord-too-many-pitches' as const,
            start: group.start,
            count: group.notes.length,
            max: MAX_CHORD_PITCHES,
          }),
        ]
      : []),
  ]);
  const overlapErrors = groups.flatMap((group, index) => {
    const next = groups[index + 1];
    return next !== undefined && next.start < groupEnd(group)
      ? [
          error({
            kind: 'notes-overlap' as const,
            firstStart: group.start,
            firstEnd: groupEnd(group),
            secondStart: next.start,
          }),
        ]
      : [];
  });
  const gaps: readonly { readonly start: number; readonly ticks: number }[] = [
    ...(groups[0] !== undefined && groups[0].start > 0
      ? [{ start: 0, ticks: groups[0].start }]
      : groups.length === 0
        ? [{ start: 0, ticks: clipTicks }]
        : []),
    ...groups.flatMap((group, index) => {
      const next = groups[index + 1];
      const end = groupEnd(group);
      return next !== undefined && next.start > end
        ? [{ start: end, ticks: next.start - end }]
        : [];
    }),
    ...(() => {
      const last = groups[groups.length - 1];
      return last !== undefined && groupEnd(last) < clipTicks
        ? [{ start: groupEnd(last), ticks: clipTicks - groupEnd(last) }]
        : [];
    })(),
  ];
  // Every span is spellable since format 0.2 (fraction durations,
  // ADR 0048), so no span error exists here any more; the refusals
  // that remain are the chord and overlap rules above.
  const errors = [...groupErrors, ...overlapErrors];
  if (errors.length > 0) {
    return { errors, value: O.none };
  }
  const spelling = spellingOf(key);
  const segments = [
    ...gaps.map((gap) => ({ ...gap, events: segmentEvents(bar, gap.start, gap.ticks, '.', '.') })),
    ...groups.map((group) => {
      const note = group.notes[0];
      if (note === undefined) {
        throw new Error('A note group was empty');
      }
      const token =
        group.notes.map((pitched) => pitchName(spelling, pitched.pitch)).join('+') +
        (note.velocity === 100 ? '' : `!${String(note.velocity)}`);
      return {
        start: group.start,
        ticks: note.duration,
        events: segmentEvents(bar, group.start, note.duration, token, '-'),
      };
    }),
  ].toSorted((a, b) => a.start - b.start);
  const text = renderEvents(bar, segments.flatMap((segment) => segment.events));
  return text.length > MAX_NOTE_NOTATION
    ? {
        errors: [
          error({
            kind: 'note-notation-too-long',
            characters: text.length,
            max: MAX_NOTE_NOTATION,
          }),
        ],
        value: O.none,
      }
    : { errors: [], value: O.some(text) };
};

/**
 * The step text of a drum velocity (ADR 0048): the level character
 * alone at exactly ghost 55, normal 100, or accent 127, and the
 * nearest level's character with a `!velocity` suffix at any other
 * velocity, so every velocity states exactly. Nearest is the lossy
 * rule's own: the level the explicit lossy export would have chosen.
 */
const stepTextOf = (velocity: number): string => {
  const nearest = [55, 100, 127].reduce((best, level) =>
    Math.abs(level - velocity) < Math.abs(best - velocity) ? level : best,
  );
  const character = nearest === 127 ? '>' : nearest === 100 ? 'x' : 'o';
  return velocity === nearest ? character : `${character}!${String(velocity)}`;
};

/**
 * One drum clip as step lanes in kit layout order. A lane is sixteenths
 * unless a hit needs thirty-seconds, one string where every bar repeats,
 * and an empty clip is one silent lane, because a drum clip states at
 * least one sound and silence is what it holds.
 */
export const renderDrumClip = (
  signature: TimeSignature,
  clip: Extract<Clip, { readonly kind: 'drum' }>,
): Rendered<Readonly<Record<string, string | readonly string[]>>> => {
  const path = fieldPath('clips', clip.id);
  const bar = barTicks(signature);
  const hits = [...clip.hits].toSorted(
    (a, b) =>
      compareNumbers(DRUM_SOUNDS.indexOf(a.sound) - DRUM_SOUNDS.indexOf(b.sound), a.start - b.start),
  );
  const errors: readonly JsonExportError[] = hits.flatMap((hit, index) => [
    ...(hit.start % 60 !== 0
      ? [{ path, detail: { kind: 'drum-hit-off-grid' as const, sound: hit.sound, start: hit.start } }]
      : []),
    ...(hits[index - 1]?.sound === hit.sound && hits[index - 1]?.start === hit.start
      ? [{ path, detail: { kind: 'duplicate-drum-hit' as const, sound: hit.sound, start: hit.start } }]
      : []),
  ]);
  if (errors.length > 0) {
    return { errors, value: O.none };
  }
  /** One sound as a step lane: one token per step, suffix included. */
  const lane = (sound: (typeof DRUM_SOUNDS)[number]): string | readonly string[] => {
    const stated = hits.filter((hit) => hit.sound === sound);
    const byStart = new Map<number, (typeof stated)[number]>(stated.map((hit) => [hit.start, hit]));
    const step = stated.every((hit) => hit.start % 120 === 0) ? 120 : 60;
    const bars = Array.from({ length: clip.bars }, (_, barIndex) =>
      Array.from({ length: bar / step }, (_, index) => {
        const hit = byStart.get(barIndex * bar + index * step);
        return hit === undefined ? '.' : stepTextOf(hit.velocity);
      }).join(''),
    );
    const first = bars[0] ?? '';
    return bars.every((text) => text === first) ? first : bars;
  };
  const sounds = DRUM_SOUNDS.filter((sound) => hits.some((hit) => hit.sound === sound));
  return {
    errors: [],
    value: O.some(
      Object.fromEntries((sounds.length === 0 ? ['kick' as const] : sounds).map((sound) => [sound, lane(sound)])),
    ),
  };
};

/** One resolved chord state: a symbol, or no chord. */
type ChordState = Exclude<ChordSlot, { readonly kind: 'continuation' }>;

/** Whether two chord states are the same state, slash bass included. */
const sameChord = (a: ChordState, b: ChordState): boolean =>
  a.kind === 'no-chord' && b.kind === 'no-chord'
    ? true
    : a.kind === 'chord' &&
      b.kind === 'chord' &&
      a.chord.root === b.chord.root &&
      a.chord.quality === b.chord.quality &&
      O.isSome(a.chord.bass) === O.isSome(b.chord.bass) &&
      (!O.isSome(a.chord.bass) || !O.isSome(b.chord.bass) || a.chord.bass.value === b.chord.bass.value);

/** One chord symbol as JSON spells it, the plain triad with no suffix. */
const renderChordSymbol = (spelling: Spelling, chord: ChordSymbol): string =>
  pitchClassName(spelling, chord.root) +
  (chord.quality === 'major' ? '' : chord.quality) +
  (O.isSome(chord.bass) ? `/${pitchClassName(spelling, chord.bass.value)}` : '');

/** One chord state stated outright. */
const renderChordState = (spelling: Spelling, state: ChordState): string =>
  state.kind === 'no-chord' ? 'N.C.' : renderChordSymbol(spelling, state.chord);

/**
 * Every section's chords as bar strings, absent where a section states
 * none. The domain lane is resolved per beat first, then spelled
 * canonically (`docs/json-format.md` section 11): a bar under one chord
 * is one slot, `"."` where that chord already continues, and any other
 * bar states every beat with `"."` where the chord does not change. The
 * original continuation spelling is therefore not preserved; the chord
 * on every beat is.
 */
export const renderChords = (
  project: Project,
): readonly Option<readonly string[]>[] => {
  const spelling = spellingOf(project.key);
  return project.sectionDefinitions.reduce<{
    readonly carried: Option<ChordState>;
    readonly sections: readonly Option<readonly string[]>[];
  }>(
    (state, section) => {
      if (O.isNone(section.chords)) {
        return { carried: O.none, sections: [...state.sections, O.none] };
      }
      const rendered = section.chords.value.reduce<{
        readonly carried: Option<ChordState>;
        readonly bars: readonly string[];
      }>(
        (barState, bar) => {
          const only = bar[0];
          const slots =
            bar.length === 1 && only !== undefined
              ? [
                  only,
                  ...Array.from(
                    { length: project.timeSignature.numerator - 1 },
                    (): ChordSlot => ({ kind: 'continuation' }),
                  ),
                ]
              : bar;
          const beats = slots.reduce<readonly ChordState[]>((all, slot) => {
            const previous = all[all.length - 1] ?? (O.isSome(barState.carried) ? barState.carried.value : undefined);
            const current = slot.kind === 'continuation' ? previous : slot;
            if (current === undefined) {
              throw new Error('A valid project had a dangling chord continuation');
            }
            return [...all, current];
          }, []);
          const first = beats[0];
          if (first === undefined) {
            throw new Error('A chord bar was empty');
          }
          const last = beats[beats.length - 1] ?? first;
          const text = beats.every((beat) => sameChord(beat, first))
            ? O.isSome(barState.carried) && sameChord(barState.carried.value, first)
              ? '.'
              : renderChordState(spelling, first)
            : beats
                .map((beat, index) => {
                  const previous =
                    index === 0
                      ? barState.carried
                      : O.fromNullable(beats[index - 1]);
                  return O.isSome(previous) && sameChord(previous.value, beat)
                    ? '.'
                    : renderChordState(spelling, beat);
                })
                .join(' ');
          return { carried: O.some(last), bars: [...barState.bars, text] };
        },
        { carried: O.none, bars: [] },
      );
      return { carried: rendered.carried, sections: [...state.sections, O.some(rendered.bars)] };
    },
    { carried: O.none, sections: [] },
  ).sections;
};
