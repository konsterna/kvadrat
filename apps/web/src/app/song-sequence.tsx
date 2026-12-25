'use client';

import type { Command } from '@kvadrat/domain/commands';
import type { Identifier } from '@kvadrat/domain/primitives';
import { parseBarNumber } from '@kvadrat/domain/primitives';
import type { Clip, Project, SectionDefinition, Track } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Drum,
  Eraser,
  FileMusic,
  LayoutTemplate,
  Pencil,
  Play,
  Plus,
  Replace,
  Settings2,
  Square,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';

import type { InstanceRow } from '../sections/sequence';
import {
  clipFitsAt,
  duplicateInstance,
  exceptionCell,
  insertInstance,
  instanceRows,
  labelInstanceCommand,
  overrideClips,
  overrideCommand,
  partSoundsAt,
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
import { renderDomainError } from '../state/editor-state';
import type { CommandOutcome } from './arrange-dialogs';
import { useEditing } from './editing-shell';
import styles from './song-sequence.module.css';
import { ShellDialog, ToggleButton } from './shell';
import { TemplateDialog } from './template-dialog';
import { inspectorPresentation } from '../state/compact-controls';
import { BottomSheet } from './compact-controls';
import { useSmallWindow, useTapGate } from './use-window-axes';

/**
 * The song's structure and one instance's exceptions (ADR 0028,
 * ADR 0053 and its addendum): the appearances in order as one
 * connected map of blocks, each block as wide as its part is long,
 * and the inspector of the appearance in hand - its label, its
 * place, and its exceptions stated as a grid of tracks by bars
 * over the part.
 *
 * The map is the screen's subject and its editing surface; the
 * expanded timeline under it is a display reading. The map stands
 * under its own head row, named Structure as the timeline's head
 * names it, and states its lengths as the timeline states its own:
 * a start row over the blocks gives each appearance's first bar,
 * and each block carries one unit cell per bar of its part rather
 * than a count in numbers - and the blocks share one row structure,
 * so the names, the unit grids, and the meta rows line up across
 * the strip. Exceptions are stated by instance, track, and
 * 1-based bar of the part, never by an expanded block. On the
 * grid a track's header drops or sounds the track for this
 * instance, and a bar's cell opens the dialog that states what
 * plays there instead: the part as written, silence for that bar,
 * or one clip in full from that bar - a clip that would cross the
 * part's end standing greyed and unchoosable, its length in its
 * own column, each offered clip hearable there first through the
 * track's own song sound, the hearing stating no setting. A
 * dropped chorus is a few presses - duplicate, then drop the
 * tracks that fall away, overrides on a silenced track cleared on
 * the way - and every exception clears alone, from its own cell,
 * or all of them in one command. Legality is the domain's: an
 * override past the part, overlapping another, or naming a
 * silenced track is refused in its words.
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
  /** The clip the exception dialog is hearing, where one sounds. */
  readonly auditioningClip: Identifier | undefined;
  /** A dialog clip heard or silenced, on its grid track. */
  readonly onAuditionClip: (track: TrackIndex, clip: Clip) => void;
  /** The dialog hearing stopped, from the dialog's own closes. */
  readonly onAuditionStop: () => void;
};

/** What the instance inspector is handed: the sequence routes, minus the bar's own tools. */
export type SequenceInspectorProps = Omit<
  SequenceProps,
  'settingsPressed' | 'onToggleSettings'
>;

/** How far a pointer travels before a block press is a reorder, in pixels. */
const DRAG_THRESHOLD_PIXELS = 4;

/** A block carried along the sequence, or none. */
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

/** The one grid cell in hand: its track and its 1-based bar of the part. */
type GridCell = { readonly track: TrackIndex; readonly bar: number };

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
 * The song bar (ADR 0045, ADR 0053 and its addendum): the title on
 * its own row, with the tools - add, and Song settings by its icon
 * alone - and under it the structure map under its own head row,
 * named Structure in the dress the timeline's head wears, the
 * song's counts at its right. The map states the appearances in
 * order as connected blocks, each as wide as its part is long: a
 * start row over the blocks gives each appearance's first bar at
 * its left edge, and a block states its length as one unit cell
 * per bar, as a timeline lane states its own - so the song reads
 * as the form it is built from before the timeline below states
 * every bar. A click selects; a double-click opens the part itself
 * in Sections.
 *
 * @param props - The sequence standing and routes.
 * @returns The song bar: the title row and the structure map.
 */
export const SequenceBar = (props: SequenceProps) => {
  const { project } = props;
  const editing = useEditing();
  const [drag, setDrag] = useState<ChipDrag>({ kind: 'none' });
  const chips = useRef<HTMLDivElement>(null);
  const [dragged, setDragged] = useState<'dragged' | 'pressed'>('pressed');
  // A block answers its release, never its landing (ADR 0042): a
  // swipe along the sequence scrolls it and selects nothing.
  const tapGate = useTapGate();
  const rows = instanceRows(project);
  const totalBars = rows.reduce((total, row) => total + row.definition.bars, 0);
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
    /** The carried block followed on the window; the insertion place is the pure reading. */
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
     * command where the block stands in its own place - a reorder is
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
    /** A cancelled pointer: the block put down where it stood. */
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
      <div className={styles['structureHead']} data-structure-head="true">
        <span className={styles['structureHeadLabel']}>Structure</span>
        <span className={styles['structureHeadMeta']}>
          {String(rows.length)} sections / {String(totalBars)} bars
        </span>
      </div>
      <div className={styles['strip']} data-sequence="true">
      <div
        className={styles['map']}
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
        <div className={styles['startRow']} aria-hidden="true" data-structure-starts="true">
          {rows.map((row) => (
            <span
              key={row.instance.id}
              className={styles['startCell']}
              data-structure-start={row.startBar}
              style={{ flexGrow: row.definition.bars }}
            >
              {String(row.startBar)}
            </span>
          ))}
        </div>
        <div className={styles['blocksRow']}>
        {rows.map((row) => (
          <button
            key={row.instance.id}
            type="button"
            className={row.instance.id === props.selectedId ? styles['blockSelected'] : styles['block']}
            data-instance={row.instance.id}
            data-bars={row.definition.bars}
            aria-pressed={row.instance.id === props.selectedId}
            aria-label={`Instance ${String(row.index + 1)}, ${row.label}, bars ${String(row.startBar)} to ${String(row.startBar + row.definition.bars - 1)}${row.badges.length === 0 ? '' : `, ${row.badges.join(', ')}`}. Drag to reorder`}
            data-drop={
              carried === undefined
                ? undefined
                : carried.insertion === row.index
                  ? 'before'
                  : carried.insertion === rows.length && row.index === rows.length - 1
                    ? 'after'
                    : undefined
            }
            style={{
              flexGrow: row.definition.bars,
              opacity: carried?.id === row.instance.id ? 0.4 : undefined,
            }}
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
                // scrolls the sequence and moves a block by its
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
            <span className={styles['blockHead']}>
              <span className={styles['blockIndex']}>{String(row.index + 1)}</span>
              <span className={styles['blockName']}>{row.definition.name}</span>
            </span>
            <span className={styles['blockGrid']} aria-hidden="true">
              {Array.from({ length: row.definition.bars }, (_, index) => index + 1).map((bar) => (
                <span key={bar} className={styles['blockUnit']} data-block-unit="true" />
              ))}
            </span>
            <span className={styles['blockMeta']} data-block-meta="true">
              {O.isSome(row.instance.name) ? (
                <span className={styles['blockLabel']}>{row.instance.name.value}</span>
              ) : null}
              {row.instance.silencedTracks.length === 0 ? null : (
                <span className={styles['badgeChip']} data-instance-badge={`${String(row.instance.silencedTracks.length)} silenced`} title={`${String(row.instance.silencedTracks.length)} tracks silenced`}>
                  <VolumeX size={11} aria-hidden="true" />
                  {String(row.instance.silencedTracks.length)}
                </span>
              )}
              {row.instance.overrides.length === 0 ? null : (
                <span className={styles['badgeChip']} data-instance-badge={`${String(row.instance.overrides.length)} override${row.instance.overrides.length === 1 ? '' : 's'}`} title={`${String(row.instance.overrides.length)} bar overrides`}>
                  <Replace size={11} aria-hidden="true" />
                  {String(row.instance.overrides.length)}
                </span>
              )}
            </span>
          </button>
        ))}
        </div>
      </div>
      </div>
    </>
  );
};

/** What the exception grid is handed: the project, the row in hand, the routes. */
type ExceptionGridProps = {
  readonly project: Project;
  readonly row: InstanceRow;
  readonly onCommand: (command: Command) => CommandOutcome;
  readonly onCommands: (commands: readonly Command[]) => CommandOutcome;
  readonly onNotice: (message: string) => void;
  /** The clip the exception dialog is hearing, where one sounds. */
  readonly auditioningClip: Identifier | undefined;
  /** A dialog clip heard or silenced, on its grid track. */
  readonly onAuditionClip: (track: TrackIndex, clip: Clip) => void;
  /** The dialog hearing stopped, from the dialog's own closes. */
  readonly onAuditionStop: () => void;
};

/**
 * One instance's exceptions as a grid (ADR 0053 and its addenda):
 * the tracks down the side, the part's bars across, and every cell
 * stating its standing at a glance - the part sounding as written,
 * the part's own rest, a bar silenced standing red, or the clip
 * that replaces the part there standing in its track's color, the
 * marks riding the colors so no state is color's word alone. A
 * track's header is the drop press for the whole row; a cell press
 * puts that cell in hand and opens its dialog - one short question
 * about the cell already pointed at, modal as the shell's dialogs
 * are (full-modal in a small window, ADR 0052): the part as
 * written, silence, or one clip of the track's own kind in full
 * from that bar, the standing choice marked. A clip that would
 * cross the part's end is no choice there - greyed, disabled, its
 * length standing in its own column so the reason reads at a
 * glance - and each clip stands in a grid of its own, hearing,
 * name, and length in columns that line up down the list, each
 * hearable there first through the track's own song sound.
 * Nothing here is typed and nothing is committed by a form: each
 * press is its command, and the domain refuses what does not fit.
 *
 * @param props - The project, the row in hand, and the routes.
 * @returns The exception grid and its dialog.
 */
const ExceptionGrid = (props: ExceptionGridProps) => {
  const { project, row } = props;
  const { instance, definition } = row;
  const [inHand, setInHand] = useState<GridCell | undefined>(undefined);
  const tracks = orderedTracks(project);
  const bars = Array.from({ length: definition.bars }, (_, index) => index + 1);
  const handTrack = inHand === undefined ? undefined : tracks.find((track) => track.index === inHand.track);
  const handCell =
    inHand === undefined ? undefined : exceptionCell(instance, inHand.track, inHand.bar);
  const handClips = inHand === undefined ? [] : overrideClips(project, inHand.track);

  /** The dialog put down: its hearing stopped, the cell let go. */
  const closeDialog = (): void => {
    props.onAuditionStop();
    setInHand(undefined);
  };
  /** The cell in hand states the standing the dialog was asked for; an accepted pick closes it. */
  const pick = (clip: O.Option<Identifier>): void => {
    if (inHand === undefined) {
      return;
    }
    const command = overrideCommand(instance.id, inHand.track, inHand.bar, clip);
    if (E.isLeft(command)) {
      props.onNotice(command.left);
      return;
    }
    props.onAuditionStop();
    if (props.onCommand(command.right).kind === 'accepted') {
      setInHand(undefined);
    }
  };
  /** The cell in hand back to the part as written: its override cleared, the dialog closed. */
  const pickPart = (): void => {
    if (inHand === undefined) {
      return;
    }
    const bar = parseBarNumber(inHand.bar);
    if (E.isLeft(bar)) {
      props.onNotice(renderDomainError(bar.left));
      return;
    }
    props.onAuditionStop();
    const outcome = props.onCommand({
      kind: 'clear-instance-override',
      instance: instance.id,
      track: inHand.track,
      bar: bar.right,
    });
    if (outcome.kind === 'accepted') {
      setInHand(undefined);
    }
  };
  /** A track dropped or sounded for this instance, its overrides cleared on the way down. */
  const toggleTrack = (track: Track): void => {
    const silenced = instance.silencedTracks.includes(track.index);
    if (!silenced && inHand?.track === track.index) {
      props.onAuditionStop();
      setInHand(undefined);
    }
    props.onCommands(
      silenceInstanceCommands(project, instance.id, track.index, silenced ? 'sounding' : 'silenced'),
    );
  };
  /** A cell pressed: in hand, its dialog opened over the grid. */
  const pressCell = (track: Track, bar: number): void => {
    if (instance.silencedTracks.includes(track.index)) {
      props.onNotice('That track is dropped here; sound it first.');
      return;
    }
    setInHand({ track: track.index, bar });
  };

  /**
   * The dialog for the cell in hand, where one stands: the part
   * as written, silence, or one clip of the track's kind - each
   * clip a row of the dialog's own grid, its hearing, its name,
   * and its length in columns that line up down the list, each
   * hearable first through the track's own song sound, and a
   * clip that would cross the part's end greyed and disabled
   * where it stands, its length the reason read at a glance.
   */
  const dialog =
    inHand === undefined || handTrack === undefined || handCell === undefined ? null : (
      <ShellDialog
        title={`${trackName(handTrack)} / bar ${String(inHand.bar)} of ${definition.name}`}
        description="What plays on this track at this bar of this appearance: the part as written, silence for the bar, or one clip in full from this bar. A clip longer than the bars left in the part cannot stand here, and stands greyed, unchoosable."
        standing="open"
        onStanding={(standing) => {
          if (standing === 'closed') {
            closeDialog();
          }
        }}
      >
        <div className={styles['pickGrid']} data-exception-dialog="true">
          <button
            type="button"
            className={`${styles['pick'] ?? ''} ${styles['pickWide'] ?? ''}`}
            data-exception-pick="own"
            aria-pressed={handCell.kind === 'part'}
            onClick={pickPart}
          >
            <Undo2 size={13} aria-hidden="true" />
            Part
            <span className={styles['pickMeta']}>as written</span>
          </button>
          <button
            type="button"
            className={`${styles['pick'] ?? ''} ${styles['pickWide'] ?? ''}`}
            data-exception-pick="silence"
            aria-pressed={handCell.kind === 'silence'}
            onClick={() => {
              pick(O.none);
            }}
          >
            <VolumeX size={13} aria-hidden="true" />
            Silence
            <span className={styles['pickMeta']}>this bar only</span>
          </button>
          <span className={styles['pickRule']} aria-hidden="true" />
          {handClips.map((clip) => {
            const hearing = props.auditioningClip === clip.id;
            const fits = clipFitsAt(definition, inHand.bar, clip);
            return (
              <Fragment key={clip.id}>
                <button
                  type="button"
                  className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`}
                  data-exception-audition={clip.id}
                  aria-pressed={hearing}
                  aria-label={
                    hearing
                      ? `Stop hearing ${clip.id}`
                      : `Hear ${clip.id} with the ${trackName(handTrack)} track's song sound`
                  }
                  title={
                    hearing
                      ? `Stop hearing ${clip.id}`
                      : `Hear ${clip.id} with this track's song sound`
                  }
                  onClick={() => {
                    props.onAuditionClip(inHand.track, clip);
                  }}
                >
                  {hearing ? (
                    <Square size={13} aria-hidden="true" />
                  ) : (
                    <Play size={13} aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  className={
                    fits ? styles['pick'] : `${styles['pick'] ?? ''} ${styles['pickDim'] ?? ''}`
                  }
                  data-exception-pick="clip"
                  data-pick-clip={clip.id}
                  data-pick-bars={String(clip.bars)}
                  {...(fits ? {} : { 'data-unfit': 'true' })}
                  disabled={!fits}
                  aria-pressed={handCell.kind === 'clip' && handCell.clip === clip.id}
                  onClick={() => {
                    pick(O.some(clip.id));
                  }}
                >
                  {clip.kind === 'drum' ? (
                    <Drum size={13} aria-hidden="true" />
                  ) : (
                    <FileMusic size={13} aria-hidden="true" />
                  )}
                  {clip.id}
                </button>
                <span
                  className={
                    fits
                      ? styles['pickLength']
                      : `${styles['pickLength'] ?? ''} ${styles['pickDim'] ?? ''}`
                  }
                  data-pick-length={clip.id}
                >
                  {String(clip.bars)} {clip.bars === 1 ? 'bar' : 'bars'}
                </span>
              </Fragment>
            );
          })}
        </div>
      </ShellDialog>
    );

  return (
    <div className={styles['gridBlock']}>
      <div className={styles['gridBar']}>
        <span className={styles['groupLabel']}>Exceptions</span>
        {row.exceptionCount === 0 ? null : (
          <button
            type="button"
            className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`}
            data-action="clear-instance-exceptions"
            aria-label="Clear all exceptions"
            title="Clear all exceptions"
            onClick={() => {
              props.onAuditionStop();
              setInHand(undefined);
              props.onCommand({ kind: 'clear-instance-exceptions', instance: instance.id });
            }}
          >
            <Eraser size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className={styles['gridWrap']}>
        <div
          className={styles['grid']}
          role="group"
          aria-label={`Exceptions for ${row.label}, by track and bar`}
          data-exception-grid="true"
          {...(row.exceptionCount === 0 ? {} : { 'data-instance-exceptions': 'true' })}
        >
          <div className={styles['gridRow']} aria-hidden="true">
            <span className={styles['gridCorner']} />
            {bars.map((bar) => (
              <span key={bar} className={styles['gridBarNumber']}>
                {String(bar)}
              </span>
            ))}
          </div>
          {tracks.map((track) => {
            const silenced = instance.silencedTracks.includes(track.index);
            const held = instance.overrides.filter((override) => override.track === track.index).length;
            return (
              <div key={track.id} className={styles['gridRow']} data-track={track.index}>
                <button
                  type="button"
                  className={styles['gridTrack']}
                  data-silence-track={track.index}
                  aria-pressed={silenced}
                  aria-label={`${silenced ? 'Sound' : 'Silence'} ${trackName(track)} in ${row.label}${held === 0 || silenced ? '' : `, clearing ${String(held)} override${held === 1 ? '' : 's'} first`}`}
                  title={silenced ? `Sound ${trackName(track)}` : `Silence ${trackName(track)}`}
                  onClick={() => {
                    toggleTrack(track);
                  }}
                >
                  {silenced ? (
                    <VolumeX size={13} aria-hidden="true" />
                  ) : (
                    <Volume2 size={13} aria-hidden="true" />
                  )}
                  <span className={styles['gridTrackName']}>
                    {String(track.index + 1)} {trackName(track)}
                  </span>
                </button>
                {bars.map((bar) => {
                  const cell = exceptionCell(instance, track.index, bar);
                  const sounds = partSoundsAt(definition, project.timeSignature, track.index, bar);
                  const heldHere = inHand?.track === track.index && inHand.bar === bar;
                  const words = silenced
                    ? `${trackName(track)}, bar ${String(bar)}: this track is dropped in this instance`
                    : cell.kind === 'clip'
                      ? `${trackName(track)}, bar ${String(bar)}: plays ${cell.clip} instead of the part. Change it`
                      : cell.kind === 'silence'
                        ? `${trackName(track)}, bar ${String(bar)}: silenced here. Change it`
                        : sounds
                          ? `${trackName(track)}, bar ${String(bar)}: the part sounds. Change it`
                          : `${trackName(track)}, bar ${String(bar)}: the part is silent. Change it`;
                  return (
                    <button
                      key={bar}
                      type="button"
                      className={heldHere ? styles['gridCellHeld'] : styles['gridCell']}
                      data-exception-cell={`${String(track.index)}-${String(bar)}`}
                      data-cell-state={silenced ? 'dropped' : cell.kind}
                      aria-label={words}
                      title={words}
                      onClick={() => {
                        pressCell(track, bar);
                      }}
                    >
                      {silenced ? null : cell.kind === 'clip' ? (
                        <>
                          <Replace size={13} aria-hidden="true" />
                          <span className={styles['cellClip']}>{cell.clip}</span>
                        </>
                      ) : cell.kind === 'silence' ? (
                        <VolumeX size={14} aria-hidden="true" />
                      ) : sounds ? (
                        <span className={styles['cellSound']} aria-hidden="true" />
                      ) : (
                        <span className={styles['cellRest']} aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      {dialog}
    </div>
  );
};

/**
 * One appearance in hand: label, place, and the exception grid.
 * The label is edited from the title itself - its press, pencil
 * beside it, opens the one small dialog that holds the field, so
 * the inspector's line carries no form of its own.
 *
 * @param props - The sequence routes, and the row standing selected.
 * @returns The instance inspector.
 */
const Inspector = (props: SequenceInspectorProps & { readonly row: InstanceRow }) => {
  const { project, row } = props;
  const { instance, definition } = row;
  const [label, setLabel] = useState(O.isSome(instance.name) ? instance.name.value : '');
  const [labelDialog, setLabelDialog] = useState<'open' | 'closed'>('closed');

  /** The label as typed stated for this appearance, and its dialog closed. */
  const commitLabel = (): void => {
    props.onCommand(labelInstanceCommand(instance.id, label));
    setLabelDialog('closed');
  };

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

  return (
    <section className={styles['inspector']} aria-label={`Instance ${row.label}`} data-instance-inspector={instance.id}>
      <div className={styles['line']}>
        <button
          type="button"
          className={styles['titleButton']}
          data-action="instance-label-edit"
          aria-label={`Edit the label of ${row.label}`}
          title="Edit label"
          onClick={() => {
            setLabel(O.isSome(instance.name) ? instance.name.value : '');
            setLabelDialog('open');
          }}
        >
          <strong className={styles['title']}>
            {String(row.index + 1)}. {row.label}
          </strong>
          <Pencil size={13} aria-hidden="true" />
        </button>
        <span className={styles['meta']}>
          {definition.name} / bar {String(row.startBar)}-{String(row.startBar + definition.bars - 1)}
          {row.badges.length === 0 ? ' / part whole' : ` / ${row.badges.join(' / ')}`}
        </span>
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

      <ExceptionGrid
        project={project}
        row={row}
        onCommand={props.onCommand}
        onCommands={props.onCommands}
        onNotice={props.onNotice}
        auditioningClip={props.auditioningClip}
        onAuditionClip={props.onAuditionClip}
        onAuditionStop={props.onAuditionStop}
      />
      <ShellDialog
        title="Instance label"
        description="The name this appearance answers to in the sequence and on the timeline. Empty text clears it, and the part's name stands again."
        standing={labelDialog}
        onStanding={setLabelDialog}
      >
        <div className={styles['labelDialog']}>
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
                  commitLabel();
                }
              }}
            />
          </label>
          <button type="button" className={styles['key']} data-action="instance-label-set" onClick={commitLabel}>
            Set label
          </button>
        </div>
      </ShellDialog>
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
        Click a section in the structure to drop tracks or except a bar on its grid. Double-click
        edits the part itself, for every instance.
      </p>
    );
  }
  // Small, the exceptions stand in the sheet's screen form rather
  // than a docked panel taking the timeline's height: a full
  // modal over the whole window (ADR 0040 and its addendum of
  // 2026-12-26 - the half sheet squeezed the timeline's head on a
  // real phone, and the grid is the work, not a glance). Closing
  // it puts the instance down, as the sheet's close always did.
  // A cell's choice is the shell's dialog in either presentation,
  // standing over screen and dock alike.
  return inspectorPresentation(size) === 'bottom-sheet' ? (
    <BottomSheet
      title={row.label}
      description="This instance: its label, its place, and its exceptions on a grid of tracks and bars."
      mark="instance"
      form="screen"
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
