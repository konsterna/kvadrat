'use client';

import type { Command } from '@kvadrat/domain/commands';
import type { KeyMode } from '@kvadrat/domain/music';
import type { MixerState } from '@kvadrat/domain/preset';
import type { Clip, Project, Track } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { useState } from 'react';

import type { EffectsField, MixerField } from '../settings/settings';
import {
  addSectionCommand,
  authorCommand,
  CHIP_ROLES,
  chipRoleOf,
  chordBarCommand,
  chordBarText,
  clearChordsCommand,
  clipUse,
  commentCommand,
  DELAY_DIVISIONS,
  delayDivisionCommand,
  delayDivisionOf,
  duplicateClipCommand,
  effectsFieldCommand,
  keyCommand,
  mixerFieldCommand,
  removeClipCommand,
  renameClipCommand,
  renameSectionCommand,
  resizeSectionCommand,
  stateChordsCommand,
  tempoCommand,
  timeSignatureCommand,
  titleCommand,
  trackNameCommand,
} from '../settings/settings';
import { mixerStateCommand } from '../state/editor-state';
import type { EditorNotice } from './piano-roll';
import styles from './song-settings.module.css';

/**
 * The song, mixer, and credits panels, and the clip actions beside
 * the palette: fields and sliders over the one project, every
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
  readonly shape: 'single' | 'wide' | 'multi' | 'short';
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
      : props.shape === 'short'
        ? styles['inputShort']
        : styles['input'];
  return (
    <label className={styles['field']}>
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

/** The bar a section starts at, 1-based, derived from the tiling. */
const sectionStartBar = (project: Project, sectionIndex: number): number =>
  project.sections
    .slice(0, sectionIndex)
    .reduce((total, section) => total + section.bars, 1);

/**
 * The song panel: title, author, comment, tempo, meter, key, and the
 * sections with their chord lane, one field a bar in the JSON
 * notation. Sections are markers, so no edit here shifts a
 * placement, and a shrink past one is the domain's refusal, shown.
 *
 * @param props - The project, the command route, and the notice.
 * @returns The song panel.
 */
export const SongPanel = (props: SettingsProps) => {
  const { project } = props;
  const key = O.isSome(project.key) ? project.key.value : undefined;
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
        <DraftField
          label="Tempo BPM"
          field="tempo"
          shape="short"
          value={String(project.tempo)}
          onCommit={(text) => run(props, tempoCommand(text))}
        />
        <DraftField
          label="Meter"
          field="meter-numerator"
          shape="short"
          value={String(project.timeSignature.numerator)}
          onCommit={(text) =>
            run(props, timeSignatureCommand(text, project.timeSignature.denominator))
          }
        />
        <label className={styles['field']}>
          Beat
          <select
            className={styles['select']}
            data-field="meter-denominator"
            value={project.timeSignature.denominator}
            onChange={(event) => {
              run(
                props,
                timeSignatureCommand(
                  String(project.timeSignature.numerator),
                  Number(event.currentTarget.value),
                ),
              );
            }}
          >
            {[2, 4, 8].map((denominator) => (
              <option key={denominator} value={denominator}>
                /{String(denominator)}
              </option>
            ))}
          </select>
        </label>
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
        <label className={styles['field']}>
          Mode
          <select
            className={styles['select']}
            data-field="key-mode"
            value={key?.mode ?? 'major'}
            disabled={key === undefined}
            onChange={(event) => {
              if (key !== undefined) {
                statedKey(
                  String(key.root),
                  event.currentTarget.value === 'minor' ? 'minor' : 'major',
                );
              }
            }}
          >
            <option value="major">Major</option>
            <option value="minor">Minor</option>
          </select>
        </label>
      </div>
      <DraftField
        label="Comment"
        field="comment"
        shape="multi"
        value={O.isSome(project.comment) ? project.comment.value : ''}
        onCommit={(text) => props.onCommand(commentCommand(text))}
      />

      <div className={styles['row']}>
        <h3 className={styles['subheading']}>Sections</h3>
        <button
          type="button"
          className={styles['key']}
          data-action="add-section"
          onClick={() => {
            props.onCommand(addSectionCommand(project, O.none));
          }}
        >
          Add section
        </button>
      </div>
      <div className={styles['sections']}>
        {project.sections.map((section, sectionIndex) => {
          const start = sectionStartBar(project, sectionIndex);
          return (
            <div
              key={sectionIndex}
              className={styles['section']}
              data-section={sectionIndex}
            >
              <div className={styles['row']}>
                <span className={styles['barSpan']}>
                  {String(start)}-{String(start + section.bars - 1)}
                </span>
                <DraftField
                  label="Name"
                  field={`section-name-${String(sectionIndex)}`}
                  shape="single"
                  value={section.name}
                  onCommit={(text) => {
                    const command = renameSectionCommand(project, sectionIndex, text);
                    return O.isSome(command) ? props.onCommand(command.value) : 'refused';
                  }}
                />
                <DraftField
                  label="Bars"
                  field={`section-bars-${String(sectionIndex)}`}
                  shape="short"
                  value={String(section.bars)}
                  onCommit={(text) => run(props, resizeSectionCommand(project, sectionIndex, text))}
                />
                <button
                  type="button"
                  className={styles['key']}
                  data-action={`add-section-after-${String(sectionIndex)}`}
                  onClick={() => {
                    props.onCommand(addSectionCommand(project, O.some(sectionIndex + 1)));
                  }}
                >
                  Add after
                </button>
                <button
                  type="button"
                  className={styles['key']}
                  data-action={`delete-section-${String(sectionIndex)}`}
                  onClick={() => {
                    props.onCommand({ kind: 'remove-section', sectionIndex });
                  }}
                >
                  Delete
                </button>
                {O.isNone(section.chords) ? (
                  <button
                    type="button"
                    className={styles['key']}
                    data-action={`state-chords-${String(sectionIndex)}`}
                    onClick={() => {
                      const command = stateChordsCommand(project, sectionIndex);
                      if (O.isSome(command)) {
                        props.onCommand(command.value);
                      }
                    }}
                  >
                    State chords
                  </button>
                ) : (
                  <button
                    type="button"
                    className={styles['key']}
                    data-action={`clear-chords-${String(sectionIndex)}`}
                    onClick={() => {
                      const command = clearChordsCommand(project, sectionIndex);
                      if (O.isSome(command)) {
                        props.onCommand(command.value);
                      }
                    }}
                  >
                    Clear chords
                  </button>
                )}
              </div>
              {O.isNone(section.chords) ? null : (
                <div className={styles['chords']}>
                  {section.chords.value.map((bar, barIndex) => (
                    <DraftField
                      key={barIndex}
                      label={String(start + barIndex)}
                      field={`chord-${String(sectionIndex)}-${String(barIndex)}`}
                      shape="single"
                      value={chordBarText(bar)}
                      onCommit={(text) =>
                        run(props, chordBarCommand(project, sectionIndex, barIndex, text))
                      }
                    />
                  ))}
                </div>
              )}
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
                <button
                  type="button"
                  className={styles['key']}
                  aria-label={`Mute ${trackLabel(track)}`}
                  aria-pressed={track.mixer.state === 'muted'}
                  onClick={() => {
                    state(track, 'muted');
                  }}
                >
                  M
                </button>
                <button
                  type="button"
                  className={styles['key']}
                  aria-label={`Solo ${trackLabel(track)}`}
                  aria-pressed={track.mixer.state === 'solo'}
                  onClick={() => {
                    state(track, 'solo');
                  }}
                >
                  S
                </button>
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
        <label className={styles['field']}>
          Delay time
          <select
            className={styles['select']}
            data-field="delay-division"
            value={project.effects.delay.division}
            onChange={(event) => {
              const division = delayDivisionOf(event.currentTarget.value);
              if (O.isSome(division)) {
                props.onCommand(delayDivisionCommand(project, division.value));
              }
            }}
          >
            {DELAY_DIVISIONS.map((division) => (
              <option key={division} value={division}>
                {division}
              </option>
            ))}
          </select>
        </label>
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

/** The clip actions' props: the panel props, the clip, and the selection. */
export type ClipActionsProps = SettingsProps & {
  readonly clip: Clip;
  readonly onSelect: (clip: string | undefined) => void;
};

/**
 * One clip's actions beside the palette: duplicate it whole as the
 * variation to edit next, rename it with its references following,
 * or delete it where nothing uses it, its uses stated either way.
 *
 * @param props - The project, the clip, and the selection route.
 * @returns The clip actions.
 */
export const ClipActions = (props: ClipActionsProps) => {
  const { project, clip } = props;
  const use = clipUse(project, clip.id);
  return (
    <div className={styles['clipActions']} data-clip-actions={clip.id}>
      <p className={styles['uses']}>
        {clip.id} / {String(use.placements)} placement{use.placements === 1 ? '' : 's'} /{' '}
        {String(use.scenes)} scene{use.scenes === 1 ? '' : 's'}
      </p>
      <DraftField
        label="Clip name"
        field="clip-name"
        shape="single"
        value={clip.id}
        onCommit={(text) => {
          const done = run(props, renameClipCommand(clip, text));
          if (done === 'accepted') {
            props.onSelect(text);
          }
          return done;
        }}
      />
      <div className={styles['row']}>
        <button
          type="button"
          className={styles['key']}
          data-action="duplicate-clip"
          onClick={() => {
            const command = duplicateClipCommand(project, clip);
            if (props.onCommand(command) === 'accepted' && command.kind === 'add-clip') {
              props.onSelect(command.clip.id);
              props.onNotice({
                kind: 'info',
                message: `${command.clip.id} added unplaced: click a track to place it, or Edit to write the variation.`,
              });
            }
          }}
        >
          Duplicate clip
        </button>
        <button
          type="button"
          className={styles['key']}
          data-action="delete-clip"
          onClick={() => {
            if (run(props, removeClipCommand(project, clip)) === 'accepted') {
              props.onSelect(undefined);
            }
          }}
        >
          Delete clip
        </button>
      </div>
    </div>
  );
};

/**
 * The credits surface the specification asks the page to carry: the
 * code license, the sample sources and their CC0 dedication, and
 * the modifications, with the manifest for the per-file record.
 *
 * @returns The credits panel.
 */
export const CreditsPanel = () => (
  <section className={styles['panel']} aria-label="Credits" data-panel="credits">
    <h2 className={styles['heading']}>Credits</h2>
    <div className={styles['credits']}>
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
    </div>
  </section>
);
