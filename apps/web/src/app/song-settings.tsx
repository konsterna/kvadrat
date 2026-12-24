'use client';

import type { Command } from '@kvadrat/domain/commands';
import type { KeyMode } from '@kvadrat/domain/music';
import type { MixerState } from '@kvadrat/domain/preset';
import type { Identifier } from '@kvadrat/domain/primitives';
import type { Project, Track } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { useState } from 'react';

import type { EffectsField, MixerField, ReservedScenes } from '../settings/settings';
import {
  authorCommand,
  CHIP_ROLES,
  chipRoleOf,
  chordBarText,
  commentCommand,
  DELAY_DIVISIONS,
  delayDivisionCommand,
  effectsFieldCommand,
  keyCommand,
  mixerFieldCommand,
  reservedScenesOf,
  tempoCommand,
  timeSignatureCommand,
  titleCommand,
  trackNameCommand,
} from '../settings/settings';
import { mixerStateCommand } from '../state/editor-state';
import { APP_VERSION } from '../state/version';
import { Stepper } from './arrange-dialogs';
import type { EditorNotice } from './piano-roll';
import styles from './song-settings.module.css';
import { SegmentedControl, ShellDialog, ToggleButton } from './shell';

/**
 * The song, mixer, and credits panels: steppers, pickers, sliders,
 * and the text fields a name needs, over the one project, every
 * gesture the one domain command the pure settings module reads it
 * as, refusals shown in the domain's or the notation's words.
 *
 * A field commits on blur or Enter, a slider on release, so one
 * gesture is one undoable command and typing is never a command a
 * keystroke. A refused edit puts the field back to what the project
 * holds; nothing here clamps, rounds, or repairs. The panels stand
 * beside the transport rather than replacing the screen, so an edit
 * while playing is sent to the player like every other revision: in
 * the arrangement it governs what starts at the next block boundary
 * (a tempo change keeps the musical position, voices already
 * sounding finish, a changed delay or reverb cuts its tail), and in
 * loop mode it waits for its bar, stated there.
 */

/** What every panel is handed: the project, the command route, the notice. */
export type SettingsProps = {
  readonly project: Project;
  readonly onCommand: (command: Command) => 'accepted' | 'refused';
  readonly onNotice: (notice: EditorNotice) => void;
};

/** Pitch class names with sharps, for the key picker. */
const KEY_ROOTS: readonly string[] = [
  'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B',
];

/** One reading run: its refusal stated, or its command applied. */
const run = (
  props: SettingsProps,
  reading: Either<string, Command>,
): 'accepted' | 'refused' => {
  if (E.isLeft(reading)) {
    props.onNotice({ kind: 'error', message: reading.left });
    return 'refused';
  }
  return props.onCommand(reading.right);
};

/** A text field's props: what the project holds, and the one commit. */
type DraftFieldProps = {
  readonly label: string;
  readonly value: string;
  readonly field: string;
  readonly shape: 'single' | 'wide' | 'multi' | 'short' | 'transport';
  readonly placeholder?: string;
  readonly onCommit: (text: string) => 'accepted' | 'refused';
};

/**
 * One draft field, keyed by what the project holds so undo, a load,
 * or an edit elsewhere restates it, and a refusal puts it back.
 *
 * @param props - The label, the standing value, and the commit.
 * @returns The field.
 */
const DraftFieldStanding = (props: DraftFieldProps) => {
  const [draft, setDraft] = useState(props.value);
  /** The gesture whole: an unchanged field states no command. */
  const commit = (): void => {
    if (draft !== props.value && props.onCommit(draft) === 'refused') {
      setDraft(props.value);
    }
  };
  const className =
    props.shape === 'wide'
      ? styles['inputWide']
      : props.shape === 'short' || props.shape === 'transport'
        ? styles['inputShort']
        : styles['input'];
  return (
    <label className={props.shape === 'transport' ? styles['fieldInline'] : styles['field']}>
      {props.label}
      {props.shape === 'multi' ? (
        <textarea
          className={styles['textarea']}
          data-field={props.field}
          rows={2}
          value={draft}
          placeholder={props.placeholder}
          onChange={(event) => {
            setDraft(event.currentTarget.value);
          }}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setDraft(props.value);
            }
          }}
        />
      ) : (
        <input
          className={className}
          data-field={props.field}
          type="text"
          value={draft}
          placeholder={props.placeholder}
          onChange={(event) => {
            setDraft(event.currentTarget.value);
          }}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.currentTarget.blur();
            } else if (event.key === 'Escape') {
              setDraft(props.value);
            }
          }}
        />
      )}
    </label>
  );
};

/**
 * A draft field restated whenever the project value moves.
 *
 * @param props - The label, the standing value, and the commit.
 * @returns The field.
 */
export const DraftField = (props: DraftFieldProps) => (
  <DraftFieldStanding key={props.value} {...props} />
);

/** A slider's props: its bounds, the standing value, and the one commit. */
type SliderFieldProps = {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly field: string;
  readonly onCommit: (value: number) => 'accepted' | 'refused';
};

/**
 * One slider, previewing its number while it travels and committing
 * once, on release, on a key let go, or on blur: one drag is one
 * undoable command, and the keyboard reaches the same values.
 *
 * @param props - The label, bounds, standing value, and commit.
 * @returns The slider with its number.
 */
const SliderFieldStanding = (props: SliderFieldProps) => {
  const [draft, setDraft] = useState(props.value);
  /** The gesture whole: an unchanged slider states no command. */
  const commit = (): void => {
    if (draft !== props.value && props.onCommit(draft) === 'refused') {
      setDraft(props.value);
    }
  };
  return (
    <label className={styles['slider']}>
      <span className={styles['sliderLabel']}>
        {props.label} <span className={styles['sliderValue']}>{String(draft)}</span>
      </span>
      <input
        type="range"
        data-field={props.field}
        min={props.min}
        max={props.max}
        step={1}
        value={draft}
        onChange={(event) => {
          setDraft(Number(event.currentTarget.value));
        }}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
    </label>
  );
};

/**
 * A slider restated whenever the project value moves.
 *
 * @param props - The label, bounds, standing value, and commit.
 * @returns The slider.
 */
const SliderField = (props: SliderFieldProps) => (
  <SliderFieldStanding key={props.value} {...props} />
);

/** What the reserved scenes section is handed: the reading, the command route. */
type ReservedScenesProps = {
  readonly reserved: ReservedScenes;
  readonly onCommand: (command: Command) => 'accepted' | 'refused';
};

/**
 * The reserved performance data a song carries, and the one way out
 * of it. Scenes have no editor yet (ADR 0030) and a clip one uses
 * cannot be deleted, so without this a demo's clips would stay
 * undeletable for a reason no screen could act on. The count stands
 * before anything is asked, the question is a modal because it is
 * one short question about one thing, and the answer is the domain's
 * one command: one undo step, the song itself untouched. It stands
 * only where scenes do, so a song without them states nothing here.
 *
 * @param props - The reserved scenes reading and the command route.
 * @returns The section, with its confirmation.
 */
const ReservedScenesSection = (props: ReservedScenesProps) => {
  const [dialog, setDialog] = useState<'open' | 'closed'>('closed');
  return (
    <div className={styles['reservedScenes']} data-reserved-scenes={props.reserved.count}>
      <h3 className={styles['subheading']}>Reserved scenes</h3>
      <p className={styles['uses']}>
        This song carries {props.reserved.counted}, reserved performance data with no editor yet.
        A clip a scene uses cannot be deleted.
      </p>
      <div className={styles['row']}>
        <button
          type="button"
          className={styles['key']}
          data-action="clear-scenes"
          aria-haspopup="dialog"
          onClick={() => {
            setDialog('open');
          }}
        >
          Clear {props.reserved.counted}...
        </button>
      </div>
      <ShellDialog
        title="Clear reserved scenes"
        description={props.reserved.confirmation}
        standing={dialog}
        onStanding={setDialog}
      >
        <p className={styles['confirmation']}>{props.reserved.confirmation}</p>
        <div className={styles['row']}>
          <button
            type="button"
            className={styles['key']}
            data-action="clear-scenes-cancel"
            onClick={() => {
              setDialog('closed');
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            className={styles['key']}
            data-action="clear-scenes-confirm"
            onClick={() => {
              // Closed first: the command takes the section itself
              // away, and a dialog should not be unmounted open.
              setDialog('closed');
              props.onCommand(props.reserved.command);
            }}
          >
            Clear scenes
          </button>
        </div>
      </ShellDialog>
    </div>
  );
};

/** What the song panel adds: the way into a section and a chord bar. */
export type SongPanelProps = SettingsProps & {
  readonly onSection: (sectionId: Identifier) => void;
  readonly onChord: (sectionId: Identifier, barIndex: number) => void;
  readonly onNewSection: () => void;
};

/**
 * The song panel: title, author, comment, the tempo and meter
 * stepped at the domain's own bounds, the key picked, and the
 * section parts with their chord bars as presses into the sections
 * editor and the chord picker, by definition. Nothing musical is typed here; a name is the only text.
 * Sections are parts (ADR 0028), so an edit changes every appearance,
 * and a shrink past a placement is the domain's refusal.
 *
 * @param props - The project, the command route, and the notice.
 * @returns The song panel.
 */
export const SongPanel = (props: SongPanelProps) => {
  const { project } = props;
  const key = O.isSome(project.key) ? project.key.value : undefined;
  const reserved = reservedScenesOf(project);
  /** A key edit from the two pickers, the other picker as it stands. */
  const statedKey = (root: string, mode: KeyMode): void => {
    run(props, keyCommand(root, mode));
  };
  return (
    <section className={styles['panel']} aria-label="Song settings" data-panel="song">
      <h2 className={styles['heading']}>Song</h2>
      <div className={styles['row']}>
        <DraftField
          label="Title"
          field="title"
          shape="wide"
          value={project.title}
          onCommit={(text) => props.onCommand(titleCommand(text))}
        />
        <DraftField
          label="Author"
          field="author"
          shape="single"
          value={O.isSome(project.author) ? project.author.value : ''}
          onCommit={(text) => props.onCommand(authorCommand(text))}
        />
        <Stepper
          label="Tempo"
          action="tempo"
          unit="BPM"
          value={project.tempo}
          min={40}
          max={240}
          coarse={10}
          onValue={(value) => {
            run(props, tempoCommand(String(value)));
          }}
        />
        <Stepper
          label="Meter"
          action="meter-numerator"
          value={project.timeSignature.numerator}
          min={1}
          max={32}
          onValue={(value) => {
            run(props, timeSignatureCommand(String(value), project.timeSignature.denominator));
          }}
        />
        <span className={styles['field']}>Beat</span>
        <SegmentedControl
          label="Beat"
          field="meter-denominator"
          value={String(project.timeSignature.denominator)}
          options={[2, 4, 8].map((denominator) => ({
            value: String(denominator),
            label: `/${String(denominator)}`,
          }))}
          onValue={(value) => {
            run(
              props,
              timeSignatureCommand(String(project.timeSignature.numerator), Number(value)),
            );
          }}
        />
        <label className={styles['field']}>
          Key
          <select
            className={styles['select']}
            data-field="key-root"
            value={key === undefined ? '' : String(key.root)}
            onChange={(event) => {
              statedKey(event.currentTarget.value, key?.mode ?? 'major');
            }}
          >
            <option value="">No key</option>
            {KEY_ROOTS.map((name, root) => (
              <option key={name} value={root}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <span className={styles['field']}>Mode</span>
        <SegmentedControl
          label="Key mode"
          field="key-mode"
          value={key?.mode ?? 'major'}
          standing={key === undefined ? 'disabled' : 'enabled'}
          options={[
            { value: 'major', label: 'Major' },
            { value: 'minor', label: 'Minor' },
          ]}
          onValue={(next) => {
            if (key !== undefined) {
              statedKey(String(key.root), next);
            }
          }}
        />
      </div>
      <DraftField
        label="Comment"
        field="comment"
        shape="multi"
        value={O.isSome(project.comment) ? project.comment.value : ''}
        onCommit={(text) => props.onCommand(commentCommand(text))}
      />
      {O.isSome(reserved) ? (
        <ReservedScenesSection reserved={reserved.value} onCommand={props.onCommand} />
      ) : null}

      <div className={styles['row']}>
        <h3 className={styles['subheading']}>Sections</h3>
        <button
          type="button"
          className={styles['key']}
          data-action="add-section"
          onClick={props.onNewSection}
        >
          New section...
        </button>
      </div>
      <div className={styles['sections']}>
        {project.sectionDefinitions.map((section) => {
          const uses = project.sequence.filter((instance) => instance.section === section.id).length;
          return (
            <div key={section.id} className={styles['section']} data-section={section.id}>
              <div className={styles['row']}>
                <span className={`${styles['barSpan'] ?? ''} ${styles['barSpanUses'] ?? ''}`}>
                  {uses === 0 ? 'unused' : `used ${String(uses)} time${uses === 1 ? '' : 's'}`}
                </span>
                <button
                  type="button"
                  className={styles['sectionName']}
                  data-section-button={section.id}
                  aria-label={`Edit section ${section.name}`}
                  onClick={() => {
                    props.onSection(section.id);
                  }}
                >
                  {section.name}
                  <span className={styles['sectionMeta']}>
                    {String(section.bars)} bars
                    {O.isSome(section.chords) ? '' : ' / no chords'}
                  </span>
                </button>
              </div>
              <div className={styles['chords']}>
                {Array.from({ length: section.bars }, (_, barIndex) => (
                  <button
                    key={barIndex}
                    type="button"
                    className={styles['barChip']}
                    data-chord-bar={`${section.id}-${String(barIndex)}`}
                    aria-label={`Chord for bar ${String(barIndex + 1)} of ${section.name}`}
                    onClick={() => {
                      props.onChord(section.id, barIndex);
                    }}
                  >
                    {String(barIndex + 1)}
                    <span className={styles['barChipValue']}>
                      {O.isSome(section.chords)
                        ? chordBarText(section.chords.value[barIndex] ?? [])
                        : '-'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

/** One mixer slider's stating: its label, field, and bounds. */
const MIXER_SLIDERS: readonly {
  readonly label: string;
  readonly field: MixerField;
  readonly min: number;
  readonly max: number;
}[] = [
  { label: 'Volume', field: 'volume', min: 0, max: 100 },
  { label: 'Pan', field: 'pan', min: -100, max: 100 },
  { label: 'Delay send', field: 'delaySend', min: 0, max: 100 },
  { label: 'Reverb send', field: 'reverbSend', min: 0, max: 100 },
];

/** One effect slider's stating: its label and field. */
const EFFECT_SLIDERS: readonly { readonly label: string; readonly field: EffectsField }[] = [
  { label: 'Delay feedback', field: 'delay-feedback' },
  { label: 'Delay level', field: 'delay-level' },
  { label: 'Reverb size', field: 'reverb-size' },
  { label: 'Reverb level', field: 'reverb-level' },
];

/** An effect field's standing percent. */
const effectsValue = (project: Project, field: EffectsField): number => {
  switch (field) {
    case 'delay-feedback':
      return project.effects.delay.feedback;
    case 'delay-level':
      return project.effects.delay.level;
    case 'reverb-size':
      return project.effects.reverb.size;
    case 'reverb-level':
      return project.effects.reverb.level;
  }
};

/** A track's name as shown: the stated name, or its identifier. */
const trackLabel = (track: Track): string => (O.isSome(track.name) ? track.name.value : track.id);

/**
 * The mixer panel: every track's name, role, volume, pan, sends,
 * mute, and solo, and the send delay and reverb they feed. The
 * master limiter is always on and has no setting, so no control
 * pretends otherwise.
 *
 * @param props - The project, the command route, and the notice.
 * @returns The mixer panel.
 */
export const MixerPanel = (props: SettingsProps) => {
  const { project } = props;
  /** Mute or solo one track, as project data through a command. */
  const state = (track: Track, wanted: MixerState): void => {
    const command = mixerStateCommand(
      project,
      track.index,
      track.mixer.state === wanted ? 'on' : wanted,
    );
    if (O.isSome(command)) {
      props.onCommand(command.value);
    }
  };
  return (
    <section className={styles['panel']} aria-label="Mixer and effects" data-panel="mixer">
      <h2 className={styles['heading']}>Mixer</h2>
      <div className={styles['tracks']}>
        {[...project.tracks]
          .sort((first, second) => first.index - second.index)
          .map((track) => (
            <div key={track.id} className={styles['track']} data-mixer-track={track.index}>
              <div className={styles['row']}>
                <span className={styles['barSpan']}>{String(track.index + 1)}</span>
                <DraftField
                  label="Name"
                  field={`track-name-${String(track.index)}`}
                  shape="single"
                  placeholder={track.id}
                  value={O.isSome(track.name) ? track.name.value : ''}
                  onCommit={(text) => props.onCommand(trackNameCommand(track.index, text))}
                />
                {track.kind === 'chip' ? (
                  <label className={styles['field']}>
                    Role
                    <select
                      className={styles['select']}
                      data-field={`track-role-${String(track.index)}`}
                      value={track.role}
                      onChange={(event) => {
                        const role = chipRoleOf(event.currentTarget.value);
                        if (O.isSome(role)) {
                          props.onCommand({
                            kind: 'set-track-role',
                            track: track.index,
                            role: role.value,
                          });
                        }
                      }}
                    >
                      {CHIP_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <span className={styles['barSpan']}>drums / {project.drumKit}</span>
                )}
                <ToggleButton
                  label={`Mute ${trackLabel(track)}`}
                  pressed={track.mixer.state === 'muted' ? 'pressed' : 'unpressed'}
                  onPress={() => {
                    state(track, 'muted');
                  }}
                >
                  M
                </ToggleButton>
                <ToggleButton
                  label={`Solo ${trackLabel(track)}`}
                  pressed={track.mixer.state === 'solo' ? 'pressed' : 'unpressed'}
                  onPress={() => {
                    state(track, 'solo');
                  }}
                >
                  S
                </ToggleButton>
              </div>
              <div className={styles['sliders']}>
                {MIXER_SLIDERS.map((slider) => (
                  <SliderField
                    key={slider.field}
                    label={slider.label}
                    field={`mixer-${slider.field}-${String(track.index)}`}
                    min={slider.min}
                    max={slider.max}
                    value={track.mixer[slider.field]}
                    onCommit={(value) =>
                      run(props, mixerFieldCommand(project, track.index, slider.field, value))
                    }
                  />
                ))}
              </div>
            </div>
          ))}
      </div>
      <h3 className={styles['subheading']}>Effects</h3>
      <div className={styles['row']}>
          <span className={styles['field']}>Delay time</span>
          <SegmentedControl
            label="Delay time"
            field="delay-division"
            value={project.effects.delay.division}
            options={DELAY_DIVISIONS.map((division) => ({ value: division, label: division }))}
            onValue={(division) => {
              props.onCommand(delayDivisionCommand(project, division));
            }}
          />
        {EFFECT_SLIDERS.map((slider) => (
          <SliderField
            key={slider.field}
            label={slider.label}
            field={`effects-${slider.field}`}
            min={0}
            max={100}
            value={effectsValue(project, slider.field)}
            onCommit={(value) => run(props, effectsFieldCommand(project, slider.field, value))}
          />
        ))}
      </div>
    </section>
  );
};

/**
 * The credits surface the specification asks the page to carry: the
 * release the page is, first, so a report can name it, then the
 * code license, the sample sources and their CC0 dedication, and
 * the modifications, with the manifest for the per-file record.
 *
 * Reading, not editing, so the shell stands it in a modal dialog
 * (ADR 0027); the words live here, beside the settings they credit.
 *
 * @returns The credits text.
 */
export const CreditsText = () => (
    <div className={styles['credits']} data-panel="credits">
      <p data-app-version={APP_VERSION}>
        <strong>Kvadrat {APP_VERSION}</strong>
      </p>
      <p>
        Code: <a href="https://github.com/konsterna/kvadrat">Kvadrat</a>, MIT license. Demo
        songs (Soda Pop Heart, Square Heart): original, AI-composed for this project, MIT like
        the code. Music you make here is yours, samples included.
      </p>
      <p>
        Acoustic drums, not MIT and not relicensed: every recording is dedicated to the public
        domain under{' '}
        <a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0 Universal</a>, no
        credit or royalties required. The kit is{' '}
        <a href="https://github.com/sfzinstruments/virtuosity_drums">Virtuosity Drums</a>,
        performed by Austin McMahon and released by Versilian Studios; the clap and shaker are
        from the <a href="https://github.com/sgossner/VCSL">VCSL</a> (Versilian Community Sample
        Library) by Versilian Studios LLC.
      </p>
      <p>
        Modifications: one medium-hard hit a sound, the source library&apos;s three microphones
        (stereo overheads, kick and snare close) summed as its own basic kit maps them, trimmed
        to the onset, faded at both ends, one gain a sound for kit balance, the mid tom derived
        by varispeeding the high tom down four semitones, the shaker resampled from 44.1 to 48
        kHz, converted to 16-bit with triangular dither. No equalization, compression, or reverb.
        The per-file record, pinned commits and hashes included, is the{' '}
        <a href="https://github.com/konsterna/kvadrat/blob/main/packages/audio-core/assets/acoustic-kit/README.md">
          sample manifest
        </a>
        .
      </p>
      <p>
        Third-party notices for the libraries bundled into this page (React, Next.js, Radix,
        fp-ts, Lucide) and for the sampled recordings are collected in{' '}
        <a href="https://github.com/konsterna/kvadrat/blob/main/NOTICE.md">NOTICE.md</a>.
      </p>
    </div>
);
