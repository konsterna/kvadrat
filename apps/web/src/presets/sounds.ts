import type { Command } from '@kvadrat/domain/commands';
import type { DomainError } from '@kvadrat/domain/errors';
import type { DrumKit } from '@kvadrat/domain/music';
import { isPresetSlot, parseIdentifier } from '@kvadrat/domain/primitives';
import type { Identifier, PresetSlot } from '@kvadrat/domain/primitives';
import type { Project, Track } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { PresetSlotView } from './presets';
import { presetCommand } from './presets';

/**
 * Sound, purely, on the two sides of the hierarchy that own it
 * (ADR 0031): choosing the sound a track plays, and saving a preset
 * under a new name. SONG stands over TRACK stands over SOUND, so a
 * track's sound is chosen on the track, in Song; Sounds is for making
 * sounds alone and assigns nothing. Preset edits themselves land as
 * commands the moment they are made, as every edit in the studio
 * does; save-as is the one explicit copy, a named preset in the
 * first empty slot, the source slot untouched.
 */

/**
 * The sound a track can be given: a preset slot for a chip track -
 * an empty slot included, silence by the model - or the drum kit,
 * which the project holds once rather than the track holding it.
 */
export type TrackSoundChoice =
  | { readonly kind: 'preset'; readonly preset: PresetSlot }
  | { readonly kind: 'drum-kit'; readonly kit: DrumKit };

/**
 * The one domain command a track sound choice means, or none. None
 * where the choice already stands, so confirming it is never an undo
 * step with nothing in it, and none where the choice belongs to the
 * other kind of track, which a screen stating one track cannot ask
 * for and this reading refuses to translate into a guess. The domain
 * still judges the command; nothing legal is decided here.
 */
export const trackSoundCommand = (
  project: Project,
  track: Track,
  choice: TrackSoundChoice,
): Option<Command> => {
  switch (choice.kind) {
    case 'preset':
      return track.kind === 'chip' && track.preset !== choice.preset
        ? O.some({ kind: 'set-track-preset', track: track.index, preset: choice.preset })
        : O.none;
    case 'drum-kit':
      return track.kind === 'drums' && project.drumKit !== choice.kit
        ? O.some({ kind: 'set-drum-kit', drumKit: choice.kit })
        : O.none;
  }
};

/**
 * The slots a track picks from, under one heading: the sounds the
 * song already plays - a chip track names the slot, an empty slot a
 * track still names included, because silence is what it plays - or
 * the sounds nobody names. Slot order stands inside a group, and a
 * group holding nothing is not stated at all, so a search landing on
 * one side shows that side alone rather than a heading over nothing.
 */
export type PresetUseGroup = {
  readonly use: 'used-in-song' | 'not-used';
  readonly slots: readonly PresetSlotView[];
};

/**
 * Slot views grouped by use in the song, used first. It groups what
 * it is handed and filters nothing, so a search and a filing state
 * themselves first (`filterPresetSlots`) and the grouping holds
 * under both; which tracks name a slot rides on each view already,
 * for the screen to state beside the sound.
 */
export const presetSlotsByUse = (
  views: readonly PresetSlotView[],
): readonly PresetUseGroup[] =>
  (
    [
      { use: 'used-in-song', slots: views.filter((view) => view.usedBy.length > 0) },
      { use: 'not-used', slots: views.filter((view) => view.usedBy.length === 0) },
    ] as const
  ).filter((group) => group.slots.length > 0);

/**
 * Why a save-as was refused: the source slot is empty, no empty slot
 * stands, the name is one another slot holds, or the name is not an
 * identifier the domain parses, in the domain's own error.
 */
export type SavePresetAsError =
  | { readonly kind: 'empty-slot'; readonly slot: PresetSlot }
  | { readonly kind: 'no-empty-slot' }
  | { readonly kind: 'name-taken'; readonly name: Identifier }
  | { readonly kind: 'invalid-name'; readonly error: DomainError };

/**
 * The standing preset saved under a stated name: copied whole into
 * the first empty slot as the one command that states it, and the
 * slot it lands in so the screen can follow it there. The source is
 * never renamed or moved - tracks naming it keep the sound they had,
 * which is the whole point of saving as rather than editing on.
 */
export const savePresetAs = (
  project: Project,
  slot: PresetSlot,
  name: string,
): Either<SavePresetAsError, { readonly slot: PresetSlot; readonly command: Command }> => {
  const source = project.presets[slot];
  if (source?.kind !== 'occupied') {
    return E.left({ kind: 'empty-slot', slot });
  }
  const parsed = parseIdentifier(name);
  if (E.isLeft(parsed)) {
    return E.left({ kind: 'invalid-name', error: parsed.left });
  }
  const taken = project.presets.some(
    (state) => state.kind === 'occupied' && state.preset.name === parsed.right,
  );
  if (taken) {
    return E.left({ kind: 'name-taken', name: parsed.right });
  }
  const empty = project.presets.findIndex((state) => state.kind === 'empty');
  if (!isPresetSlot(empty)) {
    return E.left({ kind: 'no-empty-slot' });
  }
  return E.right({
    slot: empty,
    command: presetCommand(empty, { ...source.preset, name: parsed.right }),
  });
};
