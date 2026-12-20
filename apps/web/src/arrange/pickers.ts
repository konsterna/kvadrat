import type { Command } from '@kvadrat/domain/commands';
import type { ChordQuality, ChordSlot, PitchClass } from '@kvadrat/domain/music';
import { isPitchClass } from '@kvadrat/domain/music';
import type { Identifier } from '@kvadrat/domain/primitives';
import { parseBarCount, parseIdentifier } from '@kvadrat/domain/primitives';
import type { Clip, Project } from '@kvadrat/domain/project';
import { MAX_CLIP_BARS, MAX_CLIPS } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';
import { freshIdentifier, renderDomainError } from '../state/editor-state';

/**
 * What the arrange dialogs pick, pure: the pitch classes and chord
 * qualities a picker offers, the one command a picked slot or a new
 * clip means, and refusals in words a
 * dialog can show where the hand already is.
 *
 * A picker never states a value the domain cannot hold, which is the
 * whole reason it replaces a text field: there is no spelling to get
 * wrong and no notation to remember. It does not decide what is
 * musically legal either. A continuation with nothing before it, a
 * song full of clips - the domain judges the command and the dialog
 * shows its refusal. What lives here is only what a screen knows:
 * how a whole-bar slot expands to beats without changing what
 * sounds, and that picking a chord in an unstated section states the
 * section around it rather than demanding a separate gesture first.
 */

/**
 * One pitch class a picker offers: the sharp name the chord lane
 * spells it with, and the flat name of the same pitch class where one
 * exists. Spelling is not domain data (F sharp and G flat are both
 * 6), so the flat name is a second name to read, never a second
 * value to store.
 */
export type PitchClassChoice = {
  readonly pitchClass: PitchClass;
  readonly label: string;
  readonly alternate: Option<string>;
};

/** The sharp and flat names, C first, before their pitch classes are proven. */
const PITCH_NAMES: readonly (readonly [string, Option<string>])[] = [
  ['C', O.none],
  ['C#', O.some('Db')],
  ['D', O.none],
  ['D#', O.some('Eb')],
  ['E', O.none],
  ['F', O.none],
  ['F#', O.some('Gb')],
  ['G', O.none],
  ['G#', O.some('Ab')],
  ['A', O.none],
  ['A#', O.some('Bb')],
  ['B', O.none],
];

/** Brands a pitch class this module enumerated; a refusal is a bug here. */
const pitchClassOfProven = (value: number): PitchClass => {
  if (!isPitchClass(value)) {
    throw new Error(`Proven pitch class was not one: ${String(value)}`);
  }
  return value;
};

/** The twelve pitch classes, C first, as a root or bass picker offers them. */
export const PITCH_CLASS_CHOICES: readonly PitchClassChoice[] = PITCH_NAMES.map(
  ([label, alternate], index) => ({ pitchClass: pitchClassOfProven(index), label, alternate }),
);

/** One chord quality a picker offers, with the word its button carries. */
export type ChordQualityChoice = {
  readonly quality: ChordQuality;
  readonly label: string;
};

/**
 * Every domain quality, in the domain's order. The plain triad is
 * labeled `major` because its chord symbol has no suffix to press;
 * the rest keep their chord-symbol spelling, so the button and the
 * lane label say the same thing.
 */
export const CHORD_QUALITIES: readonly ChordQualityChoice[] = ([
  'major', 'm', 'maj7', 'm7', '7', 'm7b5', 'dim', 'dim7', 'aug', 'sus2', 'sus4', '6', 'm6', '9',
  'm9', 'maj9', 'add9', '5', 'mMaj7',
] as const).map((quality) => ({ quality, label: quality }));

/**
 * What a chord picker is setting: the bar whole, or one beat of it,
 * counted from zero as the slots are. A bar holds one slot or one a
 * beat in the domain, and these are the two shapes a press can mean.
 */
export type ChordSlotTarget =
  | { readonly kind: 'whole-bar' }
  | { readonly kind: 'beat'; readonly beat: number };

/**
 * A chord bar as one slot a beat. A whole-bar slot expands to itself
 * and continuations, which sounds exactly what the bar sounded; a
 * bar already stated a beat at a time stands as it is.
 */
export const expandedChordBar = (
  bar: readonly ChordSlot[],
  beats: number,
): readonly ChordSlot[] => {
  const first = bar[0];
  if (first === undefined || bar.length !== 1) {
    return bar;
  }
  return [first, ...Array.from({ length: Math.max(0, beats - 1) }, () => ({ kind: 'continuation' }) as const)];
};

/**
 * A bar folded back to one slot where every beat after the first
 * continues it, so a progression edited a beat at a time and put
 * back reads as the whole bar it is, in the lane and in JSON alike.
 */
const foldedChordBar = (bar: readonly ChordSlot[]): readonly ChordSlot[] => {
  const first = bar[0];
  return first !== undefined && bar.slice(1).every((slot) => slot.kind === 'continuation')
    ? [first]
    : bar;
};

/** The stated bars of a section, an unstated one reading as no chord throughout. */
const statedBars = (project: Project, sectionId: Identifier): Option<readonly (readonly ChordSlot[])[]> =>
  pipe(
    O.fromNullable(project.sectionDefinitions.find((candidate) => candidate.id === sectionId)),
    O.map((section) =>
      O.isSome(section.chords)
        ? section.chords.value
        : Array.from({ length: section.bars }, () => [{ kind: 'no-chord' } as const]),
    ),
  );

/**
 * The slot standing at a target, absent where the section states no
 * chords or the target names nothing: what a picker opens showing,
 * so an unstated bar is not dressed up as no chord before it is set.
 */
export const chordSlotAt = (
  project: Project,
  sectionId: Identifier,
  barIndex: number,
  target: ChordSlotTarget,
): Option<ChordSlot> => {
  const section = project.sectionDefinitions.find((candidate) => candidate.id === sectionId);
  if (section === undefined || O.isNone(section.chords)) {
    return O.none;
  }
  const bar = section.chords.value[barIndex];
  if (bar === undefined) {
    return O.none;
  }
  return O.fromNullable(
    target.kind === 'whole-bar'
      ? bar[0]
      : expandedChordBar(bar, project.timeSignature.numerator)[target.beat],
  );
};

/**
 * One picked chord slot as the one command it means: the part,
 * addressed by its definition identifier so every instance follows,
 * replaced whole, the other bars as they stood. An unstated section
 * is stated around the pick, every other bar no chord, because a
 * person who pressed a bar and picked a chord has already said they
 * want a progression there. Whether the chain holds - a continuation
 * opening the song, say - is the domain's judgment on the command.
 */
export const setChordSlotCommand = (
  project: Project,
  sectionId: Identifier,
  barIndex: number,
  target: ChordSlotTarget,
  slot: ChordSlot,
): Either<string, Command> => {
  const section = project.sectionDefinitions.find((candidate) => candidate.id === sectionId);
  if (section === undefined) {
    return E.left(`There is no section "${sectionId}".`);
  }
  const bars = statedBars(project, sectionId);
  const current = O.isSome(bars) ? bars.value[barIndex] : undefined;
  if (O.isNone(bars) || current === undefined) {
    return E.left(`"${section.name}" holds no bar ${String(barIndex + 1)}.`);
  }
  const beats = project.timeSignature.numerator;
  if (target.kind === 'beat' && (target.beat < 0 || target.beat >= beats)) {
    return E.left(
      `"${section.name}" bar ${String(barIndex + 1)} holds no beat ${String(target.beat + 1)}; ` +
        `the meter states ${String(beats)}.`,
    );
  }
  const next =
    target.kind === 'whole-bar'
      ? [slot]
      : foldedChordBar(
          expandedChordBar(current, beats).map((standing, index) =>
            index === target.beat ? slot : standing,
          ),
        );
  return E.right({
    kind: 'update-section-definition',
    section: {
      ...section,
      chords: O.some(bars.value.map((standing, index) => (index === barIndex ? next : standing))),
    },
  });
};

/**
 * A value moved by a step, stopping at the bounds its control was
 * given. A stepper's bounds are the domain's own range, so it cannot
 * state a value a parser would refuse for its size alone; whether
 * the song accepts that value is still the domain's to say.
 */
export const stepped = (value: number, delta: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value + delta));

/** What a new-clip dialog states: the kind, a name or none, and bars. */
export type NewClipChoice = {
  readonly kind: 'note' | 'drum';
  readonly name: string;
  readonly bars: number;
};

/** A new clip and the one command that adds it, stated together. */
export type NewClip = { readonly clip: Clip; readonly command: Command };

/**
 * The clip a dialog described. A name is the one thing here that is
 * genuinely text, and a clip's name is its identifier: a name no
 * identifier holds is refused as written, never lowercased into one,
 * a taken name is refused by name, and no name at all takes the
 * first fresh one, as the old one-press gesture did. Placing the
 * clip is a second command the screen states and counts.
 */
export const newClipFromDialog = (
  project: Project,
  choice: NewClipChoice,
): Either<string, NewClip> => {
  if (project.clips.length >= MAX_CLIPS) {
    return E.left(`This song already holds ${String(MAX_CLIPS)} clips.`);
  }
  if (choice.bars > MAX_CLIP_BARS) {
    return E.left(`A clip holds at most ${String(MAX_CLIP_BARS)} bars, not ${String(choice.bars)}.`);
  }
  const taken = new Set<string>([
    ...project.tracks.map((track) => track.id),
    ...project.clips.map((clip) => clip.id),
    ...project.placements.map((placement) => placement.id),
    ...project.sectionDefinitions.map((section) => section.id),
    ...project.sectionDefinitions.flatMap((section) =>
      section.placements.map((placement) => placement.id),
    ),
    ...project.sequence.map((instance) => instance.id),
  ]);
  return pipe(
    parseBarCount(choice.bars),
    E.mapLeft(renderDomainError),
    E.chain((bars) =>
      pipe(
        choice.name === ''
          ? E.right(freshIdentifier(project, choice.kind === 'drum' ? 'drums' : 'clip'))
          : pipe(parseIdentifier(choice.name), E.mapLeft(renderDomainError)),
        E.chain((id) =>
          taken.has(id)
            ? E.left(`"${id}" is already used in this song; pick another name.`)
            : E.right(id),
        ),
        E.map((id): NewClip => {
          const clip: Clip =
            choice.kind === 'drum'
              ? { kind: 'drum', id, bars, hits: [] }
              : { kind: 'note', id, bars, notes: [] };
          return { clip, command: { kind: 'add-clip', clip } };
        }),
      ),
    ),
  );
};
