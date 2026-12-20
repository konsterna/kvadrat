import type { Command } from '@kvadrat/domain/commands';
import type { ChipRole, ChordSlot, KeyMode } from '@kvadrat/domain/music';
import { parsePitchClass, parseTimeSignature } from '@kvadrat/domain/music';
import type { DelayDivision, MixerSettings } from '@kvadrat/domain/preset';
import type { Identifier } from '@kvadrat/domain/primitives';
import {
  parseBarCount,
  parseIdentifier,
  parsePan,
  parsePercent,
  parseTempo,
} from '@kvadrat/domain/primitives';
import type { Clip, Project, Section } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import { parseChordBar } from '@kvadrat/project-format/chord-notation';
import { renderNotationErrors } from '@kvadrat/project-format/json-errors';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { chordSymbolLabel } from '../arrange/geometry';
import { freshIdentifier, renderDomainError } from '../state/editor-state';

/**
 * The song, section, chord, mixer, effect, and clip settings, pure:
 * what a field says, read into the one domain command the gesture
 * means, or refused in words a screen can show as they stand.
 *
 * Nothing musically legal is decided here. Ranges are the domain
 * parsers', a chord bar is the JSON notation's own parser (one slot
 * for the bar, or one per beat, `.` continuing, `N.C.` for no chord),
 * and whether the whole song still holds - a meter the clips were not
 * written to, a section shrunk past a placement, a chord chain left
 * dangling - is `applyCommand` revalidating, whose refusal the screen
 * shows. What lives here is only what a screen knows and a command
 * cannot say: a field that is not a number, a section index that
 * names nothing, the bars a resize gains continuing the state before
 * them, and a clip in use refused by its uses rather than by the
 * dangling reference validation would report.
 *
 * Sections are markers (ADR 0011), so no reading here shifts a
 * placement: adding or resizing one moves the later markers over
 * music that stays where it was, and shrinking the song past a
 * placement is the domain's refusal, shown.
 */

/**
 * A field as a whole number, or absent. Empty, fractional, and not a
 * number are the same absence: the caller names the field in words,
 * and nothing is rounded or clamped into a value nobody wrote.
 */
const integerOf = (text: string): Option<number> => {
  const trimmed = text.trim();
  const value = Number(trimmed);
  return trimmed !== '' && Number.isSafeInteger(value) ? O.some(value) : O.none;
};

/** A domain parser's answer, its error in the screen's words. */
const inWords = <T>(parsed: Either<Parameters<typeof renderDomainError>[0], T>): Either<string, T> =>
  pipe(parsed, E.mapLeft(renderDomainError));

/**
 * The tempo a field states, 40 to 240 BPM. A tempo change while
 * playing keeps the musical position in ticks and governs what
 * starts next, which is the engine's rule, not this reading's.
 */
export const tempoCommand = (text: string): Either<string, Command> =>
  pipe(
    integerOf(text),
    E.fromOption(() => `"${text}" is not a tempo; write a whole number of BPM, 40 to 240.`),
    E.chain((value) => inWords(parseTempo(value))),
    E.map((tempo): Command => ({ kind: 'set-tempo', tempo })),
  );

/** The title as written; the domain judges empty and too long. */
export const titleCommand = (text: string): Command => ({ kind: 'set-title', title: text });

/** An optional field: empty clears it, anything else stands as written. */
const optionalText = (text: string): Option<string> => (text === '' ? O.none : O.some(text));

/** The author, cleared by an empty field. */
export const authorCommand = (text: string): Command => ({
  kind: 'set-author',
  author: optionalText(text),
});

/** The comment, cleared by an empty field. */
export const commentCommand = (text: string): Command => ({
  kind: 'set-comment',
  comment: optionalText(text),
});

/**
 * The meter a numerator field and a denominator state. One meter for
 * the song, and one command: clips, placements, or chord slots
 * written to the old bar line make the domain refuse the change
 * whole rather than re-read music under a meter nobody wrote it in.
 */
export const timeSignatureCommand = (
  numeratorText: string,
  denominator: number,
): Either<string, Command> =>
  pipe(
    integerOf(numeratorText),
    E.fromOption(
      () => `"${numeratorText}" is not a time signature numerator; write 1 to 32.`,
    ),
    E.chain((numerator) => inWords(parseTimeSignature(numerator, denominator))),
    E.map((timeSignature): Command => ({ kind: 'set-time-signature', timeSignature })),
  );

/**
 * The stated key a root picker and a mode state: an empty root is no
 * key. Guidance only, as in the domain; it never rewrites a note.
 */
export const keyCommand = (rootText: string, mode: KeyMode): Either<string, Command> =>
  rootText === ''
    ? E.right({ kind: 'set-key', key: O.none })
    : pipe(
        integerOf(rootText),
        E.fromOption(() => `"${rootText}" is not a key root.`),
        E.chain((value) => inWords(parsePitchClass(value))),
        E.map((root): Command => ({ kind: 'set-key', key: O.some({ root, mode }) })),
      );

/** Four bars, the length a fresh section states. */
const freshSectionBars = (): Section['bars'] => {
  const bars = parseBarCount(4);
  if (E.isLeft(bars)) {
    throw new Error('Four bars was not a bar count');
  }
  return bars.right;
};

/**
 * A fresh four-bar section marker, chords unstated, at a position or
 * the end. Its name is the first `Section N` no section holds, so a
 * name a person wrote is never taken and the same gesture on the
 * same song always states the same section.
 */
export const addSectionCommand = (project: Project, at: Option<number>): Command => {
  const taken = new Set(project.sections.map((section) => section.name));
  /** The first numbered section name nobody holds. */
  const seek = (attempt: number): string =>
    taken.has(`Section ${String(attempt)}`) ? seek(attempt + 1) : `Section ${String(attempt)}`;
  return {
    kind: 'add-section',
    section: { name: seek(1), bars: freshSectionBars(), chords: O.none },
    at,
  };
};

/** One section replaced whole, absent where the index names none. */
const updateSection = (
  project: Project,
  sectionIndex: number,
  transform: (section: Section) => Section,
): Option<Command> =>
  pipe(
    O.fromNullable(project.sections[sectionIndex]),
    O.map((section): Command => ({
      kind: 'update-section',
      sectionIndex,
      section: transform(section),
    })),
  );

/** A section renamed; the domain judges empty and too long. */
export const renameSectionCommand = (
  project: Project,
  sectionIndex: number,
  name: string,
): Option<Command> => updateSection(project, sectionIndex, (section) => ({ ...section, name }));

/**
 * A section at a new bar count. Stated chords follow the bars in the
 * same command, because a section whose chords name another count
 * is a project validation refuses: bars gained continue the state
 * before them, bars lost take their chords with them, and an
 * unstated section stays unstated. No placement moves; shrinking
 * the song past one is refused by the domain.
 */
export const resizeSectionCommand = (
  project: Project,
  sectionIndex: number,
  barsText: string,
): Either<string, Command> =>
  pipe(
    integerOf(barsText),
    E.fromOption(() => `"${barsText}" is not a bar count; write 1 to 64.`),
    E.chain((value) => inWords(parseBarCount(value))),
    E.chain((bars) =>
      pipe(
        updateSection(project, sectionIndex, (section) => ({
          ...section,
          bars,
          chords: pipe(
            section.chords,
            O.map((stated) => [
              ...stated.slice(0, bars),
              ...Array.from({ length: Math.max(0, bars - stated.length) }, () => [
                { kind: 'continuation' } as const,
              ]),
            ]),
          ),
        })),
        E.fromOption(() => `There is no section ${String(sectionIndex + 1)}.`),
      ),
    ),
  );

/**
 * A section progression stated whole, every bar `N.C.` until a chord
 * is written into it. Stating is its own gesture, so editing one bar
 * never invents the rest of the section.
 */
export const stateChordsCommand = (project: Project, sectionIndex: number): Option<Command> =>
  updateSection(project, sectionIndex, (section) => ({
    ...section,
    chords: O.some(
      Array.from({ length: section.bars }, () => [{ kind: 'no-chord' } as const]),
    ),
  }));

/**
 * A section progression unstated again. Where the next section
 * continues this one, the chain dangles and the domain refuses.
 */
export const clearChordsCommand = (project: Project, sectionIndex: number): Option<Command> =>
  updateSection(project, sectionIndex, (section) => ({ ...section, chords: O.none }));

/**
 * One chord bar as the notation a person edits: slots separated by
 * spaces, sharps always (the lane's own spelling), `.` continuing,
 * `N.C.` for no chord. A flat written in is read as the sounding
 * chord and shown sharp, exactly as the lane labels it.
 */
export const chordBarText = (bar: readonly ChordSlot[]): string =>
  bar
    .map((slot) => {
      switch (slot.kind) {
        case 'chord':
          return chordSymbolLabel(slot.chord);
        case 'continuation':
          return '.';
        case 'no-chord':
          return 'N.C.';
      }
    })
    .join(' ');

/**
 * One chord bar edited in the JSON notation, through that notation's
 * own parser: one slot for the whole bar or one per beat, refused in
 * the notation's words naming the section. The section must state
 * chords and hold the bar; the chain across sections is the domain's
 * to judge when the command lands.
 */
export const chordBarCommand = (
  project: Project,
  sectionIndex: number,
  barIndex: number,
  text: string,
): Either<string, Command> => {
  const section = project.sections[sectionIndex];
  if (section === undefined) {
    return E.left(`There is no section ${String(sectionIndex + 1)}.`);
  }
  if (O.isNone(section.chords)) {
    return E.left(`"${section.name}" states no chords yet.`);
  }
  const stated = section.chords.value;
  if (stated[barIndex] === undefined) {
    return E.left(`"${section.name}" holds no bar ${String(barIndex + 1)}.`);
  }
  return pipe(
    parseChordBar(
      {
        path: `sections[${String(sectionIndex)}] ("${section.name}").chords[${String(barIndex)}]`,
        timeSignature: project.timeSignature,
      },
      text,
    ),
    E.mapLeft(renderNotationErrors),
    E.map(
      (bar): Command => ({
        kind: 'update-section',
        sectionIndex,
        section: {
          ...section,
          chords: O.some(stated.map((current, index) => (index === barIndex ? bar : current))),
        },
      }),
    ),
  );
};

/** One mixer slider: which field of a track's mixer it states. */
export type MixerField = 'volume' | 'pan' | 'delaySend' | 'reverbSend';

/**
 * One mixer field at a new value, the rest of the track as it stood:
 * volume and sends 0 to 100, pan -100 to 100. Mute and solo keep
 * their own keys; the master limiter is always on and has no setting.
 */
export const mixerFieldCommand = (
  project: Project,
  track: TrackIndex,
  field: MixerField,
  value: number,
): Either<string, Command> => {
  const found = project.tracks.find((candidate) => candidate.index === track);
  if (found === undefined) {
    return E.left(`There is no track ${String(track + 1)}.`);
  }
  /** The mixer with the one field stated, where its parser accepts it. */
  const mixer = (): Either<string, MixerSettings> => {
    switch (field) {
      case 'volume':
        return pipe(inWords(parsePercent(value)), E.map((volume) => ({ ...found.mixer, volume })));
      case 'pan':
        return pipe(inWords(parsePan(value)), E.map((pan) => ({ ...found.mixer, pan })));
      case 'delaySend':
        return pipe(
          inWords(parsePercent(value)),
          E.map((delaySend) => ({ ...found.mixer, delaySend })),
        );
      case 'reverbSend':
        return pipe(
          inWords(parsePercent(value)),
          E.map((reverbSend) => ({ ...found.mixer, reverbSend })),
        );
    }
  };
  return pipe(mixer(), E.map((stated): Command => ({ kind: 'set-track-mixer', track, mixer: stated })));
};

/** A track named, an empty field clearing the name back to its identifier. */
export const trackNameCommand = (track: TrackIndex, text: string): Command => ({
  kind: 'set-track-name',
  track,
  name: optionalText(text),
});

/** Every chip role a picker states, in the domain's order. */
export const CHIP_ROLES: readonly ChipRole[] = [
  'lead',
  'harmony',
  'arp',
  'bass',
  'pad',
  'noise',
  'other',
];

/** The chip role a picker's value names, where it names one. */
export const chipRoleOf = (text: string): Option<ChipRole> =>
  O.fromNullable(CHIP_ROLES.find((role) => role === text));

/** One effect slider: which field of the send effects it states. */
export type EffectsField = 'delay-feedback' | 'delay-level' | 'reverb-size' | 'reverb-level';

/**
 * One effect field at a new percent, the rest as it stood. An edit
 * while playing rebuilds the effect lines where the master section
 * changed, tail cut, which is the engine's stated rule.
 */
export const effectsFieldCommand = (
  project: Project,
  field: EffectsField,
  value: number,
): Either<string, Command> =>
  pipe(
    inWords(parsePercent(value)),
    E.map((percent): Command => {
      const effects = project.effects;
      switch (field) {
        case 'delay-feedback':
          return {
            kind: 'set-effects',
            effects: { ...effects, delay: { ...effects.delay, feedback: percent } },
          };
        case 'delay-level':
          return {
            kind: 'set-effects',
            effects: { ...effects, delay: { ...effects.delay, level: percent } },
          };
        case 'reverb-size':
          return {
            kind: 'set-effects',
            effects: { ...effects, reverb: { ...effects.reverb, size: percent } },
          };
        case 'reverb-level':
          return {
            kind: 'set-effects',
            effects: { ...effects, reverb: { ...effects.reverb, level: percent } },
          };
      }
    }),
  );

/** Every delay division a picker states. */
export const DELAY_DIVISIONS: readonly DelayDivision[] = ['4n', '8n', '8n.', '16n', '8t'];

/** The delay division a picker's value names, where it names one. */
export const delayDivisionOf = (text: string): Option<DelayDivision> =>
  O.fromNullable(DELAY_DIVISIONS.find((division) => division === text));

/** The delay at a new note value, feedback and levels as they stood. */
export const delayDivisionCommand = (project: Project, division: DelayDivision): Command => ({
  kind: 'set-effects',
  effects: { ...project.effects, delay: { ...project.effects.delay, division } },
});

/**
 * A clip copied whole under a fresh name: the variation a person
 * edits next, the original and every use of it untouched. The copy
 * is unplaced, because where it goes is the next gesture.
 */
export const duplicateClipCommand = (project: Project, clip: Clip): Command => ({
  kind: 'add-clip',
  clip: { ...clip, id: freshIdentifier(project, `${clip.id}-copy`) },
});

/**
 * A clip renamed, its references moving with it in the domain. A
 * clip's name is its identifier, so a name no identifier holds -
 * capitals, spaces, punctuation - is refused as written, never
 * lowercased or trimmed into one.
 */
export const renameClipCommand = (clip: Clip, text: string): Either<string, Command> =>
  pipe(
    inWords(parseIdentifier(text)),
    E.map((id): Command => ({ kind: 'rename-clip', clip: clip.id, id })),
  );

/** What uses a clip: placements on the timeline, scenes in the loop machine. */
export type ClipUse = { readonly placements: number; readonly scenes: number };

/** A clip's uses, counted over the one project. */
export const clipUse = (project: Project, clip: Identifier): ClipUse => ({
  placements: project.placements.filter((placement) => placement.clip === clip).length,
  scenes: project.scenes.filter((scene) =>
    scene.clips.some((assignment) => assignment.clip === clip),
  ).length,
});

/** A count with its noun, plural where it is one. */
const counted = (count: number, noun: string): string =>
  `${String(count)} ${noun}${count === 1 ? '' : 's'}`;

/**
 * A clip deleted, or refused by its uses. The domain refuses a clip
 * in use too, but as the dangling reference validation finds, which
 * reads as the clip not existing; a person is owed the uses and the
 * order to remove them in. Nothing is deleted beside the clip.
 */
export const removeClipCommand = (project: Project, clip: Clip): Either<string, Command> => {
  const use = clipUse(project, clip.id);
  const uses = [
    ...(use.placements > 0 ? [counted(use.placements, 'placement')] : []),
    ...(use.scenes > 0 ? [counted(use.scenes, 'scene')] : []),
  ];
  return uses.length === 0
    ? E.right({ kind: 'remove-clip', clip: clip.id })
    : E.left(
        `"${clip.id}" is used by ${uses.join(' and ')}; remove those first, or keep the clip.`,
      );
};
