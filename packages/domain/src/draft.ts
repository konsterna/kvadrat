import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { DomainError } from './errors.ts';
import type { ChordQuality, ChordSlot, ChordSymbol, DrumSound } from './music.ts';
import { barTicks, beatTicks } from './music.ts';
import type { Identifier } from './primitives.ts';
import {
  parseBarCount,
  parseDurationTicks,
  parseIdentifier,
  parsePitch,
  parseTick,
  parseVelocity,
  PPQ,
} from './primitives.ts';
import type {
  Clip,
  DrumHit,
  Note,
  Placement,
  Project,
  ProjectData,
  SectionDefinition,
  Track,
} from './project.ts';
import { MAX_CLIP_BARS } from './project.ts';

/**
 * A draft band from a part's chord lane (ADR 0043): the first slice of
 * `docs/future.md` section 1. From one section definition's per-beat
 * chords, the project meter, and a named style, this module writes an
 * ordinary first draft - bass, arpeggio, pad, and drums, each asked
 * for by name - as normal clips placed whole inside that part. There
 * is no generated layer, no hidden state, and no format change: what
 * lands is clips a person can open, move, delete, and undo as the one
 * `generate-draft` command that made them.
 *
 * The rules it keeps, stated once here:
 *
 * - Pure and deterministic. The same project and request always write
 *   the same notes and the same identifiers; there is no clock, no
 *   randomness, and no seed, because a starting point to react to is
 *   worth more than a slot machine, and variation belongs to the
 *   person editing ordinary clips. Identifiers are the first free
 *   `draft-<n>-<part>` names in the project as it stands, so they are
 *   derived from the input, never generated from outside it.
 * - Harmony is read, never guessed. Every chord quality the model
 *   states has its intervals here, exhaustively; a slash chord puts
 *   its stated bass under the chord; a continuation carries the state
 *   before it; a no-chord beat is pitched silence, with the drums
 *   still playing, because N.C. in a pop song is usually the band
 *   dropping out over the beat, not the beat stopping. A part with no
 *   chord lane, or no chord in it, is refused by name.
 * - Tracks are found by role, never by position: the first chip track
 *   whose role is bass, arp, or pad, and the project's drum track. A
 *   part whose track does not exist is refused by name rather than
 *   written onto a track meant for something else. Clips carry no
 *   sound, as everywhere; the track a placement names owns it, so a
 *   draft sounds through whatever presets the person already chose.
 * - Nothing a person wrote is overwritten quietly. `fill-empty`
 *   refuses the whole draft when any asked-for track already holds a
 *   placement in the part; `replace` is the explicit choice, and even
 *   then only the placements on the asked-for tracks in that one part
 *   go - the clips themselves stay in the project, and every other
 *   part and track stands untouched.
 * - The meter is the project's, whole: beats are the denominator
 *   unit, a bar of one chord slot covers the bar, and every pattern
 *   is stated per beat, so 3/4 and 6/8 draft as honestly as 4/4. The
 *   tempo changes no tick, as everywhere in the model; it is playback
 *   that hears a lullaby slowly, not the notation.
 * - One clip per part, so a part past the clip limit of
 *   {@link MAX_CLIP_BARS} bars is refused by name in this slice rather
 *   than split into clips nobody asked for.
 *
 * Musical quality is a claim only ears can make. The patterns here are
 * plain, conventional, and chord-true by construction; whether they
 * are good starting points is an audition, recorded as owed in
 * `docs/verification/domain.md`, never asserted by a test.
 */

/**
 * The named feels a draft can state. A few named feels beat a parameter
 * panel: the point is something to hear and react to, not a composer.
 */
export type DraftStyle = 'technopop' | 'chiptune' | 'lullaby';

/** Every draft style, in the order screens and the CLI state them. */
export const DRAFT_STYLES: readonly DraftStyle[] = ['technopop', 'chiptune', 'lullaby'];

/** One voice of the draft band, asked for by name. */
export type DraftPart = 'bass' | 'arpeggio' | 'pad' | 'drums';

/** Every draft part, in canonical order: a request is read in this order. */
export const DRAFT_PARTS: readonly DraftPart[] = ['bass', 'arpeggio', 'pad', 'drums'];

/**
 * What a draft does about material already in the part: refuse whole
 * where an asked-for track is occupied, or replace those placements
 * because the person said so. There is no third, quieter answer.
 */
export type DraftMode = 'fill-empty' | 'replace';

/** One draft asked for whole: the part, the feel, the voices, the rule. */
export type DraftRequest = {
  readonly section: Identifier;
  readonly style: DraftStyle;
  readonly parts: readonly DraftPart[];
  readonly mode: DraftMode;
};

/**
 * The intervals of one chord quality above its root, in semitones,
 * extensions included and in chord order. Exhaustive over the model's
 * qualities: a quality added to the model is a compile error here
 * until the draft knows how it sounds, never a silent triad.
 */
export const chordIntervals = (quality: ChordQuality): readonly number[] => {
  switch (quality) {
    case 'major':
      return [0, 4, 7];
    case 'm':
      return [0, 3, 7];
    case 'maj7':
      return [0, 4, 7, 11];
    case 'm7':
      return [0, 3, 7, 10];
    case '7':
      return [0, 4, 7, 10];
    case 'm7b5':
      return [0, 3, 6, 10];
    case 'dim':
      return [0, 3, 6];
    case 'dim7':
      return [0, 3, 6, 9];
    case 'aug':
      return [0, 4, 8];
    case 'sus2':
      return [0, 2, 7];
    case 'sus4':
      return [0, 5, 7];
    case '6':
      return [0, 4, 7, 9];
    case 'm6':
      return [0, 3, 7, 9];
    case '9':
      return [0, 4, 7, 10, 14];
    case 'm9':
      return [0, 3, 7, 10, 14];
    case 'maj9':
      return [0, 4, 7, 11, 14];
    case 'add9':
      return [0, 4, 7, 14];
    case '5':
      return [0, 7];
    case 'mMaj7':
      return [0, 3, 7, 11];
  }
};

/** Unwraps a value proven by construction; the throw is a programmer bug. */
const proven = <T>(either: Either<unknown, T>): T => {
  if (E.isLeft(either)) {
    throw new Error(`Proven draft value was rejected: ${JSON.stringify(either.left)}`);
  }
  return either.right;
};

/** One beat of the part: where it stands, and the chord over it, if any. */
type DraftBeat = {
  readonly bar: number;
  readonly beat: number;
  readonly start: number;
  readonly chord: Option<ChordSymbol>;
};

/** The slots of one bar read per beat: one slot covers the bar whole. */
const beatSlots = (beatsPerBar: number, bar: readonly ChordSlot[]): readonly ChordSlot[] =>
  bar.length === 1
    ? Array.from({ length: beatsPerBar }, (_, index) =>
        index === 0 ? (bar[0] ?? { kind: 'no-chord' }) : { kind: 'continuation' },
      )
    : bar;

/** The state one slot leaves standing, given the state before it. */
const slotState = (carrying: Option<ChordSymbol>, slot: ChordSlot): Option<ChordSymbol> => {
  switch (slot.kind) {
    case 'chord':
      return O.some(slot.chord);
    case 'continuation':
      return carrying;
    case 'no-chord':
      return O.none;
  }
};

/**
 * The part's chord lane resolved to one state per beat. The definition
 * is self-contained (its first slot is never a continuation), so the
 * chain starts from no chord and means the same wherever the part is
 * sequenced.
 */
const beatsOf = (
  project: Project,
  chords: readonly (readonly ChordSlot[])[],
): readonly DraftBeat[] => {
  const beat = beatTicks(project.timeSignature);
  const bar = barTicks(project.timeSignature);
  return chords.reduce<{
    readonly carrying: Option<ChordSymbol>;
    readonly beats: readonly DraftBeat[];
  }>(
    (fold, chordBar, barIndex) =>
      beatSlots(project.timeSignature.numerator, chordBar).reduce(
        (barFold, slot, beatIndex) => {
          const state = slotState(barFold.carrying, slot);
          return {
            carrying: state,
            beats: [
              ...barFold.beats,
              {
                bar: barIndex,
                beat: beatIndex,
                start: barIndex * bar + beatIndex * beat,
                chord: state,
              },
            ],
          };
        },
        fold,
      ),
    { carrying: O.none, beats: [] },
  ).beats;
};

/** One note, from ticks and a pitch the patterns keep inside the clip. */
const note = (pitch: number, start: number, duration: number, velocity: number): Note => ({
  pitch: proven(parsePitch(pitch)),
  start: proven(parseTick(start)),
  duration: proven(parseDurationTicks(duration)),
  velocity: proven(parseVelocity(velocity)),
});

/** One drum hit at a tick. */
const hit = (sound: DrumSound, start: number, velocity: number): DrumHit => ({
  sound,
  start: proven(parseTick(start)),
  velocity: proven(parseVelocity(velocity)),
});

/**
 * A chord's root placed in one register: roots above F sharp step down
 * an octave, so a voicing stays in its register instead of climbing
 * with the alphabet.
 */
const rootPitch = (base: number, chord: ChordSymbol): number =>
  base + chord.root - (chord.root > 6 ? 12 : 0);

/** The pitch the bass plays: the slash bass where stated, else the root. */
const bassPitch = (chord: ChordSymbol): number =>
  36 + (O.isSome(chord.bass) ? chord.bass.value : chord.root);

/** Steps of one beat at a subdivision, as offsets in ticks. */
const stepsOf = (beat: number, step: number): readonly number[] =>
  Array.from({ length: Math.max(1, Math.round(beat / step)) }, (_, index) => index * step);

/**
 * The bass of one beat. Technopop and chiptune drive in octaves - the
 * technopop bass on every eighth, the chiptune bass bouncing root and
 * octave on sixteenths the way a tracker channel does - and a lullaby
 * states the root once and lets it ring.
 */
const bassBeat = (
  style: DraftStyle,
  beat: number,
  standing: DraftBeat,
  chord: ChordSymbol,
): readonly Note[] => {
  const root = bassPitch(chord);
  switch (style) {
    case 'technopop':
      return stepsOf(beat, PPQ / 2).map((offset, index) =>
        note(index % 2 === 0 ? root : root + 12, standing.start + offset, PPQ / 2 - 30, index % 2 === 0 ? 112 : 92),
      );
    case 'chiptune':
      return stepsOf(beat, PPQ / 4).map((offset, index) =>
        note(index % 4 === 2 ? root + 12 : root, standing.start + offset, PPQ / 4 - 20, index % 2 === 0 ? 108 : 84),
      );
    case 'lullaby':
      // Stated per chord span in clipFor, never per beat.
      return [];
  }
};

/**
 * The arpeggio of one beat: chord tones in order, the octave root
 * closing the cycle. Technopop runs sixteenths upward, chiptune runs
 * them up and back down the tracker way, and a lullaby walks eighths.
 */
const arpeggioBeat = (
  style: DraftStyle,
  beat: number,
  standing: DraftBeat,
  chord: ChordSymbol,
): readonly Note[] => {
  const base = rootPitch(72, chord);
  const tones = [...chordIntervals(chord.quality).map((interval) => base + interval), base + 12];
  const cycle = style === 'chiptune' ? [...tones, ...[...tones].reverse().slice(1, -1)] : tones;
  const step = style === 'lullaby' ? PPQ / 2 : PPQ / 4;
  const before = Math.round(standing.start / step);
  return stepsOf(beat, step).map((offset, index) =>
    note(
      cycle[(before + index) % cycle.length] ?? base,
      standing.start + offset,
      step - 20,
      style === 'lullaby' ? 68 : index % 4 === 0 ? 96 : 80,
    ),
  );
};

/** Consecutive beats under one chord state, as one span to sustain. */
type ChordSpan = { readonly start: number; readonly beats: number; readonly chord: ChordSymbol };

/** The part's chord spans: a held chord is one span, silence none. */
const spansOf = (beat: number, beats: readonly DraftBeat[]): readonly ChordSpan[] =>
  beats.reduce<readonly ChordSpan[]>((spans, standing) => {
    if (O.isNone(standing.chord)) {
      return spans;
    }
    const chord = standing.chord.value;
    const last = spans[spans.length - 1];
    if (
      last?.chord.root === chord.root &&
      last.chord.quality === chord.quality &&
      (O.isSome(last.chord.bass) ? last.chord.bass.value : -1) ===
        (O.isSome(chord.bass) ? chord.bass.value : -1) &&
      last.start + last.beats * beat === standing.start
    ) {
      return [...spans.slice(0, -1), { ...last, beats: last.beats + 1 }];
    }
    return [...spans, { start: standing.start, beats: 1, chord }];
  }, []);

/**
 * The pad of the part: every chord tone sustained across its span, a
 * breath before the next chord. Chiptune states the same voicing
 * quieter and shorter, because a chip pad that never lets go eats the
 * arpeggio; a lullaby lets it ring nearly whole.
 */
const padNotes = (style: DraftStyle, beat: number, beats: readonly DraftBeat[]): readonly Note[] =>
  spansOf(beat, beats).flatMap((span) => {
    const base = rootPitch(60, span.chord);
    const length = span.beats * beat;
    const held = style === 'chiptune' ? Math.max(beat, length - beat / 2) : length - 60;
    return chordIntervals(span.chord.quality).map((interval) =>
      note(base + interval, span.start, held, style === 'lullaby' ? 56 : 68),
    );
  });

/**
 * The drums of one beat, stated per beat so any meter drafts whole.
 * Technopop is four on the floor wherever the floor is: kick on every
 * beat, clap on the odd beats, open hat on the offbeat. Chiptune is a
 * pop band in noise: kick on the first and middle beats, snare on the
 * odd beats, hats through, a crash where the part begins. A lullaby
 * keeps time and no more: a rim at the bar, shaker on the beats.
 */
const drumBeat = (
  style: DraftStyle,
  beat: number,
  beatsPerBar: number,
  standing: DraftBeat,
): readonly DrumHit[] => {
  const at = standing.start;
  const odd = standing.beat % 2 === 1;
  switch (style) {
    case 'technopop':
      return [
        hit('kick', at, 118),
        ...(odd ? [hit('clap', at, 104)] : []),
        hit('open-hat', at + beat / 2, 78),
        ...stepsOf(beat, PPQ / 4)
          .filter((offset) => offset % (PPQ / 2) !== 0)
          .map((offset) => hit('hat', at + offset, 52)),
      ];
    case 'chiptune':
      return [
        ...(standing.bar === 0 && standing.beat === 0 ? [hit('crash', at, 100)] : []),
        ...(standing.beat === 0 || standing.beat === Math.floor(beatsPerBar / 2)
          ? [hit('kick', at, 116)]
          : []),
        ...(odd ? [hit('snare', at, 110)] : []),
        ...stepsOf(beat, PPQ / 2).map((offset, index) => hit('hat', at + offset, index === 0 ? 76 : 58)),
      ];
    case 'lullaby':
      return [
        ...(standing.beat === 0 ? [hit('rim', at, 64)] : []),
        hit('shaker', at, 44),
      ];
  }
};

/** The track one part plays on: by role, first in track order, or none. */
const trackFor = (project: Project, part: DraftPart): Option<Track> => {
  const ordered = [...project.tracks].sort((first, second) => first.index - second.index);
  const role = part === 'arpeggio' ? 'arp' : part;
  const found =
    part === 'drums'
      ? ordered.find((track) => track.kind === 'drums')
      : ordered.find((track) => track.kind === 'chip' && track.role === role);
  return found === undefined ? O.none : O.some(found);
};

/** Every identifier the project already states, clips and placements alike. */
const takenIds = (project: Project): ReadonlySet<string> =>
  new Set<string>([
    ...project.tracks.map((track) => track.id),
    ...project.clips.map((clip) => clip.id),
    ...project.sectionDefinitions.map((section) => section.id),
    ...project.sectionDefinitions.flatMap((section) => section.placements.map((p) => p.id)),
    ...project.sequence.map((instance) => instance.id),
  ]);

/**
 * The first draft number whose clip and placement names are all free,
 * derived from the project as it stands. Deterministic, and a second
 * draft beside the first is `draft-2`, never a collision.
 */
const draftNumber = (project: Project, parts: readonly DraftPart[], from: number): number => {
  const taken = takenIds(project);
  const free = parts.every(
    (part) => !taken.has(`draft-${String(from)}-${part}`) && !taken.has(`draft-${String(from)}-${part}-in`),
  );
  return free ? from : draftNumber(project, parts, from + 1);
};

/** One part's clip, whole, from the part's beats. */
const clipFor = (
  project: Project,
  section: SectionDefinition,
  style: DraftStyle,
  part: DraftPart,
  beats: readonly DraftBeat[],
  id: Identifier,
): Clip => {
  const beat = beatTicks(project.timeSignature);
  const bars = proven(parseBarCount(section.bars));
  /** One pitched voice over the beats that state a chord. */
  const pitched = (make: (standing: DraftBeat, chord: ChordSymbol) => readonly Note[]): readonly Note[] =>
    beats.flatMap((standing) => (O.isSome(standing.chord) ? make(standing, standing.chord.value) : []));
  switch (part) {
    case 'bass':
      return {
        kind: 'note',
        id,
        bars,
        notes:
          style === 'lullaby'
            ? spansOf(beat, beats).map((span) =>
                note(bassPitch(span.chord), span.start, span.beats * beat - 60, 72),
              )
            : pitched((s, c) => bassBeat(style, beat, s, c)),
      };
    case 'arpeggio':
      return { kind: 'note', id, bars, notes: pitched((s, c) => arpeggioBeat(style, beat, s, c)) };
    case 'pad':
      return { kind: 'note', id, bars, notes: padNotes(style, beat, beats) };
    case 'drums':
      return {
        kind: 'drum',
        id,
        bars,
        hits: beats.flatMap((standing) => drumBeat(style, beat, project.timeSignature.numerator, standing)),
      };
  }
};

/**
 * The project data one draft states, or the named reason it refuses:
 * a section that is not there, no parts asked for, a part past the
 * clip limit, no chords to read, a voice with no track of its role,
 * or, under `fill-empty`, a track already holding the person's
 * material. The command revalidates the whole project after this, as
 * every command does, so the draft knows no weaker rules than a parser.
 */
export const draftProjectData = (
  project: Project,
  request: DraftRequest,
): Either<DomainError, ProjectData> => {
  const section = project.sectionDefinitions.find((candidate) => candidate.id === request.section);
  if (section === undefined) {
    return E.left({ kind: 'not-found', field: 'section', value: request.section });
  }
  const parts = DRAFT_PARTS.filter((part) => request.parts.includes(part));
  if (parts.length === 0) {
    return E.left({ kind: 'draft-no-parts' });
  }
  if (section.bars > MAX_CLIP_BARS) {
    return E.left({ kind: 'draft-section-too-long', section: section.id, bars: section.bars });
  }
  if (O.isNone(section.chords)) {
    return E.left({ kind: 'draft-no-chords', section: section.id });
  }
  const beats = beatsOf(project, section.chords.value);
  if (beats.every((standing) => O.isNone(standing.chord))) {
    return E.left({ kind: 'draft-no-chords', section: section.id });
  }
  const placed = parts.map((part) => ({ part, track: trackFor(project, part) }));
  const missing = placed.find((entry) => O.isNone(entry.track));
  if (missing !== undefined) {
    return E.left({ kind: 'draft-no-track', part: missing.part });
  }
  const voices = placed.flatMap((entry) =>
    O.isSome(entry.track) ? [{ part: entry.part, track: entry.track.value }] : [],
  );
  const occupied = voices.find((voice) =>
    section.placements.some((placement) => placement.track === voice.track.index),
  );
  if (request.mode === 'fill-empty' && occupied !== undefined) {
    return E.left({ kind: 'draft-track-occupied', part: occupied.part, track: occupied.track.index });
  }
  const number = draftNumber(project, parts, 1);
  const length = section.bars * barTicks(project.timeSignature);
  const clips = voices.map((voice) =>
    clipFor(
      project,
      section,
      request.style,
      voice.part,
      beats,
      proven(parseIdentifier(`draft-${String(number)}-${voice.part}`)),
    ),
  );
  const placements: readonly Placement[] = voices.map((voice) => ({
    id: proven(parseIdentifier(`draft-${String(number)}-${voice.part}-in`)),
    track: voice.track.index,
    clip: proven(parseIdentifier(`draft-${String(number)}-${voice.part}`)),
    start: proven(parseTick(0)),
    offset: proven(parseTick(0)),
    length: proven(parseDurationTicks(length)),
  }));
  const replacedTracks = new Set<number>(voices.map((voice) => voice.track.index));
  return E.right({
    ...project,
    clips: [...project.clips, ...clips],
    sectionDefinitions: project.sectionDefinitions.map((candidate) =>
      candidate.id === section.id
        ? {
            ...candidate,
            placements: [
              ...candidate.placements.filter(
                (placement) => request.mode === 'fill-empty' || !replacedTracks.has(placement.track),
              ),
              ...placements,
            ],
          }
        : candidate,
    ),
  });
};
