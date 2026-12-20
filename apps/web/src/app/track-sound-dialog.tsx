'use client';

import { FACTORY_PRESET_ENTRIES } from '@kvadrat/audio-core/factory-presets';
import type { DrumKit, DrumSound } from '@kvadrat/domain/music';
import type { PresetSlot, Velocity } from '@kvadrat/domain/primitives';
import { isVelocity, parsePitch } from '@kvadrat/domain/primitives';
import type { Project, Track } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { useState } from 'react';

import type { Player } from '../audio/player';
import { filterPresetSlots, presetSlotViews, voiceLabel } from '../presets/presets';
import type { TrackSoundChoice } from '../presets/sounds';
import { presetSlotsByUse, trackSoundCommand } from '../presets/sounds';
import type { DialogCommand } from './arrange-dialogs';
import { SegmentedControl, ShellDialog } from './shell';
import styles from './track-sound-dialog.module.css';

/**
 * The sound one track plays, chosen on the track itself (ADR 0031).
 * SONG stands over TRACK stands over SOUND, so this dialog opens from
 * a track header in Song - the track already pointed at, one short
 * question about it - and Sounds, where sounds are made, assigns
 * nothing. A chip track picks a preset slot, empty included because
 * silence is a stated choice in the model, the sounds the song
 * already plays first - each stating the tracks naming it, this
 * track's own marked current - and the rest under their own heading,
 * the grouping holding under the search and the filing; the drum
 * track picks the kit, which the project holds once, the kit in use
 * marked so, and the dialog says so where the hand is rather than
 * letting a track header imply otherwise.
 *
 * Nothing is committed by looking: a selection is view state, an
 * audition sounds the selection alone through the player's own
 * one-shot routes (the preset alone, or one hit from the kit stated,
 * the other kit included), and the one committing press states the
 * one domain command the pure reading means - or no command at all
 * where the standing sound is confirmed, so it is never an undo step
 * with nothing in it. A refusal stands in the dialog that earned it.
 */

/** The velocity an audition sounds at. */
const AUDITION_VELOCITY: Velocity = (() => {
  const value = 100;
  if (!isVelocity(value)) {
    throw new Error('The audition velocity was not a velocity');
  }
  return value;
})();

/** Which slots the picker shows: every slot, or one side of empty. */
type SoundFilter = 'all' | 'occupied' | 'empty';

/** The hits a kit is judged by, before it is chosen. */
const KIT_AUDITIONS: readonly { readonly sound: DrumSound; readonly label: string }[] = [
  { sound: 'kick', label: 'Kick' },
  { sound: 'snare', label: 'Snare' },
  { sound: 'hat', label: 'Hat' },
];

/** A slot number padded as hardware states it. */
const slotText = (slot: number): string => String(slot).padStart(3, '0');

/** Props: the track pointed at, the player, and the studio's effects. */
export type TrackSoundDialogProps = {
  readonly project: Project;
  readonly track: Track;
  readonly label: string;
  readonly player: Player;
  readonly onCommand: DialogCommand;
  readonly onClose: () => void;
};

/**
 * One track's sound, picked and heard before it is chosen.
 *
 * @param props - Project, track, its label, player, and effects.
 * @returns The dialog.
 */
export const TrackSoundDialog = (props: TrackSoundDialogProps) => {
  const { project, track, player } = props;
  const views = presetSlotViews(project, FACTORY_PRESET_ENTRIES);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SoundFilter>(
    track.kind === 'chip' && project.presets[track.preset]?.kind === 'empty'
      ? 'all'
      : 'occupied',
  );
  const [slot, setSlot] = useState<PresetSlot | undefined>(
    track.kind === 'chip' ? track.preset : undefined,
  );
  const [kit, setKit] = useState<DrumKit>(project.drumKit);
  const [error, setError] = useState<string | undefined>(undefined);
  const shown = filterPresetSlots(views, query, filter);
  const selected = views.find((view) => view.slot === slot);
  const preset = selected?.state.kind === 'occupied' ? selected.state.preset : undefined;

  /** The selection sounded alone; a refusal stands in this dialog. */
  const auditionPreset = (): void => {
    const pitch = parsePitch(60);
    if (preset === undefined || E.isLeft(pitch)) {
      return;
    }
    void player.audition(preset, pitch.right, AUDITION_VELOCITY).then((done) => {
      setError(E.isLeft(done) ? done.left : undefined);
    });
  };

  /** One hit from the kit stated, chosen or not; a refusal in words. */
  const auditionDrum = (sound: DrumSound): void => {
    void player.auditionDrum(kit, sound, AUDITION_VELOCITY).then((done) => {
      setError(E.isLeft(done) ? done.left : undefined);
    });
  };

  /**
   * The one committing press: the command the choice means, no
   * command where it already stands, and the dialog left open over
   * a refusal so the hand can answer it.
   */
  const use = (choice: TrackSoundChoice): void => {
    const command = trackSoundCommand(project, track, choice);
    if (O.isNone(command)) {
      props.onClose();
      return;
    }
    const outcome = props.onCommand(command.value);
    if (outcome.kind === 'accepted') {
      props.onClose();
    } else {
      setError(outcome.message);
    }
  };

  return (
    <ShellDialog
      title={`Track ${String(track.index + 1)} ${props.label} - sound`}
      description={
        track.kind === 'drums'
          ? 'Choose the drum kit for the whole project, and hear it before choosing.'
          : 'Choose the preset slot this track plays, and hear it before choosing.'
      }
      standing="open"
      onStanding={(standing) => {
        if (standing === 'closed') {
          props.onClose();
        }
      }}
    >
      <div className={styles['body']} data-track-sound-dialog={track.index}>
        {track.kind === 'drums' ? (
          <>
            <p className={styles['readout']} data-kit-scope="project">
              One kit for the whole project.
            </p>
            <SegmentedControl
              label="Drum kit"
              field="track-sound-kit"
              value={kit}
              options={[
                {
                  value: 'acoustic',
                  label: project.drumKit === 'acoustic' ? 'Acoustic (in use)' : 'Acoustic',
                },
                {
                  value: 'electronic',
                  label: project.drumKit === 'electronic' ? 'Electronic (in use)' : 'Electronic',
                },
              ]}
              onValue={setKit}
            />
            <div className={styles['row']} role="group" aria-label="Audition the kit">
              {KIT_AUDITIONS.map((entry) => (
                <button
                  key={entry.sound}
                  type="button"
                  className={styles['key']}
                  data-action={`audition-drum-${entry.sound}`}
                  onClick={() => {
                    auditionDrum(entry.sound);
                  }}
                >
                  {entry.label}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className={styles['row']}>
              <label className={styles['field']}>
                Search
                <input
                  className={styles['search']}
                  type="search"
                  value={query}
                  data-field="track-sound-search"
                  onChange={(event) => {
                    setQuery(event.currentTarget.value);
                  }}
                />
              </label>
              <SegmentedControl
                label="Show slots"
                field="track-sound-filter"
                value={filter}
                options={[
                  { value: 'occupied', label: 'Occupied' },
                  { value: 'empty', label: 'Empty' },
                  { value: 'all', label: 'All 256' },
                ]}
                onValue={setFilter}
              />
            </div>
            <div
              className={styles['slots']}
              role="radiogroup"
              aria-label="Preset slot"
              data-slot-count={shown.length}
            >
              {presetSlotsByUse(shown).map((group) => (
                <div
                  key={group.use}
                  className={styles['soundGroup']}
                  role="group"
                  aria-label={group.use === 'used-in-song' ? 'Used in this song' : 'Not used'}
                  data-sound-group={group.use}
                >
                  <p className={styles['groupHeading']}>
                    {group.use === 'used-in-song' ? 'Used in this song' : 'Not used'}
                  </p>
                  {group.slots.map((view) => (
                    <button
                      key={view.slot}
                      type="button"
                      role="radio"
                      className={view.state.kind === 'empty' ? styles['slotEmpty'] : styles['slot']}
                      aria-checked={view.slot === slot}
                      data-track-sound-slot={view.slot}
                      data-current-sound={view.slot === track.preset ? 'true' : undefined}
                      onClick={() => {
                        setSlot(view.slot);
                        setError(undefined);
                      }}
                    >
                      <span>{slotText(view.slot)}</span>
                      <span className={styles['slotName']}>
                        {view.state.kind === 'occupied' ? view.state.preset.name : 'empty'}
                      </span>
                      <span className={styles['slotMeta']}>
                        {view.state.kind === 'occupied'
                          ? `${voiceLabel(view.state.preset)}${O.isSome(view.category) ? ` / ${view.category.value}` : ' / custom'}`
                          : 'silence'}
                        {view.usedBy.length > 0
                          ? ` / track${view.usedBy.length === 1 ? '' : 's'} ${view.usedBy.map((used) => String(used + 1)).join(', ')}`
                          : ''}
                        {view.slot === track.preset ? ' / current' : ''}
                      </span>
                    </button>
                  ))}
                </div>
              ))}
              {shown.length === 0 ? (
                <p className={styles['readout']}>No slot matches.</p>
              ) : null}
            </div>
            <p className={styles['readout']} data-track-sound-selection={slot}>
              {slot === undefined
                ? 'No slot stated.'
                : `${slotText(slot)} ${preset?.name ?? 'empty - this track falls silent'}`}
            </p>
          </>
        )}
        {error === undefined ? null : (
          <p className={styles['error']} role="alert" data-dialog-error="true">
            {error}
          </p>
        )}
        <div className={styles['row']}>
          {track.kind === 'chip' ? (
            <button
              type="button"
              className={styles['key']}
              data-action="audition-track-sound"
              disabled={preset === undefined}
              onClick={auditionPreset}
            >
              Audition C4
            </button>
          ) : null}
          <button
            type="button"
            className={styles['key']}
            data-action="cancel-track-sound"
            onClick={props.onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className={styles['primary']}
            data-action="use-track-sound"
            disabled={track.kind === 'chip' && slot === undefined}
            onClick={() => {
              if (track.kind === 'drums') {
                use({ kind: 'drum-kit', kit });
              } else if (slot !== undefined) {
                use({ kind: 'preset', preset: slot });
              }
            }}
          >
            Use this sound
          </button>
        </div>
      </div>
    </ShellDialog>
  );
};
