'use client';

import { FACTORY_PRESETS } from '@kvadrat/audio-core/factory-presets';
import type { LoopSetting } from '@kvadrat/audio-core/transport';
import type { Command } from '@kvadrat/domain/commands';
import { barTicks } from '@kvadrat/domain/music';
import type { MixerState } from '@kvadrat/domain/preset';
import type { Identifier, Tick } from '@kvadrat/domain/primitives';
import type { Clip, Placement, Project, Track } from '@kvadrat/domain/project';
import { songBars, songTicks } from '@kvadrat/domain/timeline';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import {
  FileMusic,
  FilePlus,
  FolderOpen,
  LocateFixed,
  Magnet,
  Pause,
  Play,
  Redo2,
  Repeat,
  Save,
  Settings2,
  Square,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';

import type { ArrangeZoomLevel, SnapMode } from '../arrange/geometry';
import {
  chordLaneSlots,
  chordSymbolLabel,
  DEFAULT_ARRANGE_ZOOM,
  gridLines,
  pixelsPerBar,
  pixelsPerBeat,
  pixelsToTicks,
  playheadPixels,
  scaleAtZoomLevel,
  tickOfProven,
  tickToPixels,
  timelineWidthPixels,
  zoomLevelBySteps,
  zoomLevelIn,
  zoomLevelOut,
} from '../arrange/geometry';
import type { GestureGrid, TickRange } from '../arrange/gestures';
import {
  loopEntry,
  loopRangeForBars,
  loopRangeForPixelSelection,
  seekTickAtPixels,
} from '../arrange/gestures';
import type { TemporarySound } from '../audio/clip-audition';
import {
  clipAuditionProject,
  defaultTemporarySound,
  temporarySoundStanding,
} from '../audio/clip-audition';
import type { PlayerStatus } from '../audio/player';
import { createPlayer, loadDemoSong, renderPlayerTransportError } from '../audio/player';
import { copyTextToClipboard, downloadFile, exportWavFile, pickProjectFile } from '../files/browser-files';
import {
  binaryProjectFile,
  jsonProjectFile,
  openPastedJson,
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
import { localAutosaveStorage, readSettingsText, writeSettingsText } from '../state/browser-storage';
import type { MidiStatus } from '../midi/web-midi';
import { createMidiInput } from '../midi/web-midi';
import type { AppSettings, SettingSwitch } from '../settings/app-settings';
import { DEFAULT_APP_SETTINGS, serializeAppSettings, settingsFromStored } from '../settings/app-settings';
import { AppSettingsScreen } from './app-settings';
import type { EditorState } from '../state/editor-state';
import {
  canRedo,
  canUndo,
  dispatchCommand,
  editorStateOf,
  mixerStateCommand,
  redo,
  renderDomainError,
  undo,
} from '../state/editor-state';
import { newProjectWithFactoryPresets } from '../state/new-project';
import type { AppNotice, QueuedNotice } from '../state/notices';
import { noticeSurfaceOf, queueNotice, unqueueNotice } from '../state/notices';
import { BlockingNoticeDialog, SnackbarStack } from './notices';
import type { DrumSession } from './drum-sequencer';
import { DrumSequencer } from './drum-sequencer';
import type { EditorNotice, PianoRollSession } from './piano-roll';
import { PianoRoll } from './piano-roll';
import { PresetEditor } from './preset-editor';
import {
  clipboardKeyOf,
  clipboardWords,
  copyInstance,
  pasteInstance,
  renderClipboardError,
} from '../editing/clipboard';
import type { ContextItem } from './editing-shell';
import { useEditing } from './editing-shell';
import { focusStandingOf, overlayStandingNow } from './keyboard-standing';
import {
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
  ToggleButton,
} from './shell';
import { ShortcutsTable } from './shortcuts';
import { newClipFromDialog } from '../arrange/pickers';
import type { ChordSlotTarget } from '../arrange/pickers';
import type { CommandOutcome, NewClipRequest } from './arrange-dialogs';
import { ChordDialog, ClipDialog, NewClipDialog, Stepper } from './arrange-dialogs';
import { newSectionDefinition, partAuditionProject } from '../sections/parts';
import { duplicateInstance, instanceRows, placementBadge, removeInstanceCommand } from '../sections/sequence';
import { InstanceInspector, SequenceBar } from './song-sequence';
import { CreditsText, MixerPanel, SongPanel } from './song-settings';
import { duplicateClipCommand, removeClipCommand, tempoCommand } from '../settings/settings';
import { screenShortcutsApply, spaceTogglesTransport } from '../state/keyboard-guard';
import type { AppMode, DockedSongPanel } from '../state/modes';
import {
  APP_MODES,
  breadcrumbOf,
  modeChangePlayback,
  songPanelAfterModeChange,
  songTransportStanding,
  spaceActionOf,
} from '../state/modes';
import { ClipEditorFrame, ClipLibrary } from './clips-mode';
import { PatternLibraryDialog } from './pattern-library-dialog';
import type { PasteJsonOutcome } from './paste-json-dialog';
import { PasteJsonDialog } from './paste-json-dialog';
import { SectionsMode } from './sections-mode';
import { TrackSoundDialog } from './track-sound-dialog';
import { usePlayheadFollow } from './use-playhead-follow';
import {
  scrollAfterZoom,
  useCoarsePointer,
  useLargeWindow,
  useSmallWindow,
  useTapGate,
  useZoomGestures,
} from './use-window-axes';
import { tempoControl, zoomControl } from '../state/compact-controls';
import { TempoButton, ToolbarSelection } from './compact-controls';
import { headerPixelsFor, trackChipLabel, trackHeaderPresentation } from '../state/track-strip';
import { APP_BUILD_STAMP } from '../state/version';
import { TrackGutter, TrackSheet, TrackStrip } from './track-strip';
import styles from './studio.module.css';

/**
 * The studio shell around the four modes: one immutable project,
 * gestures turned into the one domain command each means - a part's
 * blocks in Sections, an instance's exceptions in Song, whose
 * expanded timeline is display only (ADR 0028) -
 * refusals shown in the domain's words, playback outside React, and
 * autosave on every accepted change. What is musically legal is
 * never decided here; the pure geometry and gesture modules read a
 * pointer, and the domain judges the command. The playhead and the
 * counter are written straight to the DOM per frame, never held in
 * React state. A chip clip opens in the piano roll beside this
 * screen, over the same project and player, a drum pattern in the
 * step sequencer beside it, and the 256 preset slots in their
 * browser and editor. The mode selection stands at the far left of
 * its row, before anything it governs; the song transport stands in
 * Song alone, and leaving Song stops the song rather than sounding
 * a timeline nobody can see. The loop machine is not a v1 mode: its
 * engine and scenes stand reserved in the code and the formats,
 * unreached from here; its screen code is removed (ADR 0030). Song settings and Mixer are docked
 * panels in Song alone, like the transport: they describe and
 * balance the song whole, so no other level carries them. Their
 * one entry is the Settings toggle on the song bar's own title
 * row, its icon alone (ADR 0045), opening Song settings and Mixer
 * as a selection under it - not the global menu, not the control
 * row - and leaving Song closes whichever stood open. A track's sound is
 * chosen on its header here, in Song (ADR 0031): SONG over TRACK
 * over SOUND, beside SONG over SECTION over CLIP, and Sounds makes
 * sounds alone. Enabling a loop range brings a playhead outside it
 * to its start, so the toggle never lights over bars playback will
 * not reach. While the song sounds, the arrangement turns a page
 * at a time to keep the playhead in sight, by the hand's one follow
 * switch beside the loop; a hand scrolling sideways takes the view
 * for that run, and the next run follows again.
 */

/** The sticky track-header column of a wide window, in pixels. */
const HEADER_PIXELS = 220;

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

/**
 * What a notice is and where it stands - its kind states its
 * weight, the pure routing in `state/notices` states its surface -
 * is ADR 0045's: information and refusals are snackbars at the foot
 * of the window, an error the person must act on is a dialog.
 */

/**
 * The arrange dialog standing, or none: one short question at a
 * time, naming the part, bar, or clip it is about by identifier, so
 * it is restated from the project after
 * every command rather than holding a copy of it (ADR 0027,
 * addendum).
 */
type ArrangeDialog =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'chord';
      readonly sectionId: Identifier;
      readonly barIndex: number;
      readonly target: ChordSlotTarget;
    }
  | { readonly kind: 'clip'; readonly clip: string }
  | { readonly kind: 'new-clip'; readonly clipKind: 'note' | 'drum' };

/**
 * A gesture in flight, or none: only the ruler drags in Song mode,
 * because the expanded timeline is a display reading (ADR 0028) and
 * blocks are edited in the part they belong to. Escape simply drops
 * it, and a cancelled gesture is a command never applied.
 */
type Drag =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'ruler';
      readonly anchorPixels: number;
      readonly originX: number;
      readonly currentPixels: number;
    }
  | { readonly kind: 'scrub'; readonly originX: number };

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
 * The studio: header, transport, arrange timeline, and clip palette
 * over one project.
 *
 * @returns The arrange screen.
 */
export const Studio = () => {
  const editing = useEditing();
  const windowWidth = useSmallWindow();
  const largeWindow = useLargeWindow();
  const hand = useCoarsePointer();
  const [status, setStatus] = useState<PlayerStatus>({ kind: 'loading' });
  const [player] = useState(() => createPlayer(setStatus));
  const [editor, setEditor] = useState<EditorState | undefined>(undefined);
  const [snackbars, setSnackbars] = useState<readonly QueuedNotice[]>([]);
  const [blockingNotice, setBlockingNotice] = useState<AppNotice | undefined>(undefined);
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
  const [mode, setMode] = useState<AppMode>('song');
  const [sound, setSound] = useState<TemporarySound | undefined>(undefined);
  const [audition, setAudition] = useState<'playing' | 'stopped'>('stopped');
  /**
   * One clip in the Song exception dialog, heard on its grid
   * track: the clip and the track, or nothing. The hearing is
   * view state like every audition - no command states it, and
   * picking, closing the dialog, changing the instance in hand,
   * or pressing the song transport puts it down.
   */
  const [pickerAudition, setPickerAudition] = useState<
    { readonly clip: Identifier; readonly track: TrackIndex } | undefined
  >(undefined);
  const [returnMode, setReturnMode] = useState<AppMode>('clips');
  const [libraryId, setLibraryId] = useState<string | undefined>(undefined);
  const [openSectionId, setOpenSectionId] = useState<string | undefined>(undefined);
  const [partLoop, setPartLoop] = useState<string | undefined>(undefined);
  const [partCue, setPartCue] = useState<Tick>(tickOfProven(0));
  const [standing, setStanding] = useState<ProjectStanding>({ kind: 'guarded' });
  const [panel, setPanel] = useState<DockedSongPanel>('none');
  const [dialog, setDialog] = useState<'none' | 'credits' | 'shortcuts'>('none');
  const [arrangeDialog, setArrangeDialog] = useState<ArrangeDialog>({ kind: 'none' });
  const [patternDialog, setPatternDialog] = useState<'open' | 'closed'>('closed');
  const [pasteDialog, setPasteDialog] = useState<'open' | 'closed'>('closed');
  const [soundTrack, setSoundTrack] = useState<TrackIndex | undefined>(undefined);
  const [trackSheet, setTrackSheet] = useState<TrackIndex | undefined>(undefined);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState<'open' | 'closed'>('closed');
  const [midiStatus, setMidiStatus] = useState<MidiStatus>({ kind: 'not-requested' });
  const [midi] = useState(() => createMidiInput(setMidiStatus));

  useEffect(() => {
    // The hand's settings, read once the browser stands; a torn or
    // future file is the defaults, by the parser's own reading.
    const stored = settingsFromStored(readSettingsText());
    setSettings(stored);
    midi.setDevice(stored.device);
    midi.setEnabled(stored.midiInput);
    if (stored.midiInput === 'on') {
      midi.request();
    }
  }, [midi]);

  /**
   * One notice stated, routed by its weight (ADR 0045): information
   * and warnings queue as snackbars at the foot of the window, an
   * error stands as the blocking dialog - a newer failure replacing
   * the one standing, never stacking over it - and stating nothing
   * puts the snackbars down, because an accepted edit or a change
   * of mode answers the facts that stood before it. Callers state
   * the weight: an outcome is `info`, a refusal at a surface is
   * `warning`, a failure the person must act on is `error`.
   */
  const showNotice = (notice: AppNotice | undefined): void => {
    if (notice === undefined) {
      setSnackbars([]);
      return;
    }
    if (noticeSurfaceOf(notice) === 'dialog') {
      setBlockingNotice(notice);
      return;
    }
    setSnackbars((standing) => queueNotice(standing, notice));
  };

  /** The notice setter the studio's own routes state through. */
  const setNotice = showNotice;

  /**
   * A mode's notice restated at the studio's weights: what the
   * editors call an error is a refusal at their surface - the edit
   * did not happen, and the person's next press is the answer - so
   * it stands as a warning snackbar, and their information stands
   * as it was stated.
   */
  const surfaceEditorNotice = (notice: EditorNotice): void => {
    showNotice(notice.kind === 'error' ? { kind: 'warning', message: notice.message } : notice);
  };

  /** Settings restated whole: shown, kept in the browser, told to the input. */
  const restateSettings = (next: AppSettings): void => {
    setSettings(next);
    midi.setDevice(next.device);
    midi.setEnabled(next.midiInput);
    if (next.midiInput === 'on') {
      midi.request();
    }
    const written = writeSettingsText(serializeAppSettings(next));
    if (E.isLeft(written)) {
      setNotice({ kind: 'error', message: `Settings storage: ${written.left}` });
    }
  };

  /**
   * The one follow switch restated, from whichever screen states
   * it: Song, a part, and the roll turn their pages by the same
   * setting, kept in the browser like the rest.
   */
  const restatePlayheadFollow = (playheadFollow: SettingSwitch): void => {
    restateSettings({ ...settings, playheadFollow });
  };
  const counter = useRef<HTMLSpanElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const playheadHandle = useRef<HTMLButtonElement>(null);
  const arrangement = useRef<HTMLElement>(null);
  // Paused is stopped here: a playhead standing still turns no
  // page, and playing again follows again, suspension included.
  const songFollow = usePlayheadFollow(
    settings.playheadFollow,
    status.kind === 'playing' ? 'playing' : 'stopped',
  );

  const project = editor?.project;
  const scale = scaleAtZoomLevel(zoom);
  // Small, the headers stand above the timeline and this edge is a
  // slim gutter; wide, the column it always was (ADR 0041). The
  // canvas width, the loop column, the playhead, the follow, and
  // the zoom anchor are all counted from here, so they move whole.
  const headerPixels = headerPixelsFor(windowWidth, HEADER_PIXELS);
  // One sheet at the foot of a small window at a time (ADR 0041):
  // an instance in hand puts a track's sheet down, as a track chip
  // puts the instance down where it is pressed.
  useEffect(() => {
    if (selectedId !== undefined) {
      setTrackSheet(undefined);
    }
  }, [selectedId]);
  // A tap on the timeline is answered on its release, never its
  // landing (ADR 0042): a block, a row, a section, and a chord all
  // commit by click, gated so the swipe, scroll, pinch, or long
  // press a landing may become selects nothing.
  const tapGate = useTapGate();
  // Two fingers or a modified wheel step the same levels the presses
  // do, the music under the hand kept under it; a pinch beginning
  // drops the ruler gesture the first finger began (ADR 0039) and
  // refuses its tap whole, wherever either finger landed.
  useZoomGestures(arrangement, {
    onPinchStart: () => {
      setDrag({ kind: 'none' });
      tapGate.refuse(performance.now());
    },
    onZoom: (steps, anchor) => {
      const next = zoomLevelBySteps(zoom, steps);
      if (next !== zoom && arrangement.current !== null) {
        scrollAfterZoom(arrangement.current, anchor, headerPixels, next / zoom);
        setZoom(next);
      }
    },
  });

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
    // The autosave switch is the hand's (ADR 0035): off, an edit is
    // shown and played and stored nowhere, the stored song standing
    // as it was until a load or the switch says otherwise.
    if (settings.autosave === 'on') {
      const saved = saveAutosave(localAutosaveStorage(), next.project);
      if (E.isLeft(saved)) {
        setNotice({ kind: 'error', message: saved.left });
      }
    }
    tellPlayer(next.project);
  };

  /**
   * Applies one command and returns what came of it, refusal in
   * words included: a dialog shows that refusal where the hand is,
   * and a warning snackbar keeps it for the screens behind no
   * overlay (ADR 0045).
   */
  const applyOutcome = (command: Command): CommandOutcome => {
    if (editor === undefined) {
      return { kind: 'refused', message: 'No song stands yet.' };
    }
    const done = dispatchCommand(editor, command);
    if (E.isLeft(done)) {
      setNotice({ kind: 'warning', message: done.left.message });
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
   * A short stated sequence of commands - silencing a track clears
   * its overrides first - folded over the editor so each sees the
   * one before it. That many undo steps, honestly; a refusal stops
   * the sequence there, with what stood before it committed and the
   * refusal shown.
   */
  const applyCommands = (commands: readonly Command[]): CommandOutcome => {
    if (editor === undefined) {
      return { kind: 'refused', message: 'No song stands yet.' };
    }
    /** One command of the sequence, or the refusal that stopped it. */
    const step = (
      state: EditorState,
      rest: readonly Command[],
    ): { readonly state: EditorState; readonly outcome: CommandOutcome } => {
      const [first, ...later] = rest;
      if (first === undefined) {
        return { state, outcome: { kind: 'accepted' } };
      }
      const done = dispatchCommand(state, first);
      return E.isLeft(done)
        ? { state, outcome: { kind: 'refused', message: done.left.message } }
        : step(done.right, later);
    };
    const done = step(editor, commands);
    commit(done.state);
    setNotice(
      done.outcome.kind === 'refused' ? { kind: 'warning', message: done.outcome.message } : undefined,
    );
    return done.outcome;
  };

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
    setSound(undefined);
    setAudition('stopped');
    setLibraryId(undefined);
    setOpenSectionId(undefined);
    setPartLoop(undefined);
    setArrangeDialog({ kind: 'none' });
    setSoundTrack(undefined);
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
        setNotice({ kind: 'warning', message: `Demo song: ${demo.left}` });
      }
    };
    void open();
    // The player is made once; opening runs once with it.
  }, [player]);

  useEffect(() => {
    // The player stating failure is a failure the person must act
    // on - the engine cannot sound what stands - so it stands as
    // the blocking dialog, not a line under the work (ADR 0045).
    if (status.kind === 'failed') {
      showNotice({ kind: 'error', message: status.message });
    }
  }, [status]);

  useEffect(
    () => (counter.current === null ? undefined : player.bindPosition(counter.current)),
    // Rebound when the screen replaces the loading line with the
    // counter, and whenever Song stands again: the counter is the
    // song transport's, so it unmounts with the mode.
    [player, project === undefined, mode],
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
          headerPixels + playheadPixels(scale, player.currentTick(), songTicks(project));
        playhead.current.style.setProperty('transform', `translateX(${String(pixels)}px)`);
        // The same pixels, followed: a page at a time while the
        // song sounds, the sticky headers the music area's edge.
        // No page turns under a ruler gesture - a scrubbed playhead
        // and a loop being dragged are both read from where the
        // pointer pressed, and scrolling under either would move
        // the music out from under the hand. Follow reads its
        // switch, the playback, and its standing from its own cell,
        // so this loop holding it across frames still hears them as
        // they stand now; the gesture's kind is this effect's own.
        if (arrangement.current !== null && drag.kind === 'none') {
          songFollow.followElement(arrangement.current, pixels, headerPixels);
        }
      }
      if (playheadHandle.current !== null && project !== undefined) {
        const tick = player.currentTick();
        playheadHandle.current.style.setProperty(
          'transform',
          `translateX(${String(playheadPixels(scale, tick, songTicks(project)))}px)`,
        );
        playheadHandle.current.setAttribute('data-tick', String(Math.round(tick)));
      }
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
    return () => {
      stopped.abort();
    };
  }, [player, project, scale.pixelsPerQuarter, headerPixels, drag.kind]);

  /** Play, or pause where playing: the one transport toggle. */
  const togglePlay = (): void => {
    setAudition('stopped');
    setPartLoop(undefined);
    setPickerAudition(undefined);
    if (status.kind === 'playing') {
      player.pause();
    } else {
      void player.play();
    }
  };

  /**
   * Standing in another mode, however the hand got there - a tab, a
   * menu, a double-click into a part, a clip opened for editing.
   * Leaving Song stops song playback, by the pure modes rule: no
   * invisible playback, because the transport, counter, and playhead
   * leave with the mode and nothing on the next screen could pause
   * what still sounds; an open Song settings or Mixer panel closes
   * the same way, by the same pure rule's sibling.
   */
  const enterMode = (wanted: AppMode): void => {
    if (modeChangePlayback(mode, wanted) === 'stop-song') {
      player.stop();
    }
    setPanel((standing) => songPanelAfterModeChange(standing, wanted));
    setMode(wanted);
  };

  /**
   * Another mode, asked for by name. Leaving Clips closes a clip
   * editor and its preview, because the editor is that mode's
   * subject, not a panel over the others, and leaving Sections ends
   * a part loop the same way. Nothing rebuilds an audio graph: the
   * four modes share the one player.
   */
  const switchMode = (wanted: AppMode): void => {
    if (wanted === mode) {
      return;
    }
    setDrag({ kind: 'none' });
    if (wanted !== 'sections') {
      setPartLoop(undefined);
    }
    if (wanted !== 'clips') {
      setSession(undefined);
      setDrumSession(undefined);
      setSound(undefined);
      setAudition('stopped');
    }
    setPickerAudition(undefined);
    setNotice(undefined);
    enterMode(wanted);
  };
  useEffect(() => {
    // A dialog hearing belongs to the instance in hand: another
    // instance in hand puts it down, as closing the dialog does.
    setPickerAudition(undefined);
  }, [selectedId]);
  useEffect(() => {
    // The clip preview, whole: stopped unless a clip stands open
    // through a temporary sound and the preview was asked for, then
    // the throwaway project rendered and looped by the player. An
    // edit, a new clip, or a new temporary sound restates it, so what
    // sounds is the clip as it stands, never the clip as it was.
    if (partLoop !== undefined && project !== undefined) {
      const definition = project.sectionDefinitions.find((candidate) => candidate.id === partLoop);
      const made = definition === undefined ? undefined : partAuditionProject(project, definition.id);
      if (made === undefined || E.isLeft(made)) {
        setPartLoop(undefined);
        if (made !== undefined && E.isLeft(made)) {
          setNotice({ kind: 'warning', message: made.left });
        }
        player.stopClipAudition();
        return;
      }
      player.stop();
      void player.playClipAudition(made.right, partCue).then((done) => {
        if (E.isLeft(done)) {
          setPartLoop(undefined);
          setNotice({ kind: 'warning', message: done.left });
        }
      });
      return;
    }
    if (pickerAudition !== undefined && project !== undefined) {
      // One clip in the exception picker, heard on its grid track's
      // own song sound (ADR 0053 addendum): the temporary assignment
      // is that track exactly as the song states it - its own
      // preset slot, the project's one kit - never the Clips
      // audition assignment, so what sounds is the clip as the song
      // plays it on that track. The hearing states no setting: no
      // command, no undo step, no autosave.
      const clip = project.clips.find((candidate) => candidate.id === pickerAudition.clip);
      const heard =
        clip === undefined
          ? O.none
          : defaultTemporarySound(project, clip, O.some(pickerAudition.track));
      if (clip === undefined || O.isNone(heard)) {
        setPickerAudition(undefined);
        player.stopClipAudition();
        return;
      }
      if (temporarySoundStanding(project, heard.value) === 'empty-slot') {
        setPickerAudition(undefined);
        player.stopClipAudition();
        setNotice({
          kind: 'warning',
          message: 'The preset slot on that track is empty, so the clip cannot be heard.',
        });
        return;
      }
      const made = clipAuditionProject(project, clip, heard.value);
      if (E.isLeft(made)) {
        setPickerAudition(undefined);
        setNotice({
          kind: 'warning',
          message:
            made.left.kind === 'track-mismatch'
              ? `${clip.id} does not play on that track.`
              : renderDomainError(made.left.error),
        });
        return;
      }
      player.stop();
      void player.playClipAudition(made.right, tickOfProven(0)).then((done) => {
        if (E.isLeft(done)) {
          setPickerAudition(undefined);
          setNotice({ kind: 'warning', message: done.left });
        }
      });
      return;
    }
    const clipId = session?.clip ?? drumSession?.clip;
    const clip = project?.clips.find((candidate) => candidate.id === clipId);
    if (audition === 'stopped' || project === undefined || clip === undefined || sound === undefined) {
      player.stopClipAudition();
      return;
    }
    const made = clipAuditionProject(project, clip, sound);
    if (E.isLeft(made)) {
      setAudition('stopped');
      setNotice({
        kind: 'warning',
        message:
          made.left.kind === 'track-mismatch'
            ? `${clip.id} does not play on that track.`
            : renderDomainError(made.left.error),
      });
      return;
    }
    player.stop();
    void player.playClipAudition(made.right, tickOfProven(0)).then((done) => {
      if (E.isLeft(done)) {
        setAudition('stopped');
        setNotice({ kind: 'warning', message: done.left });
      }
    });
  }, [audition, editor, sound, session, drumSession, player, project, partLoop, partCue, pickerAudition]);

  /**
   * A loop setting, shown and sent; a transport refusal is stated.
   * Enabling a range - the toggle or a ruler drag, the one route
   * both take - first brings a playhead outside it to its start, by
   * the pure entry reading: the engine never loops a position at or
   * past the loop end, rightly, because an explicit seek there is a
   * hand asking for what stands there, so without this the toggle
   * lit past bar 4 and playback carried on as if nothing was asked.
   * A playhead inside sounds on from where it stands, and a seek
   * stated after the range keeps the engine's rule whole. The seek
   * goes first, so a refusal leaves the standing loop untouched
   * rather than a lit range the playhead never entered.
   */
  const applyLoop = (setting: LoopSetting): void => {
    if (setting.kind === 'range') {
      const entry = loopEntry(setting, player.currentTick());
      if (entry.kind === 'seek-to-start') {
        const sought = player.seek(entry.tick);
        if (E.isLeft(sought)) {
          setNotice({ kind: 'warning', message: renderPlayerTransportError(sought.left) });
          return;
        }
      }
    }
    const done = player.setLoop(setting);
    if (E.isLeft(done)) {
      setNotice({ kind: 'warning', message: renderPlayerTransportError(done.left) });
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
      : instanceRows(project).find((row) => row.instance.id === selectedId);
  const paletteClip =
    project === undefined || paletteId === undefined
      ? undefined
      : project.clips.find((clip) => clip.id === paletteId);

  /** The selected appearance again, right after itself, the copy in hand. */
  const duplicateSelected = (): void => {
    if (project !== undefined && selected !== undefined) {
      const made = duplicateInstance(project, selected.instance.id);
      if (E.isLeft(made)) {
        setNotice({ kind: 'warning', message: made.left });
      } else if (apply(made.right.command) === 'accepted') {
        setSelectedId(made.right.instance.id);
      }
    }
  };

  /** Removes the selected appearance, where the song keeps another. */
  const deleteSelected = (): void => {
    if (project !== undefined && selected !== undefined) {
      const command = removeInstanceCommand(project, selected.instance.id);
      if (E.isLeft(command)) {
        setNotice({ kind: 'warning', message: command.left });
      } else if (apply(command.right) === 'accepted') {
        setSelectedId(undefined);
      }
    }
  };

  /** The selected appearance copied, exceptions and all. */
  const copySelected = (): void => {
    if (selected !== undefined) {
      editing.onClipboard(copyInstance(selected.instance));
      setNotice({
        kind: 'info',
        message: `Copied ${clipboardWords(copyInstance(selected.instance))}: ${selected.label}.`,
      });
    }
  };

  /** The selected appearance cut: held only where the song kept another. */
  const cutSelected = (): void => {
    if (project === undefined || selected === undefined) {
      return;
    }
    const command = removeInstanceCommand(project, selected.instance.id);
    if (E.isLeft(command)) {
      setNotice({ kind: 'warning', message: command.left });
    } else if (apply(command.right) === 'accepted') {
      editing.onClipboard(copyInstance(selected.instance));
      setSelectedId(undefined);
    }
  };

  /** The held appearance sequenced after the one in hand, or at the end. */
  const pasteSelected = (): void => {
    if (project === undefined) {
      return;
    }
    const made = pasteInstance(
      project,
      editing.clipboard,
      selected === undefined ? O.none : O.some(selected.index + 1),
    );
    if (E.isLeft(made)) {
      setNotice({ kind: 'warning', message: renderClipboardError(made.left) });
    } else if (apply(made.right.command) === 'accepted') {
      setSelectedId(made.right.instance.id);
    }
  };

  useEffect(() => {
    /**
     * Keyboard operation: space plays or pauses (Enter still works
     * every button), undo and redo, duplicate and delete the instance
     * in hand, arrows walk the sequence, Home cues the
     * start, Escape cancels a gesture or a selection. Typing in a
     * field is never intercepted, an open menu or dialog owns the
     * keyboard whole, and Space plays only from the page itself: a
     * focused button, tab, or menu item keeps Space (ADR 0027).
     */
    const onKey = (event: KeyboardEvent): void => {
      if (session !== undefined || drumSession !== undefined || mode === 'sounds') {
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
        // Space sounds the subject standing, by the pure modes rule:
        // the transport in Song, the open part in Sections, and
        // nothing in a list. Sounds and an open clip editor hold
        // their own keyboards above, preset and clip audition.
        const action = spaceActionOf(mode, openSectionId === undefined ? 'none' : 'open');
        if (action === 'song-transport') {
          event.preventDefault();
          togglePlay();
        } else if (action === 'part-audition' && openSectionId !== undefined) {
          event.preventDefault();
          setAudition('stopped');
          setPartLoop(partLoop === openSectionId ? undefined : openSectionId);
        }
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
      } else if (mode !== 'song') {
        // Space and history above; a part's blocks answer on their
        // own buttons, and outside the song no instance stands in
        // hand.
        return;
      } else if (command && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        duplicateSelected();
      } else if (clipboardKeyOf(event.key, command ? 'command' : 'none') === 'copy') {
        event.preventDefault();
        copySelected();
      } else if (clipboardKeyOf(event.key, command ? 'command' : 'none') === 'cut') {
        event.preventDefault();
        cutSelected();
      } else if (clipboardKeyOf(event.key, command ? 'command' : 'none') === 'paste') {
        event.preventDefault();
        pasteSelected();
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        deleteSelected();
      } else if (event.key === 'Escape' && !event.defaultPrevented) {
        // A layer that dismissed on this same Escape (a dialog, a
        // menu) has already claimed the key: Radix hears it on the
        // document in the capture phase and marks the event, and by
        // the time this bubble listener runs the layer is gone, so
        // the overlay reading above cannot see it stood. Only an
        // unclaimed Escape clears the hand.
        setDrag({ kind: 'none' });
        setPaletteId(undefined);
        setSelectedId(undefined);
      } else if (event.key === 'Home') {
        player.seek(tickOfProven(0));
      } else if (
        project !== undefined &&
        selected !== undefined &&
        (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
      ) {
        // Arrows walk the sequence; moving an instance is the
        // inspector's stated press, never a nudge by accident.
        event.preventDefault();
        const rows = instanceRows(project);
        const next = rows[selected.index + (event.key === 'ArrowLeft' ? -1 : 1)];
        if (next !== undefined) {
          setSelectedId(next.instance.id);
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
     * The ruler drag followed on the window, not the element, so a
     * pointer leaving the lane still states its range. Nothing
     * commits while moving.
     */
    const move = (event: PointerEvent): void => {
      if (drag.kind === 'scrub') {
        // The playhead itself, dragged: the engine's own seek at
        // every stated tick, playing or stopped, snapped as the
        // ruler is. A loop range standing keeps the engine's rule -
        // an explicit seek past its end is a hand asking for what
        // stands there (ADR 0031) - and the ruler beside the handle
        // still drags the range, as it always did.
        player.seek(seekTickAtPixels(grid, event.clientX - drag.originX, songTicks(project)));
        return;
      }
      setDrag({ ...drag, currentPixels: event.clientX - drag.originX });
    };
    /**
     * A pointer released: a loop range where the press became a
     * drag, a seek where it did not.
     */
    const up = (event: PointerEvent): void => {
      setDrag({ kind: 'none' });
      if (drag.kind === 'scrub') {
        player.seek(seekTickAtPixels(grid, event.clientX - drag.originX, songTicks(project)));
        return;
      }
      const current = event.clientX - drag.originX;
      if (Math.abs(current - drag.anchorPixels) < DRAG_THRESHOLD_PIXELS) {
        const done = player.seek(seekTickAtPixels(grid, current, songTicks(project)));
        if (E.isLeft(done)) {
          setNotice({ kind: 'warning', message: renderPlayerTransportError(done.left) });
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
    // The window before a song stands: the wordmark centered in it,
    // four squares stepping while the opening song travels, and no
    // indicator at all over a refusal - an error is a standing to
    // read, not a wait to dress up. Reduced motion stills the
    // squares where they stand, by the shell's own rule.
    return (
      <main
        className={styles['opening']}
        data-opening={blockingNotice === undefined ? 'loading' : 'failed'}
        aria-busy={blockingNotice === undefined}
      >
        <div className={styles['openingPanel']}>
          <span className={styles['square']} aria-hidden="true" />
          <h1 className={styles['openingWordmark']}>Kvadrat</h1>
          {blockingNotice === undefined ? (
            <span className={styles['openingSquares']} aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
            </span>
          ) : null}
          <p
            className={blockingNotice === undefined ? styles['openingNotice'] : styles['noticeError']}
            role={blockingNotice === undefined ? 'status' : 'alert'}
          >
            {blockingNotice?.message ?? 'Loading.'}
          </p>
        </div>
      </main>
    );
  }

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
  /** The 1-based bar a tick stands in. */
  const barOf = (tick: number): number => Math.floor(tick / barTicks(project.timeSignature)) + 1;
  const rows = instanceRows(project);

  /** One part open in Sections; leaving Song stops the song. */
  const openSection = (id: Identifier): void => {
    setOpenSectionId(id);
    enterMode('sections');
  };

  /** The appearance a tick stands in, from the tiling. */
  const instanceAtTick = (tick: number) =>
    rows.find(
      (row) =>
        tick >= row.startTick &&
        tick < row.startTick + row.definition.bars * barTicks(project.timeSignature),
    );

  /**
   * A press on empty track selects the appearance under it, on the
   * click its release states and never on the landing (ADR 0042).
   * The expanded timeline edits nothing: a block belongs to a part,
   * an exception to an instance, and neither is the derived `x-<n>`
   * block under the pointer (ADR 0028).
   */
  const rowClick = (event: ReactMouseEvent<HTMLDivElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    const row = instanceAtTick(pixelsToTicks(scale, event.clientX - rect.left));
    setSelectedId(row?.instance.id);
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

  /** The tracks in track order, for the lanes and the strip alike. */
  const tracksInOrder = [...project.tracks].sort(
    (first, second) => first.index - second.index,
  );

  /**
   * One track's verbs, where its header stands: the column's name
   * press wide, its chip small (ADR 0041) - the same menu either
   * way, so a long press is still the quick mute, and never the
   * only route to one.
   */
  const trackItems = (track: Track): readonly ContextItem[] => [
    {
      kind: 'action',
      label: 'Choose sound...',
      onSelect: () => {
        setTrackSheet(undefined);
        setSoundTrack(track.index);
      },
    },
    { kind: 'rule' },
    {
      kind: 'toggle',
      label: 'Mute',
      checked: track.mixer.state === 'muted' ? 'checked' : 'unchecked',
      onSelect: () => { mixer(track, 'muted'); },
    },
    {
      kind: 'toggle',
      label: 'Solo',
      checked: track.mixer.state === 'solo' ? 'checked' : 'unchecked',
      onSelect: () => { mixer(track, 'solo'); },
    },
  ];

  /**
   * One appearance's verbs where the timeline shows it (ADR 0032):
   * the instance is the Song level's to copy, duplicate, and remove,
   * and its part opens in Sections - the expanded blocks under it
   * still edit nothing, because no block gesture may guess which
   * level it edits (ADR 0028).
   */
  const instanceItems = (row: (typeof rows)[number]): readonly ContextItem[] => [
    { kind: 'action', label: 'Edit section', onSelect: () => { openSection(row.definition.id); } },
    { kind: 'rule' },
    {
      kind: 'action',
      label: 'Cut instance',
      shortcut: 'Ctrl/Cmd+X',
      onSelect: () => {
        const command = removeInstanceCommand(project, row.instance.id);
        if (E.isLeft(command)) {
          setNotice({ kind: 'warning', message: command.left });
        } else if (apply(command.right) === 'accepted') {
          editing.onClipboard(copyInstance(row.instance));
          setSelectedId(undefined);
        }
      },
    },
    {
      kind: 'action',
      label: 'Copy instance',
      shortcut: 'Ctrl/Cmd+C',
      onSelect: () => {
        editing.onClipboard(copyInstance(row.instance));
        setNotice({ kind: 'info', message: `Copied an instance: ${row.label}.` });
      },
    },
    {
      kind: 'action',
      label: 'Paste instance after this',
      shortcut: 'Ctrl/Cmd+V',
      standing: editing.clipboard.kind === 'instance' ? 'enabled' : 'disabled',
      onSelect: () => {
        const made = pasteInstance(project, editing.clipboard, O.some(row.index + 1));
        if (E.isLeft(made)) {
          setNotice({ kind: 'warning', message: renderClipboardError(made.left) });
        } else if (apply(made.right.command) === 'accepted') {
          setSelectedId(made.right.instance.id);
        }
      },
    },
    {
      kind: 'action',
      label: 'Duplicate instance',
      shortcut: 'Ctrl/Cmd+D',
      onSelect: () => {
        const made = duplicateInstance(project, row.instance.id);
        if (E.isLeft(made)) {
          setNotice({ kind: 'warning', message: made.left });
        } else if (apply(made.right.command) === 'accepted') {
          setSelectedId(made.right.instance.id);
        }
      },
    },
    { kind: 'rule' },
    {
      kind: 'action',
      label: 'Remove instance',
      shortcut: 'Delete',
      onSelect: () => {
        const command = removeInstanceCommand(project, row.instance.id);
        if (E.isLeft(command)) {
          setNotice({ kind: 'warning', message: command.left });
        } else if (apply(command.right) === 'accepted') {
          setSelectedId(undefined);
        }
      },
    },
  ];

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
      setNotice({ kind: 'warning', message: `${picked.value.name}: ${opened.left.message}` });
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

  /**
   * A pasted JSON document, judged exactly as a JSON file is
   * (ADR 0047): parsed before anything is asked, a refusal standing
   * in the dialog in the author's own names, then the demo rule
   * deciding as it decides for Open - and a declined confirmation
   * leaving the project and the autosave exactly as they stood,
   * the dialog closing as a cancelled Open leaves the screen.
   */
  const openPasted = (text: string): PasteJsonOutcome => {
    const catalog = webFactoryCatalog();
    if (E.isLeft(catalog)) {
      return { kind: 'refused', message: catalog.left };
    }
    const opened = openPastedJson(catalog.right, text);
    if (E.isLeft(opened)) {
      return { kind: 'refused', message: opened.left.message };
    }
    const decision = fileLoadDecision(standing, editor, 'the pasted JSON');
    if (decision.kind === 'confirm-first' && !window.confirm(decision.message)) {
      return { kind: 'cancelled' };
    }
    openSong(opened.right.project, `Opened the pasted JSON ("${opened.right.project.title}").`, {
      kind: 'guarded',
    });
    return { kind: 'opened' };
  };

  /**
   * Copy JSON: the exact export's text on the clipboard, the agent
   * loop run the other way - a song handed over as text (ADR 0047).
   * Exact only: a refusal states what JSON cannot say, as Export
   * JSON's does, and nothing is copied; the lossy way stays a file
   * a person chose in this menu, never a quiet clipboard.
   */
  const copyJson = async (): Promise<void> => {
    const catalog = webFactoryCatalog();
    if (E.isLeft(catalog)) {
      setNotice({ kind: 'error', message: catalog.left });
      return;
    }
    const done = jsonProjectFile(catalog.right, project, 'exact');
    if (E.isLeft(done)) {
      setNotice({ kind: 'warning', message: done.left.message });
      return;
    }
    const copied = await copyTextToClipboard(new TextDecoder().decode(done.right.file.bytes));
    setNotice(
      E.isLeft(copied)
        ? { kind: 'warning', message: copied.left }
        : { kind: 'info', message: `Copied ${done.right.file.fileName} as JSON.` },
    );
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
      setNotice({ kind: 'warning', message: done.left.message });
      if (mode === 'exact') {
        // The lossy way stands in the File menu, enabled by this
        // refusal; the warning beside it states that it stands.
        setLossyOffer('offered');
        setNotice({
          kind: 'warning',
          message: 'Export lossy JSON stands in the File menu, with what it drops stated.',
        });
      } else {
        setLossyOffer('none');
      }
      return;
    }
    downloadFile(done.right.file);
    setLossyOffer('none');
    // A clean export is an outcome; a lossy one carries what was
    // dropped, which is a caveat to read, so it stands as a warning.
    setNotice(
      done.right.changes.length === 0
        ? { kind: 'info', message: `Exported ${done.right.file.fileName}.` }
        : {
            kind: 'warning',
            message: `Exported ${done.right.file.fileName} lossy: ${done.right.changes.join('; ')}`,
          },
    );
  };

  /** WAV export, stated before the synchronous render blocks the page. */
  const exportWav = async (): Promise<void> => {
    setNotice({ kind: 'info', message: 'Rendering WAV.' });
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    const done = await exportWavFile(project);
    if (E.isLeft(done)) {
      setNotice({ kind: 'warning', message: done.left });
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
      setNotice({ kind: 'warning', message: `Demo song: ${song.left}` });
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
      setNotice({ kind: 'warning', message: done.left.message });
    } else {
      downloadFile(done.right);
      setNotice({ kind: 'info', message: `Saved ${done.right.fileName}.` });
    }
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
   * A clip editor, in Clips mode wherever it was asked for: the mode
   * the hand came from remembered for the close, the temporary sound
   * stated from the track it opens through, no preview sounding yet.
   * One editor stands at a time.
   */
  const enterClipEditor = (next: TemporarySound | undefined): void => {
    if (session === undefined && drumSession === undefined) {
      setReturnMode(mode);
    }
    setDrag({ kind: 'none' });
    setAudition('stopped');
    setPartLoop(undefined);
    setSound(next);
    enterMode('clips');
  };

  /** Opens a note clip in the piano roll, heard through its track first. */
  const openEditor = (next: PianoRollSession): void => {
    // A clip just created stands in the committed project, not this
    // reading of it, so the track states the sound where the clip
    // cannot be found here yet; the reading is the same either way.
    const clip = project.clips.find((candidate) => candidate.id === next.clip);
    const track = chipTracks(project).find((candidate) => candidate.index === next.track);
    const stated =
      clip === undefined ? O.none : defaultTemporarySound(project, clip, O.some(next.track));
    enterClipEditor(
      O.isSome(stated)
        ? stated.value
        : track === undefined
          ? undefined
          : { kind: 'track', track: track.index },
    );
    setDrumSession(undefined);
    setSession(next);
  };

  /**
   * Opens a drum pattern in the step sequencer, through its drum
   * track as its temporary sound: it sounds as the song plays it
   * until a hand chooses the other kit in the frame's sound dialog,
   * which saves nothing (ADR 0031, ADR 0054).
   */
  const openDrums = (next: DrumSession): void => {
    const drums = project.tracks.find((candidate) => candidate.kind === 'drums');
    enterClipEditor(drums === undefined ? undefined : { kind: 'track', track: drums.index });
    setSession(undefined);
    setDrumSession(next);
  };

  /**
   * Another pattern, picked inside the editor: the temporary sound
   * stands at the drum track again - the project kit through it, as
   * a pattern opened anywhere does - and a preview sounding
   * restates over the new pattern rather than stopping under the
   * hand. A different song drops the temporary sound whole
   * (`openSong`); the project kit changing under an open editor -
   * an undo, say - never restates a chosen kit, because it was
   * never the project's.
   */
  const switchDrumSession = (next: DrumSession): void => {
    const drums = project.tracks.find((candidate) => candidate.kind === 'drums');
    if (drums !== undefined) {
      setSound({ kind: 'track', track: drums.index });
    }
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
   * A clip deleted from its row menu, or refused by its uses in a
   * warning snackbar, in the same words its dialog states. Nothing
   * beside the clip is deleted, and a clip being placed is put down
   * with it.
   */
  const deletePaletteClip = (clip: Clip): void => {
    const command = removeClipCommand(project, clip);
    if (E.isLeft(command)) {
      setNotice({ kind: 'warning', message: command.left });
      return;
    }
    if (apply(command.right) === 'accepted' && paletteId === clip.id) {
      setPaletteId(undefined);
    }
  };

  /**
   * The clip editor closed, back to the mode it was opened from.
   * Nothing is asked: every edit already saved as a command, and the
   * temporary sound is simply dropped, as temporary means.
   */
  const closeEditor = (): void => {
    setSession(undefined);
    setDrumSession(undefined);
    setSound(undefined);
    setAudition('stopped');
    enterMode(returnMode);
  };

  /**
   * The temporary sound restated; a track source moves a note
   * clip's editor to that track, a preset or kit source leaves the
   * editor standing where it is - the seat and the kit are the
   * sound dialog's business, not the editor's place.
   */
  const restateSound = (next: TemporarySound): void => {
    setSound(next);
    if (session !== undefined && next.kind === 'track') {
      setSession({ ...session, track: next.track });
    }
  };

  /** The clip preview, on or off; the effect above sounds it whole. */
  const toggleAudition = (): void => {
    setPartLoop(undefined);
    setAudition(audition === 'playing' ? 'stopped' : 'playing');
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
   * The clip a dialog described, made unplaced in one command: a clip
   * holds no sound and no place until a section places it (ADR 0028),
   * so no gap is searched and no track substituted. The track picked
   * states only what its editor is heard through.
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
    commit(added.right);
    setNotice({
      kind: 'info',
      message: `${clip.id} added unplaced. Place it in a section.`,
    });
    setArrangeDialog({ kind: 'none' });
    if (request.opening === 'stay') {
      setPaletteId(clip.id);
      return { kind: 'accepted' };
    }
    if (clip.kind === 'drum') {
      openDrums({ clip: clip.id, placement: O.none });
      return { kind: 'accepted' };
    }
    const track = O.isSome(request.track) ? request.track.value : chipTracks(project)[0]?.index;
    if (track !== undefined) {
      openEditor({ clip: clip.id, track, placement: O.none });
    }
    return { kind: 'accepted' };
  };

  /** A library pattern added: it stands selected in the library, unplaced. */
  const patternAdded = (clip: Identifier): void => {
    setLibraryId(clip);
    setPaletteId(clip);
    setNotice({
      kind: 'info',
      message: `${clip} added unplaced. Place it in a section.`,
    });
  };

  /**
   * The chord dialog on the bar beside the one standing, inside the
   * same part: a progression is the part's, self-contained, so the
   * run stops at its ends rather than walking into another part.
   */
  const chordBarBeside = (sectionId: Identifier, barIndex: number, delta: number): void => {
    const definition = project.sectionDefinitions.find((candidate) => candidate.id === sectionId);
    const next = barIndex + delta;
    if (definition !== undefined && next >= 0 && next < definition.bars) {
      setArrangeDialog({ kind: 'chord', sectionId, barIndex: next, target: { kind: 'whole-bar' } });
    }
  };

  /** A fresh part from the Song panel, opened in Sections at once. */
  const createSection = (): void => {
    const made = newSectionDefinition(project);
    if (apply(made.command) === 'accepted') {
      setPanel('none');
      openSection(made.definition.id);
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

  const blockStanding =
    session !== undefined || drumSession !== undefined
      ? ('disabled' as const)
      : ('enabled' as const);
  const selectedStanding =
    mode !== 'song' || blockStanding === 'disabled' || selected === undefined
      ? ('disabled' as const)
      : ('enabled' as const);
  const openClipId = editorClip?.id ?? drumClip?.id;
  const openSectionName = project.sectionDefinitions.find(
    (candidate) => candidate.id === openSectionId,
  )?.name;
  const crumbs = breadcrumbOf(
    mode,
    openClipId !== undefined
      ? O.some(openClipId)
      : mode === 'sections' && openSectionName !== undefined
        ? O.some(openSectionName)
        : O.none,
  ).join(' / ');

  /**
   * The clip library in either standing, verbs stated once: a dock
   * click picks a clip up for placing, a mode click selects it, and
   * placing walks to Sections with the clip in hand, where clips stand.
   */
  const clipLibrary = (
    standing: 'mode' | 'dock',
    children?: ReactNode,
  ) => (
    <ClipLibrary
      project={project}
      standing={standing}
      filter={clipFilter}
      selected={standing === 'dock' ? paletteId : libraryId}
      onFilter={setClipFilter}
      onPick={(clip) => {
        if (standing === 'dock') {
          setPaletteId(clip.id === paletteId ? undefined : clip.id);
        } else {
          setLibraryId(clip.id);
        }
      }}
      onEdit={editPaletteClip}
      onPlace={(clip) => {
        setPaletteId(clip.id);
        enterMode('sections');
      }}
      onDuplicate={duplicatePaletteClip}
      onRename={(clip) => {
        setArrangeDialog({ kind: 'clip', clip: clip.id });
      }}
      onDelete={deletePaletteClip}
      onNewClip={newClip}
      onNewPattern={newPattern}
      onPatternLibrary={() => {
        setPatternDialog('open');
      }}
      onCommand={apply}
      onNotice={surfaceEditorNotice}
    >
      {children}
    </ClipLibrary>
  );

  /**
   * The menubar's verbs as tool buttons, standing where the bar
   * stood below the large window (ADR 0052): a menu is a mouse's
   * shape, and the tablet's width does not make it a finger's.
   * The four file verbs a hand reaches for stand as pictogram
   * buttons; the rest of the bar - the JSON routes, the demo
   * songs, Settings, and Help's three - stands in one overflow
   * menu behind them, so nothing the bar alone carried is lost.
   * The Edit menu's instance verbs need no second home: the
   * instance inspector and the block's own menu already state
   * them at every size, and Undo and Redo stand in the bar below.
   */
  const fileTools = (
    <div className={styles['fileTools']}>
      <IconButton label="New song" action="file-new" onPress={newSong}>
        <FilePlus size={16} aria-hidden="true" />
      </IconButton>
      <IconButton
        label="Open song"
        action="file-open"
        onPress={() => {
          void openFile();
        }}
      >
        <FolderOpen size={16} aria-hidden="true" />
      </IconButton>
      <IconButton label="Save .kvadrat" action="file-save" onPress={saveSong}>
        <Save size={16} aria-hidden="true" />
      </IconButton>
      <IconButton
        label="Export WAV"
        action="file-export-wav"
        onPress={() => {
          void exportWav();
        }}
      >
        <FileMusic size={16} aria-hidden="true" />
      </IconButton>
      <OverflowMenu label="File and app tools" mark="file-tools">
        <MenuAction
          label="Paste JSON..."
          onSelect={() => {
            setPasteDialog('open');
          }}
        />
        <MenuAction
          label="Copy JSON"
          onSelect={() => {
            void copyJson();
          }}
        />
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
        <MenuRule />
        {DEMO_SONGS.map((demo) => (
          <MenuAction
            key={demo.id}
            label={`${demo.title} (${demo.detail})`}
            onSelect={() => {
              void loadDemo(demo.id);
            }}
          />
        ))}
        <MenuRule />
        <MenuAction
          label="Settings..."
          mark="app-settings"
          onSelect={() => {
            setSettingsOpen('open');
          }}
        />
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
        <MenuAction
          label="GitHub"
          onSelect={() => {
            window.open('https://github.com/konsterna/kvadrat', '_blank', 'noopener');
          }}
        />
      </OverflowMenu>
    </div>
  );

  /** A dialog clip heard, or the one sounding silenced: the dialog's toggle. */
  const togglePickerAudition = (track: TrackIndex, clip: Clip): void => {
    setPickerAudition((standing) =>
      standing?.clip === clip.id && standing.track === track
        ? undefined
        : { clip: clip.id, track },
    );
  };

  /** The sequence surfaces' standing and routes, stated once. */
  const sequenceProps = {
    project,
    selectedId,
    onSelect: setSelectedId,
    onCommand: applyOutcome,
    onCommands: applyCommands,
    onNotice: (message: string) => {
      setNotice({ kind: 'warning', message });
    },
    onOpenSection: openSection,
    onInfo: (message: string) => {
      setNotice({ kind: 'info', message });
    },
    auditioningClip: pickerAudition?.clip,
    onAuditionClip: togglePickerAudition,
    onAuditionStop: () => {
      setPickerAudition(undefined);
    },
  };

  return (
    <ShellTooltips>
    <main className={styles['shell']}>
      <header className={styles['header']}>
        <div className={styles['menuRow']}>
          <span className={styles['square']} aria-hidden="true" />
          <h1 className={styles['wordmark']}>Kvadrat</h1>
          {largeWindow === 'below-large' ? fileTools : (
          <ShellMenubar>
            <ShellMenu label="File">
              <MenuAction label="New" onSelect={newSong} />
              <MenuAction
                label="Open..."
                onSelect={() => {
                  void openFile();
                }}
              />
              <MenuAction
                label="Paste JSON..."
                onSelect={() => {
                  setPasteDialog('open');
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
                label="Copy JSON"
                onSelect={() => {
                  void copyJson();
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
                label="Edit selected section"
                standing={selectedStanding}
                onSelect={() => {
                  if (selected !== undefined) {
                    openSection(selected.definition.id);
                  }
                }}
              />
              <MenuAction
                label="Cut instance"
                shortcut="Ctrl/Cmd+X"
                standing={selectedStanding}
                onSelect={cutSelected}
              />
              <MenuAction
                label="Copy instance"
                shortcut="Ctrl/Cmd+C"
                standing={selectedStanding}
                onSelect={copySelected}
              />
              <MenuAction
                label="Paste instance"
                shortcut="Ctrl/Cmd+V"
                standing={
                  mode === 'song' && editing.clipboard.kind === 'instance'
                    ? 'enabled'
                    : 'disabled'
                }
                onSelect={pasteSelected}
              />
              <MenuAction
                label="Duplicate instance"
                shortcut="Ctrl/Cmd+D"
                standing={selectedStanding}
                onSelect={duplicateSelected}
              />
              <MenuAction
                label="Remove instance"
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
              <MenuRule />
              <MenuAction
                label="Settings..."
                mark="app-settings"
                onSelect={() => {
                  setSettingsOpen('open');
                }}
              />
            </ShellMenu>
            <ShellMenu label="Song">
              <MenuToggle
                label={`Loop range (${loopText})`}
                checked={loop.kind === 'range' ? 'checked' : 'unchecked'}
                standing={mode === 'song' ? 'enabled' : 'disabled'}
                onSelect={toggleLoop}
              />
            </ShellMenu>
            <ShellMenu label="View">
              {APP_MODES.map((entry) => (
                <MenuToggle
                  key={entry.mode}
                  label={entry.label}
                  checked={mode === entry.mode ? 'checked' : 'unchecked'}
                  onSelect={() => {
                    switchMode(entry.mode);
                  }}
                />
              ))}
              <MenuRule />
              <ShellSubmenu label="Snap">
                <MenuToggle
                  label="Bar"
                  checked={snap === 'bar' ? 'checked' : 'unchecked'}
                  standing={mode === 'song' ? 'enabled' : 'disabled'}
                  onSelect={() => {
                    setSnap('bar');
                  }}
                />
                <MenuToggle
                  label="Beat"
                  checked={snap === 'beat' ? 'checked' : 'unchecked'}
                  standing={mode === 'song' ? 'enabled' : 'disabled'}
                  onSelect={() => {
                    setSnap('beat');
                  }}
                />
                <MenuToggle
                  label="Off"
                  checked={snap === 'off' ? 'checked' : 'unchecked'}
                  standing={mode === 'song' ? 'enabled' : 'disabled'}
                  onSelect={() => {
                    setSnap('off');
                  }}
                />
              </ShellSubmenu>
              <MenuAction
                label="Zoom in"
                standing={mode === 'song' ? 'enabled' : 'disabled'}
                onSelect={() => {
                  setZoom(zoomLevelIn(zoom));
                }}
              />
              <MenuAction
                label="Zoom out"
                standing={mode === 'song' ? 'enabled' : 'disabled'}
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
          )}
          <span className={styles['buildStamp']} data-build-stamp={APP_BUILD_STAMP}>
            {APP_BUILD_STAMP}
          </span>
        </div>

        <div className={styles['bar']} role="toolbar" aria-label="Mode, transport, and editing">
          <ModeTabs mode={mode} onMode={switchMode} />
          <span className={styles['divider']} aria-hidden="true" />
          {songTransportStanding(mode) === 'hidden' ? null : (
            <div className={styles['transportGroup']}>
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
                  setAudition('stopped');
                  player.stop();
                }}
              >
                <Square size={16} aria-hidden="true" />
              </IconButton>
              <span className={styles['counter']} ref={counter} aria-label="Position">
                001.1
              </span>
              {tempoControl(windowWidth, hand) === 'dialog' ? (
                <TempoButton
                  value={project.tempo}
                  onValue={(value) => {
                    const reading = tempoCommand(String(value));
                    if (E.isLeft(reading)) {
                      setNotice({ kind: 'warning', message: reading.left });
                    } else {
                      apply(reading.right);
                    }
                  }}
                />
              ) : (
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
                    setNotice({ kind: 'warning', message: reading.left });
                  } else {
                    apply(reading.right);
                  }
                }}
              />
              )}
              <IconButton
                label={`Loop ${loopText}`}
                action="loop"
                pressed={loop.kind === 'range' ? 'pressed' : 'unpressed'}
                onPress={toggleLoop}
              >
                <Repeat size={16} aria-hidden="true" />
                <span className={styles['loopText']}>{loopText}</span>
              </IconButton>
              <IconButton
                label="Follow playhead"
                action="follow-playhead"
                pressed={settings.playheadFollow === 'on' ? 'pressed' : 'unpressed'}
                onPress={() => {
                  restatePlayheadFollow(settings.playheadFollow === 'on' ? 'off' : 'on');
                }}
              >
                <LocateFixed size={16} aria-hidden="true" />
              </IconButton>
              <span className={styles['divider']} aria-hidden="true" />
            </div>
          )}
          <div className={styles['historyGroup']}>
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
          </div>
          {songTransportStanding(mode) === 'hidden' ? null : (
            <div className={styles['viewGroup']}>
              <span className={styles['field']}>Snap</span>
              <ToolbarSelection
                label="Snap"
                field="snap"
                value={snap}
                icon={<Magnet size={15} aria-hidden="true" />}
                options={[
                  { value: 'bar', label: 'Bar' },
                  { value: 'beat', label: 'Beat', compact: 'Beat' },
                  { value: 'off', label: 'Off' },
                ]}
                onValue={setSnap}
              />
              {zoomControl(hand) === 'pinch' ? null : (
                <>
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
            </div>
          )}
        </div>
      </header>

      <div className={styles['statusBar']}>
      <p className={styles['notice']} role="status" data-notice="true">
        {paletteClip === undefined || mode !== 'sections'
          ? crumbs
          : `Placing ${paletteClip.id} in a section: click a track.`}
      </p>
      </div>

      {settingsOpen === 'open' ? (
        <AppSettingsScreen
          settings={settings}
          midi={midiStatus}
          onSettings={restateSettings}
          onRequestMidi={() => {
            midi.request();
          }}
          onClose={() => {
            setSettingsOpen('closed');
          }}
        />
      ) : mode === 'sounds' ? (
        <PresetEditor
          project={project}
          player={player}
          settings={settings}
          midi={midi}
          onCommand={apply}
          onNotice={surfaceEditorNotice}
          onUndo={() => {
            commit(undo(editor));
          }}
          onRedo={() => {
            commit(redo(editor));
          }}
        />
      ) : mode === 'sections' ? (
        <SectionsMode
          project={project}
          openId={openSectionId}
          paletteId={paletteId}
          audition={partLoop === undefined ? 'stopped' : 'playing'}
          playheadFollow={settings.playheadFollow}
          onPlayheadFollow={restatePlayheadFollow}
          onOpen={(id) => {
            setPartLoop(undefined);
            setOpenSectionId(id);
          }}
          onPalette={setPaletteId}
          onCommand={applyOutcome}
          onNotice={(message) => {
            setNotice({ kind: 'warning', message });
          }}
          onEditPlacement={openPlacement}
          onChord={(sectionId, barIndex, target) => {
            setArrangeDialog({ kind: 'chord', sectionId, barIndex, target });
          }}
          onToggleAudition={(id, cue) => {
            setAudition('stopped');
            setPartCue(cue);
            setPartLoop(partLoop === id ? undefined : id);
          }}
          onInfo={(message) => {
            setNotice({ kind: 'info', message });
          }}
          player={player}
          onCue={(cue) => {
            // Kept for the next play, Space included; while the part
            // sounds the player is seeked directly, and restating the
            // cue here would render the audition again per pixel.
            if (partLoop === undefined) {
              setPartCue(cue);
            }
          }}
        />
      ) : mode === 'clips' && drumSession !== undefined && drumClip !== undefined && sound !== undefined ? (
        <ClipEditorFrame
          project={project}
          clip={drumClip}
          sound={sound}
          audition={audition}
          onSound={restateSound}
          onToggleAudition={toggleAudition}
          onClose={closeEditor}
        >
          <DrumSequencer
            key={drumClip.id}
            project={project}
            clip={drumClip}
            session={drumSession}
            player={player}
            temporaryKit={sound.kind === 'kit' ? sound.kit : project.drumKit}
            onCommand={apply}
            onNotice={surfaceEditorNotice}
            onSession={switchDrumSession}
            onClose={closeEditor}
            onNewClip={newPattern}
            onTogglePlay={toggleAudition}
            onUndo={() => {
              commit(undo(editor));
            }}
            onRedo={() => {
              commit(redo(editor));
            }}
          />
        </ClipEditorFrame>
      ) : mode === 'clips' &&
        session !== undefined &&
        editorClip !== undefined &&
        editorTrack !== undefined &&
        sound !== undefined ? (
        <ClipEditorFrame
          project={project}
          clip={editorClip}
          sound={sound}
          audition={audition}
          onSound={restateSound}
          onToggleAudition={toggleAudition}
          onClose={closeEditor}
        >
          <PianoRoll
            key={editorClip.id}
            project={project}
            clip={editorClip}
            track={editorTrack}
            session={session}
            player={player}
            settings={settings}
            onPlayheadFollow={restatePlayheadFollow}
            midi={midi}
            auditionPreset={sound.kind === 'preset' ? sound.preset : editorTrack.preset}
            onCommand={apply}
            onNotice={surfaceEditorNotice}
            onSession={setSession}
            onClose={closeEditor}
            onNewClip={newClip}
            onTogglePlay={toggleAudition}
            onUndo={() => {
              commit(undo(editor));
            }}
            onRedo={() => {
              commit(redo(editor));
            }}
          />
        </ClipEditorFrame>
      ) : mode === 'clips' ? (
        clipLibrary('mode')
      ) : (
      <div className={styles['work']}>
        <SequenceBar
          {...sequenceProps}
          settingsPressed={panel === 'none' ? 'unpressed' : 'pressed'}
          onToggleSettings={() => {
            setPanel(panel === 'none' ? 'song' : 'none');
          }}
        />
        {panel === 'none' ? null : (
          <div className={styles['songSettings']} data-song-settings="true">
            <div className={styles['songSettingsBar']}>
              <ToolbarSelection
                label="Song settings"
                icon={<Settings2 size={15} aria-hidden="true" />}
                field="song-panel"
                value={panel}
                options={[
                  { value: 'song', label: 'Song settings', compact: 'Song', action: 'song-panel' },
                  { value: 'mixer', label: 'Mixer', action: 'mixer-panel' },
                ]}
                onValue={setPanel}
              />
            </div>
            {panel === 'song' ? (
        <SongPanel
          project={project}
          onCommand={apply}
          onNotice={surfaceEditorNotice}
          onSection={(sectionId) => {
            setPanel('none');
            openSection(sectionId);
          }}
          onChord={(sectionId, barIndex) => {
            setArrangeDialog({
              kind: 'chord',
              sectionId,
              barIndex,
              target: { kind: 'whole-bar' },
            });
          }}
          onNewSection={createSection}
        />
      ) : (
        <MixerPanel project={project} onCommand={apply} onNotice={surfaceEditorNotice} />
      )}
          </div>
        )}
        <InstanceInspector {...sequenceProps} />
        {trackHeaderPresentation(windowWidth) === 'column' ? null : (
          <TrackStrip
            chips={tracksInOrder.map((track) => ({
              index: track.index,
              name: trackName(track),
              state: track.mixer.state,
              label: trackChipLabel({
                number: track.index + 1,
                name: trackName(track),
                detail: trackDetail(project, track),
                state: track.mixer.state,
                press: 'Open its track controls',
              }),
              popup: 'dialog' as const,
              onPress: () => {
                setSelectedId(undefined);
                setTrackSheet(track.index);
              },
              onMenu: (event) => {
                editing.openMenu(event, `Track ${trackName(track)}`, trackItems(track));
              },
            }))}
          />
        )}
        <div className={styles['timelineHead']} data-song-timeline-label="true">
          <span className={styles['timelineLabel']}>Timeline</span>
          <span className={styles['meta']}>
            {String(project.timeSignature.numerator)}/
            {String(project.timeSignature.denominator)} / {keyLabel(project)} /{' '}
            {project.drumKit} / {String(bars)} bars
          </span>
        </div>
        <section
          className={styles['scroller']}
          data-track-layout={trackHeaderPresentation(windowWidth)}
          aria-label="Song timeline"
          ref={arrangement}
          onScroll={(event) => {
            songFollow.noteElementScroll(event.currentTarget);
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
          <div
            className={styles['canvas']}
            style={{ width: `${String(headerPixels + width)}px` }}
          >
            {shownLoop === undefined ? null : (
              <div
                className={styles['loopColumn']}
                aria-hidden="true"
                data-loop-range={`${String(shownLoop.start)}-${String(shownLoop.end)}`}
                style={{
                  left: `${String(headerPixels + tickToPixels(scale, shownLoop.start))}px`,
                  width: `${String(tickToPixels(scale, shownLoop.end - shownLoop.start))}px`,
                }}
              />
            )}
            <div className={styles['playhead']} ref={playhead} aria-hidden="true" />

            <div className={styles['laneSections']}>
              <div className={styles['laneLabel']}><span className={styles['laneWord']}>Sections</span></div>
              <div className={styles['laneArea']} style={{ width: `${String(width)}px` }}>
                {rows.map((row) => (
                  <button
                    key={row.instance.id}
                    type="button"
                    className={row.instance.id === selectedId ? styles['sectionSelected'] : styles['section']}
                    data-section-lane={row.index}
                    data-instance-lane={row.instance.id}
                    aria-pressed={row.instance.id === selectedId}
                    aria-label={`Instance ${String(row.index + 1)}, ${row.label}, bars ${String(row.startBar)} to ${String(row.startBar + row.definition.bars - 1)}${row.badges.length === 0 ? '' : `, ${row.badges.join(', ')}`}. Click for its exceptions, double-click to edit the part`}
                    style={{
                      left: `${String(tickToPixels(scale, row.startTick))}px`,
                      width: `${String(tickToPixels(scale, row.definition.bars * barTicks(project.timeSignature)))}px`,
                    }}
                    data-long-press-menu="true"
                    onContextMenu={(event) => {
                      setSelectedId(row.instance.id);
                      editing.openMenu(event, `Instance ${row.label}`, instanceItems(row));
                    }}
                    onPointerDown={(event) => {
                      tapGate.down(`instance-lane:${row.instance.id}`, event);
                    }}
                    onClick={(event) => {
                      if (tapGate.click(`instance-lane:${row.instance.id}`, event) === 'act') {
                        setSelectedId(row.instance.id);
                      }
                    }}
                    onDoubleClick={() => {
                      openSection(row.definition.id);
                    }}
                  >
                    {row.label}
                    {row.badges.map((badge) => (
                      <span key={badge} className={styles['laneBadge']}>{badge}</span>
                    ))}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles['laneChords']}>
              <div className={styles['laneLabel']}><span className={styles['laneWord']}>Chords</span></div>
              <div className={styles['laneArea']} style={{ width: `${String(width)}px` }}>
                {chordLaneSlots(project, scale).map((slot) => {
                  const row = rows.find((candidate) => slot.bar >= candidate.startBar && slot.bar < candidate.startBar + candidate.definition.bars);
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
                      aria-label={`Chord bar ${String(slot.bar)} beat ${String(slot.beat)}: ${state}. Chords edit in the section`}
                      style={{
                        left: `${String(slot.leftPixels)}px`,
                        width: `${String(slot.widthPixels)}px`,
                      }}
                      onPointerDown={(event) => {
                        tapGate.down(`chord:${String(slot.startTick)}`, event);
                      }}
                      onClick={(event) => {
                        if (tapGate.click(`chord:${String(slot.startTick)}`, event) === 'act') {
                          setSelectedId(row?.instance.id);
                        }
                      }}
                      onDoubleClick={() => {
                        if (row !== undefined) {
                          openSection(row.definition.id);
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
              <div className={styles['laneLabel']}><span className={styles['laneWord']}>Bars</span></div>
              <div
                className={styles['ruler']}
                data-ruler="true"
                aria-label="Ruler: click to seek, drag to loop bars, drag the playhead to scrub"
                style={{ width: `${String(width)}px`, backgroundImage: gridBackground }}
                data-long-press-menu="true"
                onContextMenu={(event) => {
                  editing.openMenu(event, 'Ruler', [
                    { kind: 'action', label: 'Cue the start', shortcut: 'Home', onSelect: () => { player.seek(tickOfProven(0)); } },
                    {
                      kind: 'toggle',
                      label: 'Loop range',
                      checked: loop.kind === 'range' ? 'checked' : 'unchecked',
                      onSelect: toggleLoop,
                    },
                  ]);
                }}
                onPointerDown={(event) => {
                  if (event.button !== 0 || !event.isPrimary) {
                    // A later finger is the pinch that already
                    // dropped this drag, never a drag of its own.
                    return;
                  }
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
                <button
                  type="button"
                  className={styles['playheadHandle']}
                  ref={playheadHandle}
                  data-playhead-handle="true"
                  aria-label="Playhead: drag to scrub, arrows move a bar"
                  title="Drag to scrub"
                  onPointerDown={(event) => {
                    if (event.button !== 0 || !event.isPrimary) {
                      return;
                    }
                    event.stopPropagation();
                    const ruler = event.currentTarget.parentElement;
                    setDrag({ kind: 'scrub', originX: ruler?.getBoundingClientRect().left ?? 0 });
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                      event.preventDefault();
                      event.stopPropagation();
                      const bar = barTicks(project.timeSignature);
                      const at = Math.round(player.currentTick() / bar) * bar;
                      player.seek(
                        tickOfProven(
                          Math.min(
                            Math.max(0, at + (event.key === 'ArrowLeft' ? 0 - bar : bar)),
                            songTicks(project),
                          ),
                        ),
                      );
                    }
                  }}
                />
              </div>
            </div>

            {tracksInOrder.map((track) => (
                <div key={track.id} className={styles['trackRow']} data-track={track.index}>
                  {trackHeaderPresentation(windowWidth) === 'strip' ? (
                    <TrackGutter number={track.index + 1} />
                  ) : (
                  <div className={styles['trackHeader']}>
                    <span className={styles['trackSquare']} aria-hidden="true" />
                    <button
                      type="button"
                      className={styles['trackNames']}
                      data-track-sound={track.index}
                      aria-haspopup="dialog"
                      aria-label={`Track ${String(track.index + 1)} ${trackName(track)}, ${trackDetail(project, track)}. Choose its sound`}
                      title="Choose this track's sound"
                      data-long-press-menu="true"
                      onContextMenu={(event) => {
                        editing.openMenu(event, `Track ${trackName(track)}`, trackItems(track));
                      }}
                      onPointerDown={(event) => {
                        tapGate.down(`track-sound:${String(track.index)}`, event);
                      }}
                      onClick={(event) => {
                        if (tapGate.click(`track-sound:${String(track.index)}`, event) === 'act') {
                          setSoundTrack(track.index);
                        }
                      }}
                    >
                      <span className={styles['trackName']}>
                        {String(track.index + 1)} {trackName(track)}
                      </span>
                      <span className={styles['trackDetail']}>{trackDetail(project, track)}</span>
                    </button>
                    <span className={styles['mixerKeys']}>
                      <ToggleButton
                        label={`Mute ${trackName(track)}`}
                        pressed={track.mixer.state === 'muted' ? 'pressed' : 'unpressed'}
                        onPress={() => {
                          mixer(track, 'muted');
                        }}
                      >
                        M
                      </ToggleButton>
                      <ToggleButton
                        label={`Solo ${trackName(track)}`}
                        pressed={track.mixer.state === 'solo' ? 'pressed' : 'unpressed'}
                        onPress={() => {
                          mixer(track, 'solo');
                        }}
                      >
                        S
                      </ToggleButton>
                    </span>
                  </div>
                  )}
                  <div
                    className={styles['rowArea']}
                    data-row={track.index}
                    style={{ width: `${String(width)}px`, backgroundImage: gridBackground }}
                    onPointerDown={(event) => {
                      if (event.button === 0) {
                        tapGate.down(`row:${String(track.index)}`, event);
                      }
                    }}
                    onClick={(event) => {
                      if (tapGate.click(`row:${String(track.index)}`, event) === 'act') {
                        rowClick(event);
                      }
                    }}
                    data-long-press-menu="true"
                    onContextMenu={(event) => {
                      const rect = event.currentTarget.getBoundingClientRect();
                      const row = instanceAtTick(pixelsToTicks(scale, event.clientX - rect.left));
                      if (row !== undefined) {
                        setSelectedId(row.instance.id);
                        editing.openMenu(event, `Instance ${row.label}`, instanceItems(row));
                      }
                    }}
                  >
                    {project.placements
                      .filter((placement) => placement.track === track.index)
                      .map((placement) => {
                        const badge = placementBadge(placement);
                        const row = rows.find((candidate) => candidate.instance.id === placement.instance);
                        return (
                        <button
                          key={placement.id}
                          type="button"
                          className={
                            placement.instance === selectedId
                              ? styles['placementSelected']
                              : styles['placement']
                          }
                          data-placement={placement.id}
                          data-clip={placement.clip}
                          data-track-index={placement.track}
                          data-start={placement.start}
                          data-length={placement.length}
                          data-instance={placement.instance}
                          data-origin={placement.origin}
                          data-source={O.isSome(placement.source) ? placement.source.value : undefined}
                          aria-label={`${placement.clip}, track ${String(track.index + 1)} ${trackName(track)}, bar ${String(barOf(placement.start))}${badge === undefined ? '' : `, ${badge}`}${row === undefined ? '' : `, in ${row.label}`}. Double-click to edit the part`}
                          aria-pressed={placement.instance === selectedId}
                          style={{
                            left: `${String(tickToPixels(scale, placement.start))}px`,
                            width: `${String(Math.max(6, tickToPixels(scale, placement.length)))}px`,
                          }}
                          data-long-press-menu="true"
                          onContextMenu={(event) => {
                            if (row !== undefined) {
                              setSelectedId(row.instance.id);
                              editing.openMenu(event, `Instance ${row.label}`, instanceItems(row));
                            }
                          }}
                          onPointerDown={(event) => {
                            // The landing selects nothing (ADR 0042):
                            // it may be a swipe, a scroll, or half of
                            // a pinch, and only the release knows.
                            event.stopPropagation();
                            tapGate.down(`block:${placement.id}`, event);
                          }}
                          onClick={(event) => {
                            event.stopPropagation();
                            if (tapGate.click(`block:${placement.id}`, event) === 'act') {
                              setSelectedId(placement.instance);
                            }
                          }}
                          onDoubleClick={() => {
                            if (row !== undefined) {
                              openSection(row.definition.id);
                            }
                          }}
                        >
                          <span className={styles['placementLabel']}>{placement.clip}</span>
                          {badge === undefined ? null : (
                            <span className={styles['blockBadge']} data-placement-badge={badge}>{badge}</span>
                          )}
                        </button>
                        );
                      })}
                  </div>
                </div>
              ))}
          </div>
        </section>
      </div>
      )}


      {arrangeDialog.kind === 'chord' ? (
        <ChordDialog
          key={`${arrangeDialog.sectionId}-${String(arrangeDialog.barIndex)}`}
          project={project}
          sectionId={arrangeDialog.sectionId}
          barIndex={arrangeDialog.barIndex}
          initialTarget={arrangeDialog.target}
          onCommand={applyOutcome}
          onClose={() => {
            setArrangeDialog({ kind: 'none' });
          }}
          onBar={(delta) => {
            chordBarBeside(arrangeDialog.sectionId, arrangeDialog.barIndex, delta);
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
      <PatternLibraryDialog
        project={project}
        standing={patternDialog}
        onStanding={setPatternDialog}
        onCommand={applyOutcome}
        onAdded={patternAdded}
      />
      <PasteJsonDialog standing={pasteDialog} onStanding={setPasteDialog} onOpen={openPasted} />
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
                  enterMode('sections');
                }}
              />
            ))
        : null}
      {trackSheet === undefined || trackHeaderPresentation(windowWidth) === 'column' || mode !== 'song'
        ? null
        : project.tracks
            .filter((track) => track.index === trackSheet)
            .map((track) => (
              <TrackSheet
                key={track.index}
                number={track.index + 1}
                name={trackName(track)}
                detail={trackDetail(project, track)}
                state={track.mixer.state}
                onMute={() => {
                  mixer(track, 'muted');
                }}
                onSolo={() => {
                  mixer(track, 'solo');
                }}
                onSound={() => {
                  setTrackSheet(undefined);
                  setSoundTrack(track.index);
                }}
                onClose={() => {
                  setTrackSheet(undefined);
                }}
              />
            ))}
      {soundTrack === undefined
        ? null
        : project.tracks
            .filter((track) => track.index === soundTrack)
            .map((track) => (
              <TrackSoundDialog
                key={track.index}
                project={project}
                track={track}
                label={trackName(track)}
                player={player}
                onCommand={applyOutcome}
                onClose={() => {
                  setSoundTrack(undefined);
                }}
              />
            ))}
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
      <SnackbarStack
        notices={snackbars}
        onDismiss={(id) => {
          setSnackbars((standing) => unqueueNotice(standing, id));
        }}
      />
      <BlockingNoticeDialog
        notice={blockingNotice}
        onDismiss={() => {
          setBlockingNotice(undefined);
        }}
      />
    </main>
    </ShellTooltips>
  );
};
