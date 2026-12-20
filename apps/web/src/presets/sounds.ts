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

import { presetCommand } from './presets';

/**
 * The Sounds mode's two readings beyond the slot browser, purely:
 * which sound each of the eight tracks owns, and saving a preset
 * under a new name. Tracks own sound and clips hold none (ADR 0028),
 * so the track strip is the assignment stated whole - seven preset
 * slots or however the song divides, and the drum kit - rather than
 * a fact scattered over slot rows. Preset edits themselves land as
 * commands the moment they are made, as every edit in the studio
 * does; save-as is the one explicit copy, a named preset in the
 * first empty slot, the source slot untouched.
 */

/** One chip track, the kind that owns a preset slot. */
type ChipTrack = Extract<Track, { readonly kind: 'chip' }>;

/**
 * One track's sound as the strip states it: a chip track with its
 * slot and the preset's name where the slot holds one (an empty slot
 * is silence, stated as none), or the drum track with the project
 * kit, which no preset slot can replace.
 */
export type TrackSoundRow =
  | {
      readonly kind: 'chip';
      readonly track: ChipTrack;
      readonly preset: PresetSlot;
      readonly presetName: Option<Identifier>;
    }
  | {
      readonly kind: 'drums';
      readonly track: Extract<Track, { readonly kind: 'drums' }>;
      readonly kit: DrumKit;
    };

/** All eight tracks in track order, each with the sound it owns. */
export const trackSoundRows = (project: Project): readonly TrackSoundRow[] =>
  project.tracks
    .toSorted((first, second) => first.index - second.index)
    .map((track): TrackSoundRow => {
      if (track.kind === 'drums') {
        return { kind: 'drums', track, kit: project.drumKit };
      }
      const slot = project.presets[track.preset];
      return {
        kind: 'chip',
        track,
        preset: track.preset,
        presetName: slot?.kind === 'occupied' ? O.some(slot.preset.name) : O.none,
      };
    });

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
