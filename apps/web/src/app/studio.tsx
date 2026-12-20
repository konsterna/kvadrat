'use client';

import { FACTORY_PRESETS } from '@kvadrat/audio-core/factory-presets';
import type { LoopSetting } from '@kvadrat/audio-core/transport';
import type { Command } from '@kvadrat/domain/commands';
import { barTicks } from '@kvadrat/domain/music';
import type { MixerState } from '@kvadrat/domain/preset';
import type { Clip, Placement, Project, Track } from '@kvadrat/domain/project';
import { songBars, songTicks } from '@kvadrat/domain/timeline';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import {
  AudioWaveform,
  Pause,
  Play,
  Redo2,
  Repeat,
  Settings2,
  SlidersHorizontal,
  Square,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useEffect, useRef, useState } from 'react';

import type { ArrangeZoomLevel, SnapMode } from '../arrange/geometry';
import {
  chordLaneSlots,
  chordSymbolLabel,
  clipLengthTicks,
  DEFAULT_ARRANGE_ZOOM,
  gridLines,
  nearestTrackAtPixels,
  pixelsPerBar,
  pixelsPerBeat,
  pixelsToTicks,
  playheadPixels,
  scaleAtZoomLevel,
  sectionSpans,
  snapStepTicks,
  snapTick,
  tickOfProven,
  tickToPixels,
  timelineWidthPixels,
  zoomLevelIn,
  zoomLevelOut,
} from '../arrange/geometry';
import type { GestureGrid, PlacementZone, TickRange } from '../arrange/gestures';
import {
  duplicatePlacementAfterCommand,
  duplicatePlacementCommand,
  loopRangeForBars,
  loopRangeForPixelSelection,
  movePlacementCommand,
  placementZoneAtOffset,
  seekTickAtPixels,
  trimPlacementEndCommand,
  trimPlacementStartCommand,
} from '../arrange/gestures';
import type { PlayerStatus, StudioMode } from '../audio/player';
import { createPlayer, loadDemoSong, renderPlayerTransportError } from '../audio/player';
import { downloadFile, exportWavFile, pickProjectFile } from '../files/browser-files';
import {
  binaryProjectFile,
  jsonProjectFile,
  openProjectBytes,
  webFactoryCatalog,
} from '../files/project-files';
import { drumClips } from '../drums/clips';
import { chipTracks, clipLoopPlan, noteClips } from '../piano-roll/clips';
import { restoreAutosave, saveAutosave } from '../state/autosave';
import type { DemoId, ProjectStanding } from '../state/demos';
import {
  DEMO_SONGS,
  demoById,
  demoLoadDecision,
  fileLoadDecision,
  FIRST_RUN_DEMO,
  openingStanding,
} from '../state/demos';
import { localAutosaveStorage } from '../state/browser-storage';
import type { EditorState } from '../state/editor-state';
import {
  canRedo,
  canUndo,
  dispatchCommand,
  editorStateOf,
  freshIdentifier,
  mixerStateCommand,
  redo,
  renderDomainError,
  undo,
} from '../state/editor-state';
import { newProjectWithFactoryPresets } from '../state/new-project';
import type { DrumSession } from './drum-sequencer';
import { DrumSequencer } from './drum-sequencer';
import { LoopMachine } from './loop-machine';
import type { PianoRollSession } from './piano-roll';
import { PianoRoll } from './piano-roll';
import { PresetEditor } from './preset-editor';
import { focusStandingOf, overlayStandingNow } from './keyboard-standing';
import {
  DockedFrame,
  IconButton,
  MenuAction,
  MenuRule,
  MenuToggle,
  ModeTabs,
  OverflowMenu,
  ShellDialog,
  ShellMenu,
  ShellMenubar,
  ShellSubmenu,
  ShellTooltips,
} from './shell';
import { ShortcutsTable } from './shortcuts';
import { barLocationAt, freePlacementOnTrack, newClipFromDialog } from '../arrange/pickers';
import type { ChordSlotTarget } from '../arrange/pickers';
import type { CommandOutcome, NewClipRequest } from './arrange-dialogs';
import {
  BlockDialog,
  ChordDialog,
  ClipDialog,
  NewClipDialog,
  SectionDialog,
  Stepper,
} from './arrange-dialogs';
import { CreditsText, MixerPanel, SongPanel } from './song-settings';
import { duplicateClipCommand, removeClipCommand, tempoCommand } from '../settings/settings';
import { clipPaletteRows } from '../arrange/clip-palette';
import { screenShortcutsApply, spaceTogglesTransport } from '../state/keyboard-guard';
import styles from './studio.module.css';

/**
 * The arrange screen and the shell around it: one immutable project,
 * gestures turned into the one domain command each means (ADR 0011),
 * refusals shown in the domain's words, playback outside React, and
 * autosave on every accepted change. What is musically legal is
 * never decided here; the pure geometry and gesture modules read a
 * pointer, and the domain judges the command. The playhead and the
 * counter are written straight to the DOM per frame, never held in
 * React state. A chip clip opens in the piano roll beside this
 * screen, over the same project and player, a drum pattern in the
 * step sequencer beside it, and the 256 preset slots in their
 * browser and editor. Loop mode is the other face of the one project
 * (ADR 0024): the player holds which engine sounds and routes every
 * revision by it, so an edit made while performing waits for its bar
 * and a switch is stopped, never a third behavior.
 */

/** The sticky track-header column, in pixels. */
const HEADER_PIXELS = 220;

/** One track row, in pixels. */
const ROW_PIXELS = 48;

/**
 * How far a pointer travels before a press is a drag, in pixels.
 * Below it a press is a click and no command is asked for, so
 * clicking a block that stands off the grid never snaps it.
 */
const DRAG_THRESHOLD_PIXELS = 4;

/** Pitch class names with sharps, for the key display. */
const PITCH_NAMES: readonly string[] = [
  'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B',
];

/** What the status line states: an outcome, or a refusal in words. */
type Notice =
  | { readonly kind: 'info'; readonly message: string }
  | { readonly kind: 'error'; readonly message: string };

/**
 * The arrange dialog standing, or none: one short question at a
 * time, naming the section, bar, clip, or block it is about by
 * position or identifier, so it is restated from the project after
 * every command rather than holding a copy of it (ADR 0027,
 * addendum).
 */
type ArrangeDialog =
  | { readonly kind: 'none' }
  | { readonly kind: 'section'; readonly sectionIndex: number }
  | {
      readonly kind: 'chord';
      readonly sectionIndex: number;
      readonly barIndex: number;
      readonly target: ChordSlotTarget;
    }
  | { readonly kind: 'clip'; readonly clip: string }
  | { readonly kind: 'new-clip'; readonly clipKind: 'note' | 'drum' }
  | { readonly kind: 'block'; readonly placement: string };

/**
 * A gesture in flight, or none. A placement drag remembers the block
 * as it stood and where the pointer started, so the command is read
 * in one step from the whole delta, never accumulated event by
 * event; Escape simply drops it, and a cancelled gesture is a
 * command never applied.
 */
type Drag =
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
    }
  | {
      readonly kind: 'ruler';
      readonly anchorPixels: number;
      readonly originX: number;
      readonly currentPixels: number;
    };

/** Whether a drag has travelled far enough to mean a command. */
const pastThreshold = (deltaX: number, deltaY: number): boolean =>
  Math.hypot(deltaX, deltaY) >= DRAG_THRESHOLD_PIXELS;

/** A track's name as shown: the stated name, or its identifier. */
const trackName = (track: Track): string =>
  O.isSome(track.name) ? track.name.value : track.id;

/** A track's second line: role and preset, or the drum kit. */
const trackDetail = (project: Project, track: Track): string => {
  if (track.kind === 'drums') {
    return `drums / ${project.drumKit}`;
  }
  const slot = project.presets[track.preset];
  const preset =
    slot?.kind === 'occupied'
      ? slot.preset.name
      : `slot ${String(track.preset)}`;
  return `${track.role} / ${preset}`;
};

/** The key as shown, or a dash where the song states none. */
const keyLabel = (project: Project): string =>
  O.isSome(project.key)
    ? `${PITCH_NAMES[project.key.value.root] ?? 'C'} ${project.key.value.mode}`
    : 'no key';

/** The clip a placement plays, where the project holds it. */
const clipOf = (project: Project, placement: Placement): Clip | undefined =>
  project.clips.find((clip) => clip.id === placement.clip);

/**
 * The one command a placement drag states, read by the pure gesture
 * module: a move, a copy where Option was held, or a trim of the
 * edge grabbed. Absent only where a trim names a clip the project
 * does not hold, which a valid project prevents.
 */
const dragCommand = (
  project: Project,
  grid: GestureGrid,
  drag: Extract<Drag, { readonly kind: 'placement' }>,
): Command | undefined => {
  const deltaX = drag.currentX - drag.startX;
  const target = nearestTrackAtPixels(
    ROW_PIXELS,
    drag.placement.track * ROW_PIXELS + ROW_PIXELS / 2 + (drag.currentY - drag.startY),
  );
  switch (drag.zone) {
    case 'body':
      return drag.copy === 'copy'
        ? duplicatePlacementCommand(
            grid,
            drag.placement,
            freshIdentifier(project, drag.placement.clip),
            deltaX,
            target,
          )
        : movePlacementCommand(grid, drag.placement, deltaX, target);
    case 'trim-start':
      return trimPlacementStartCommand(grid, drag.placement, deltaX);
    case 'trim-end': {
      const clip = clipOf(project, drag.placement);
      return clip === undefined
        ? undefined
        : trimPlacementEndCommand(
            grid,
            drag.placement,
            clipLengthTicks(project.timeSignature, clip),
            deltaX,
          );
    }
  }
};

/**
 * Where a drag preview stands, read from the command it would
 * commit, so the ghost and the edit can never disagree.
 */
const previewSpan = (
  drag: Extract<Drag, { readonly kind: 'placement' }>,
  command: Command,
): { readonly track: number; readonly start: number; readonly length: number } => {
  if (command.kind === 'move-placement' || command.kind === 'duplicate-placement') {
    return { track: command.track, start: command.start, length: drag.placement.length };
  }
  if (command.kind === 'set-placement-span') {
    return { track: drag.placement.track, start: command.start, length: command.length };
  }
  return {
    track: drag.placement.track,
    start: drag.placement.start,
    length: drag.placement.length,
  };
};

/**
 * The studio: header, transport, arrange timeline, and clip palette
 * over one project.
 *
 * @returns The arrange screen.
 */
export const Studio = () => {
  const [status, setStatus] = useState<PlayerStatus>({ kind: 'loading' });
  const [player] = useState(() => createPlayer(setStatus));
  const [editor, setEditor] = useState<EditorState | undefined>(undefined);
  const [notice, setNotice] = useState<Notice | undefined>(undefined);
  const [lossyOffer, setLossyOffer] = useState<'none' | 'offered'>('none');
  const [snap, setSnap] = useState<SnapMode>('bar');
  const [zoom, setZoom] = useState<ArrangeZoomLevel>(DEFAULT_ARRANGE_ZOOM);
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const [paletteId, setPaletteId] = useState<string | undefined>(undefined);
  const [clipFilter, setClipFilter] = useState('');
  const [loop, setLoop] = useState<LoopSetting>({ kind: 'off' });
  const [rememberedLoop, setRememberedLoop] = useState<TickRange | undefined>(undefined);
  const [drag, setDrag] = useState<Drag>({ kind: 'none' });
  const [session, setSession] = useState<PianoRollSession | undefined>(undefined);
  const [drumSession, setDrumSession] = useState<DrumSession | undefined>(undefined);
  const [presetScreen, setPresetScreen] = useState<'closed' | 'open'>('closed');
  const [mode, setMode] = useState<StudioMode>('arrange');
  const [standing, setStanding] = useState<ProjectStanding>({ kind: 'guarded' });
  const [panel, setPanel] = useState<'none' | 'song' | 'mixer'>('none');
  const [dialog, setDialog] = useState<'none' | 'credits' | 'shortcuts'>('none');
  const [arrangeDialog, setArrangeDialog] = useState<ArrangeDialog>({ kind: 'none' });
  const [loopBeforeEditor, setLoopBeforeEditor] = useState<LoopSetting | undefined>(undefined);
  const counter = useRef<HTMLSpanElement>(null);
  const playhead = useRef<HTMLDivElement>(null);

  const project = editor?.project;
  const scale = scaleAtZoomLevel(zoom);

  /** Tells the player a project stands, stating a refusal if one comes. */
  const tellPlayer = (song: Project): void => {
    void player.setProject(song).then((done) => {
      if (E.isLeft(done)) {
        setNotice({ kind: 'error', message: done.left });
      }
    });
  };

  /**
   * One accepted state, whole: shown, autosaved, and sent to the
   * player whether it is playing or not, so an edit while playing
   * takes effect at the engine's next block boundary. An autosave
   * refusal is stated, never silent.
   */
  const commit = (next: EditorState): void => {
    setEditor(next);
    const saved = saveAutosave(localAutosaveStorage(), next.project);
    if (E.isLeft(saved)) {
      setNotice({ kind: 'error', message: saved.left });
    }
    tellPlayer(next.project);
  };

  /**
   * Applies one command and returns what came of it, refusal in
   * words included: a dialog shows that refusal where the hand is,
   * the status line keeps it for the screens behind no overlay.
   */
  const applyOutcome = (command: Command): CommandOutcome => {
    if (editor === undefined) {
      return { kind: 'refused', message: 'No song stands yet.' };
    }
    const done = dispatchCommand(editor, command);
    if (E.isLeft(done)) {
      setNotice({ kind: 'error', message: done.left.message });
      return { kind: 'refused', message: done.left.message };
    }
    setNotice(undefined);
    setLossyOffer('none');
    commit(done.right);
    return { kind: 'accepted' };
  };

  /** Applies one command; a domain refusal is shown, nothing moves. */
  const apply = (command: Command): 'accepted' | 'refused' => applyOutcome(command).kind;

  /**
   * A different song, whole: fresh history, no selection, no loop,
   * and the autosave replaced at once by the commit, so a reload
   * shows the song that was chosen (ADR 0025). Its standing says
   * whether a demo may later replace it without asking.
   */
  const openSong = (song: Project, message: string, next: ProjectStanding): void => {
    setStanding(next);
    setSelectedId(undefined);
    setPaletteId(undefined);
    setDrag({ kind: 'none' });
    setSession(undefined);
    setDrumSession(undefined);
    setPresetScreen('closed');
    setArrangeDialog({ kind: 'none' });
    setLoopBeforeEditor(undefined);
    setLoop({ kind: 'off' });
    setRememberedLoop(undefined);
    setLossyOffer('none');
    player.setLoop({ kind: 'off' });
    setNotice({ kind: 'info', message });
    commit(editorStateOf(song));
  };

  useEffect(() => {
    /**
     * Opening: the first run's demo as fallback (an empty project
     * where even that did not arrive), the autosave restored over it
     * where one stands, a refused autosave stated beside the
     * fallback. Nothing is autosaved here: a stored song stays
     * untouched, and an untouched first run writes nothing, until
     * the first accepted edit or load (ADR 0025).
     */
    const open = async (): Promise<void> => {
      const demo = await loadDemoSong(FIRST_RUN_DEMO);
      const empty = newProjectWithFactoryPresets('Untitled', FACTORY_PRESETS);
      const fallback = E.isRight(demo)
        ? demo.right
        : E.isRight(empty)
          ? empty.right
          : undefined;
      if (fallback === undefined) {
        setNotice({ kind: 'error', message: 'No song could be opened.' });
        return;
      }
      const stored = localAutosaveStorage().read();
      const restore = restoreAutosave(E.isRight(stored) ? stored.right : O.none, fallback);
      setEditor(editorStateOf(restore.project));
      setStanding(
        openingStanding(restore.kind, E.isRight(demo) ? O.some(FIRST_RUN_DEMO.id) : O.none),
      );
      tellPlayer(restore.project);
      if (restore.kind === 'refused') {
        setNotice({
          kind: 'error',
          message:
            `${restore.message} Opened ` +
            `${E.isRight(demo) ? `the demo "${FIRST_RUN_DEMO.title}"` : 'an empty project'}; ` +
            'the stored autosave stays until you edit or load something.',
        });
      } else if (E.isLeft(stored)) {
        setNotice({ kind: 'error', message: `Autosave storage: ${stored.left}` });
      } else if (restore.kind === 'restored') {
        setNotice({ kind: 'info', message: 'Autosave restored.' });
      } else if (E.isLeft(demo)) {
        setNotice({ kind: 'error', message: `Demo song: ${demo.left}` });
      }
    };
    void open();
    // The player is made once; opening runs once with it.
  }, [player]);

  useEffect(
    () => (counter.current === null ? undefined : player.bindPosition(counter.current)),
    // Rebound when the screen replaces the loading line with the counter.
    [player, project === undefined],
  );

  useEffect(() => {
    const stopped = new AbortController();
    /** One playhead write, straight to the DOM: never React state. */
    const draw = (): void => {
      if (stopped.signal.aborted) {
        return;
      }
      if (playhead.current !== null && project !== undefined) {
        const pixels =
          HEADER_PIXELS + playheadPixels(scale, player.currentTick(), songTicks(project));
        playhead.current.style.setProperty('transform', `translateX(${String(pixels)}px)`);
      }
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
    return () => {
      stopped.abort();
    };
  }, [player, project, scale.pixelsPerQuarter]);

  /** Play, or pause where playing: the one transport toggle. */
  const togglePlay = (): void => {
    if (status.kind === 'playing') {
      player.pause();
    } else {
      void player.play();
    }
  };

  /**
   * The other mode, stopped: editors closed, the current project
   * compiled for it by the player, and a refusal stated with the mode
   * that stood still standing. Entering loop mode builds the audio
   * graph where none stands, because the press was a gesture and a
   * grid with no engine behind it could arm nothing.
   */
  const switchMode = async (wanted: StudioMode): Promise<void> => {
    if (wanted === mode) {
      return;
    }
    setDrag({ kind: 'none' });
    setSession(undefined);
    setDrumSession(undefined);
    setPresetScreen('closed');
    setLoopBeforeEditor(undefined);
    const done = wanted === 'loop' ? await player.enterLoop() : await player.exitLoop();
    if (E.isLeft(done)) {
      setNotice({ kind: 'error', message: done.left });
      return;
    }
    setNotice(undefined);
    setMode(wanted);
  };

  /** A loop setting, shown and sent; a transport refusal is stated. */
  const applyLoop = (setting: LoopSetting): void => {
    const done = player.setLoop(setting);
    if (E.isLeft(done)) {
      setNotice({ kind: 'error', message: renderPlayerTransportError(done.left) });
      return;
    }
    setLoop(setting);
    if (setting.kind === 'range') {
      setRememberedLoop({ start: setting.start, end: setting.end });
    }
  };

  const selected =
    project === undefined || selectedId === undefined
      ? undefined
      : project.placements.find((placement) => placement.id === selectedId);
  const paletteClip =
    project === undefined || paletteId === undefined
      ? undefined
      : project.clips.find((clip) => clip.id === paletteId);

  /** Repeats the selected block where it ends. */
  const duplicateSelected = (): void => {
    if (project !== undefined && selected !== undefined) {
      apply(
        duplicatePlacementAfterCommand(selected, freshIdentifier(project, selected.clip)),
      );
    }
  };

  /** Removes the selected block. */
  const deleteSelected = (): void => {
    if (selected !== undefined) {
      setSelectedId(undefined);
      apply({ kind: 'remove-placement', placement: selected.id });
    }
  };

  useEffect(() => {
    /**
     * Keyboard operation: space plays or pauses (Enter still works
     * every button), undo and redo, duplicate, delete, arrows nudge
     * the selected block by the snap step or a row, Home cues the
     * start, Escape cancels a gesture or a selection. Typing in a
     * field is never intercepted, an open menu or dialog owns the
     * keyboard whole, and Space plays only from the page itself: a
     * focused button, tab, or menu item keeps Space (ADR 0027).
     */
    const onKey = (event: KeyboardEvent): void => {
      if (session !== undefined || drumSession !== undefined || presetScreen === 'open') {
        // An editor holds the keyboard while it stands.
        return;
      }
      const focus = focusStandingOf(event.target);
      const overlay = overlayStandingNow();
      if (!screenShortcutsApply(focus, overlay)) {
        return;
      }
      const command = event.metaKey || event.ctrlKey;
      if (event.key === ' ' && !command && spaceTogglesTransport(focus, overlay)) {
        event.preventDefault();
        togglePlay();
      } else if (command && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (editor !== undefined) {
          commit(event.shiftKey ? redo(editor) : undo(editor));
        }
      } else if (command && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        if (editor !== undefined) {
          commit(redo(editor));
        }
      } else if (mode === 'loop') {
        // Space and history above; launching is the loop screen's own
        // keys, and no block stands selected to nudge or delete.
        return;
      } else if (command && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        duplicateSelected();
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        deleteSelected();
      } else if (event.key === 'Escape') {
        setDrag({ kind: 'none' });
        setPaletteId(undefined);
        setSelectedId(undefined);
      } else if (event.key === 'Home') {
        player.seek(tickOfProven(0));
      } else if (
        project !== undefined &&
        selected !== undefined &&
        event.key.startsWith('Arrow')
      ) {
        event.preventDefault();
        const step = event.shiftKey
          ? barTicks(project.timeSignature)
          : snapStepTicks(snap, project.timeSignature);
        /** The row a delta of rows from the selected block lands on. */
        const row = (delta: number) =>
          nearestTrackAtPixels(ROW_PIXELS, (selected.track + delta) * ROW_PIXELS + 1);
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          apply({
            kind: 'move-placement',
            placement: selected.id,
            track: selected.track,
            start: tickOfProven(
              Math.max(0, selected.start + (event.key === 'ArrowLeft' ? -step : step)),
            ),
          });
        } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          apply({
            kind: 'move-placement',
            placement: selected.id,
            track: row(event.key === 'ArrowUp' ? -1 : 1),
            start: selected.start,
          });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  });


  useEffect(() => {
    if (drag.kind === 'none' || project === undefined) {
      return undefined;
    }
    const grid: GestureGrid = { scale, timeSignature: project.timeSignature, snap };
    /**
     * A drag followed on the window, not the element: a captured
     * pointer can be lost when the preview re-renders the row, and a
     * block dragged across rows must not freeze at its own border.
     * Nothing commits while moving.
     */
    const move = (event: PointerEvent): void => {
      if (drag.kind === 'placement') {
        setDrag({ ...drag, currentX: event.clientX, currentY: event.clientY });
      } else {
        setDrag({ ...drag, currentPixels: event.clientX - drag.originX });
      }
    };
    /**
     * A pointer released: one command where the press became a drag,
     * a plain selection or a seek where it did not.
     */
    const up = (event: PointerEvent): void => {
      setDrag({ kind: 'none' });
      if (drag.kind === 'placement') {
        const finished = { ...drag, currentX: event.clientX, currentY: event.clientY };
        if (
          pastThreshold(finished.currentX - finished.startX, finished.currentY - finished.startY)
        ) {
          const command = dragCommand(project, grid, finished);
          if (command !== undefined) {
            apply(command);
          }
        }
        return;
      }
      const current = event.clientX - drag.originX;
      if (Math.abs(current - drag.anchorPixels) < DRAG_THRESHOLD_PIXELS) {
        const done = player.seek(seekTickAtPixels(grid, current, songTicks(project)));
        if (E.isLeft(done)) {
          setNotice({ kind: 'error', message: renderPlayerTransportError(done.left) });
        }
        return;
      }
      const range = loopRangeForPixelSelection(
        scale,
        project.timeSignature,
        drag.anchorPixels,
        current,
        songBars(project),
      );
      if (O.isSome(range)) {
        applyLoop({ kind: 'range', start: range.value.start, end: range.value.end });
      }
    };
    /** A cancelled pointer: the gesture is dropped, never applied. */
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

  if (project === undefined || editor === undefined) {
    return (
      <main className={styles['shell']}>
        <h1 className={styles['wordmark']}>Kvadrat</h1>
        <p className={styles['notice']} role={notice?.kind === 'error' ? 'alert' : 'status'}>
          {notice?.message ?? 'Loading.'}
        </p>
      </main>
    );
  }

  const grid: GestureGrid = { scale, timeSignature: project.timeSignature, snap };
  const bars = songBars(project);
  const width = timelineWidthPixels(scale, project.timeSignature, bars);
  const barPixels = pixelsPerBar(scale, project.timeSignature);
  const beatPixels = pixelsPerBeat(scale, project.timeSignature);
  const gridBackground =
    `repeating-linear-gradient(to right, var(--line) 0 1px, transparent 1px ${String(barPixels)}px)` +
    (beatPixels >= 10
      ? `, repeating-linear-gradient(to right, var(--grid-beat) 0 1px, transparent 1px ${String(beatPixels)}px)`
      : '');
  const labelEvery = barPixels >= 40 ? 1 : barPixels >= 20 ? 2 : barPixels >= 10 ? 4 : 8;
  const rulerDrag = drag.kind === 'ruler' ? drag : undefined;
  const rulerRange =
    rulerDrag !== undefined && Math.abs(rulerDrag.currentPixels - rulerDrag.anchorPixels) >= DRAG_THRESHOLD_PIXELS
      ? loopRangeForPixelSelection(
          scale,
          project.timeSignature,
          rulerDrag.anchorPixels,
          rulerDrag.currentPixels,
          bars,
        )
      : O.none;
  const shownLoop: TickRange | undefined = O.isSome(rulerRange)
    ? rulerRange.value
    : loop.kind === 'range'
      ? { start: loop.start, end: loop.end }
      : undefined;
  const placementDrag =
    drag.kind === 'placement' &&
    pastThreshold(drag.currentX - drag.startX, drag.currentY - drag.startY)
      ? drag
      : undefined;
  const previewCommand =
    placementDrag === undefined ? undefined : dragCommand(project, grid, placementDrag);
  const preview =
    placementDrag === undefined || previewCommand === undefined
      ? undefined
      : previewSpan(placementDrag, previewCommand);
  /** The 1-based bar a tick stands in. */
  const barOf = (tick: number): number => Math.floor(tick / barTicks(project.timeSignature)) + 1;

  /** A pointer press on a block: select it, capture, remember the zone. */
  const placementDown = (
    placement: Placement,
    event: ReactPointerEvent<HTMLButtonElement>,
  ): void => {
    event.stopPropagation();
    setSelectedId(placement.id);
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


  /** A press on empty track: place the palette clip, or deselect. A press, not a click, so a block drag ending on a row never places. */
  const rowClick = (track: Track, event: ReactPointerEvent<HTMLDivElement>): void => {
    if (paletteClip === undefined) {
      setSelectedId(undefined);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const start = snapTick(
      snap,
      project.timeSignature,
      pixelsToTicks(scale, event.clientX - rect.left),
    );
    const id = freshIdentifier(project, paletteClip.id);
    setSelectedId(id);
    apply({
      kind: 'place-clip',
      placement: {
        id,
        track: track.index,
        clip: paletteClip.id,
        start,
        offset: tickOfProven(0),
        length: clipLengthTicks(project.timeSignature, paletteClip),
      },
    });
  };

  /** Mute or solo one track, as project data through a command. */
  const mixer = (track: Track, wanted: MixerState): void => {
    const command = mixerStateCommand(
      project,
      track.index,
      track.mixer.state === wanted ? 'on' : wanted,
    );
    if (O.isSome(command)) {
      apply(command.value);
    }
  };

  /**
   * Opens a picked file, judged by content; refusals stated whole.
   * The file is parsed before anything is asked, so a file that does
   * not open never asks, and then the demo rule decides (ADR 0025):
   * freely over an untouched demo, after the same confirmation over
   * edited or stored work, a cancel leaving the project and the
   * autosave exactly as they stood.
   */
  const openFile = async (): Promise<void> => {
    const picked = await pickProjectFile();
    if (O.isNone(picked)) {
      return;
    }
    const catalog = webFactoryCatalog();
    if (E.isLeft(catalog)) {
      setNotice({ kind: 'error', message: catalog.left });
      return;
    }
    const opened = openProjectBytes(catalog.right, picked.value.bytes);
    if (E.isLeft(opened)) {
      setNotice({ kind: 'error', message: `${picked.value.name}: ${opened.left.message}` });
      return;
    }
    const decision = fileLoadDecision(standing, editor, picked.value.name);
    if (decision.kind === 'confirm-first' && !window.confirm(decision.message)) {
      return;
    }
    openSong(opened.right.project, `Opened ${picked.value.name} (${opened.right.format}).`, {
      kind: 'guarded',
    });
  };

  /** JSON export: exact first; a refusal offers the explicit lossy one. */
  const exportJson = (mode: 'exact' | 'lossy'): void => {
    const catalog = webFactoryCatalog();
    if (E.isLeft(catalog)) {
      setNotice({ kind: 'error', message: catalog.left });
      return;
    }
    const done = jsonProjectFile(catalog.right, project, mode);
    if (E.isLeft(done)) {
      setNotice({ kind: 'error', message: done.left.message });
      setLossyOffer(mode === 'exact' ? 'offered' : 'none');
      return;
    }
    downloadFile(done.right.file);
    setLossyOffer('none');
    setNotice({
      kind: 'info',
      message:
        done.right.changes.length === 0
          ? `Exported ${done.right.file.fileName}.`
          : `Exported ${done.right.file.fileName} lossy: ${done.right.changes.join('; ')}`,
    });
  };

  /** WAV export, stated before the synchronous render blocks the page. */
  const exportWav = async (): Promise<void> => {
    setNotice({ kind: 'info', message: 'Rendering WAV.' });
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    const done = await exportWavFile(project);
    if (E.isLeft(done)) {
      setNotice({ kind: 'error', message: done.left });
      return;
    }
    downloadFile(done.right);
    setNotice({ kind: 'info', message: `Exported ${done.right.fileName}.` });
  };

  /** A fresh empty project, after the user says so. */
  const newSong = (): void => {
    if (!window.confirm('Start an empty project? The autosave is replaced.')) {
      return;
    }
    const empty = newProjectWithFactoryPresets('Untitled', FACTORY_PRESETS);
    if (E.isLeft(empty)) {
      setNotice({ kind: 'error', message: renderDomainError(empty.left) });
      return;
    }
    openSong(
      empty.right,
      'Empty project, factory presets in the first 64 slots. New note clip or drum pattern starts writing.',
      { kind: 'guarded' },
    );
  };

  /**
   * The picked demo, where the pure decision allows it: freely over
   * an untouched demo, after the same confirmation New asks over
   * anything else, and nowhere for the demo already standing. A
   * cancel and a demo that does not arrive both leave the project
   * and the autosave exactly as they stood; a load replaces the
   * autosave at once, as New and Open do (ADR 0025).
   */
  const loadDemo = async (id: DemoId): Promise<void> => {
    const wanted = demoById(id);
    if (O.isNone(wanted)) {
      return;
    }
    const decision = demoLoadDecision(standing, editor, wanted.value);
    if (decision.kind === 'already-standing') {
      setNotice({
        kind: 'info',
        message: `The demo "${wanted.value.title}" already stands, untouched.`,
      });
      return;
    }
    if (decision.kind === 'confirm-first' && !window.confirm(decision.message)) {
      return;
    }
    const song = await loadDemoSong(wanted.value);
    if (E.isLeft(song)) {
      setNotice({ kind: 'error', message: `Demo song: ${song.left}` });
      return;
    }
    openSong(song.right, `Demo "${wanted.value.title}" (${wanted.value.detail}).`, {
      kind: 'pristine-demo',
      demo: wanted.value.id,
    });
  };

  /** The canonical binary, downloaded; a refusal stated whole. */
  const saveSong = (): void => {
    const done = binaryProjectFile(project);
    if (E.isLeft(done)) {
      setNotice({ kind: 'error', message: done.left.message });
    } else {
      downloadFile(done.right);
      setNotice({ kind: 'info', message: `Saved ${done.right.fileName}.` });
    }
  };

  /** One docked panel at a time, or none where it already stands. */
  const togglePanel = (wanted: 'song' | 'mixer'): void => {
    setPanel(panel === wanted ? 'none' : wanted);
  };

  /** The loop toggle: off, or the remembered range, or the first bars. */
  const toggleLoop = (): void => {
    if (loop.kind === 'range') {
      applyLoop({ kind: 'off' });
      return;
    }
    const opening = loopRangeForBars(project.timeSignature, 1, Math.min(4, bars), bars);
    const range = rememberedLoop ?? (O.isSome(opening) ? opening.value : undefined);
    if (range !== undefined) {
      applyLoop({ kind: 'range', start: range.start, end: range.end });
    }
  };


  /**
   * Opens a note clip in the piano roll, remembering the loop that
   * stood so closing can restore it. One editor stands at a time.
   */
  const openEditor = (next: PianoRollSession): void => {
    if (session === undefined && drumSession === undefined) {
      setLoopBeforeEditor(loop);
    }
    setDrag({ kind: 'none' });
    setDrumSession(undefined);
    setPresetScreen('closed');
    setSession(next);
  };

  /** Opens a drum pattern in the step sequencer, the loop remembered alike. */
  const openDrums = (next: DrumSession): void => {
    if (session === undefined && drumSession === undefined) {
      setLoopBeforeEditor(loop);
    }
    setDrag({ kind: 'none' });
    setSession(undefined);
    setPresetScreen('closed');
    setDrumSession(next);
  };

  /** Opens the clip a placement plays, in the editor its kind owns. */
  const openPlacement = (placement: Placement): void => {
    const clip = clipOf(project, placement);
    if (clip === undefined) {
      return;
    }
    if (clip.kind === 'drum') {
      openDrums({ clip: clip.id, placement: O.some(placement.id) });
      return;
    }
    openEditor({ clip: clip.id, track: placement.track, placement: O.some(placement.id) });
  };

  /** Opens a drum pattern from the palette, through its first placement. */
  const openDrumClip = (clip: Extract<Clip, { readonly kind: 'drum' }>): void => {
    const plan = clipLoopPlan(project, clip, O.none);
    openDrums({
      clip: clip.id,
      placement: plan.kind === 'placed' ? O.some(plan.placement.id) : O.none,
    });
  };

  /** Opens a note clip from the palette, through its first placement where one stands. */
  const openClip = (clip: Extract<Clip, { readonly kind: 'note' }>): void => {
    const plan = clipLoopPlan(project, clip, O.none);
    const first = chipTracks(project)[0];
    if (first === undefined) {
      return;
    }
    openEditor({
      clip: clip.id,
      track: plan.kind === 'placed' ? plan.placement.track : first.index,
      placement: plan.kind === 'placed' ? O.some(plan.placement.id) : O.none,
    });
  };

  /**
   * A clip from the dock into its editor, whichever kind it is, with
   * placing put down first. A double-click arrives as two clicks
   * before it, and those clicks toggle placing - on, then off, or off
   * then on where the clip already stood picked - so the editor never
   * opens over a placing gesture nobody meant to leave standing.
   */
  const editPaletteClip = (clip: Clip): void => {
    setPaletteId(undefined);
    if (clip.kind === 'note') {
      openClip(clip);
    } else {
      openDrumClip(clip);
    }
  };

  /**
   * A clip copied whole from its row menu, unplaced, and said so: the
   * copy joins the dock under its own name, which is where the hand
   * finds it next.
   */
  const duplicatePaletteClip = (clip: Clip): void => {
    const command = duplicateClipCommand(project, clip);
    if (apply(command) === 'accepted' && command.kind === 'add-clip') {
      setNotice({ kind: 'info', message: `${command.clip.id} added unplaced.` });
    }
  };

  /**
   * A clip deleted from its row menu, or refused by its uses in the
   * status line, in the same words its dialog states. Nothing beside
   * the clip is deleted, and a clip being placed is put down with it.
   */
  const deletePaletteClip = (clip: Clip): void => {
    const command = removeClipCommand(project, clip);
    if (E.isLeft(command)) {
      setNotice({ kind: 'error', message: command.left });
      return;
    }
    if (apply(command.right) === 'accepted' && paletteId === clip.id) {
      setPaletteId(undefined);
    }
  };

  /** Back to the arrangement, the loop that stood before the editor restored. */
  const closeEditor = (): void => {
    setSession(undefined);
    setDrumSession(undefined);
    setPresetScreen('closed');
    if (loopBeforeEditor !== undefined) {
      applyLoop(loopBeforeEditor);
      setLoopBeforeEditor(undefined);
    }
  };

  /** The preset browser, or back to the arrangement where it stands. */
  const togglePresets = (): void => {
    if (presetScreen === 'open') {
      closeEditor();
    } else {
      setDrag({ kind: 'none' });
      setSession(undefined);
      setDrumSession(undefined);
      setPresetScreen('open');
    }
  };

  /** The new-note-clip dialog: name, bars, and track picked first. */
  const newClip = (): void => {
    setArrangeDialog({ kind: 'new-clip', clipKind: 'note' });
  };

  /** The new-drum-pattern dialog, the same question for a pattern. */
  const newPattern = (): void => {
    setArrangeDialog({ kind: 'new-clip', clipKind: 'drum' });
  };

  /**
   * The clip a dialog described, made: added, placed in the first
   * free bar-aligned gap of the track picked where one stands, and
   * opened where that was asked for. Two domain commands where it is
   * placed, so two undo steps, stated rather than hidden; a track
   * with no gap leaves it unplaced and says so, never substituted.
   */
  const createClip = (request: NewClipRequest): CommandOutcome => {
    const made = newClipFromDialog(project, request);
    if (E.isLeft(made)) {
      return { kind: 'refused', message: made.left };
    }
    const added = dispatchCommand(editor, made.right.command);
    if (E.isLeft(added)) {
      return { kind: 'refused', message: added.left.message };
    }
    const clip = made.right.clip;
    const found = O.isSome(request.track)
      ? freePlacementOnTrack(
          added.right.project,
          clip,
          request.track.value,
          freshIdentifier(added.right.project, clip.id),
        )
      : O.none;
    const placed = O.isSome(found)
      ? dispatchCommand(added.right, { kind: 'place-clip', placement: found.value })
      : undefined;
    const landed = placed !== undefined && E.isRight(placed) && O.isSome(found);
    commit(placed !== undefined && E.isRight(placed) ? placed.right : added.right);
    setNotice({
      kind: 'info',
      message: landed && O.isSome(found)
        ? `${clip.id} added and placed on track ${String(found.value.track + 1)}: two undo steps.`
        : O.isNone(request.track)
          ? `${clip.id} added unplaced.`
          : `${clip.id} added unplaced: that track holds it whole at no bar line.`,
    });
    setArrangeDialog({ kind: 'none' });
    if (request.opening === 'stay') {
      setPaletteId(clip.id);
      return { kind: 'accepted' };
    }
    if (clip.kind === 'drum') {
      openDrums({ clip: clip.id, placement: landed && O.isSome(found) ? O.some(found.value.id) : O.none });
      return { kind: 'accepted' };
    }
    const first = chipTracks(project)[0];
    const track =
      landed && O.isSome(found)
        ? found.value.track
        : O.isSome(request.track)
          ? request.track.value
          : first?.index;
    if (track !== undefined) {
      openEditor({
        clip: clip.id,
        track,
        placement: landed && O.isSome(found) ? O.some(found.value.id) : O.none,
      });
    }
    return { kind: 'accepted' };
  };

  /** The 1-based bar a section bar stands at in the song. */
  const absoluteBar = (sectionIndex: number, barIndex: number): number =>
    project.sections
      .slice(0, sectionIndex)
      .reduce((total, section) => total + section.bars, 1) + barIndex;

  /**
   * The chord dialog on the bar beside the one standing, whole:
   * absent past either end of the song, where the dialog stays.
   */
  const chordBarBeside = (sectionIndex: number, barIndex: number, delta: number): void => {
    const location = barLocationAt(project, absoluteBar(sectionIndex, barIndex) + delta);
    if (O.isSome(location)) {
      setArrangeDialog({
        kind: 'chord',
        sectionIndex: location.value.sectionIndex,
        barIndex: location.value.barIndex,
        target: { kind: 'whole-bar' },
      });
    }
  };

  const editorClip =
    session === undefined
      ? undefined
      : noteClips(project).find((clip) => clip.id === session.clip);
  const editorTrack =
    session === undefined
      ? undefined
      : chipTracks(project).find((track) => track.index === session.track);
  const drumClip =
    drumSession === undefined
      ? undefined
      : drumClips(project).find((clip) => clip.id === drumSession.clip);

  const loopText =
    loop.kind === 'range'
      ? `bars ${String(barOf(loop.start))}-${String(barOf(loop.end - 1))}`
      : 'off';

  const paletteRows = clipPaletteRows(project, clipFilter);
  const blockStanding =
    mode === 'loop' || session !== undefined || drumSession !== undefined || presetScreen === 'open'
      ? ('disabled' as const)
      : ('enabled' as const);
  const selectedStanding =
    blockStanding === 'disabled' || selected === undefined
      ? ('disabled' as const)
      : ('enabled' as const);

  return (
    <ShellTooltips>
    <main className={styles['shell']}>
      <header className={styles['header']}>
        <div className={styles['menuRow']}>
          <span className={styles['square']} aria-hidden="true" />
          <h1 className={styles['wordmark']}>Kvadrat</h1>
          <ShellMenubar>
            <ShellMenu label="File">
              <MenuAction label="New" onSelect={newSong} />
              <MenuAction
                label="Open..."
                onSelect={() => {
                  void openFile();
                }}
              />
              <ShellSubmenu label="Demo songs">
                {DEMO_SONGS.map((demo) => (
                  <MenuAction
                    key={demo.id}
                    label={`${demo.title} (${demo.detail})`}
                    onSelect={() => {
                      void loadDemo(demo.id);
                    }}
                  />
                ))}
              </ShellSubmenu>
              <MenuRule />
              <MenuAction label="Save .kvadrat" onSelect={saveSong} />
              <MenuAction
                label="Export JSON"
                onSelect={() => {
                  exportJson('exact');
                }}
              />
              <MenuAction
                label="Export lossy JSON"
                standing={lossyOffer === 'offered' ? 'enabled' : 'disabled'}
                onSelect={() => {
                  exportJson('lossy');
                }}
              />
              <MenuAction
                label="Export WAV"
                onSelect={() => {
                  void exportWav();
                }}
              />
            </ShellMenu>
            <ShellMenu label="Edit">
              <MenuAction
                label="Undo"
                shortcut="Ctrl/Cmd+Z"
                standing={canUndo(editor) ? 'enabled' : 'disabled'}
                onSelect={() => {
                  commit(undo(editor));
                }}
              />
              <MenuAction
                label="Redo"
                shortcut="Ctrl/Cmd+Shift+Z"
                standing={canRedo(editor) ? 'enabled' : 'disabled'}
                onSelect={() => {
                  commit(redo(editor));
                }}
              />
              <MenuRule />
              <MenuAction
                label="Edit selected block"
                standing={selectedStanding}
                onSelect={() => {
                  if (selected !== undefined) {
                    openPlacement(selected);
                  }
                }}
              />
              <MenuAction
                label="Block settings..."
                standing={selectedStanding}
                onSelect={() => {
                  if (selected !== undefined) {
                    setArrangeDialog({ kind: 'block', placement: selected.id });
                  }
                }}
              />
              <MenuAction
                label="Duplicate block"
                shortcut="Ctrl/Cmd+D"
                standing={selectedStanding}
                onSelect={duplicateSelected}
              />
              <MenuAction
                label="Delete block"
                shortcut="Delete"
                standing={selectedStanding}
                onSelect={deleteSelected}
              />
              <MenuRule />
              <MenuAction label="New note clip..." standing={blockStanding} onSelect={newClip} />
              <MenuAction
                label="New drum pattern..."
                standing={blockStanding}
                onSelect={newPattern}
              />
            </ShellMenu>
            <ShellMenu label="Song">
              <MenuToggle
                label="Song settings"
                checked={panel === 'song' ? 'checked' : 'unchecked'}
                onSelect={() => {
                  togglePanel('song');
                }}
              />
              <MenuToggle
                label="Mixer"
                checked={panel === 'mixer' ? 'checked' : 'unchecked'}
                onSelect={() => {
                  togglePanel('mixer');
                }}
              />
              <MenuToggle
                label="Presets"
                checked={presetScreen === 'open' ? 'checked' : 'unchecked'}
                onSelect={togglePresets}
              />
              <MenuRule />
              <MenuToggle
                label={`Loop range (${loopText})`}
                checked={loop.kind === 'range' ? 'checked' : 'unchecked'}
                standing={mode === 'loop' ? 'disabled' : 'enabled'}
                onSelect={toggleLoop}
              />
            </ShellMenu>
            <ShellMenu label="View">
              <MenuToggle
                label="Arrange"
                checked={mode === 'arrange' ? 'checked' : 'unchecked'}
                onSelect={() => {
                  void switchMode('arrange');
                }}
              />
              <MenuToggle
                label="Loop machine"
                checked={mode === 'loop' ? 'checked' : 'unchecked'}
                onSelect={() => {
                  void switchMode('loop');
                }}
              />
              <MenuRule />
              <ShellSubmenu label="Snap">
                <MenuToggle
                  label="Bar"
                  checked={snap === 'bar' ? 'checked' : 'unchecked'}
                  onSelect={() => {
                    setSnap('bar');
                  }}
                />
                <MenuToggle
                  label="Beat"
                  checked={snap === 'beat' ? 'checked' : 'unchecked'}
                  onSelect={() => {
                    setSnap('beat');
                  }}
                />
                <MenuToggle
                  label="Off"
                  checked={snap === 'off' ? 'checked' : 'unchecked'}
                  onSelect={() => {
                    setSnap('off');
                  }}
                />
              </ShellSubmenu>
              <MenuAction
                label="Zoom in"
                standing={mode === 'loop' ? 'disabled' : 'enabled'}
                onSelect={() => {
                  setZoom(zoomLevelIn(zoom));
                }}
              />
              <MenuAction
                label="Zoom out"
                standing={mode === 'loop' ? 'disabled' : 'enabled'}
                onSelect={() => {
                  setZoom(zoomLevelOut(zoom));
                }}
              />
            </ShellMenu>
            <ShellMenu label="Help">
              <MenuAction
                label="Keyboard shortcuts"
                onSelect={() => {
                  setDialog('shortcuts');
                }}
              />
              <MenuAction
                label="Credits"
                onSelect={() => {
                  setDialog('credits');
                }}
              />
              <MenuRule />
              <MenuAction
                label="GitHub"
                onSelect={() => {
                  window.open('https://github.com/konsterna/kvadrat', '_blank', 'noopener');
                }}
              />
            </ShellMenu>
          </ShellMenubar>
          <span className={styles['songTitle']}>{project.title}</span>
        </div>

        <div className={styles['bar']} role="toolbar" aria-label="Transport and editing">
          <IconButton
            label={status.kind === 'playing' ? 'Pause' : 'Play'}
            shortcut="Space"
            action="play"
            dress="play"
            hiddenText={status.kind === 'playing' ? 'Pause' : 'Play'}
            onPress={togglePlay}
          >
            {status.kind === 'playing' ? (
              <Pause size={18} aria-hidden="true" />
            ) : (
              <Play size={18} aria-hidden="true" />
            )}
          </IconButton>
          <IconButton
            label="Stop"
            action="stop"
            onPress={() => {
              player.stop();
            }}
          >
            <Square size={16} aria-hidden="true" />
          </IconButton>
          <span className={styles['counter']} ref={counter} aria-label="Position">
            001.1
          </span>
          <Stepper
            label="BPM"
            action="transport-tempo"
            shape="inline"
            value={project.tempo}
            min={40}
            max={240}
            coarse={10}
            onValue={(value) => {
              const reading = tempoCommand(String(value));
              if (E.isLeft(reading)) {
                setNotice({ kind: 'error', message: reading.left });
              } else {
                apply(reading.right);
              }
            }}
          />
          {mode === 'loop' ? null : (
            <IconButton
              label={`Loop ${loopText}`}
              action="loop"
              pressed={loop.kind === 'range' ? 'pressed' : 'unpressed'}
              onPress={toggleLoop}
            >
              <Repeat size={16} aria-hidden="true" />
              <span className={styles['loopText']}>{loopText}</span>
            </IconButton>
          )}
          <span className={styles['divider']} aria-hidden="true" />
          <ModeTabs
            mode={mode}
            onMode={(wanted) => {
              void switchMode(wanted);
            }}
          />
          <span className={styles['divider']} aria-hidden="true" />
          <IconButton
            label="Undo"
            shortcut="Ctrl/Cmd+Z"
            action="undo"
            standing={canUndo(editor) ? 'enabled' : 'disabled'}
            onPress={() => {
              commit(undo(editor));
            }}
          >
            <Undo2 size={16} aria-hidden="true" />
          </IconButton>
          <IconButton
            label="Redo"
            shortcut="Ctrl/Cmd+Shift+Z"
            action="redo"
            standing={canRedo(editor) ? 'enabled' : 'disabled'}
            onPress={() => {
              commit(redo(editor));
            }}
          >
            <Redo2 size={16} aria-hidden="true" />
          </IconButton>
          {mode === 'loop' ? null : (
            <>
              <label className={styles['field']}>
                Snap
                <select
                  className={styles['select']}
                  value={snap}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setSnap(value === 'off' || value === 'beat' ? value : 'bar');
                  }}
                >
                  <option value="bar">Bar</option>
                  <option value="beat">Beat</option>
                  <option value="off">Off</option>
                </select>
              </label>
              <IconButton
                label="Zoom out"
                onPress={() => {
                  setZoom(zoomLevelOut(zoom));
                }}
              >
                <ZoomOut size={16} aria-hidden="true" />
              </IconButton>
              <IconButton
                label="Zoom in"
                onPress={() => {
                  setZoom(zoomLevelIn(zoom));
                }}
              >
                <ZoomIn size={16} aria-hidden="true" />
              </IconButton>
            </>
          )}
          <span className={styles['barRight']}>
            <IconButton
              label="Presets"
              action="presets"
              pressed={presetScreen === 'open' ? 'pressed' : 'unpressed'}
              onPress={togglePresets}
            >
              <AudioWaveform size={16} aria-hidden="true" />
            </IconButton>
            <IconButton
              label="Song settings"
              action="song-panel"
              pressed={panel === 'song' ? 'pressed' : 'unpressed'}
              onPress={() => {
                togglePanel('song');
              }}
            >
              <Settings2 size={16} aria-hidden="true" />
            </IconButton>
            <IconButton
              label="Mixer"
              action="mixer-panel"
              pressed={panel === 'mixer' ? 'pressed' : 'unpressed'}
              onPress={() => {
                togglePanel('mixer');
              }}
            >
              <SlidersHorizontal size={16} aria-hidden="true" />
            </IconButton>
          </span>
        </div>
      </header>

      {lossyOffer === 'offered' ? (
        <div className={styles['lossyPrompt']}>
          <button
            type="button"
            className={styles['keyWarn']}
            data-action="export-lossy"
            onClick={() => {
              exportJson('lossy');
            }}
          >
            Export lossy JSON
          </button>
        </div>
      ) : null}

      <div className={styles['statusBar']}>
      <p
        className={notice?.kind === 'error' || status.kind === 'failed' ? styles['noticeError'] : styles['notice']}
        role={notice?.kind === 'error' || status.kind === 'failed' ? 'alert' : 'status'}
        data-notice="true"
      >
        {status.kind === 'failed'
          ? status.message
          : (notice?.message ??
            (paletteClip === undefined
              ? presetScreen === 'open'
                ? 'Presets'
                : drumSession !== undefined
                ? 'Drums'
                : session === undefined
                  ? mode === 'loop'
                    ? 'Loop machine'
                    : 'Arrange'
                  : 'Piano roll'
              : `Placing ${paletteClip.id}: click a track. Escape cancels.`))}
      </p>
      <span className={styles['meta']}>
        {String(project.timeSignature.numerator)}/
        {String(project.timeSignature.denominator)} / {keyLabel(project)} /{' '}
        {project.drumKit} / {String(bars)} bars
      </span>
        <a href="https://github.com/konsterna/kvadrat">GitHub</a>
      </div>

      {panel === 'song' ? (
        <SongPanel
          project={project}
          onCommand={apply}
          onNotice={setNotice}
          onSection={(sectionIndex) => {
            setArrangeDialog({ kind: 'section', sectionIndex });
          }}
          onChord={(sectionIndex, barIndex) => {
            setArrangeDialog({
              kind: 'chord',
              sectionIndex,
              barIndex,
              target: { kind: 'whole-bar' },
            });
          }}
        />
      ) : panel === 'mixer' ? (
        <MixerPanel project={project} onCommand={apply} onNotice={setNotice} />
      ) : null}

      {presetScreen === 'open' ? (
        <DockedFrame title="Presets" closeLabel="Close presets" onClose={closeEditor}>
        <PresetEditor
          project={project}
          player={player}
          onCommand={apply}
          onNotice={setNotice}
          onClose={closeEditor}
          onTogglePlay={togglePlay}
          onUndo={() => {
            commit(undo(editor));
          }}
          onRedo={() => {
            commit(redo(editor));
          }}
        />
        </DockedFrame>
      ) : drumSession !== undefined && drumClip !== undefined ? (
        <DockedFrame
          title="Drums"
          detail={drumClip.id}
          closeLabel="Close drums"
          onClose={closeEditor}
        >
        <DrumSequencer
          key={drumClip.id}
          project={project}
          clip={drumClip}
          session={drumSession}
          player={player}
          onCommand={apply}
          onNotice={setNotice}
          onSession={setDrumSession}
          onClose={closeEditor}
          onNewClip={newPattern}
          onLoop={applyLoop}
          onTogglePlay={togglePlay}
          onUndo={() => {
            commit(undo(editor));
          }}
          onRedo={() => {
            commit(redo(editor));
          }}
        />
        </DockedFrame>
      ) : session !== undefined && editorClip !== undefined && editorTrack !== undefined ? (
        <DockedFrame
          title="Piano roll"
          detail={editorClip.id}
          closeLabel="Close piano roll"
          onClose={closeEditor}
        >
        <PianoRoll
          key={editorClip.id}
          project={project}
          clip={editorClip}
          track={editorTrack}
          session={session}
          player={player}
          onCommand={apply}
          onNotice={setNotice}
          onSession={setSession}
          onClose={closeEditor}
          onNewClip={newClip}
          onLoop={applyLoop}
          onTogglePlay={togglePlay}
          onUndo={() => {
            commit(undo(editor));
          }}
          onRedo={() => {
            commit(redo(editor));
          }}
        />
        </DockedFrame>
      ) : mode === 'loop' ? (
        <LoopMachine project={project} player={player} onCommand={apply} onNotice={setNotice} />
      ) : (
      <div className={styles['work']}>
        <section className={styles['scroller']} aria-label="Arrangement">
          <div
            className={styles['canvas']}
            style={{ width: `${String(HEADER_PIXELS + width)}px` }}
          >
            {shownLoop === undefined ? null : (
              <div
                className={styles['loopColumn']}
                aria-hidden="true"
                style={{
                  left: `${String(HEADER_PIXELS + tickToPixels(scale, shownLoop.start))}px`,
                  width: `${String(tickToPixels(scale, shownLoop.end - shownLoop.start))}px`,
                }}
              />
            )}
            <div className={styles['playhead']} ref={playhead} aria-hidden="true" />

            <div className={styles['laneSections']}>
              <div className={styles['laneLabel']}>Sections</div>
              <div className={styles['laneArea']} style={{ width: `${String(width)}px` }}>
                {sectionSpans(project, scale).map((span) => (
                  <button
                    key={span.index}
                    type="button"
                    className={styles['section']}
                    data-section-lane={span.index}
                    aria-label={`Section ${span.name}, bars ${String(span.startBar)} to ${String(span.startBar + span.bars - 1)}. Edit section`}
                    style={{
                      left: `${String(span.leftPixels)}px`,
                      width: `${String(span.widthPixels)}px`,
                    }}
                    onClick={() => {
                      setArrangeDialog({ kind: 'section', sectionIndex: span.index });
                    }}
                  >
                    {span.name}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles['laneChords']}>
              <div className={styles['laneLabel']}>Chords</div>
              <div className={styles['laneArea']} style={{ width: `${String(width)}px` }}>
                {chordLaneSlots(project, scale).map((slot) => {
                  const location = barLocationAt(project, slot.bar);
                  const state =
                    slot.state.kind === 'chord'
                      ? chordSymbolLabel(slot.state.chord)
                      : slot.state.kind === 'no-chord'
                        ? 'N.C.'
                        : 'no chords stated';
                  return (
                    <button
                      key={slot.startTick}
                      type="button"
                      className={
                        slot.presentation.kind === 'labeled'
                          ? styles['chord']
                          : styles['chordQuiet']
                      }
                      data-chord-lane={`${String(slot.bar)}-${String(slot.beat)}`}
                      aria-label={`Chord bar ${String(slot.bar)} beat ${String(slot.beat)}: ${state}. Pick a chord`}
                      style={{
                        left: `${String(slot.leftPixels)}px`,
                        width: `${String(slot.widthPixels)}px`,
                      }}
                      onClick={() => {
                        if (O.isSome(location)) {
                          setArrangeDialog({
                            kind: 'chord',
                            sectionIndex: location.value.sectionIndex,
                            barIndex: location.value.barIndex,
                            target:
                              slot.state.kind === 'unstated'
                                ? { kind: 'whole-bar' }
                                : { kind: 'beat', beat: slot.beat - 1 },
                          });
                        }
                      }}
                    >
                      {slot.presentation.kind === 'labeled' ? slot.presentation.label : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={styles['laneBars']}>
              <div className={styles['laneLabel']}>Bars</div>
              <div
                className={styles['ruler']}
                data-ruler="true"
                aria-label="Ruler: click to seek, drag to loop bars"
                style={{ width: `${String(width)}px`, backgroundImage: gridBackground }}
                onPointerDown={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  event.currentTarget.setPointerCapture(event.pointerId);
                  setDrag({
                    kind: 'ruler',
                    anchorPixels: event.clientX - rect.left,
                    originX: rect.left,
                    currentPixels: event.clientX - rect.left,
                  });
                }}
              >
                {gridLines(scale, project.timeSignature, bars)
                  .filter(
                    (line) => line.kind === 'bar' && (line.bar - 1) % labelEvery === 0,
                  )
                  .map((line) => (
                    <span
                      key={line.tick}
                      className={styles['barNumber']}
                      aria-hidden="true"
                      style={{ left: `${String(line.pixels)}px` }}
                    >
                      {line.kind === 'bar' ? String(line.bar) : ''}
                    </span>
                  ))}
              </div>
            </div>

            {[...project.tracks]
              .sort((first, second) => first.index - second.index)
              .map((track) => (
                <div key={track.id} className={styles['trackRow']} data-track={track.index}>
                  <div className={styles['trackHeader']}>
                    <span className={styles['trackSquare']} aria-hidden="true" />
                    <span className={styles['trackNames']}>
                      <span className={styles['trackName']}>
                        {String(track.index + 1)} {trackName(track)}
                      </span>
                      <span className={styles['trackDetail']}>{trackDetail(project, track)}</span>
                    </span>
                    <span className={styles['mixerKeys']}>
                      <button
                        type="button"
                        className={styles['mixerKey']}
                        aria-label={`Mute ${trackName(track)}`}
                        aria-pressed={track.mixer.state === 'muted'}
                        onClick={() => {
                          mixer(track, 'muted');
                        }}
                      >
                        M
                      </button>
                      <button
                        type="button"
                        className={styles['mixerKey']}
                        aria-label={`Solo ${trackName(track)}`}
                        aria-pressed={track.mixer.state === 'solo'}
                        onClick={() => {
                          mixer(track, 'solo');
                        }}
                      >
                        S
                      </button>
                    </span>
                  </div>
                  <div
                    className={paletteClip === undefined ? styles['rowArea'] : styles['rowAreaPlacing']}
                    data-row={track.index}
                    style={{ width: `${String(width)}px`, backgroundImage: gridBackground }}
                    onPointerDown={(event) => {
                      rowClick(track, event);
                    }}
                  >
                    {preview?.track !== track.index ? null : (
                      <span
                        className={styles['ghost']}
                        aria-hidden="true"
                        style={{
                          left: `${String(tickToPixels(scale, preview.start))}px`,
                          width: `${String(Math.max(6, tickToPixels(scale, preview.length)))}px`,
                        }}
                      />
                    )}
                    {project.placements
                      .filter((placement) => placement.track === track.index)
                      .map((placement) => (
                        <button
                          key={placement.id}
                          type="button"
                          className={
                            placement.id === selectedId
                              ? styles['placementSelected']
                              : styles['placement']
                          }
                          data-placement={placement.id}
                          data-clip={placement.clip}
                          data-track-index={placement.track}
                          data-start={placement.start}
                          data-length={placement.length}
                          aria-label={`${placement.clip}, track ${String(track.index + 1)} ${trackName(track)}, bar ${String(barOf(placement.start))}`}
                          aria-pressed={placement.id === selectedId}
                          style={{
                            left: `${String(tickToPixels(scale, placement.start))}px`,
                            width: `${String(Math.max(6, tickToPixels(scale, placement.length)))}px`,
                            opacity:
                              placementDrag?.placement.id === placement.id &&
                              placementDrag.copy === 'move'
                                ? 0.35
                                : 1,
                          }}
                          onPointerDown={(event) => {
                            placementDown(placement, event);
                          }}
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedId(placement.id);
                          }}
                          onFocus={() => {
                            setSelectedId(placement.id);
                          }}
                          onDoubleClick={() => {
                            openPlacement(placement);
                          }}
                        >
                          <span className={styles['placementLabel']}>{placement.clip}</span>
                        </button>
                      ))}
                  </div>
                </div>
              ))}
          </div>
        </section>

        <aside className={styles['palette']} aria-label="Clips">
          <div className={styles['paletteBar']}>
            <h2 className={styles['paletteHeading']}>Clips</h2>
            <span className={styles['paletteCount']}>
              {clipFilter.trim() === ''
                ? String(project.clips.length)
                : `${String(paletteRows.length)} / ${String(project.clips.length)}`}
            </span>
            <button
              type="button"
              className={styles['paletteKey']}
              data-action="new-note-clip"
              onClick={newClip}
            >
              New note clip...
            </button>
            <button
              type="button"
              className={styles['paletteKey']}
              data-action="new-drum-clip"
              onClick={newPattern}
            >
              New drum pattern...
            </button>
            <label className={styles['paletteFilter']}>
              Filter
              <input
                type="search"
                data-field="clip-filter"
                value={clipFilter}
                placeholder="lead, drum"
                onChange={(event) => {
                  setClipFilter(event.currentTarget.value);
                }}
              />
            </label>
            {selected === undefined ? null : (
              <div className={styles['inspector']} role="group" aria-label="Block">
                <span className={styles['inspectorText']} title={selected.clip}>
                  {selected.clip} / track {String(selected.track + 1)} / bar{' '}
                  {String(barOf(selected.start))}
                </span>
                <button
                  type="button"
                  className={styles['paletteKey']}
                  data-action="edit-notes"
                  onClick={() => {
                    openPlacement(selected);
                  }}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className={styles['paletteKey']}
                  data-action="block-dialog"
                  onClick={() => {
                    setArrangeDialog({ kind: 'block', placement: selected.id });
                  }}
                >
                  Block...
                </button>
                <button
                  type="button"
                  className={styles['paletteKey']}
                  data-action="duplicate"
                  onClick={duplicateSelected}
                >
                  Duplicate
                </button>
                <button
                  type="button"
                  className={styles['paletteKey']}
                  data-action="delete"
                  onClick={deleteSelected}
                >
                  Delete
                </button>
              </div>
            )}
          </div>
          <div className={styles['clipScroll']}>
            {project.clips.length === 0 ? (
              <p className={styles['paletteEmpty']}>No clips yet.</p>
            ) : paletteRows.length === 0 ? (
              <p className={styles['paletteEmpty']}>No clips match.</p>
            ) : (
              <ul className={styles['clipList']}>
                {paletteRows.map((row) => {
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
                        className={clip.id === paletteId ? styles['clipSelected'] : styles['clip']}
                        data-clip-button={clip.id}
                        aria-pressed={clip.id === paletteId}
                        aria-label={`${facts}. Click to place it, double-click or Enter to edit it`}
                        title={facts}
                        onClick={() => {
                          setPaletteId(clip.id === paletteId ? undefined : clip.id);
                        }}
                        onDoubleClick={() => {
                          editPaletteClip(clip);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            editPaletteClip(clip);
                          }
                        }}
                      >
                        <span
                          className={styles['clipChip']}
                          data-kind={clip.kind}
                          aria-hidden="true"
                        />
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
                          label={clip.id === paletteId ? 'Stop placing' : 'Place on track'}
                          onSelect={() => {
                            setPaletteId(clip.id === paletteId ? undefined : clip.id);
                          }}
                        />
                        <MenuAction
                          label={clip.kind === 'drum' ? 'Edit pattern' : 'Edit notes'}
                          shortcut="Enter"
                          onSelect={() => {
                            editPaletteClip(clip);
                          }}
                        />
                        <MenuRule />
                        <MenuAction
                          label="Duplicate"
                          onSelect={() => {
                            duplicatePaletteClip(clip);
                          }}
                        />
                        <MenuAction
                          label="Rename..."
                          onSelect={() => {
                            setArrangeDialog({ kind: 'clip', clip: clip.id });
                          }}
                        />
                        <MenuAction
                          label="Delete clip"
                          onSelect={() => {
                            deletePaletteClip(clip);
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
      </div>
      )}


      {arrangeDialog.kind === 'section' ? (
        <SectionDialog
          key={arrangeDialog.sectionIndex}
          project={project}
          sectionIndex={arrangeDialog.sectionIndex}
          onCommand={applyOutcome}
          onClose={() => {
            setArrangeDialog({ kind: 'none' });
          }}
          onOpenSection={(sectionIndex) => {
            setArrangeDialog({ kind: 'section', sectionIndex });
          }}
          onOpenChord={(sectionIndex, barIndex) => {
            setArrangeDialog({
              kind: 'chord',
              sectionIndex,
              barIndex,
              target: { kind: 'whole-bar' },
            });
          }}
        />
      ) : arrangeDialog.kind === 'chord' ? (
        <ChordDialog
          key={`${String(arrangeDialog.sectionIndex)}-${String(arrangeDialog.barIndex)}`}
          project={project}
          sectionIndex={arrangeDialog.sectionIndex}
          barIndex={arrangeDialog.barIndex}
          initialTarget={arrangeDialog.target}
          onCommand={applyOutcome}
          onClose={() => {
            setArrangeDialog({ kind: 'none' });
          }}
          onBar={(delta) => {
            chordBarBeside(arrangeDialog.sectionIndex, arrangeDialog.barIndex, delta);
          }}
        />
      ) : arrangeDialog.kind === 'new-clip' ? (
        <NewClipDialog
          key={arrangeDialog.clipKind}
          project={project}
          kind={arrangeDialog.clipKind}
          onClose={() => {
            setArrangeDialog({ kind: 'none' });
          }}
          onCreate={createClip}
        />
      ) : null}
      {arrangeDialog.kind === 'clip'
        ? project.clips
            .filter((clip) => clip.id === arrangeDialog.clip)
            .map((clip) => (
              <ClipDialog
                key={clip.id}
                project={project}
                clip={clip}
                onCommand={applyOutcome}
                onClose={() => {
                  setArrangeDialog({ kind: 'none' });
                  setPaletteId(undefined);
                }}
                onOpenClip={(next) => {
                  setArrangeDialog({ kind: 'clip', clip: next });
                }}
                onEdit={() => {
                  setArrangeDialog({ kind: 'none' });
                  if (clip.kind === 'note') {
                    openClip(clip);
                  } else {
                    openDrumClip(clip);
                  }
                }}
                onPlace={() => {
                  setArrangeDialog({ kind: 'none' });
                  setPaletteId(clip.id);
                }}
              />
            ))
        : null}
      {arrangeDialog.kind === 'block'
        ? project.placements
            .filter((placement) => placement.id === arrangeDialog.placement)
            .map((placement) => (
              <BlockDialog
                key={placement.id}
                project={project}
                placement={placement}
                onCommand={applyOutcome}
                onClose={() => {
                  setArrangeDialog({ kind: 'none' });
                }}
                onEdit={() => {
                  setArrangeDialog({ kind: 'none' });
                  openPlacement(placement);
                }}
              />
            ))
        : null}

      <ShellDialog
        title="Credits"
        description="The code license, the sample sources, and the modifications."
        standing={dialog === 'credits' ? 'open' : 'closed'}
        onStanding={(standing) => {
          setDialog(standing === 'open' ? 'credits' : 'none');
        }}
      >
        <CreditsText />
      </ShellDialog>
      <ShellDialog
        title="Keyboard shortcuts"
        description="Every shortcut the screens answer, grouped where it answers."
        standing={dialog === 'shortcuts' ? 'open' : 'closed'}
        onStanding={(standing) => {
          setDialog(standing === 'open' ? 'shortcuts' : 'none');
        }}
      >
        <ShortcutsTable />
      </ShellDialog>
    </main>
    </ShellTooltips>
  );
};
