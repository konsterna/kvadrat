'use client';

import type { Command } from '@kvadrat/domain/commands';
import { isPresetSlot } from '@kvadrat/domain/primitives';
import type { Clip, Project } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { Drum, FileMusic, LibraryBig, Play, Square, X } from 'lucide-react';
import type { ReactNode } from 'react';

import { clipPaletteRows } from '../arrange/clip-palette';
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
import styles from './clips-mode.module.css';
import type { ContextItem } from './editing-shell';
import { useEditing } from './editing-shell';
import { MenuAction, MenuRule, OverflowMenu, ToggleButton } from './shell';

/**
 * The Clips mode's furniture: the library of one-line rows, whole in
 * its mode or docked under the song, and the frame a clip editor
 * stands in. A clip holds no sound (ADR 0028), so the frame states
 * the temporary track and preset it is heard through as temporary -
 * screen state, never saved in the clip and never written to the
 * track - beside a play button that loops the clip alone, placed or
 * not. Edits land as commands the moment they are made, so the frame
 * says saved immediately rather than offering a save that would
 * save nothing; closing is one large press, Escape, or the
 * breadcrumb, and none of them can lose work.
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
 * opens its editor, unplaced clips included.
 *
 * @param props - Project, standing, filter, and effects.
 * @returns The library.
 */
export const ClipLibrary = (props: ClipLibraryProps) => {
  const { project } = props;
  const editing = useEditing();
  const rows = clipPaletteRows(project, props.filter);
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
                      x{String(row.use.placements + row.use.scenes)}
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

/**
 * The chrome a clip editor stands in: Clips, then the clip, edits
 * saved immediately, the temporary sound with its play and stop, and
 * a close stated as an X and a word. A pattern's temporary kit is
 * stated here and switched in its editor, temporary either way -
 * the project's kit changes only on the drum track, in Song (ADR
 * 0031); an empty temporary slot is named silent before it is
 * pressed.
 *
 * @param props - Clip, temporary sound, audition standing, effects.
 * @returns The framed editor.
 */
export const ClipEditorFrame = (props: ClipEditorFrameProps) => {
  const { project, clip, sound } = props;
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
          <span className={styles['saved']}>Temporary sound, not saved</span>
          {sound.kind === 'chip' ? (
            <>
              <label className={styles['field']}>
                Track
                <select
                  className={styles['select']}
                  data-field="audition-track"
                  value={sound.track}
                  onChange={(event) => {
                    const track = chipTracks(project).find(
                      (candidate) => candidate.index === Number(event.currentTarget.value),
                    );
                    if (track !== undefined) {
                      props.onSound({ kind: 'chip', track: track.index, preset: track.preset });
                    }
                  }}
                >
                  {chipTracks(project).map((track) => (
                    <option key={track.id} value={track.index}>
                      {String(track.index + 1)} {O.isSome(track.name) ? track.name.value : track.id}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles['field']}>
                Preset
                <select
                  className={styles['select']}
                  data-field="audition-preset"
                  value={sound.preset}
                  onChange={(event) => {
                    const slot = Number(event.currentTarget.value);
                    if (isPresetSlot(slot)) {
                      props.onSound({ ...sound, preset: slot });
                    }
                  }}
                >
                  {project.presets.flatMap((state, slot) =>
                    state.kind === 'occupied' || slot === sound.preset
                      ? [
                          <option key={slot} value={slot}>
                            {String(slot).padStart(3, '0')}{' '}
                            {state.kind === 'occupied' ? state.preset.name : '(empty)'}
                          </option>,
                        ]
                      : [],
                  )}
                </select>
              </label>
            </>
          ) : (
            <span className={styles['saved']}>
              Track {String(sound.track + 1)} / {sound.kit} kit
            </span>
          )}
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
    </section>
  );
};
