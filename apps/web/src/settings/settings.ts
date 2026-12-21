import type { Command } from '@kvadrat/domain/commands';
import type { ChipRole, ChordSlot, KeyMode } from '@kvadrat/domain/music';
import { parsePitchClass, parseTimeSignature } from '@kvadrat/domain/music';
import type { DelayDivision, MixerSettings } from '@kvadrat/domain/preset';
import type { Identifier } from '@kvadrat/domain/primitives';
import {
  parseIdentifier,
  parsePan,
  parsePercent,
  parseTempo,
} from '@kvadrat/domain/primitives';
import type { Clip, Project } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { pipe } from 'fp-ts/lib/function.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import { chordSymbolLabel } from '../arrange/geometry';
import { freshIdentifier, renderDomainError } from '../state/editor-state';

/**
 * The song, chord-label, mixer, effect, and clip settings, pure:
 * what a field says, read into the one domain command the gesture
 * means, or refused in words a screen can show as they stand.
 *
 * Nothing musically legal is decided here. Ranges are the domain
 * parsers', a chord slot is picked in the arrange dialogs and read
 * by the picker module, never typed, and whether the whole song
 * still holds - a meter the clips were not written to, say - is
 * `applyCommand` revalidating, whose refusal the screen shows. What
 * lives here is only what a screen knows and a command cannot say: a
 * field that is not a number, and a clip in use refused by its uses
 * rather than by the dangling reference validation would report.
 * Sections are parts (ADR 0028), edited in their own mode, not here.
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

/**
 * One chord bar as a screen labels it: slots separated by spaces,
 * sharps always (the lane's own spelling), `.` continuing, `N.C.`
 * for no chord. A label to read, not a notation to type back in.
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
 * The reserved scenes a song carries, where it carries any: how
 * many, the count in words, what clearing them asks before it does
 * it, and the one command that does it.
 */
export type ReservedScenes = {
  readonly count: number;
  readonly counted: string;
  readonly confirmation: string;
  readonly command: Command;
};

/**
 * A song's reserved performance data, read for the one screen that
 * can clear it. Scenes round-trip in the formats and have no editor
 * yet (ADR 0030), and a clip one uses cannot be deleted, so a song
 * that carries them - either demo, say - would otherwise hold clips
 * nobody can free. Absent where no scene stands, so the screen
 * states nothing about scenes a song does not have. Clearing is the
 * domain's one `clear-scenes` command, so it is one undo step and
 * the song itself - clips, parts, sequence - stands untouched;
 * nothing here decides what a scene may hold.
 */
export const reservedScenesOf = (project: Project): Option<ReservedScenes> => {
  const count = project.scenes.length;
  const scenes = counted(count, 'scene');
  return count === 0
    ? O.none
    : O.some({
        count,
        counted: scenes,
        confirmation:
          `Clear the ${scenes} this song carries? The clips, parts, and ` +
          'sequence stand exactly as they are, clips only a scene used ' +
          'can be deleted afterward, and undo brings the scenes back.',
        command: { kind: 'clear-scenes' },
      });
};

/**
 * A clip deleted, or refused by its uses. The domain refuses a clip
 * in use too, but as the dangling reference validation finds, which
 * reads as the clip not existing; a person is owed the uses and the
 * order to remove them in. A scene's share names Song settings,
 * because no scene editor stands yet and "remove those first" alone
 * would send a person looking for a screen that does not exist.
 * Nothing is deleted beside the clip.
 */
export const removeClipCommand = (project: Project, clip: Clip): Either<string, Command> => {
  const use = clipUse(project, clip.id);
  const uses = [
    ...(use.placements > 0 ? [counted(use.placements, 'placement')] : []),
    ...(use.scenes > 0 ? [counted(use.scenes, 'scene')] : []),
  ];
  const wayOut =
    use.scenes === 0
      ? 'remove those first'
      : use.placements === 0
        ? 'clear the reserved scenes in Song settings first'
        : 'remove the placements and clear the reserved scenes in Song settings first';
  return uses.length === 0
    ? E.right({ kind: 'remove-clip', clip: clip.id })
    : E.left(`"${clip.id}" is used by ${uses.join(' and ')}; ${wayOut}, or keep the clip.`);
};
