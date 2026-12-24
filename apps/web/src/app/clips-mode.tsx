'use client';

import type { Command } from '@kvadrat/domain/commands';
import type { DrumKit } from '@kvadrat/domain/music';
import { isPresetSlot } from '@kvadrat/domain/primitives';
import type { PresetSlot } from '@kvadrat/domain/primitives';
import type { Clip, Project, Track } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { ArrowUpDown, Drum, FileMusic, LibraryBig, Play, Square, Volume2, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';

import type { ClipSort } from '../arrange/clip-palette';
import { sortedClipPaletteRows } from '../arrange/clip-palette';
import type { TemporarySound } from '../audio/clip-audition';
import { temporarySoundStanding } from '../audio/clip-audition';
import { chipTracks } from '../piano-roll/clips';
import {
  clipboardKeyOf,
  clipboardWords,
  copyClip,
  pasteClip,
  renderClipboardError,
} from '../editing/clipboard';
import { removeClipCommand } from '../settings/settings';
import { ToolbarSelection } from './compact-controls';
import styles from './clips-mode.module.css';
import type { ContextItem } from './editing-shell';
import { useEditing } from './editing-shell';
import type { DialogStanding } from './shell';
import { MenuAction, MenuRule, OverflowMenu, ShellDialog, ToggleButton } from './shell';

/**
 * The Clips mode's furniture: the library of one-line rows, whole in
 * its mode or docked under the song, and the frame a clip editor
 * stands in. A clip holds no sound (ADR 0028), so the frame states
 * the temporary sound it is heard through - one source, a track, a
 * preset slot, or a kit (ADR 0054) - on one button opening the
 * dialog that chooses it, screen state only, never saved in the
 * clip and never written to a track, beside a play button that
 * loops the clip alone, placed or not. Edits land as commands the
 * moment they are made, so the frame says saved immediately rather
 * than offering a save that would save nothing; closing is one
 * large press, Escape, or the breadcrumb, and none of them can
 * lose work.
 */

/** What the library is handed: the song, the filter, and the verbs. */
export type ClipLibraryProps = {
  readonly project: Project;
  readonly standing: 'mode' | 'dock';
  readonly filter: string;
  readonly selected: string | undefined;
  readonly onFilter: (filter: string) => void;
  readonly onPick: (clip: Clip) => void;
  readonly onEdit: (clip: Clip) => void;
  readonly onPlace: (clip: Clip) => void;
  readonly onDuplicate: (clip: Clip) => void;
  readonly onRename: (clip: Clip) => void;
  readonly onDelete: (clip: Clip) => void;
  readonly onNewClip: () => void;
  readonly onNewPattern: () => void;
  readonly onPatternLibrary: () => void;
  readonly onCommand: (command: Command) => 'accepted' | 'refused';
  readonly onNotice: (notice: {
    readonly kind: 'info' | 'error';
    readonly message: string;
  }) => void;
  readonly children?: ReactNode;
};

/**
 * Every clip as one line: kind and track color, name, bars, uses, and
 * one ellipsis menu. A click picks the row up - for placing in the
 * dock, as the selection in the mode - and a double-click or Enter
 * opens its editor, unplaced clips included. The rows stand in the
 * order the bar's sort states - the project's own, by name, or by
 * category - a view choice held here and nowhere else (ADR 0056):
 * it moves no clip in the project and survives nothing.
 *
 * @param props - Project, standing, filter, and effects.
 * @returns The library.
 */
export const ClipLibrary = (props: ClipLibraryProps) => {
  const { project } = props;
  const editing = useEditing();
  const [sort, setSort] = useState<ClipSort>('project');
  const rows = sortedClipPaletteRows(project, props.filter, sort);
  /** One clip copied whole, stated in a snackbar. */
  const copy = (clip: Clip): void => {
    editing.onClipboard(copyClip(clip));
    props.onNotice({ kind: 'info', message: `Copied ${clipboardWords(copyClip(clip))}.` });
  };
  /** One clip cut: held only where its deletion was accepted, uses refusing in words. */
  const cut = (clip: Clip): void => {
    const command = removeClipCommand(project, clip);
    if (E.isLeft(command)) {
      props.onNotice({ kind: 'error', message: command.left });
      return;
    }
    if (props.onCommand(command.right) === 'accepted') {
      editing.onClipboard(copyClip(clip));
    }
  };
  /** The held clip pasted as new unplaced material, and picked up. */
  const paste = (): void => {
    const made = pasteClip(project, editing.clipboard);
    if (E.isLeft(made)) {
      props.onNotice({ kind: 'error', message: renderClipboardError(made.left) });
      return;
    }
    if (props.onCommand(made.right.command) === 'accepted') {
      props.onPick(made.right.clip);
    }
  };
  /** The paste item, standing only where a clip is held. */
  const pasteItem: ContextItem = {
    kind: 'action',
    label: 'Paste clip',
    shortcut: 'Ctrl/Cmd+V',
    standing: editing.clipboard.kind === 'clip' ? 'enabled' : 'disabled',
    onSelect: paste,
  };
  /** One row's verbs, the ellipsis menu's and the right-click's alike. */
  const clipItems = (clip: Clip): readonly ContextItem[] => [
    { kind: 'action', label: clip.kind === 'drum' ? 'Edit pattern' : 'Edit notes', shortcut: 'Enter', onSelect: () => { props.onEdit(clip); } },
    { kind: 'action', label: 'Place in a section', onSelect: () => { props.onPlace(clip); } },
    { kind: 'rule' },
    { kind: 'action', label: 'Cut', shortcut: 'Ctrl/Cmd+X', onSelect: () => { cut(clip); } },
    { kind: 'action', label: 'Copy', shortcut: 'Ctrl/Cmd+C', onSelect: () => { copy(clip); } },
    pasteItem,
    { kind: 'action', label: 'Duplicate', shortcut: 'Ctrl/Cmd+D', onSelect: () => { props.onDuplicate(clip); } },
    { kind: 'rule' },
    { kind: 'action', label: 'Rename...', onSelect: () => { props.onRename(clip); } },
    { kind: 'action', label: 'Delete clip', shortcut: 'Delete', onSelect: () => { props.onDelete(clip); } },
  ];
  return (
    <aside
      className={props.standing === 'mode' ? styles['library'] : styles['palette']}
      aria-label="Clips"
      data-clip-library={props.standing}
    >
      <div className={styles['paletteBar']}>
        <h2 className={styles['paletteHeading']}>Clips</h2>
        <span className={styles['paletteCount']}>
          {props.filter.trim() === ''
            ? String(project.clips.length)
            : `${String(rows.length)} / ${String(project.clips.length)}`}
        </span>
        <button
          type="button"
          className={styles['paletteKey']}
          data-action="new-note-clip"
          aria-label="New note clip"
          title="New note clip"
          onClick={props.onNewClip}
        >
          <FileMusic size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles['paletteKey']}
          data-action="new-drum-clip"
          aria-label="New drum pattern"
          title="New drum pattern"
          onClick={props.onNewPattern}
        >
          <Drum size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles['paletteKey']}
          data-action="pattern-library"
          aria-label="Pattern library"
          title="Pattern library"
          onClick={props.onPatternLibrary}
        >
          <LibraryBig size={15} aria-hidden="true" />
        </button>
        <label className={styles['paletteFilter']}>
          Filter
          <input
            type="search"
            data-field="clip-filter"
            value={props.filter}
            placeholder="lead, drum"
            onChange={(event) => {
              props.onFilter(event.currentTarget.value);
            }}
          />
        </label>
        <ToolbarSelection
          label="Sort"
          field="clip-sort"
          value={sort}
          icon={<ArrowUpDown size={15} aria-hidden="true" />}
          options={[
            { value: 'project', label: 'Project' },
            { value: 'name', label: 'Name' },
            { value: 'category', label: 'Category' },
          ]}
          onValue={setSort}
        />
        {props.children}
      </div>
      <div
        className={styles['clipScroll']}
        data-long-press-menu="true"
        onContextMenu={(event) => {
          editing.openMenu(event, 'Clips', [
            { kind: 'action', label: 'New note clip...', onSelect: props.onNewClip },
            { kind: 'action', label: 'New drum pattern...', onSelect: props.onNewPattern },
            { kind: 'action', label: 'Pattern library...', onSelect: props.onPatternLibrary },
            { kind: 'rule' },
            pasteItem,
          ]);
        }}
      >
        {project.clips.length === 0 ? (
          <p className={styles['paletteEmpty']}>No clips yet.</p>
        ) : rows.length === 0 ? (
          <p className={styles['paletteEmpty']}>No clips match.</p>
        ) : (
          <ul className={styles['clipList']}>
            {rows.map((row) => {
              const clip = row.clip;
              const facts = `${clip.id}, ${clip.kind === 'drum' ? 'drum pattern' : 'note clip'}, ${String(clip.bars)} bar${clip.bars === 1 ? '' : 's'}, ${String(row.use.placements)} placement${row.use.placements === 1 ? '' : 's'}, ${String(row.use.scenes)} scene${row.use.scenes === 1 ? '' : 's'}`;
              return (
                <li
                  key={clip.id}
                  className={styles['clipRow']}
                  data-clip-track={O.isSome(row.track) ? String(row.track.value) : undefined}
                >
                  <button
                    type="button"
                    className={clip.id === props.selected ? styles['clipSelected'] : styles['clip']}
                    data-clip-button={clip.id}
                    aria-pressed={clip.id === props.selected}
                    aria-label={`${facts}. ${props.standing === 'dock' ? 'Click to place it, double' : 'Double'}-click or Enter to edit it`}
                    title={facts}
                    data-long-press-menu="true"
                    onContextMenu={(event) => {
                      editing.openMenu(event, `Clip ${clip.id}`, clipItems(clip));
                    }}
                    onClick={() => {
                      props.onPick(clip);
                    }}
                    onDoubleClick={() => {
                      props.onEdit(clip);
                    }}
                    onKeyDown={(event) => {
                      const key = clipboardKeyOf(
                        event.key,
                        event.metaKey || event.ctrlKey ? 'command' : 'none',
                      );
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        props.onEdit(clip);
                      } else if (key === 'copy') {
                        event.preventDefault();
                        copy(clip);
                      } else if (key === 'cut') {
                        event.preventDefault();
                        cut(clip);
                      } else if (key === 'paste') {
                        event.preventDefault();
                        paste();
                      } else if (key === 'duplicate') {
                        event.preventDefault();
                        props.onDuplicate(clip);
                      } else if (event.key === 'Delete' || event.key === 'Backspace') {
                        event.preventDefault();
                        props.onDelete(clip);
                      }
                    }}
                  >
                    <span className={styles['clipChip']} data-kind={clip.kind} aria-hidden="true" />
                    <span className={styles['clipName']}>{clip.id}</span>
                    <span className={styles['clipMeta']}>
                      {String(clip.bars)} bar{clip.bars === 1 ? '' : 's'}
                    </span>
                    <span className={styles['clipUses']}>
                      {String(row.use.placements + row.use.scenes)} use
                      {row.use.placements + row.use.scenes === 1 ? '' : 's'}
                    </span>
                  </button>
                  <OverflowMenu label={`Clip menu for ${clip.id}`} mark={clip.id}>
                    <MenuAction
                      label={clip.kind === 'drum' ? 'Edit pattern' : 'Edit notes'}
                      shortcut="Enter"
                      onSelect={() => {
                        props.onEdit(clip);
                      }}
                    />
                    <MenuAction
                      label="Place in a section"
                      onSelect={() => {
                        props.onPlace(clip);
                      }}
                    />
                    <MenuRule />
                    <MenuAction
                      label="Copy"
                      shortcut="Ctrl/Cmd+C"
                      onSelect={() => {
                        copy(clip);
                      }}
                    />
                    <MenuAction
                      label="Duplicate"
                      shortcut="Ctrl/Cmd+D"
                      onSelect={() => {
                        props.onDuplicate(clip);
                      }}
                    />
                    <MenuAction
                      label="Rename..."
                      onSelect={() => {
                        props.onRename(clip);
                      }}
                    />
                    <MenuAction
                      label="Delete clip"
                      onSelect={() => {
                        props.onDelete(clip);
                      }}
                    />
                  </OverflowMenu>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
};

/** What a clip editor frame is handed: the clip, its temporary sound, the way out. */
export type ClipEditorFrameProps = {
  readonly project: Project;
  readonly clip: Clip;
  readonly sound: TemporarySound;
  readonly audition: 'playing' | 'stopped';
  readonly onSound: (sound: TemporarySound) => void;
  readonly onToggleAudition: () => void;
  readonly onClose: () => void;
  readonly children: ReactNode;
};

/** A track as the sound button and the dialog state it: its number, then its name or identifier. */
const trackWords = (track: Track): string =>
  `${String(track.index + 1)} ${O.isSome(track.name) ? track.name.value : track.id}`;

/** A preset slot as stated anywhere: its number padded to three, then its name, or its emptiness. */
const presetWords = (project: Project, slot: PresetSlot): string => {
  const state = project.presets[slot];
  return `${String(slot).padStart(3, '0')} ${state?.kind === 'occupied' ? state.preset.name : '(empty)'}`;
};

/** The one source a temporary sound states, as the frame's sound button says it. */
const temporarySoundWords = (project: Project, sound: TemporarySound): string => {
  switch (sound.kind) {
    case 'track': {
      const track = project.tracks.find((candidate) => candidate.index === sound.track);
      return track === undefined ? 'Track' : `Track ${trackWords(track)}`;
    }
    case 'preset':
      return `Preset ${presetWords(project, sound.preset)}`;
    case 'kit':
      return `Kit ${sound.kit}`;
  }
};

/** The tracks a clip can be heard through: the chip tracks for notes, the drum track for a pattern. */
const fittingTracks = (project: Project, clip: Clip): readonly Track[] =>
  clip.kind === 'note'
    ? chipTracks(project)
    : project.tracks.flatMap((track) => (track.kind === 'drums' ? [track] : []));

/** The kits a pattern can be heard through, acoustic first, as the song states them. */
const KITS: readonly DrumKit[] = ['acoustic', 'electronic'];

/** What the temporary sound dialog is handed: the clip, its sound, its standing, the routes. */
export type TemporarySoundDialogProps = {
  readonly project: Project;
  readonly clip: Clip;
  readonly sound: TemporarySound;
  readonly standing: DialogStanding;
  readonly onStanding: (standing: DialogStanding) => void;
  readonly onSound: (sound: TemporarySound) => void;
};

/**
 * The one place a clip's temporary sound is chosen (ADR 0054): a
 * dialog whose first line states the standing - the final sound is
 * decided by the track, and this sound is temporary, for hearing
 * the clip only - over the sources as groups. The tracks the clip
 * can be heard through, each stating what it carries, and beside
 * them the second source: the preset slots themselves for a note
 * clip, the kits for a pattern, the same dialog either way. The
 * source in hand stands pressed; an empty slot stands in the list
 * only where it is the one chosen, disabled and named silent. One
 * press chooses and closes. Nothing is committed to the song,
 * because a temporary sound is never a command.
 *
 * @param props - Clip, temporary sound, dialog standing, effects.
 * @returns The temporary sound dialog.
 */
export const TemporarySoundDialog = (props: TemporarySoundDialogProps) => {
  const { project, clip, sound } = props;
  /** One source chosen: stated through the route, and the dialog put down. */
  const choose = (next: TemporarySound): void => {
    props.onSound(next);
    props.onStanding('closed');
  };
  const presetSlots: readonly PresetSlot[] = project.presets.flatMap((state, slot) => {
    if (!isPresetSlot(slot)) {
      return [];
    }
    return state.kind === 'occupied' || (sound.kind === 'preset' && slot === sound.preset)
      ? [slot]
      : [];
  });
  return (
    <ShellDialog
      title="Temporary sound"
      description="Choose the one source the clip is heard through: a track, a preset slot, or a kit. The choice is temporary and is never saved."
      standing={props.standing}
      onStanding={props.onStanding}
    >
      <div className={styles['soundDialog']} data-sound-dialog="true">
        <p className={styles['soundNote']}>
          <Volume2 size={15} aria-hidden="true" /> The final sound is decided by the track. This
          sound is temporary, for hearing the clip only.
        </p>
        <section className={styles['soundGroup']} data-sound-group="track">
          <h3 className={styles['soundHeading']}>Track</h3>
          <ul className={styles['soundList']}>
            {fittingTracks(project, clip).map((track) => {
              const chosen = sound.kind === 'track' && sound.track === track.index;
              return (
                <li key={track.id}>
                  <button
                    type="button"
                    className={chosen ? styles['soundRowChosen'] : styles['soundRow']}
                    data-sound-track={track.index}
                    aria-pressed={chosen}
                    onClick={() => {
                      choose({ kind: 'track', track: track.index });
                    }}
                  >
                    <span className={styles['soundRowMain']}>Track {trackWords(track)}</span>
                    <span className={styles['soundRowMeta']}>
                      {track.kind === 'chip'
                        ? `Preset ${presetWords(project, track.preset)}`
                        : `Kit ${project.drumKit}, the project's`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
        {clip.kind === 'note' ? (
          <section className={styles['soundGroup']} data-sound-group="preset">
            <h3 className={styles['soundHeading']}>Preset</h3>
            <ul className={styles['soundList']}>
              {presetSlots.map((slot) => {
                const occupied = project.presets[slot]?.kind === 'occupied';
                const chosen = sound.kind === 'preset' && sound.preset === slot;
                return (
                  <li key={slot}>
                    <button
                      type="button"
                      className={chosen ? styles['soundRowChosen'] : styles['soundRow']}
                      data-sound-preset={slot}
                      aria-pressed={chosen}
                      disabled={!occupied}
                      onClick={() => {
                        choose({ kind: 'preset', preset: slot });
                      }}
                    >
                      <span className={styles['soundRowMain']}>
                        Preset {presetWords(project, slot)}
                      </span>
                      {occupied ? null : (
                        <span className={styles['soundRowMeta']}>Empty, so silent</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : (
          <section className={styles['soundGroup']} data-sound-group="kit">
            <h3 className={styles['soundHeading']}>Kit</h3>
            <ul className={styles['soundList']}>
              {KITS.map((kit) => {
                const chosen = sound.kind === 'kit' && sound.kit === kit;
                return (
                  <li key={kit}>
                    <button
                      type="button"
                      className={chosen ? styles['soundRowChosen'] : styles['soundRow']}
                      data-sound-kit={kit}
                      aria-pressed={chosen}
                      onClick={() => {
                        choose({ kind: 'kit', kit });
                      }}
                    >
                      <span className={styles['soundRowMain']}>Kit {kit}</span>
                      {kit === project.drumKit ? (
                        <span className={styles['soundRowMeta']}>The project's kit</span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </ShellDialog>
  );
};

/**
 * The chrome a clip editor stands in: Clips, then the clip, edits
 * saved immediately, the temporary sound stated on one button - its
 * one source, opening the dialog that chooses it (ADR 0054) - with
 * its play and stop, and a close stated as an X and a word. An
 * empty temporary slot is named silent before it is pressed.
 *
 * @param props - Clip, temporary sound, audition standing, effects.
 * @returns The framed editor.
 */
export const ClipEditorFrame = (props: ClipEditorFrameProps) => {
  const { project, clip, sound } = props;
  const [soundDialog, setSoundDialog] = useState<DialogStanding>('closed');
  const silent = temporarySoundStanding(project, sound) === 'empty-slot';
  return (
    <section className={styles['frame']} aria-label={`Clip ${clip.id}`} data-clip-editor={clip.id}>
      <div className={styles['frameHeader']}>
        <nav className={styles['crumbs']} aria-label="Breadcrumb">
          <button type="button" className={styles['crumbBack']} onClick={props.onClose}>
            Clips
          </button>
          <span className={styles['crumbSep']} aria-hidden="true">
            /
          </span>
        </nav>
        <h2 className={styles['frameTitle']}>{clip.id}</h2>
        <span className={styles['saved']} data-saved="immediate">
          Edits save immediately
        </span>
        <div className={styles['audition']} role="group" aria-label="Temporary sound">
          <button
            type="button"
            className={styles['soundKey']}
            data-field="audition-sound"
            aria-label={`Temporary sound: ${temporarySoundWords(project, sound)}`}
            title="Temporary sound"
            onClick={() => {
              setSoundDialog('open');
            }}
          >
            <Volume2 size={15} aria-hidden="true" />
            {temporarySoundWords(project, sound)}
          </button>
          <ToggleButton
            action="audition-clip"
            pressed={props.audition === 'playing' ? 'pressed' : 'unpressed'}
            title={silent ? 'The temporary preset slot is empty, so the clip is silent' : undefined}
            onPress={props.onToggleAudition}
          >
            {props.audition === 'playing' ? (
              <Square size={15} aria-hidden="true" />
            ) : (
              <Play size={15} aria-hidden="true" />
            )}
            {props.audition === 'playing' ? 'Stop clip' : silent ? 'Play clip (silent slot)' : 'Play clip'}
          </ToggleButton>
          <button
            type="button"
            className={styles['closeKey']}
            data-action="close-clip-editor"
            aria-label={`Close ${clip.id}`}
            onClick={props.onClose}
          >
            <X size={20} aria-hidden="true" />
            Close
          </button>
        </div>
      </div>
      {props.children}
      <TemporarySoundDialog
        project={project}
        clip={clip}
        sound={sound}
        standing={soundDialog}
        onStanding={setSoundDialog}
        onSound={props.onSound}
      />
    </section>
  );
};
