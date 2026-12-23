'use client';

import type { Command } from '@kvadrat/domain/commands';
import type { Identifier } from '@kvadrat/domain/primitives';
import type { Project, SectionDefinition, Track } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { ChevronLeft, ChevronRight, Copy, LayoutTemplate, Pencil, Plus, Settings2, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { InstanceRow } from '../sections/sequence';
import {
  duplicateInstance,
  insertInstance,
  instanceRows,
  labelInstanceCommand,
  overrideClips,
  overrideCommand,
  removeInstanceCommand,
  silenceInstanceCommands,
} from '../sections/sequence';
import {
  clipboardWords,
  copyInstance,
  pasteInstance,
  renderClipboardError,
} from '../editing/clipboard';
import { dragStanding, insertionIndexAt, moveIndexForInsertion } from '../editing/drag';
import type { CommandOutcome } from './arrange-dialogs';
import { useEditing } from './editing-shell';
import styles from './song-sequence.module.css';
import { ShellDialog, ToggleButton } from './shell';
import { TemplateDialog } from './template-dialog';
import { inspectorPresentation } from '../state/compact-controls';
import { BottomSheet } from './compact-controls';
import { useSmallWindow, useTapGate } from './use-window-axes';

/**
 * The song's sequence and one instance's exceptions (ADR 0028): the
 * appearances in order as presses with their badges, and the
 * inspector of the appearance in hand - its label, its place, the
 * tracks it drops, and its per-bar replacements and silences.
 *
 * Exceptions are stated by instance, track, and 1-based bar of the
 * part, never by an expanded block: the timeline below is a display
 * reading, and this is where the dropped chorus and the fill are
 * actually written. A dropped chorus is a few presses - duplicate,
 * then silence the tracks that fall away, overrides on a silenced
 * track cleared on the way - and every exception clears alone, or
 * all of them in one command. Legality is the domain's: an override
 * past the part, overlapping another, or naming a silenced track is
 * refused in its words.
 */

/** What the sequence surfaces are handed: the project, the selection, the routes. */
export type SequenceProps = {
  readonly project: Project;
  readonly selectedId: string | undefined;
  readonly onSelect: (id: string | undefined) => void;
  readonly onCommand: (command: Command) => CommandOutcome;
  readonly onCommands: (commands: readonly Command[]) => CommandOutcome;
  readonly onNotice: (message: string) => void;
  readonly onOpenSection: (id: Identifier) => void;
  readonly onInfo: (message: string) => void;
  readonly settingsPressed: 'pressed' | 'unpressed';
  readonly onToggleSettings: () => void;
};

/** What the instance inspector is handed: the sequence routes, minus the bar's own tools. */
export type SequenceInspectorProps = Omit<
  SequenceProps,
  'settingsPressed' | 'onToggleSettings'
>;

/** How far a pointer travels before a chip press is a reorder, in pixels. */
const DRAG_THRESHOLD_PIXELS = 4;

/** A chip carried along the sequence, or none. */
type ChipDrag =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'chip';
      readonly id: Identifier;
      readonly index: number;
      readonly startX: number;
      readonly startY: number;
      readonly currentX: number;
      readonly currentY: number;
      readonly insertion: number;
    };

/** A track's name as shown: the stated name, or its identifier. */
const trackName = (track: Track): string => (O.isSome(track.name) ? track.name.value : track.id);

/** The tracks in track order. */
const orderedTracks = (project: Project): readonly Track[] =>
  [...project.tracks].sort((first, second) => first.index - second.index);

/** What the add dialog is handed: the parts on offer, the place, the routes. */
type AddInstanceDialogProps = {
  readonly standing: 'open' | 'closed';
  readonly onStanding: (standing: 'open' | 'closed') => void;
  readonly project: Project;
  readonly after: InstanceRow | undefined;
  readonly onCommand: (command: Command) => CommandOutcome;
  readonly onSelect: (id: string | undefined) => void;
  readonly onTemplate: () => void;
};

/**
 * What to add, asked as one short question (ADR 0045): every part
 * the song holds, named with its bars, one press each - the press
 * sequences it after the appearance in hand, or at the end where
 * none stands, and puts it in hand. The structure template stands
 * at the foot as the other way to grow a song whole. A refusal
 * stands in the dialog, where the choice that earned it stands;
 * closing without a press adds nothing.
 *
 * @param props - The parts, the place, and the routes.
 * @returns The add dialog.
 */
const AddInstanceDialog = (props: AddInstanceDialogProps) => {
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  /** One part sequenced at the stated place, and in hand. */
  const pick = (definition: SectionDefinition): void => {
    const made = insertInstance(
      props.project,
      definition.id,
      props.after === undefined ? O.none : O.some(props.after.index + 1),
    );
    const outcome = props.onCommand(made.command);
    if (outcome.kind === 'accepted') {
      setRefusal(undefined);
      props.onSelect(made.instance.id);
      props.onStanding('closed');
    } else {
      setRefusal(outcome.message);
    }
  };
  return (
    <ShellDialog
      title="Add section"
      description={
        props.after === undefined
          ? 'Sequence one part at the end of the song.'
          : `Sequence one part after ${props.after.label}.`
      }
      standing={props.standing}
      onStanding={props.onStanding}
    >
      <div className={styles['addDialog']} data-add-instance-dialog="true">
        <span className={styles['addPlace']}>
          {props.after === undefined ? 'At the end' : `After ${props.after.label}`}
        </span>
        {props.project.sectionDefinitions.map((definition) => (
          <button
            key={definition.id}
            type="button"
            className={styles['addChoice']}
            data-action="add-instance-pick"
            data-section={definition.id}
            onClick={() => {
              pick(definition);
            }}
          >
            <span className={styles['addChoiceName']}>{definition.name}</span>
            <span className={styles['addChoiceMeta']}>{String(definition.bars)} bars</span>
          </button>
        ))}
        {refusal === undefined ? null : (
          <p className={styles['refusal']} role="alert" data-add-refusal="true">
            {refusal}
          </p>
        )}
        <span className={styles['addRule']} aria-hidden="true" />
        <button
          type="button"
          className={styles['addChoice']}
          data-action="add-template"
          onClick={() => {
            setRefusal(undefined);
            props.onStanding('closed');
            props.onTemplate();
          }}
        >
          <LayoutTemplate size={15} aria-hidden="true" />
          <span className={styles['addChoiceName']}>Structure template...</span>
          <span className={styles['addChoiceMeta']}>a whole shape at once</span>
        </button>
      </div>
    </ShellDialog>
  );
};

/**
 * The song bar (ADR 0045): the title on its own row, with the tools
 * - add, and Song settings by its icon alone - and under it the
 * structure strip, the appearances in order as tall blocks, so the
 * song reads as the blocks it is built from before the timeline
 * below states every bar. A click selects; a double-click opens
 * the part itself in Sections.
 *
 * @param props - The sequence standing and routes.
 * @returns The song bar: the title row and the structure strip.
 */
export const SequenceBar = (props: SequenceProps) => {
  const { project } = props;
  const editing = useEditing();
  const [drag, setDrag] = useState<ChipDrag>({ kind: 'none' });
  const chips = useRef<HTMLDivElement>(null);
  const [dragged, setDragged] = useState<'dragged' | 'pressed'>('pressed');
  // A chip answers its release, never its landing (ADR 0042): a
  // swipe along the sequence scrolls it and selects nothing.
  const tapGate = useTapGate();
  const rows = instanceRows(project);
  const [templateDialog, setTemplateDialog] = useState<'open' | 'closed'>('closed');
  const [addDialog, setAddDialog] = useState<'open' | 'closed'>('closed');
  const selected = rows.find((row) => row.instance.id === props.selectedId);
  /** One appearance copied, exceptions and all. */
  const copy = (row: InstanceRow): void => {
    editing.onClipboard(copyInstance(row.instance));
    props.onInfo(`Copied ${clipboardWords(copyInstance(row.instance))}: ${row.label}.`);
  };
  /** One appearance cut: held only where the song kept another. */
  const cut = (row: InstanceRow): void => {
    const command = removeInstanceCommand(project, row.instance.id);
    if (E.isLeft(command)) {
      props.onNotice(command.left);
      return;
    }
    if (props.onCommand(command.right).kind === 'accepted') {
      editing.onClipboard(copyInstance(row.instance));
      props.onSelect(undefined);
    }
  };
  /** The held appearance sequenced at a position, and in hand. */
  const paste = (at: O.Option<number>): void => {
    const made = pasteInstance(project, editing.clipboard, at);
    if (E.isLeft(made)) {
      props.onNotice(renderClipboardError(made.left));
      return;
    }
    if (props.onCommand(made.right.command).kind === 'accepted') {
      props.onSelect(made.right.instance.id);
    }
  };
  /** One appearance again right after itself. */
  const duplicate = (row: InstanceRow): void => {
    const made = duplicateInstance(project, row.instance.id);
    if (E.isLeft(made)) {
      props.onNotice(made.left);
    } else if (props.onCommand(made.right.command).kind === 'accepted') {
      props.onSelect(made.right.instance.id);
    }
  };
  /** One appearance removed, where the song keeps another. */
  const remove = (row: InstanceRow): void => {
    const command = removeInstanceCommand(project, row.instance.id);
    if (E.isLeft(command)) {
      props.onNotice(command.left);
    } else if (props.onCommand(command.right).kind === 'accepted') {
      props.onSelect(undefined);
    }
  };

  useEffect(() => {
    if (drag.kind === 'none') {
      return undefined;
    }
    /** The carried chip followed on the window; the insertion place is the pure reading. */
    const move = (event: PointerEvent): void => {
      const centers = [...(chips.current?.querySelectorAll<HTMLElement>('[data-instance]') ?? [])].map(
        (element) => {
          const rect = element.getBoundingClientRect();
          return rect.left + rect.width / 2;
        },
      );
      setDrag({
        ...drag,
        currentX: event.clientX,
        currentY: event.clientY,
        insertion: insertionIndexAt(centers, event.clientX),
      });
    };
    /**
     * Released: the one `move-instance` the insertion means, or no
     * command where the chip stands in its own place - a reorder is
     * one undo step, and a click that wandered is none.
     */
    const up = (event: PointerEvent): void => {
      const finished = { ...drag, currentX: event.clientX, currentY: event.clientY };
      setDrag({ kind: 'none' });
      if (
        dragStanding(
          { x: finished.startX, y: finished.startY },
          { x: finished.currentX, y: finished.currentY },
          DRAG_THRESHOLD_PIXELS,
        ) !== 'drag'
      ) {
        return;
      }
      setDragged('dragged');
      props.onSelect(finished.id);
      const to = moveIndexForInsertion(finished.index, finished.insertion, project.sequence.length);
      if (O.isSome(to)) {
        props.onCommand({ kind: 'move-instance', instance: finished.id, to: to.value });
      }
    };
    /** A cancelled pointer: the chip put down where it stood. */
    const cancel = (): void => {
      setDrag({ kind: 'none' });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  });

  const carried =
    drag.kind === 'chip' &&
    dragStanding(
      { x: drag.startX, y: drag.startY },
      { x: drag.currentX, y: drag.currentY },
      DRAG_THRESHOLD_PIXELS,
    ) === 'drag'
      ? drag
      : undefined;
  return (
    <>
      <div className={styles['titleRow']} data-song-title-row="true">
        <h2 className={styles['songTitle']} data-song-title="true" title={props.project.title}>
          Song - {props.project.title}
        </h2>
        <span className={styles['songMeta']}>
          {String(rows.length)} sections / {String(rows.reduce((total, row) => total + row.definition.bars, 0))} bars
        </span>
        <span className={styles['titleTools']}>
          <button
            type="button"
            className={styles['tool']}
            data-action="add-instance"
            aria-label={selected === undefined ? 'Add section at end' : `Add section after ${selected.label}`}
            title={selected === undefined ? 'Add section at end' : `Add section after ${selected.label}`}
            onClick={() => {
              setAddDialog('open');
            }}
          >
            <Plus size={16} aria-hidden="true" />
          </button>
          <ToggleButton
            label="Settings"
            action="song-settings"
            pressed={props.settingsPressed}
            onPress={props.onToggleSettings}
          >
            <Settings2 size={16} aria-hidden="true" />
          </ToggleButton>
        </span>
      </div>
      <AddInstanceDialog
        standing={addDialog}
        onStanding={setAddDialog}
        project={project}
        after={selected}
        onCommand={props.onCommand}
        onSelect={props.onSelect}
        onTemplate={() => {
          setTemplateDialog('open');
        }}
      />
      <TemplateDialog
        standing={templateDialog}
        onStanding={setTemplateDialog}
        onCommand={props.onCommand}
      />
      <div className={styles['strip']} data-sequence="true">
      <span className={styles['structureLabel']}>Structure</span>
      <div
        className={styles['chips']}
        ref={chips}
        data-insertion={carried?.insertion}
        onPointerMove={(event) => {
          tapGate.move(event);
        }}
        onPointerUp={(event) => {
          tapGate.up(event);
        }}
        onPointerCancel={(event) => {
          tapGate.cancel(event);
        }}
        data-long-press-menu="true"
        onContextMenu={(event) => {
          editing.openMenu(event, 'Song sequence', [
            {
              kind: 'action',
              label: 'Paste instance at end',
              shortcut: 'Ctrl/Cmd+V',
              standing: editing.clipboard.kind === 'instance' ? 'enabled' : 'disabled',
              onSelect: () => { paste(O.none); },
            },
          ]);
        }}
      >
        {rows.map((row) => (
          <button
            key={row.instance.id}
            type="button"
            className={row.instance.id === props.selectedId ? styles['chipSelected'] : styles['chip']}
            data-instance={row.instance.id}
            aria-pressed={row.instance.id === props.selectedId}
            aria-label={`Instance ${String(row.index + 1)}, ${row.label}, bar ${String(row.startBar)}${row.badges.length === 0 ? '' : `, ${row.badges.join(', ')}`}. Drag to reorder`}
            data-drop={
              carried === undefined
                ? undefined
                : carried.insertion === row.index
                  ? 'before'
                  : carried.insertion === rows.length && row.index === rows.length - 1
                    ? 'after'
                    : undefined
            }
            style={carried?.id === row.instance.id ? { opacity: 0.4 } : undefined}
            onFocus={(event) => {
              // Focus a finger or a mouse states on the landing is
              // no selection (ADR 0042); focus the keyboard walks
              // to is, as it always was.
              if (event.currentTarget.matches(':focus-visible')) {
                props.onSelect(row.instance.id);
              }
            }}
            onPointerDown={(event) => {
              tapGate.down(`instance-chip:${row.instance.id}`, event);
              if (event.button === 0 && event.pointerType !== 'touch') {
                // Reordering by drag is the mouse's; a finger
                // scrolls the sequence and moves a chip by its
                // menu's Move earlier and later, as ADR 0039 stated.
                setDragged('pressed');
                setDrag({
                  kind: 'chip',
                  id: row.instance.id,
                  index: row.index,
                  startX: event.clientX,
                  startY: event.clientY,
                  currentX: event.clientX,
                  currentY: event.clientY,
                  insertion: row.index,
                });
              }
            }}
            data-long-press-menu="true"
            onContextMenu={(event) => {
              props.onSelect(row.instance.id);
              editing.openMenu(event, `Instance ${row.label}`, [
                { kind: 'action', label: 'Edit section', onSelect: () => { props.onOpenSection(row.definition.id); } },
                { kind: 'rule' },
                { kind: 'action', label: 'Cut', shortcut: 'Ctrl/Cmd+X', onSelect: () => { cut(row); } },
                { kind: 'action', label: 'Copy', shortcut: 'Ctrl/Cmd+C', onSelect: () => { copy(row); } },
                {
                  kind: 'action',
                  label: 'Paste after this',
                  shortcut: 'Ctrl/Cmd+V',
                  standing: editing.clipboard.kind === 'instance' ? 'enabled' : 'disabled',
                  onSelect: () => { paste(O.some(row.index + 1)); },
                },
                { kind: 'action', label: 'Duplicate', shortcut: 'Ctrl/Cmd+D', onSelect: () => { duplicate(row); } },
                { kind: 'rule' },
                { kind: 'action', label: 'Move earlier', standing: row.index === 0 ? 'disabled' : 'enabled', onSelect: () => { props.onCommand({ kind: 'move-instance', instance: row.instance.id, to: row.index - 1 }); } },
                { kind: 'action', label: 'Move later', standing: row.index >= rows.length - 1 ? 'disabled' : 'enabled', onSelect: () => { props.onCommand({ kind: 'move-instance', instance: row.instance.id, to: row.index + 1 }); } },
                { kind: 'action', label: 'Remove', shortcut: 'Delete', onSelect: () => { remove(row); } },
              ]);
            }}
            onClick={(event) => {
              if (tapGate.click(`instance-chip:${row.instance.id}`, event) !== 'act') {
                return;
              }
              if (dragged === 'dragged') {
                setDragged('pressed');
                return;
              }
              props.onSelect(row.instance.id);
            }}
            onDoubleClick={() => {
              props.onOpenSection(row.definition.id);
            }}
          >
            <span className={styles['chipName']}>
              {String(row.index + 1)}. {row.label}
            </span>
            <span className={styles['chipMeta']}>
              bar {String(row.startBar)} / {String(row.definition.bars)}b
              {row.badges.map((badge) => (
                <span key={badge} className={styles['badge']} data-instance-badge={badge}>
                  {badge}
                </span>
              ))}
            </span>
          </button>
        ))}
      </div>
      </div>
    </>
  );
};

/**
 * One appearance in hand: label, place, drops, and per-bar exceptions.
 *
 * @param props - The sequence routes, and the row standing selected.
 * @returns The instance inspector.
 */
const Inspector = (props: SequenceInspectorProps & { readonly row: InstanceRow }) => {
  const { project, row } = props;
  const { instance, definition } = row;
  const [label, setLabel] = useState(O.isSome(instance.name) ? instance.name.value : '');
  const [trackValue, setTrackValue] = useState('0');
  const [barValue, setBarValue] = useState('1');
  const [clipValue, setClipValue] = useState('silence');
  const tracks = orderedTracks(project);
  const track = tracks.find((candidate) => String(candidate.index) === trackValue) ?? tracks[0];
  const clips = track === undefined ? [] : overrideClips(project, track.index);
  const clip = clips.find((candidate) => candidate.id === clipValue);

  /** One reading judged: its refusal stated, or its command run. */
  const run = (command: E.Either<string, Command>): 'accepted' | 'refused' => {
    if (E.isLeft(command)) {
      props.onNotice(command.left);
      return 'refused';
    }
    return props.onCommand(command.right).kind;
  };
  /** This appearance again right after itself, the copy in hand. */
  const duplicate = (): void => {
    const made = duplicateInstance(project, instance.id);
    if (E.isLeft(made)) {
      props.onNotice(made.left);
    } else if (props.onCommand(made.right.command).kind === 'accepted') {
      props.onSelect(made.right.instance.id);
    }
  };
  /** This appearance removed, where the song keeps another. */
  const remove = (): void => {
    if (run(removeInstanceCommand(project, instance.id)) === 'accepted') {
      props.onSelect(undefined);
    }
  };
  /** The per-bar exception the form states, as its one command. */
  const setOverride = (): void => {
    if (track !== undefined) {
      run(
        overrideCommand(
          instance.id,
          track.index,
          Number(barValue),
          clip === undefined ? O.none : O.some(clip.id),
        ),
      );
    }
  };

  return (
    <section className={styles['inspector']} aria-label={`Instance ${row.label}`} data-instance-inspector={instance.id}>
      <div className={styles['line']}>
        <strong className={styles['title']}>
          {String(row.index + 1)}. {row.label}
        </strong>
        <span className={styles['meta']}>
          {definition.name} / bar {String(row.startBar)}-{String(row.startBar + definition.bars - 1)}
          {row.badges.length === 0 ? ' / part whole' : ` / ${row.badges.join(' / ')}`}
        </span>
        <label className={styles['field']}>
          Label
          <input
            className={styles['input']}
            data-field="instance-label"
            type="text"
            value={label}
            placeholder={definition.name}
            onChange={(event) => {
              setLabel(event.currentTarget.value);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                props.onCommand(labelInstanceCommand(instance.id, label));
              }
            }}
          />
        </label>
        <button type="button" className={styles['key']} data-action="instance-label-set" onClick={() => { props.onCommand(labelInstanceCommand(instance.id, label)); }}>
          Set label
        </button>
        <span className={styles['lineEnd']}>
          <button type="button" className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`} aria-label="Move earlier" data-action="instance-earlier" disabled={row.index === 0} onClick={() => { props.onCommand({ kind: 'move-instance', instance: instance.id, to: row.index - 1 }); }}>
            <ChevronLeft size={14} aria-hidden="true" />
          </button>
          <button type="button" className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`} aria-label="Move later" data-action="instance-later" disabled={row.index >= project.sequence.length - 1} onClick={() => { props.onCommand({ kind: 'move-instance', instance: instance.id, to: row.index + 1 }); }}>
            <ChevronRight size={14} aria-hidden="true" />
          </button>
          <button type="button" className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`} data-action="duplicate-instance" aria-label="Duplicate instance" title="Duplicate instance" onClick={duplicate}>
            <Copy size={14} aria-hidden="true" />
          </button>
          <button type="button" className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`} data-action="edit-instance-section" aria-label="Edit section" title="Edit section" onClick={() => { props.onOpenSection(definition.id); }}>
            <Pencil size={14} aria-hidden="true" />
          </button>
          <button type="button" className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`} data-action="delete-instance" aria-label="Remove instance" title="Remove instance" onClick={remove}>
            <Trash2 size={14} aria-hidden="true" />
          </button>
        </span>
      </div>

      <div className={styles['line']} role="group" aria-label="Silenced tracks for this instance">
        <span className={styles['groupLabel']}>Drop tracks</span>
        {tracks.map((candidate) => {
          const silenced = instance.silencedTracks.includes(candidate.index);
          const held = instance.overrides.filter((override) => override.track === candidate.index).length;
          return (
            <ToggleButton
              key={candidate.id}
              mark={['data-silence-track', String(candidate.index)]}
              pressed={silenced ? 'pressed' : 'unpressed'}
              label={`${silenced ? 'Sound' : 'Silence'} ${trackName(candidate)} in ${row.label}${held === 0 || silenced ? '' : `, clearing ${String(held)} override${held === 1 ? '' : 's'} first`}`}
              onPress={() => {
                props.onCommands(
                  silenceInstanceCommands(project, instance.id, candidate.index, silenced ? 'sounding' : 'silenced'),
                );
              }}
            >
              {String(candidate.index + 1)} {trackName(candidate)}
            </ToggleButton>
          );
        })}
      </div>

      <div className={styles['line']} role="group" aria-label="Per-bar override">
        <span className={styles['groupLabel']}>Bar exception</span>
        <label className={styles['field']}>
          Track
          <select className={styles['select']} data-field="override-track" value={track === undefined ? '' : String(track.index)} onChange={(event) => { setTrackValue(event.currentTarget.value); setClipValue('silence'); }}>
            {tracks.map((candidate) => (
              <option key={candidate.id} value={candidate.index}>
                {String(candidate.index + 1)} {trackName(candidate)}
                {instance.silencedTracks.includes(candidate.index) ? ' (silenced)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className={styles['field']}>
          Bar
          <select className={styles['select']} data-field="override-bar" value={barValue} onChange={(event) => { setBarValue(event.currentTarget.value); }}>
            {Array.from({ length: definition.bars }, (_, index) => (
              <option key={index + 1} value={index + 1}>
                {String(index + 1)} of {definition.name}
              </option>
            ))}
          </select>
        </label>
        <label className={styles['field']}>
          Plays
          <select className={styles['select']} data-field="override-clip" value={clip === undefined ? 'silence' : clip.id} onChange={(event) => { setClipValue(event.currentTarget.value); }}>
            <option value="silence">Silence, this bar</option>
            {clips.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.id} ({String(candidate.bars)}b)
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={styles['primary']} data-action="set-override" onClick={setOverride}>
          Set exception
        </button>
        {track !== undefined && instance.silencedTracks.includes(track.index) ? (
          <span className={styles['meta']}>That track is dropped here; sound it first.</span>
        ) : null}
      </div>

      {row.exceptionCount === 0 ? null : (
        <div className={styles['line']} data-instance-exceptions="true">
          <span className={styles['groupLabel']}>Exceptions</span>
          {instance.silencedTracks.map((index) => {
            const standing = tracks.find((candidate) => candidate.index === index);
            return (
              <span key={`silence-${String(index)}`} className={styles['exception']}>
                {standing === undefined ? `track ${String(index + 1)}` : trackName(standing)} silenced
                <button type="button" className={styles['clear']} aria-label={`Clear silence on track ${String(index + 1)}`} data-clear-silence={index} onClick={() => { props.onCommand({ kind: 'set-instance-silence', instance: instance.id, track: index, state: 'sounding' }); }}>
                  <X size={12} aria-hidden="true" />
                </button>
              </span>
            );
          })}
          {[...instance.overrides]
            .sort((first, second) => (first.track === second.track ? first.bar - second.bar : first.track - second.track))
            .map((override) => {
              const standing = tracks.find((candidate) => candidate.index === override.track);
              return (
                <span key={`override-${String(override.track)}-${String(override.bar)}`} className={styles['exception']} data-override={`${String(override.track)}-${String(override.bar)}`}>
                  {standing === undefined ? `track ${String(override.track + 1)}` : trackName(standing)} bar {String(override.bar)}: {O.isSome(override.clip) ? override.clip.value : 'silence'}
                  <button type="button" className={styles['clear']} aria-label={`Clear override on track ${String(override.track + 1)} bar ${String(override.bar)}`} data-clear-override={`${String(override.track)}-${String(override.bar)}`} onClick={() => { props.onCommand({ kind: 'clear-instance-override', instance: instance.id, track: override.track, bar: override.bar }); }}>
                    <X size={12} aria-hidden="true" />
                  </button>
                </span>
              );
            })}
          <button type="button" className={styles['key']} data-action="clear-instance-exceptions" onClick={() => { props.onCommand({ kind: 'clear-instance-exceptions', instance: instance.id }); }}>
            Clear all exceptions
          </button>
        </div>
      )}
    </section>
  );
};

/**
 * The inspector of the appearance in hand, or the way to pick one.
 *
 * @param props - The sequence standing and routes.
 * @returns The inspector, keyed to its instance.
 */
export const InstanceInspector = (props: SequenceInspectorProps) => {
  const size = useSmallWindow();
  const row = instanceRows(props.project).find((candidate) => candidate.instance.id === props.selectedId);
  if (row === undefined) {
    return (
      <p className={styles['hint']} data-instance-hint="true">
        Click a section in the song to drop tracks or except a bar. Double-click edits the part
        itself, for every instance.
      </p>
    );
  }
  // Small, the exceptions are a half-modal sheet over the foot of
  // the timeline rather than a docked panel taking its height
  // (ADR 0040); closing the sheet puts the instance down.
  return inspectorPresentation(size) === 'bottom-sheet' ? (
    <BottomSheet
      title={row.label}
      description="This instance: its label, its place, dropped tracks, and per-bar exceptions."
      mark="instance"
      onClose={() => {
        props.onSelect(undefined);
      }}
    >
      <Inspector key={row.instance.id} {...props} row={row} />
    </BottomSheet>
  ) : (
    <Inspector key={row.instance.id} {...props} row={row} />
  );
};
