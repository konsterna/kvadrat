'use client';

import type { Command } from '@kvadrat/domain/commands';
import { barTicks } from '@kvadrat/domain/music';
import type { Identifier, Tick } from '@kvadrat/domain/primitives';
import type { Clip, Placement, Project, SectionDefinition, Track } from '@kvadrat/domain/project';
import { parseTrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { ArrowLeft, Copy, Sparkles, ListPlus, LocateFixed, Magnet, Pencil, Play, Plus, Square, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useEffect, useRef, useState } from 'react';

import type { ArrangeZoomLevel, SnapMode } from '../arrange/geometry';
import {
  clipLengthTicks,
  DEFAULT_ARRANGE_ZOOM,
  gridLines,
  nearestTrackAtPixels,
  pixelsPerBar,
  pixelsPerBeat,
  pixelsToTicks,
  scaleAtZoomLevel,
  snapTick,
  tickOfProven,
  tickToPixels,
  timelineWidthPixels,
  zoomLevelBySteps,
  zoomLevelIn,
  zoomLevelOut,
} from '../arrange/geometry';
import type { GestureGrid, PlacementZone } from '../arrange/gestures';
import {
  duplicatePlacementCommand,
  movePlacementCommand,
  placementZoneAtOffset,
  trimPlacementEndCommand,
  trimPlacementStartCommand,
} from '../arrange/gestures';
import type { ChordSlotTarget } from '../arrange/pickers';
import { chordSlotAt } from '../arrange/pickers';
import { sectionDefinitionRows } from '../sections/definitions';
import {
  definitionUsage,
  duplicateSectionDefinition,
  duplicateSectionPlacementCommand,
  editSectionDefinitionCommand,
  newSectionDefinition,
  placeClipInSectionCommand,
  removeSectionDefinitionCommand,
  sectionPlacementCommand,
  usageWords,
} from '../sections/parts';
import { insertInstance } from '../sections/sequence';
import type { SettingSwitch } from '../settings/app-settings';
import { chordBarText } from '../settings/settings';
import type { Player } from '../audio/player';
import {
  clipboardKeyOf,
  clipboardWords,
  copyPlacements,
  copySection,
  pasteIntoSection,
  pasteSection,
  renderClipboardError,
} from '../editing/clipboard';
import type { DropPlace } from '../editing/drag';
import { commandStanding, cueTickInside, dragStanding, dropRowAt } from '../editing/drag';
import { freshIdentifier } from '../state/editor-state';
import { screenShortcutsApply } from '../state/keyboard-guard';
import type { ContextItem } from './editing-shell';
import { useEditing } from './editing-shell';
import { focusStandingOf, overlayStandingNow } from './keyboard-standing';
import type { CommandOutcome } from './arrange-dialogs';
import { Stepper } from './arrange-dialogs';
import { DraftDialog } from './draft-dialog';
import styles from './sections-mode.module.css';
import { ToggleButton } from './shell';
import { inspectorPresentation } from '../state/compact-controls';
import { BottomSheet, ToolbarSelection, useZoomControl } from './compact-controls';
import { usePlayheadFollow } from './use-playhead-follow';
import { headerPixelsFor, trackChipLabel, trackHeaderPresentation } from '../state/track-strip';
import { TrackGutter, TrackStrip } from './track-strip';
import { scrollAfterZoom, useSmallWindow, useTapGate, useZoomGestures } from './use-window-axes';

/**
 * The Sections mode (ADR 0028): every reusable part once, with its
 * returns counted and addressed, and one part open in a relative
 * timeline - its chords, its bars, eight tracks, clips placed,
 * moved, trimmed, copied, and deleted inside the part alone.
 *
 * Editing here changes every instance, and the screen says so where
 * the part stands rather than letting a person discover it in the
 * song. Placements are closed inside the part; overlap, the part
 * end, and a clip of the wrong kind are the domain's refusals, shown
 * in a warning snackbar. A part loops alone through a throwaway project
 * (the studio sounds it), so an unused part is heard without
 * inventing an instance. Double-clicking a block opens its clip, and
 * closing that editor returns here, to the part still open. A part
 * sounding is followed a page at a time by the hand's one follow
 * switch, the same switch Song states; a cue standing stopped
 * turns no page, and a hand scrolling sideways takes the view for
 * that run.
 */

/** The sticky track-header column of a wide window, in pixels. */
const HEADER_PIXELS = 180;

/** One track row, in pixels. */
const ROW_PIXELS = 44;

/** How far a pointer travels before a press is a drag, in pixels. */
const DRAG_THRESHOLD_PIXELS = 4;

/** What the sections mode is handed: the project, the standing, the routes. */
export type SectionsModeProps = {
  readonly project: Project;
  readonly openId: string | undefined;
  readonly paletteId: string | undefined;
  readonly audition: 'playing' | 'stopped';
  readonly playheadFollow: SettingSwitch;
  readonly onPlayheadFollow: (value: SettingSwitch) => void;
  readonly onOpen: (id: string | undefined) => void;
  readonly onPalette: (id: string | undefined) => void;
  readonly onCommand: (command: Command) => CommandOutcome;
  readonly onNotice: (message: string) => void;
  readonly onEditPlacement: (placement: Placement) => void;
  readonly onChord: (sectionId: Identifier, barIndex: number, target: ChordSlotTarget) => void;
  readonly onToggleAudition: (id: Identifier, cue: Tick) => void;
  readonly onInfo: (message: string) => void;
  readonly player: Player;
  readonly onCue: (cue: Tick) => void;
};

/** A track's name as shown: the stated name, or its identifier. */
const trackName = (track: Track): string => (O.isSome(track.name) ? track.name.value : track.id);

/** A track's second line in a part: its role, or the drum kit. */
const trackDetail = (project: Project, track: Track): string =>
  track.kind === 'drums' ? `drums / ${project.drumKit}` : track.role;

/** The tracks in track order. */
const orderedTracks = (project: Project): readonly Track[] =>
  [...project.tracks].sort((first, second) => first.index - second.index);

/** A clip carried from the dock toward the timeline, or none. */
type ClipDrag =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'clip';
      readonly clip: Clip;
      readonly startX: number;
      readonly startY: number;
      readonly currentX: number;
      readonly currentY: number;
      readonly drop: DropPlace | undefined;
    };

/** A placement drag in flight inside one part, or none. */
type PartDrag =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'placement';
      readonly placement: Placement;
      readonly zone: PlacementZone;
      readonly copy: 'copy' | 'move';
      readonly startX: number;
      readonly startY: number;
      readonly currentX: number;
      readonly currentY: number;
    };

/**
 * The one section command a part drag states: the gesture module
 * reads the pointer against the relative timeline, and the parts
 * module states it as the definition command it means.
 */
const dragCommand = (
  project: Project,
  section: Identifier,
  grid: GestureGrid,
  drag: Extract<PartDrag, { readonly kind: 'placement' }>,
): Command | undefined => {
  const deltaX = drag.currentX - drag.startX;
  const target = nearestTrackAtPixels(
    ROW_PIXELS,
    drag.placement.track * ROW_PIXELS + ROW_PIXELS / 2 + (drag.currentY - drag.startY),
  );
  const clip = project.clips.find((candidate) => candidate.id === drag.placement.clip);
  const read =
    drag.zone === 'body'
      ? drag.copy === 'copy'
        ? duplicatePlacementCommand(grid, drag.placement, freshIdentifier(project, drag.placement.clip), deltaX, target)
        : movePlacementCommand(grid, drag.placement, deltaX, target)
      : drag.zone === 'trim-start'
        ? trimPlacementStartCommand(grid, drag.placement, deltaX)
        : clip === undefined
          ? undefined
          : trimPlacementEndCommand(grid, drag.placement, clipLengthTicks(project.timeSignature, clip), deltaX);
  return read === undefined ? undefined : sectionPlacementCommand(section, drag.placement, read);
};

/**
 * The parts, one line each, and the way to a new one.
 *
 * @param props - The mode's standing and routes.
 * @returns The section list.
 */
const SectionList = (props: SectionsModeProps) => {
  const { project } = props;
  const editing = useEditing();
  const rows = sectionDefinitionRows(project);
  /** A fresh part, opened at once where the domain accepted it. */
  const create = (): void => {
    const made = newSectionDefinition(project);
    if (props.onCommand(made.command).kind === 'accepted') {
      props.onOpen(made.definition.id);
    }
  };
  /** One part copied whole, the copy opened. */
  const duplicate = (id: Identifier): void => {
    const made = duplicateSectionDefinition(project, id);
    if (E.isLeft(made)) {
      props.onNotice(made.left);
    } else if (props.onCommand(made.right.command).kind === 'accepted') {
      props.onOpen(made.right.definition.id);
    }
  };
  /** One part deleted, or refused by its uses in a warning snackbar. */
  const remove = (id: Identifier): void => {
    const command = removeSectionDefinitionCommand(project, id);
    if (E.isLeft(command)) {
      props.onNotice(command.left);
    } else {
      props.onCommand(command.right);
    }
  };
  /** The held part pasted as a new part, opened where it was accepted. */
  const paste = (): void => {
    const made = pasteSection(project, editing.clipboard);
    if (E.isLeft(made)) {
      props.onNotice(renderClipboardError(made.left));
      return;
    }
    if (props.onCommand(made.right.command).kind === 'accepted') {
      props.onOpen(made.right.definition.id);
    }
  };
  /** One part copied whole. */
  const copy = (definition: SectionDefinition): void => {
    editing.onClipboard(copySection(definition));
    props.onInfo(`Copied ${clipboardWords(copySection(definition))}.`);
  };
  /** The paste item, standing only where a part is held. */
  const pasteItem: ContextItem = {
    kind: 'action',
    label: 'Paste section',
    shortcut: 'Ctrl/Cmd+V',
    standing: editing.clipboard.kind === 'section' ? 'enabled' : 'disabled',
    onSelect: paste,
  };
  return (
    <section className={styles['sections']} aria-label="Sections" data-sections="true">
      <div className={styles['bar']}>
        <h2 className={styles['heading']}>Sections</h2>
        <span className={styles['count']}>
          {String(rows.length)} parts
          {props.paletteId === undefined ? '' : ` / placing ${props.paletteId}: open a section`}
        </span>
        <span className={styles['barEnd']}>
          <button type="button" className={`${styles['primary'] ?? ''} ${styles['iconKey'] ?? ''}`} data-action="new-section" aria-label="New section" title="New section" onClick={create}>
            <Plus size={14} aria-hidden="true" />
          </button>
        </span>
      </div>
      <div
        className={styles['scroll']}
        data-long-press-menu="true"
        onContextMenu={(event) => {
          editing.openMenu(event, 'Sections', [
            { kind: 'action', label: 'New section', onSelect: create },
            pasteItem,
          ]);
        }}
      >
        <ul className={styles['list']}>
          {rows.map((row) => {
            const uses = definitionUsage(project, row.definition.id);
            return (
              <li key={row.definition.id} className={styles['row']} data-section={row.definition.id}>
                <button
                  type="button"
                  className={styles['name']}
                  data-section-open={row.definition.id}
                  aria-label={`Open section ${row.definition.name}`}
                  data-long-press-menu="true"
                  onContextMenu={(event) => {
                    editing.openMenu(event, `Section ${row.definition.name}`, [
                      { kind: 'action', label: 'Open section', shortcut: 'Enter', onSelect: () => { props.onOpen(row.definition.id); } },
                      { kind: 'action', label: 'Add to song', onSelect: () => { props.onCommand(insertInstance(project, row.definition.id, O.none).command); } },
                      { kind: 'rule' },
                      { kind: 'action', label: 'Copy section', shortcut: 'Ctrl/Cmd+C', onSelect: () => { copy(row.definition); } },
                      pasteItem,
                      { kind: 'action', label: 'Duplicate section', shortcut: 'Ctrl/Cmd+D', onSelect: () => { duplicate(row.definition.id); } },
                      { kind: 'rule' },
                      { kind: 'action', label: 'Delete section', shortcut: 'Delete', onSelect: () => { remove(row.definition.id); } },
                    ]);
                  }}
                  onKeyDown={(event) => {
                    const key = clipboardKeyOf(event.key, event.metaKey || event.ctrlKey ? 'command' : 'none');
                    if (key === 'copy') {
                      event.preventDefault();
                      copy(row.definition);
                    } else if (key === 'paste') {
                      event.preventDefault();
                      paste();
                    } else if (key === 'duplicate') {
                      event.preventDefault();
                      duplicate(row.definition.id);
                    } else if (event.key === 'Delete' || event.key === 'Backspace') {
                      event.preventDefault();
                      remove(row.definition.id);
                    }
                  }}
                  onClick={() => {
                    props.onOpen(row.definition.id);
                  }}
                  onDoubleClick={() => {
                    props.onOpen(row.definition.id);
                  }}
                >
                  {row.definition.name}
                </button>
                <span className={styles['meta']}>
                  {String(row.definition.bars)} bar{row.definition.bars === 1 ? '' : 's'}
                </span>
                <span className={styles['meta']}>
                  {String(row.placements)} placement{row.placements === 1 ? '' : 's'}
                </span>
                <span className={styles['where']} data-section-usage={row.definition.id}>
                  {uses.length === 0
                    ? 'not in song'
                    : `${String(uses.length)} time${uses.length === 1 ? '' : 's'} in song: ${usageWords(uses)}`}
                </span>
                <button
                  type="button"
                  className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`}
                  data-section-add={row.definition.id}
                  aria-label={`Add ${row.definition.name} to song`}
                  title="Add to song"
                  onClick={() => {
                    props.onCommand(insertInstance(project, row.definition.id, O.none).command);
                  }}
                >
                  <ListPlus size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={styles['key']}
                  aria-label={`Duplicate ${row.definition.name}`}
                  data-section-duplicate={row.definition.id}
                  onClick={() => {
                    duplicate(row.definition.id);
                  }}
                >
                  <Copy size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={styles['key']}
                  aria-label={`Delete ${row.definition.name}`}
                  data-section-delete={row.definition.id}
                  onClick={() => {
                    remove(row.definition.id);
                  }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
};

/**
 * One part open: name, bars, chords, and the relative timeline.
 *
 * @param props - The mode's routes, and the definition standing open.
 * @returns The part editor.
 */
const SectionEditor = (props: SectionsModeProps & { readonly definition: SectionDefinition }) => {
  const { project, definition } = props;
  const editing = useEditing();
  const [name, setName] = useState(definition.name);
  const [snap, setSnap] = useState<SnapMode>('bar');
  const [zoom, setZoom] = useState<ArrangeZoomLevel>(DEFAULT_ARRANGE_ZOOM);
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const [drag, setDrag] = useState<PartDrag>({ kind: 'none' });
  const [clipDrag, setClipDrag] = useState<ClipDrag>({ kind: 'none' });
  const [cue, setCue] = useState<Tick>(tickOfProven(0));
  const [scrub, setScrub] = useState<'idle' | 'scrubbing'>('idle');
  const [draftDialog, setDraftDialog] = useState<'open' | 'closed'>('closed');
  const timeline = useRef<HTMLDivElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const follow = usePlayheadFollow(props.playheadFollow, props.audition);
  const [clipDragged, setClipDragged] = useState<'dragged' | 'pressed'>('pressed');
  const size = useSmallWindow();
  // Small, the headers stand above the part and this edge is the
  // gutter; wide, the column (ADR 0041). The playhead, the canvas
  // width, the follow, and the zoom anchor read it here whole.
  const headerPixels = headerPixelsFor(size, HEADER_PIXELS);
  const zoomButtons = useZoomControl();
  // Two fingers or a modified wheel step the same levels the presses
  // do; a pinch beginning drops the block or clip the first finger
  // held, discarded rather than placed (ADR 0039).
  // A tap in the part is answered on its release (ADR 0042): a
  // block, an empty row, a chord, and a dock clip commit by click,
  // gated so a swipe, a scroll, a pinch, or a long press selects
  // and places nothing. A block's own drag still owns its touch.
  const tapGate = useTapGate();
  useZoomGestures(timeline, {
    onPinchStart: () => {
      setDrag({ kind: 'none' });
      setClipDrag({ kind: 'none' });
      setScrub('idle');
      tapGate.refuse(performance.now());
    },
    onZoom: (steps, anchor) => {
      const next = zoomLevelBySteps(zoom, steps);
      if (next !== zoom && timeline.current !== null) {
        scrollAfterZoom(timeline.current, anchor, headerPixels, next / zoom);
        setZoom(next);
      }
    },
  });
  const scale = scaleAtZoomLevel(zoom);
  const grid: GestureGrid = { scale, timeSignature: project.timeSignature, snap };
  const width = timelineWidthPixels(scale, project.timeSignature, definition.bars);
  const barPixels = pixelsPerBar(scale, project.timeSignature);
  const beatPixels = pixelsPerBeat(scale, project.timeSignature);
  const gridBackground =
    `repeating-linear-gradient(to right, var(--line) 0 1px, transparent 1px ${String(barPixels)}px)` +
    (beatPixels >= 10
      ? `, repeating-linear-gradient(to right, var(--grid-beat) 0 1px, transparent 1px ${String(beatPixels)}px)`
      : '');
  const uses = definitionUsage(project, definition.id);
  const selected = definition.placements.find((placement) => placement.id === selectedId);
  const paletteClip = project.clips.find((clip) => clip.id === props.paletteId);
  const beats = project.timeSignature.numerator;

  /** One reading judged: its refusal in a warning snackbar, or its command. */
  const run = (command: E.Either<string, Command>): 'accepted' | 'refused' => {
    if (E.isLeft(command)) {
      props.onNotice(command.left);
      return 'refused';
    }
    return props.onCommand(command.right).kind;
  };
  /** The part renamed as typed, its bars standing. */
  const rename = (): void => {
    run(editSectionDefinitionCommand(project, definition.id, name, definition.bars));
  };
  /** The part copied whole, the copy opened. */
  const duplicate = (): void => {
    const made = duplicateSectionDefinition(project, definition.id);
    if (E.isLeft(made)) {
      props.onNotice(made.left);
    } else if (props.onCommand(made.right.command).kind === 'accepted') {
      props.onOpen(made.right.definition.id);
    }
  };
  /** The part deleted where nothing sequences it, back to the list. */
  const remove = (): void => {
    if (run(removeSectionDefinitionCommand(project, definition.id)) === 'accepted') {
      props.onOpen(undefined);
    }
  };

  const partTicks = definition.bars * barTicks(project.timeSignature);

  /** Blocks copied, or the empty refusal stated. */
  const copyBlocks = (placements: readonly Placement[]): void => {
    const held = copyPlacements(placements);
    if (E.isLeft(held)) {
      props.onNotice(renderClipboardError(held.left));
      return;
    }
    editing.onClipboard(held.right);
    props.onInfo(`Copied ${clipboardWords(held.right)}.`);
  };
  /** One block cut: held only where the removal was accepted. */
  const cutBlock = (placement: Placement): void => {
    const held = copyPlacements([placement]);
    if (E.isLeft(held)) {
      return;
    }
    const done = props.onCommand({
      kind: 'remove-section-placement',
      section: definition.id,
      placement: placement.id,
    });
    if (done.kind === 'accepted') {
      editing.onClipboard(held.right);
      setSelectedId(undefined);
    }
  };
  /**
   * The held blocks or clip pasted at a place, one command whole or
   * refused in words; the first block pasted stands in hand.
   */
  const pasteBlocks = (start: Tick, track: O.Option<Track['index']>): void => {
    const made = pasteIntoSection(project, definition.id, editing.clipboard, { start, track });
    if (E.isLeft(made)) {
      props.onNotice(renderClipboardError(made.left));
      return;
    }
    if (props.onCommand(made.right.command).kind === 'accepted') {
      setSelectedId(made.right.placements[0]?.id);
    }
  };
  /** Whether a paste stands for this part at all. */
  const pasteStanding =
    editing.clipboard.kind === 'placements' || editing.clipboard.kind === 'clip'
      ? ('enabled' as const)
      : ('disabled' as const);
  /** One track's blocks gone in one command, the part otherwise standing. */
  const clearTrack = (track: Track): void => {
    props.onCommand({
      kind: 'update-section-definition',
      section: {
        ...definition,
        placements: definition.placements.filter((placement) => placement.track !== track.index),
      },
    });
    setSelectedId(undefined);
  };
  /** The blocks one track holds in this part. */
  const blocksOn = (track: Track): readonly Placement[] =>
    definition.placements.filter((placement) => placement.track === track.index);
  /**
   * One track's verbs in this part, where its header stands: the
   * column wide, its chip small (ADR 0041). The blocks are the
   * part's to state; the track's sound and standing live in Song,
   * and no chip here guesses at them.
   */
  const trackItems = (track: Track): readonly ContextItem[] => [
    { kind: 'action', label: "Copy this track's blocks", standing: blocksOn(track).length === 0 ? 'disabled' : 'enabled', onSelect: () => { copyBlocks(blocksOn(track)); } },
    { kind: 'action', label: 'Paste at the part start', standing: pasteStanding, onSelect: () => { pasteBlocks(tickOfProven(0), O.some(track.index)); } },
    { kind: 'rule' },
    { kind: 'action', label: 'Clear this track', standing: blocksOn(track).length === 0 ? 'disabled' : 'enabled', onSelect: () => { clearTrack(track); } },
  ];

  /**
   * The cue at a ruler pixel, snapped as blocks are and held inside
   * the part: a sounding part audition restarts there at every pixel
   * of a drag, and a stopped one keeps the cue for its next play.
   */
  const cueAt = (xPixels: number): void => {
    const tick = cueTickInside(
      snapTick(snap, project.timeSignature, pixelsToTicks(scale, xPixels)),
      partTicks,
    );
    setCue(tick);
    props.onCue(tick);
    if (props.audition === 'playing') {
      props.player.seekClipAudition(tick);
    }
  };

  useEffect(() => {
    const stopped = new AbortController();
    /** One playhead write, straight to the DOM: never React state. */
    const draw = (): void => {
      if (stopped.signal.aborted) {
        return;
      }
      if (playhead.current !== null) {
        const sounding = props.audition === 'playing' ? props.player.clipAuditionTick() : O.none;
        const tick = O.isSome(sounding) ? sounding.value : cue;
        playhead.current.style.setProperty(
          'transform',
          `translateX(${String(headerPixels + tickToPixels(scale, tick))}px)`,
        );
        playhead.current.setAttribute('data-cue-tick', String(cue));
        // The sounding tick alone is followed, never the cue a
        // stopped part stands at, and no page turns under a gesture
        // in flight - a ruler scrub, a block carried or dragged -
        // because each is read from where the pointer pressed and
        // scrolling under it would move the part out from under the
        // hand. This effect stands again every render, so the
        // gestures it reads are the ones standing now.
        if (
          O.isSome(sounding) &&
          timeline.current !== null &&
          scrub === 'idle' &&
          drag.kind === 'none' &&
          clipDrag.kind === 'none'
        ) {
          follow.followElement(
            timeline.current,
            headerPixels + tickToPixels(scale, sounding.value),
            headerPixels,
          );
        }
      }
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
    return () => {
      stopped.abort();
    };
  });

  useEffect(() => {
    /**
     * The clipboard keys for the block in hand: copy, cut, and paste
     * where the block ends - or at the cue where none stands - while
     * fields and open menus keep the keyboard whole.
     */
    const onKey = (event: KeyboardEvent): void => {
      if (!screenShortcutsApply(focusStandingOf(event.target), overlayStandingNow())) {
        return;
      }
      const key = clipboardKeyOf(event.key, event.metaKey || event.ctrlKey ? 'command' : 'none');
      if (key === 'copy' && selected !== undefined) {
        event.preventDefault();
        copyBlocks([selected]);
      } else if (key === 'cut' && selected !== undefined) {
        event.preventDefault();
        cutBlock(selected);
      } else if (key === 'paste') {
        event.preventDefault();
        pasteBlocks(
          selected === undefined ? cue : tickOfProven(selected.start + selected.length),
          O.none,
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  });

  useEffect(() => {
    if (clipDrag.kind === 'none') {
      return undefined;
    }
    /** The carried clip followed on the window, its row read from the DOM it hangs over. */
    const move = (event: PointerEvent): void => {
      const rows = [...(timeline.current?.querySelectorAll<HTMLElement>('[data-section-row]') ?? [])].flatMap(
        (element) => {
          const track = parseTrackIndex(Number(element.dataset['sectionRow']));
          const rect = element.getBoundingClientRect();
          return E.isRight(track)
            ? [{ track: track.right, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }]
            : [];
        },
      );
      const drop = dropRowAt(rows, event.clientX, event.clientY);
      setClipDrag({
        ...clipDrag,
        currentX: event.clientX,
        currentY: event.clientY,
        drop: O.isSome(drop) ? drop.value : undefined,
      });
    };
    /**
     * Released: one placement command where a row stood under a real
     * drag - the domain refusing overlap, kind, or the part end in
     * a warning snackbar - and nothing where the clip was merely picked
     * up or dropped outside the timeline.
     */
    const up = (event: PointerEvent): void => {
      const finished = { ...clipDrag, currentX: event.clientX, currentY: event.clientY };
      setClipDrag({ kind: 'none' });
      if (
        dragStanding(
          { x: finished.startX, y: finished.startY },
          { x: finished.currentX, y: finished.currentY },
          DRAG_THRESHOLD_PIXELS,
        ) !== 'drag'
      ) {
        return;
      }
      setClipDragged('dragged');
      if (finished.drop === undefined) {
        return;
      }
      const start = snapTick(
        snap,
        project.timeSignature,
        pixelsToTicks(scale, finished.drop.xPixels),
      );
      const command = placeClipInSectionCommand(
        project,
        definition.id,
        finished.clip.id,
        finished.drop.track,
        start,
      );
      if (command !== undefined && props.onCommand(command).kind === 'accepted') {
        setSelectedId(command.kind === 'place-in-section' ? command.placement.id : undefined);
      }
    };
    /** A cancelled pointer: the clip put down, never placed. */
    const cancel = (): void => {
      setClipDrag({ kind: 'none' });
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

  useEffect(() => {
    if (drag.kind === 'none') {
      return undefined;
    }
    /** The drag followed on the window; nothing commits while moving. */
    const move = (event: PointerEvent): void => {
      setDrag({ ...drag, currentX: event.clientX, currentY: event.clientY });
    };
    /** Released: one section command where the press became a drag. */
    const up = (event: PointerEvent): void => {
      setDrag({ kind: 'none' });
      const finished = { ...drag, currentX: event.clientX, currentY: event.clientY };
      if (Math.hypot(finished.currentX - finished.startX, finished.currentY - finished.startY) >= DRAG_THRESHOLD_PIXELS) {
        // The block the drag edited is the block in hand, stated on
        // the release: a finger's landing selected nothing, and a
        // pinch or a cancellation never reaches this release whole.
        setSelectedId(finished.placement.id);
        const command = dragCommand(project, definition.id, grid, finished);
        if (command !== undefined) {
          props.onCommand(command);
        }
      }
    };
    /** A cancelled pointer: the gesture dropped, never applied. */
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

  const standing =
    drag.kind === 'placement' &&
    Math.hypot(drag.currentX - drag.startX, drag.currentY - drag.startY) >= DRAG_THRESHOLD_PIXELS
      ? drag
      : undefined;
  const previewCommand = standing === undefined ? undefined : dragCommand(project, definition.id, grid, standing);
  const preview =
    previewCommand?.kind === 'update-section-placement' || previewCommand?.kind === 'place-in-section'
      ? previewCommand.placement
      : undefined;

  /**
   * A press on a block: remember the zone, Option copies. A mouse
   * or a pen selects it on the landing, as it always did; a finger
   * selects nothing yet (ADR 0042), because its landing may be
   * half of a pinch - the tap's release or the drag's own release
   * states the selection, and a pinch states none.
   */
  const placementDown = (placement: Placement, event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (event.button !== 0) {
      return;
    }
    event.stopPropagation();
    if (!event.isPrimary) {
      setDrag({ kind: 'none' });
      tapGate.down(`block:${placement.id}`, event);
      return;
    }
    tapGate.down(`block:${placement.id}`, event);
    if (event.pointerType !== 'touch') {
      setSelectedId(placement.id);
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const zone = placementZoneAtOffset(rect.width, event.clientX - rect.left);
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({
      kind: 'placement',
      placement,
      zone: O.isSome(zone) ? zone.value : 'body',
      copy: event.altKey ? 'copy' : 'move',
      startX: event.clientX,
      startY: event.clientY,
      currentX: event.clientX,
      currentY: event.clientY,
    });
  };
  /**
   * A press on empty track, answered on its release (ADR 0042):
   * place the clip in hand, or deselect. On the landing this placed
   * a clip under a swipe and half a pinch alike.
   */
  const rowClick = (track: Track, event: ReactMouseEvent<HTMLDivElement>): void => {
    if (paletteClip === undefined) {
      setSelectedId(undefined);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const start = snapTick(snap, project.timeSignature, pixelsToTicks(scale, event.clientX - rect.left));
    const command = placeClipInSectionCommand(project, definition.id, paletteClip.id, track.index, start);
    if (command !== undefined) {
      props.onCommand(command);
    }
  };
  const carried =
    clipDrag.kind === 'clip' &&
    dragStanding(
      { x: clipDrag.startX, y: clipDrag.startY },
      { x: clipDrag.currentX, y: clipDrag.currentY },
      DRAG_THRESHOLD_PIXELS,
    ) === 'drag'
      ? clipDrag
      : undefined;
  const dropCommand =
    carried?.drop === undefined
      ? undefined
      : placeClipInSectionCommand(
          project,
          definition.id,
          carried.clip.id,
          carried.drop.track,
          snapTick(snap, project.timeSignature, pixelsToTicks(scale, carried.drop.xPixels)),
        );
  const dropGhost =
    dropCommand?.kind === 'place-in-section'
      ? { placement: dropCommand.placement, standing: commandStanding(project, dropCommand) }
      : undefined;

  /** The 1-based bar of the part a tick stands in. */
  const barOf = (tick: number): number => Math.floor(tick / barTicks(project.timeSignature)) + 1;

  /** The placed clip in hand: its place, and the verbs it answers. */
  const blockSettings = selected === undefined ? null : (
          <div className={styles['inspector']} role="group" aria-label="Block">
            <span className={styles['count']}>
              {selected.clip} / track {String(selected.track + 1)} / bar {String(barOf(selected.start))}
            </span>
            <button type="button" className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`} data-action="section-block-edit" aria-label="Edit clip" title="Edit clip" onClick={() => { props.onEditPlacement(selected); }}>
              <Pencil size={14} aria-hidden="true" />
            </button>
            <button type="button" className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`} data-action="section-block-duplicate" aria-label="Duplicate" title="Duplicate" onClick={() => { props.onCommand(duplicateSectionPlacementCommand(project, definition.id, selected)); }}>
              <Copy size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`}
              data-action="section-block-delete" aria-label="Delete" title="Delete"
              onClick={() => {
                setSelectedId(undefined);
                props.onCommand({ kind: 'remove-section-placement', section: definition.id, placement: selected.id });
              }}
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </div>
  );

  return (
    <section className={styles['sections']} aria-label={`Section ${definition.name}`} data-sections="true" data-section-editor={definition.id}>
      <div className={styles['bar']}>
        <button
          type="button"
          className={`${styles['primary'] ?? ''} ${styles['iconKey'] ?? ''}`}
          data-action="close-section-editor" aria-label="All sections" title="All sections"
          onClick={() => {
            props.onOpen(undefined);
          }}
        >
          <ArrowLeft size={14} aria-hidden="true" />
        </button>
        <label className={styles['field']}>
          Name
          <input
            className={styles['input']}
            data-field="section-name"
            type="text"
            value={name}
            onChange={(event) => {
              setName(event.currentTarget.value);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                rename();
              }
            }}
          />
        </label>
        <button type="button" className={styles['key']} data-action="section-rename" onClick={rename}>
          Rename
        </button>
        <Stepper
          label="Bars"
          action="section-bars"
          shape="inline"
          value={definition.bars}
          min={1}
          max={64}
          onValue={(value) => {
            run(editSectionDefinitionCommand(project, definition.id, definition.name, value));
          }}
        />
        <ToggleButton
          action="audition-section"
          label={props.audition === 'playing' ? 'Stop part' : 'Loop part'}
          title={props.audition === 'playing' ? 'Stop part' : 'Loop part'}
          pressed={props.audition === 'playing' ? 'pressed' : 'unpressed'}
          onPress={() => {
            props.onToggleAudition(definition.id, cue);
          }}
        >
          {props.audition === 'playing' ? <Square size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
        </ToggleButton>
        <span className={styles['field']}>Snap</span>
        <ToolbarSelection
          label="Snap"
          icon={<Magnet size={15} aria-hidden="true" />}
          field="snap"
          value={snap}
          options={[
            { value: 'bar', label: 'Bar' },
            { value: 'beat', label: 'Beat' },
            { value: 'off', label: 'Off' },
          ]}
          onValue={setSnap}
        />
        {zoomButtons === 'pinch' ? null : (
          <>
        <button type="button" className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`} aria-label="Zoom out" onClick={() => { setZoom(zoomLevelOut(zoom)); }}>
          <ZoomOut size={14} aria-hidden="true" />
        </button>
        <button type="button" className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`} aria-label="Zoom in" onClick={() => { setZoom(zoomLevelIn(zoom)); }}>
          <ZoomIn size={14} aria-hidden="true" />
        </button>
          </>
        )}
        <ToggleButton
          label="Follow playhead"
          title="Follow playhead"
          action="follow-playhead"
          pressed={props.playheadFollow === 'on' ? 'pressed' : 'unpressed'}
          onPress={() => {
            props.onPlayheadFollow(props.playheadFollow === 'on' ? 'off' : 'on');
          }}
        >
          <LocateFixed size={14} aria-hidden="true" />
        </ToggleButton>
        <span className={styles['barEnd']}>
          <button type="button" className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`} data-action="section-draft" aria-label="Draft band from the chord lane" title="Draft band from the chord lane" onClick={() => { setDraftDialog('open'); }}>
            <Sparkles size={14} aria-hidden="true" />
          </button>
          <button type="button" className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`} data-action="section-add-to-song" aria-label="Add to song" title="Add to song" onClick={() => { props.onCommand(insertInstance(project, definition.id, O.none).command); }}>
            <ListPlus size={14} aria-hidden="true" />
          </button>
          <button type="button" className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`} data-action="section-duplicate" aria-label="Duplicate section" title="Duplicate section" onClick={duplicate}>
            <Copy size={14} aria-hidden="true" />
          </button>
          <button type="button" className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`} data-action="section-delete" aria-label="Delete section" title="Delete section" onClick={remove}>
            <Trash2 size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`}
            aria-label="Close section editor"
            onClick={() => {
              props.onOpen(undefined);
            }}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </span>
      </div>
      <p className={styles['standing']} data-section-usage={definition.id}>
        {uses.length === 0
          ? 'Not in the song yet. Edits here are the part itself.'
          : `${String(uses.length)} time${uses.length === 1 ? '' : 's'} in the song: ${usageWords(uses)}. Edits here change every instance; exceptions live in Song.`}
      </p>
      <DraftDialog
        section={definition.id}
        sectionName={definition.name}
        standing={draftDialog}
        onStanding={setDraftDialog}
        onCommand={props.onCommand}
      />

      {trackHeaderPresentation(size) === 'column' ? null : (
        <TrackStrip
          chips={orderedTracks(project).map((track) => ({
            index: track.index,
            name: trackName(track),
            state: track.mixer.state,
            label: trackChipLabel({
              number: track.index + 1,
              name: trackName(track),
              detail: trackDetail(project, track),
              state: track.mixer.state,
              press: "Open this track's menu in the part",
            }),
            popup: 'menu' as const,
            onPress: (event) => {
              editing.openMenu(event, `Track ${trackName(track)}`, trackItems(track));
            },
            onMenu: (event) => {
              editing.openMenu(event, `Track ${trackName(track)}`, trackItems(track));
            },
          }))}
        />
      )}
      <div
        className={styles['timeline']}
        ref={timeline}
        onScroll={(event) => {
          follow.noteElementScroll(event.currentTarget);
        }}
        onPointerMove={(event) => {
          tapGate.move(event);
        }}
        onPointerUp={(event) => {
          tapGate.up(event);
        }}
        onPointerCancel={(event) => {
          tapGate.cancel(event);
        }}
      >
        <div className={styles['canvas']} style={{ width: `${String(headerPixels + width)}px` }}>
          <div className={styles['playhead']} ref={playhead} data-section-playhead="true" aria-hidden="true" />
          <div className={styles['lane']}>
            <div className={styles['laneLabel']}><span className={styles['laneWord']}>Chords</span></div>
            <div className={styles['laneArea']} style={{ width: `${String(width)}px` }}>
              {Array.from({ length: definition.bars }, (_, barIndex) =>
                Array.from({ length: beats }, (_, beat) => {
                  const slot = chordSlotAt(project, definition.id, barIndex, { kind: 'beat', beat });
                  const label =
                    O.isSome(slot) && slot.value.kind !== 'continuation' ? chordBarText([slot.value]) : '';
                  return (
                    <button
                      key={`${String(barIndex)}-${String(beat)}`}
                      type="button"
                      className={label === '' ? styles['chordQuiet'] : styles['chord']}
                      data-section-chord={`${String(barIndex)}-${String(beat)}`}
                      aria-label={`Chord ${definition.name} bar ${String(barIndex + 1)} beat ${String(beat + 1)}${label === '' ? '' : `: ${label}`}. Pick a chord`}
                      style={{ left: `${String(barIndex * barPixels + beat * beatPixels)}px`, width: `${String(beatPixels)}px` }}
                      onPointerDown={(event) => {
                        tapGate.down(`chord:${String(barIndex)}-${String(beat)}`, event);
                      }}
                      onClick={(event) => {
                        if (tapGate.click(`chord:${String(barIndex)}-${String(beat)}`, event) !== 'act') {
                          return;
                        }
                        props.onChord(
                          definition.id,
                          barIndex,
                          O.isNone(definition.chords) ? { kind: 'whole-bar' } : { kind: 'beat', beat },
                        );
                      }}
                    >
                      {label}
                    </button>
                  );
                }),
              )}
            </div>
          </div>
          <div className={styles['lane']}>
            <div className={styles['laneLabel']}><span className={styles['laneWord']}>Bars</span></div>
            <div
              className={styles['ruler']}
              data-section-ruler="true"
              aria-label="Part ruler: click or drag to cue the part"
              style={{ width: `${String(width)}px`, backgroundImage: gridBackground }}
              onPointerDown={(event) => {
                if (event.button !== 0 || !event.isPrimary) {
                  return;
                }
                event.currentTarget.setPointerCapture(event.pointerId);
                setScrub('scrubbing');
                if (event.pointerType !== 'touch') {
                  // A finger cues on its travel or its release, so
                  // a pinch landing here moves no playhead (ADR 0042).
                  cueAt(event.clientX - event.currentTarget.getBoundingClientRect().left);
                }
              }}
              onPointerMove={(event) => {
                if (scrub === 'scrubbing') {
                  cueAt(event.clientX - event.currentTarget.getBoundingClientRect().left);
                }
              }}
              onPointerUp={(event) => {
                if (scrub === 'scrubbing' && event.pointerType === 'touch') {
                  cueAt(event.clientX - event.currentTarget.getBoundingClientRect().left);
                }
                setScrub('idle');
              }}
              onPointerCancel={() => {
                setScrub('idle');
              }}
            >
              {gridLines(scale, project.timeSignature, definition.bars)
                .filter((line) => line.kind === 'bar')
                .map((line) => (
                  <span key={line.tick} className={styles['barNumber']} aria-hidden="true" style={{ left: `${String(line.pixels)}px` }}>
                    {String(line.bar)}
                  </span>
                ))}
            </div>
          </div>
          {orderedTracks(project).map((track) => (
            <div key={track.id} className={styles['trackRow']} data-section-track={track.index}>
              {trackHeaderPresentation(size) === 'strip' ? (
                <TrackGutter number={track.index + 1} />
              ) : (
              <div
                className={styles['trackHeader']}
                data-long-press-menu="true"
                onContextMenu={(event) => {
                  editing.openMenu(event, `Track ${trackName(track)}`, trackItems(track));
                }}
              >
                {String(track.index + 1)} {trackName(track)}
                <span className={styles['trackDetail']}>{trackDetail(project, track)}</span>
              </div>
              )}
              <div
                className={paletteClip === undefined ? styles['rowArea'] : styles['rowAreaPlacing']}
                data-section-row={track.index}
                style={{ width: `${String(width)}px`, backgroundImage: gridBackground }}
                onPointerDown={(event) => {
                  if (event.button === 0) {
                    tapGate.down(`row:${String(track.index)}`, event);
                  }
                }}
                onClick={(event) => {
                  if (tapGate.click(`row:${String(track.index)}`, event) === 'act') {
                    rowClick(track, event);
                  }
                }}
                data-long-press-menu="true"
                onContextMenu={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  const start = snapTick(snap, project.timeSignature, pixelsToTicks(scale, event.clientX - rect.left));
                  editing.openMenu(event, `${trackName(track)} in ${definition.name}`, [
                    {
                      kind: 'action',
                      label: 'Paste here',
                      shortcut: 'Ctrl/Cmd+V',
                      standing: pasteStanding,
                      onSelect: () => { pasteBlocks(start, O.some(track.index)); },
                    },
                    ...(paletteClip === undefined
                      ? []
                      : [{
                          kind: 'action' as const,
                          label: `Place ${paletteClip.id} here`,
                          onSelect: () => {
                            const command = placeClipInSectionCommand(project, definition.id, paletteClip.id, track.index, start);
                            if (command !== undefined) {
                              props.onCommand(command);
                            }
                          },
                        }]),
                    { kind: 'rule' },
                    { kind: 'action', label: 'Copy this track\'s blocks', standing: blocksOn(track).length === 0 ? 'disabled' : 'enabled', onSelect: () => { copyBlocks(blocksOn(track)); } },
                    { kind: 'action', label: 'Copy all blocks in part', standing: definition.placements.length === 0 ? 'disabled' : 'enabled', onSelect: () => { copyBlocks(definition.placements); } },
                    { kind: 'rule' },
                    { kind: 'action', label: 'Clear this track', standing: blocksOn(track).length === 0 ? 'disabled' : 'enabled', onSelect: () => { clearTrack(track); } },
                  ]);
                }}
              >
                {dropGhost?.placement.track !== track.index ? null : (
                  <span
                    className={dropGhost.standing === 'legal' ? styles['ghost'] : styles['ghostRefused']}
                    data-drop-ghost={dropGhost.standing}
                    aria-hidden="true"
                    style={{ left: `${String(tickToPixels(scale, dropGhost.placement.start))}px`, width: `${String(Math.max(6, tickToPixels(scale, dropGhost.placement.length)))}px` }}
                  />
                )}
                {preview?.track !== track.index ? null : (
                  <span
                    className={styles['ghost']}
                    aria-hidden="true"
                    style={{ left: `${String(tickToPixels(scale, preview.start))}px`, width: `${String(Math.max(6, tickToPixels(scale, preview.length)))}px` }}
                  />
                )}
                {definition.placements
                  .filter((placement) => placement.track === track.index)
                  .map((placement) => (
                    <button
                      key={placement.id}
                      type="button"
                      className={placement.id === selectedId ? styles['placementSelected'] : styles['placement']}
                      data-section-placement={placement.id}
                      data-clip={placement.clip}
                      aria-label={`${placement.clip}, track ${String(track.index + 1)} ${trackName(track)}, bar ${String(barOf(placement.start))} of ${definition.name}`}
                      aria-pressed={placement.id === selectedId}
                      style={{
                        left: `${String(tickToPixels(scale, placement.start))}px`,
                        width: `${String(Math.max(6, tickToPixels(scale, placement.length)))}px`,
                        opacity: standing?.placement.id === placement.id && standing.copy === 'move' ? 0.35 : 1,
                      }}
                      data-long-press-menu="true"
                      onContextMenu={(event) => {
                        setSelectedId(placement.id);
                        editing.openMenu(event, `Block ${placement.clip}`, [
                          { kind: 'action', label: 'Edit clip', onSelect: () => { props.onEditPlacement(placement); } },
                          { kind: 'rule' },
                          { kind: 'action', label: 'Cut', shortcut: 'Ctrl/Cmd+X', onSelect: () => { cutBlock(placement); } },
                          { kind: 'action', label: 'Copy', shortcut: 'Ctrl/Cmd+C', onSelect: () => { copyBlocks([placement]); } },
                          { kind: 'action', label: 'Paste after this block', shortcut: 'Ctrl/Cmd+V', standing: pasteStanding, onSelect: () => { pasteBlocks(tickOfProven(placement.start + placement.length), O.none); } },
                          { kind: 'action', label: 'Duplicate', shortcut: 'Ctrl/Cmd+D', onSelect: () => { props.onCommand(duplicateSectionPlacementCommand(project, definition.id, placement)); } },
                          { kind: 'action', label: 'Delete', shortcut: 'Delete', onSelect: () => { setSelectedId(undefined); props.onCommand({ kind: 'remove-section-placement', section: definition.id, placement: placement.id }); } },
                          { kind: 'rule' },
                          { kind: 'action', label: 'Copy this track\'s blocks', onSelect: () => { copyBlocks(blocksOn(track)); } },
                          { kind: 'action', label: 'Copy all blocks in part', onSelect: () => { copyBlocks(definition.placements); } },
                        ]);
                      }}
                      onPointerDown={(event) => {
                        placementDown(placement, event);
                      }}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (tapGate.click(`block:${placement.id}`, event) === 'act') {
                          setSelectedId(placement.id);
                        }
                      }}
                      onDoubleClick={() => {
                        props.onEditPlacement(placement);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Delete' || event.key === 'Backspace') {
                          event.preventDefault();
                          setSelectedId(undefined);
                          props.onCommand({ kind: 'remove-section-placement', section: definition.id, placement: placement.id });
                        } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'd') {
                          event.preventDefault();
                          props.onCommand(duplicateSectionPlacementCommand(project, definition.id, placement));
                        }
                      }}
                    >
                      <span className={styles['placementLabel']}>{placement.clip}</span>
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className={styles['dock']}>
        <span className={styles['count']}>
          {paletteClip === undefined ? 'Clips: drag one onto a track, or pick one and click a track.' : `Placing ${paletteClip.id}: click a track. Pick it again to put it down.`}
        </span>
        <div
          className={styles['clips']}
          onPointerMove={(event) => {
            tapGate.move(event);
          }}
          onPointerUp={(event) => {
            tapGate.up(event);
          }}
          onPointerCancel={(event) => {
            tapGate.cancel(event);
          }}
        >
          {[...project.clips]
            .sort((first, second) => (first.id < second.id ? -1 : 1))
            .map((clip) => (
              <button
                key={clip.id}
                type="button"
                className={clip.id === props.paletteId ? styles['clipPicked'] : styles['clip']}
                data-section-clip={clip.id}
                aria-pressed={clip.id === props.paletteId}
                title="Click to pick up, or drag onto a track"
                onPointerDown={(event) => {
                  tapGate.down(`dock-clip:${clip.id}`, event);
                  if (event.button === 0 && event.pointerType !== 'touch') {
                    // A finger taps a clip up or scrolls the dock;
                    // carrying one onto a track is the mouse's drag,
                    // as the dock's touch action already stated.
                    setClipDragged('pressed');
                    setClipDrag({
                      kind: 'clip',
                      clip,
                      startX: event.clientX,
                      startY: event.clientY,
                      currentX: event.clientX,
                      currentY: event.clientY,
                      drop: undefined,
                    });
                  }
                }}
                onClick={(event) => {
                  if (tapGate.click(`dock-clip:${clip.id}`, event) !== 'act') {
                    return;
                  }
                  if (clipDragged === 'dragged') {
                    setClipDragged('pressed');
                    return;
                  }
                  props.onPalette(clip.id === props.paletteId ? undefined : clip.id);
                }}
              >
                {clip.id} <span className={styles['meta']}>{String(clip.bars)}b {clip.kind}</span>
              </button>
            ))}
        </div>
        {selected === undefined || inspectorPresentation(size) === 'bottom-sheet' ? null : blockSettings}
      </div>
      {selected === undefined || inspectorPresentation(size) !== 'bottom-sheet' ? null : (
        <BottomSheet
          title={selected.clip}
          description="The placed clip: its track and bar, edit, duplicate, and delete. Move and trim stay on the block itself."
          mark="block"
          onClose={() => {
            setSelectedId(undefined);
          }}
        >
          {blockSettings}
        </BottomSheet>
      )}
      {carried === undefined ? null : (
        <span
          className={styles['carried']}
          data-carried-clip={carried.clip.id}
          aria-hidden="true"
          style={{ left: `${String(carried.currentX + 10)}px`, top: `${String(carried.currentY + 10)}px` }}
        >
          {carried.clip.id}
        </span>
      )}
    </section>
  );
};

/**
 * The parts, or the one part open. A part deleted or undone away
 * under the editor falls back to the list rather than standing empty.
 *
 * @param props - The mode's standing and routes.
 * @returns The sections mode.
 */
export const SectionsMode = (props: SectionsModeProps) => {
  const definition = props.project.sectionDefinitions.find((candidate) => candidate.id === props.openId);
  return definition === undefined ? (
    <SectionList {...props} />
  ) : (
    <SectionEditor key={definition.id} {...props} definition={definition} />
  );
};
