'use client';

import type { Command } from '@kvadrat/domain/commands';
import { barTicks } from '@kvadrat/domain/music';
import type { Identifier, Pitch, PresetSlot, Tick, Velocity } from '@kvadrat/domain/primitives';
import { isPitch, isVelocity, parseBarCount } from '@kvadrat/domain/primitives';
import type { Project } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useEffect, useRef, useState } from 'react';

import { tickOfProven } from '../arrange/geometry';
import type { Player } from '../audio/player';
import type { ChipTrack } from '../piano-roll/clips';
import {
  clipLoopPlan,
  clipTickAtSongTick,
  noteClips,
  songTickAtClipTick,
} from '../piano-roll/clips';
import type { NoteEdit } from '../piano-roll/editing';
import {
  addNote,
  deleteSelectedNotes,
  duplicateSelectedNotes,
  moveSelectedNotes,
  quantizeSelectedStarts,
  renderNoteEditError,
  resizeNoteClipBars,
  resizeSelectedNotes,
  selectedNotesBounds,
  setSelectedVelocity,
} from '../piano-roll/editing';
import type {
  NoteClip,
  NoteSelection,
  NoteSnap,
  PianoRollZoomLevel,
  PixelPoint,
} from '../piano-roll/geometry';
import {
  allNotesSelection,
  cellTickAtPixels,
  clipTickToPixels,
  clipWidthPixels,
  DEFAULT_NOTE_SNAP,
  DEFAULT_PIANO_ROLL_ZOOM,
  DEFAULT_ROW_HEIGHT_PIXELS,
  emptySelection,
  noteAtPixels,
  noteDurationForDrag,
  NOTE_SNAPS,
  noteSnapStepTicks,
  notesInMarquee,
  pianoRollHeightPixels,
  pianoRollLayoutAtZoom,
  pianoRollZoomBySteps,
  pianoRollZoomIn,
  pianoRollZoomOut,
  pitchAtPixels,
  pitchDeltaForDrag,
  pitchLabel,
  pitchScrollTopPixels,
  selectionInClip,
  selectionIncludes,
  singleNoteSelection,
  snappedDragDeltaTicks,
  toggleNoteSelection,
  unionSelections,
  velocityAtPixels,
  velocityStemAtPixels,
} from '../piano-roll/geometry';
import type { StepInputState } from '../piano-roll/keyboard';
import {
  initialStepInput,
  pitchForKeyCode,
  shiftKeyboardOctave,
  stepInputBack,
  stepInputCursorAt,
  stepInputDeleteBefore,
  stepInputNote,
  stepInputRest,
} from '../piano-roll/keyboard';
import { chordMarksFor } from '../piano-roll/chord-tones';
import { centerPitchOf, clampedScrollPixels } from '../piano-roll/view';
import {
  clipViewportPixels,
  drawPianoRoll,
  GUTTER_PIXELS,
  rollViewportPixels,
  RULER_PIXELS,
  sizeCanvas,
  TRACK_COLORS,
  VELOCITY_PIXELS,
} from './piano-roll-drawing';
import {
  clipboardKeyOf,
  clipboardWords,
  copyNotes,
  pasteNotes,
  renderClipboardError,
} from '../editing/clipboard';
import type { MidiStepEffect, MidiStepState } from '../midi/split-step';
import {
  advancedCursor,
  applyMidiStepNoteOff,
  applyMidiStepNoteOn,
  commitStepChord,
  durationTicksOf,
  initialMidiStep,
  keyMapOf,
  labelOfNoteValue,
  NOTE_VALUES,
  tieStepNotes,
} from '../midi/split-step';
import type { MidiInput } from '../midi/web-midi';
import { midiCell } from '../midi/web-midi';
import { pitchLabel as keyPitchLabel } from '../presets/panel';
import type { AppSettings, SettingSwitch } from '../settings/app-settings';
import { splitsOf } from '../settings/app-settings';
import { screenShortcutsApply, spaceTogglesTransport } from '../state/keyboard-guard';
import { pressHeld, releaseHeld, useHeldNoteGuard } from './held-notes';
import type { ContextItem } from './editing-shell';
import { useEditing } from './editing-shell';
import { focusStandingOf, overlayStandingNow } from './keyboard-standing';
import styles from './piano-roll.module.css';
import { ToggleButton } from './shell';
import { ToolbarSelection, useZoomControl } from './compact-controls';
import { ChevronDown, ChevronUp, Copy, Delete, Footprints, LocateFixed, Magnet, MousePointer2, Pencil, Plus, Ruler, Timer, Trash2, WandSparkles } from 'lucide-react';
import { anchoredScrollPixels } from '../state/touch-gestures';
import { usePlayheadFollow } from './use-playhead-follow';
import { useCoarsePointer, useZoomGestures } from './use-window-axes';

/**
 * The piano roll screen: one note clip on Canvas, every gesture one
 * domain command, and no rule of its own. Geometry, hit testing,
 * snapping, edits, the keyboard map, step input, and the loop plan
 * are the pure piano-roll modules; painting is the marked drawing
 * shell; this component turns pointers and keys into those readings
 * and states refusals in their words. A gesture previews the edit
 * it would commit and commits it once on release, Escape discards
 * it, and the playhead is read from the player per frame, never
 * held in React state. The view follows that playhead by the page
 * (ADR 0038) - the pure reading asked in the drawing frame, in clip
 * pixels, the flip instant because this scroll is React state and
 * animating it would state it per frame - and a hand scrolling
 * sideways, or any gesture standing, holds the page where it is. Looping a clip loops a placement of it
 * through the one transport - an unplaced clip is offered a
 * placement, never a shadow project - and the studio restores the
 * loop that stood before the editor opened when it closes.
 */

/** Which clip the editor holds, on which chip track, through which placement. */
export type PianoRollSession = {
  readonly clip: Identifier;
  readonly track: TrackIndex;
  readonly placement: Option<Identifier>;
};

/** What a mode states to the studio: an outcome, or a refusal in words. */
export type EditorNotice =
  | { readonly kind: 'info'; readonly message: string }
  | { readonly kind: 'error'; readonly message: string };

/** A gesture in flight, previewing the one edit it would commit. */
type Gesture =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'add';
      readonly origin: NoteClip;
      readonly pitch: Pitch;
      readonly start: Tick;
      readonly anchorXPixels: number;
      readonly preview: NoteEdit | undefined;
      readonly refusal: string | undefined;
    }
  | {
      readonly kind: 'move';
      readonly origin: NoteClip;
      readonly selection: NoteSelection;
      readonly copy: 'copy' | 'move';
      readonly anchor: PixelPoint;
      readonly anchorTick: Tick;
      readonly preview: NoteEdit | undefined;
      readonly refusal: string | undefined;
    }
  | {
      readonly kind: 'resize';
      readonly origin: NoteClip;
      readonly selection: NoteSelection;
      readonly edge: 'start' | 'end';
      readonly anchorXPixels: number;
      readonly anchorTick: Tick;
      readonly preview: NoteEdit | undefined;
      readonly refusal: string | undefined;
    }
  | {
      readonly kind: 'velocity';
      readonly origin: NoteClip;
      readonly selection: NoteSelection;
      readonly preview: NoteEdit | undefined;
      readonly refusal: string | undefined;
    }
  | {
      readonly kind: 'marquee';
      readonly anchor: PixelPoint;
      readonly current: PixelPoint;
      readonly base: NoteSelection;
    }
  | { readonly kind: 'ruler' };

/** How far a pointer travels before an add is a drag for length, in pixels. */
const DRAG_PIXELS = 4;

/** The velocity a written note starts at. */
const DEFAULT_VELOCITY: Velocity = (() => {
  const value = 100;
  if (!isVelocity(value)) {
    throw new Error('The default velocity was not a velocity');
  }
  return value;
})();

/** Snap names as shown; no triplets, as the pure layer states. */
const SNAP_LABELS: Readonly<Record<NoteSnap, string>> = {
  off: 'Off',
  bar: 'Bar',
  beat: 'Beat',
  eighth: '1/8',
  sixteenth: '1/16',
  'thirty-second': '1/32',
};

/** The note values step input and a clicked note may state. */
const DURATIONS: readonly Exclude<NoteSnap, 'off'>[] = [
  'bar',
  'beat',
  'eighth',
  'sixteenth',
  'thirty-second',
];

/** Props: the project, the session, and the studio's effects. */
export type PianoRollProps = {
  readonly project: Project;
  readonly clip: NoteClip;
  readonly track: ChipTrack;
  readonly session: PianoRollSession;
  readonly player: Player;
  readonly settings: AppSettings;
  readonly midi: MidiInput;
  readonly onCommand: (command: Command) => 'accepted' | 'refused';
  readonly onNotice: (notice: EditorNotice) => void;
  readonly onSession: (session: PianoRollSession) => void;
  readonly onClose: () => void;
  readonly onNewClip: () => void;
  readonly auditionPreset: PresetSlot;
  readonly onTogglePlay: () => void;
  readonly onPlayheadFollow: (value: SettingSwitch) => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
};

/**
 * The piano roll for one clip.
 *
 * @param props - Project, session, player, and effects.
 * @returns The editor screen.
 */
export const PianoRoll = (props: PianoRollProps) => {
  const { project, clip, track, player } = props;
  const editing = useEditing();
  const signature = project.timeSignature;
  const [tool, setTool] = useState<'draw' | 'select'>('draw');
  const [snap, setSnap] = useState<NoteSnap>(DEFAULT_NOTE_SNAP);
  const zoomButtons = useZoomControl();
  const [zoom, setZoom] = useState<PianoRollZoomLevel>(DEFAULT_PIANO_ROLL_ZOOM);
  const [selection, setSelection] = useState<NoteSelection>(emptySelection());
  const [gesture, setGesture] = useState<Gesture>({ kind: 'none' });
  const [scroll, setScroll] = useState<{ readonly x: number; readonly y: number }>({
    x: 0,
    y: 0,
  });
  const [size, setSize] = useState<{ readonly width: number; readonly height: number }>({
    width: 0,
    height: 0,
  });
  const [opened, setOpened] = useState<'waiting' | 'placed'>('waiting');
  const [mode, setMode] = useState<'play' | 'step'>('play');
  const [duration, setDuration] = useState<Exclude<NoteSnap, 'off'>>('sixteenth');
  const [step, setStep] = useState<StepInputState>(() =>
    initialStepInput(noteSnapStepTicks('sixteenth', signature), DEFAULT_VELOCITY),
  );
  const [midiStep, setMidiStep] = useState<MidiStepState>(initialMidiStep);
  // MIDI messages arrive faster than React re-renders: a chord's
  // presses and releases can all land before the next render, so a
  // subscription reading rendered state loses notes. These refs are
  // updated synchronously by the handler and are what it reads; the
  // state beside them is for the screen.
  const [midiStepCell] = useState(() => midiCell(midiStep));
  const [stepCell] = useState(() => midiCell(step));
  const [clipCell] = useState(() => midiCell(clip));
  clipCell.write(clip);
  stepCell.write(step);
  /** States the MIDI step machine whole: the ref the handler reads, and the screen. */
  const stateMidiStep = (next: MidiStepState): void => {
    midiStepCell.write(next);
    setMidiStep(next);
  };
  /** States the step cursor whole: the ref the MIDI handler reads, and the screen. */
  const stateStep = (next: StepInputState): void => {
    stepCell.write(next);
    setStep(next);
  };
  // Whether this clip's music sounds, coarse: the roll is handed no
  // transport standing - the audition is a buffer in the player and
  // the song transport is Song's - so the drawing frame reads both
  // from the player and states a change here, once a run, never a
  // position. That transition is what follow needs: a run beginning
  // follows again, however the last one was left. Paused is stopped,
  // as in Song.
  const [playback, setPlayback] = useState<'playing' | 'stopped'>('stopped');
  const follow = usePlayheadFollow(props.settings.playheadFollow, playback);
  useHeldNoteGuard(player);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  // A coarse primary pointer is a finger, at every width (ADR 0039):
  // rows stand taller under one, trading pitches in sight for a
  // semitone a touch can land on, and a narrow window under a mouse
  // keeps the dense roll. The layout is the one geometry drawing,
  // hit testing, and drags all read, so no second number can
  // disagree with it.
  const layout = pianoRollLayoutAtZoom(
    zoom,
    useCoarsePointer() === 'coarse' ? 22 : DEFAULT_ROW_HEIGHT_PIXELS,
  );
  const plan = clipLoopPlan(project, clip, props.session.placement);
  const held = selectionInClip(clip, selection);
  const preview =
    gesture.kind === 'none' || gesture.kind === 'marquee' || gesture.kind === 'ruler'
      ? undefined
      : gesture.preview;
  const shownClip = preview?.clip ?? clip;
  const shownSelection =
    gesture.kind === 'marquee'
      ? unionSelections(
          gesture.base,
          notesInMarquee(layout, clip, gesture.anchor, gesture.current),
        )
      : (preview?.selection ??
        (gesture.kind === 'move' || gesture.kind === 'resize' || gesture.kind === 'velocity'
          ? // The notes a gesture holds, shown held without the
            // selection standing yet: a finger's landing selects
            // nothing (ADR 0042), and a pinch discarding the
            // gesture leaves the selection as it stood.
            gesture.selection
          : held));
  const contentWidth = clipWidthPixels(layout, signature, clip.bars);
  const contentHeight = pianoRollHeightPixels(layout);
  const scrollX = clampedScrollPixels(scroll.x, contentWidth, clipViewportPixels(size.width));
  const scrollY = clampedScrollPixels(scroll.y, contentHeight, rollViewportPixels(size.height));
  const laneTop = RULER_PIXELS + rollViewportPixels(size.height);
  // Two fingers or a modified wheel step the same levels the presses
  // do, the music under the hand kept under it and the pitch view
  // standing; a pinch beginning discards the note the first finger
  // previewed (ADR 0039). Time alone zooms: the row height is the
  // hand's, stated above, not a second zoom to fight the first.
  useZoomGestures(canvas, {
    onPinchStart: () => {
      setGesture({ kind: 'none' });
    },
    onZoom: (steps, anchor) => {
      const next = pianoRollZoomBySteps(zoom, steps);
      if (next !== zoom && canvas.current !== null) {
        setScroll((standing) => ({
          ...standing,
          x: anchoredScrollPixels({
            scrollPixels: scrollX,
            anchorPixels: anchor.xPixels - (canvas.current?.getBoundingClientRect().left ?? 0),
            fixedPixels: GUTTER_PIXELS,
            ratio: next / zoom,
          }),
        }));
        setZoom(next);
      }
    },
  });

  useEffect(() => {
    if (wrap.current === null) {
      return undefined;
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry !== undefined) {
        setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
      }
    });
    observer.observe(wrap.current);
    return () => {
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    // First sight of this clip: centered on its part, or middle C,
    // and focused so the keyboard works without a click.
    if (opened === 'waiting' && size.height > 0) {
      setOpened('placed');
      setScroll({
        x: 0,
        y: pitchScrollTopPixels(layout, centerPitchOf(clip), rollViewportPixels(size.height)),
      });
      canvas.current?.focus();
    }
  });

  useEffect(() => {
    const stopped = new AbortController();
    /** One frame, straight to the canvas: the playhead is never React state. */
    const draw = (): void => {
      if (stopped.signal.aborted) {
        return;
      }
      const element = canvas.current;
      const context = element?.getContext('2d');
      if (element !== null && context !== null && context !== undefined && size.width > 0) {
        const ratio = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
        const audition = player.clipAuditionTick();
        const transport = player.currentTransport();
        const sounding =
          O.isSome(audition) || (O.isSome(transport) && transport.value.kind === 'playing');
        const playheadTick = O.isSome(audition)
          ? audition
          : clipTickAtSongTick(plan, player.currentTick());
        if (sounding !== (playback === 'playing')) {
          setPlayback(sounding ? 'playing' : 'stopped');
        }
        if (element.width !== Math.round(size.width * ratio) || element.height !== Math.round(size.height * ratio)) {
          sizeCanvas(element, size.width, size.height, ratio);
        }
        drawPianoRoll(
          context,
          {
            layout,
            signature,
            clip: shownClip,
            selection: shownSelection,
            snap,
            scrollXPixels: scrollX,
            scrollYPixels: scrollY,
            widthPixels: size.width,
            heightPixels: size.height,
            trackColor: TRACK_COLORS[track.index] ?? '#f0e6d2',
            playheadTick,
            stepCursor: mode === 'step' ? O.some(step.cursorTick) : O.none,
            marquee:
              gesture.kind === 'marquee'
                ? O.some({ anchor: gesture.anchor, current: gesture.current })
                : O.none,
            clipWindow: O.none,
            chords: chordMarksFor(props.project, props.session),
          },
          ratio,
        );
        // The page, read after the frame it was drawn from (ADR
        // 0038). Clip pixels whole, so no sticky header stands in
        // the reading: the gutter is painted beside the clip area,
        // the clip area is the viewport, and the playhead stands
        // where the drawing places it - at the scroll, it is at the
        // gutter's edge. Only what sounds here is followed, a song
        // playhead in another part of the song being absent rather
        // than a place, and never under a gesture: a note held by
        // its edge, a marquee, and a ruler scrub are all read from
        // where the pointer pressed. The flip is instant and the
        // pitch scroll is untouched; the hook states a page at most
        // once a travel and the pure reading rests where it landed,
        // so this scroll is stated at the rate pages turn, never a
        // frame. A run whose transition this frame just stated is
        // followed from the next, when the hook has heard it.
        if (
          opened === 'placed' &&
          playback === 'playing' &&
          sounding &&
          gesture.kind === 'none' &&
          O.isSome(playheadTick)
        ) {
          const page = follow.pageFor({
            playheadPixels: clipTickToPixels(layout, playheadTick.value),
            scrollPixels: scrollX,
            viewportPixels: clipViewportPixels(size.width),
            stickyPixels: 0,
            contentPixels: contentWidth,
          });
          if (O.isSome(page)) {
            setScroll((standing) => ({ ...standing, x: page.value }));
          }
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
    const element = canvas.current;
    if (element === null) {
      return undefined;
    }
    /**
     * The wheel scrolls the roll: time across, pitch down, shift for
     * time alone. A sideways travel worth the name is the hand
     * taking the view, so follow suspends for the run (ADR 0038); a
     * pitch scroll, sub-pixel sideways settling included, takes
     * nothing. The suspension reads the hook's own cell rather than
     * this render, so the listener stands for the editor's life.
     */
    const wheel = (event: WheelEvent): void => {
      if (event.ctrlKey || event.metaKey) {
        // The modified wheel is the zoom's (ADR 0039), stated by the
        // gesture shell beside this listener.
        return;
      }
      event.preventDefault();
      const sideways = event.deltaX + (event.shiftKey ? event.deltaY : 0);
      if (Math.abs(sideways) >= 1) {
        follow.suspend();
      }
      setScroll((standing) => ({
        x: standing.x + sideways,
        y: standing.y + (event.shiftKey ? 0 : event.deltaY),
      }));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => {
      element.removeEventListener('wheel', wheel);
    };
  }, []);

  /** Sounds one pitch through the temporary preset, or says the slot is empty. */
  const audition = (pitch: Pitch, velocity: Velocity): void => {
    if (props.settings.audition === 'off') {
      return;
    }
    const slot = project.presets[props.auditionPreset];
    const preset = slot?.kind === 'occupied' ? O.some(slot.preset) : O.none;
    if (O.isNone(preset)) {
      props.onNotice({
        kind: 'error',
        message: `Temporary slot ${String(props.auditionPreset)} is empty, so the clip is silent. Choose a preset.`,
      });
      return;
    }
    void player.audition(preset.value, pitch, velocity).then((done) => {
      if (E.isLeft(done)) {
        props.onNotice({ kind: 'error', message: done.left });
      }
    });
  };

  /** Commits one pure edit; the selection it returns stands where accepted. */
  const commitEdit = (edit: NoteEdit): 'accepted' | 'refused' => {
    const done = props.onCommand(edit.command);
    if (done === 'accepted') {
      setSelection(edit.selection);
    }
    return done;
  };

  /** One edit read from the pure layer, refusal stated in its words. */
  const applyEdit = (
    edit: ReturnType<typeof deleteSelectedNotes>,
  ): 'accepted' | 'refused' => {
    if (E.isLeft(edit)) {
      props.onNotice({ kind: 'error', message: renderNoteEditError(edit.left) });
      return 'refused';
    }
    return commitEdit(edit.right);
  };

  /** One press held through the temporary preset, an empty slot stated once a press. */
  const press = (name: string, pitch: Pitch, velocity: Velocity): void => {
    const slot = project.presets[props.auditionPreset];
    if (props.settings.audition === 'off') {
      return;
    }
    if (slot?.kind !== 'occupied') {
      props.onNotice({
        kind: 'error',
        message: `Temporary slot ${String(props.auditionPreset)} is empty, so the clip is silent. Choose a preset.`,
      });
      return;
    }
    pressHeld(player, name, slot.preset, pitch, velocity, (message) => {
      props.onNotice({ kind: 'error', message });
    });
  };

  /**
   * What a MIDI step key asked of the clip, through the same pure
   * edits the mouse uses: a chord one command, a rest or a step back
   * cursor only, a tie a resize, an erase the step before the cursor.
   * The cursor is the roll's one step cursor, shared with the
   * computer keyboard, so the two hands write one line.
   */
  const applyMidiEffect = (effect: MidiStepEffect): void => {
    const step = stepCell.read();
    const clip = clipCell.read();
    switch (effect.kind) {
      case 'none':
        return;
      case 'commit': {
        const written = commitStepChord(signature, clip, step.cursorTick, effect.notes, effect.duration);
        if (E.isLeft(written)) {
          props.onNotice({ kind: 'error', message: renderNoteEditError(written.left) });
        } else if (commitEdit(written.right.edit) === 'accepted') {
          clipCell.write(written.right.edit.clip);
          stateStep({ ...step, cursorTick: written.right.cursorTick, duration: effect.duration });
        }
        return;
      }
      case 'rest':
        stateStep({ ...step, cursorTick: advancedCursor(signature, clip, step.cursorTick, effect.duration) });
        return;
      case 'back':
        stateStep({ ...step, cursorTick: tickOfProven(Math.max(0, step.cursorTick - effect.duration)) });
        return;
      case 'erase': {
        const taken = stepInputDeleteBefore(clip, { ...step, duration: effect.duration });
        if (O.isNone(taken.edit) || commitEdit(taken.edit.value) === 'accepted') {
          stateStep(taken.state);
        }
        return;
      }
      case 'tie': {
        const tied = tieStepNotes(signature, clip, step.cursorTick, effect.duration);
        if (O.isNone(tied)) {
          props.onNotice({ kind: 'error', message: 'No note ends at the step cursor to tie.' });
        } else if (commitEdit(tied.value.edit) === 'accepted') {
          stateStep({ ...step, cursorTick: tied.value.cursorTick });
        }
        return;
      }
    }
  };

  useEffect(() => {
    // A MIDI keyboard: in step input the layout standing in Settings
    // writes - split, twenty-five keys, or plain - a chord committing
    // when every pitch key is released; with step input off it simply
    // plays the temporary preset, every key its pitch.
    return props.midi.subscribe((message) => {
      const splits = splitsOf(props.settings);
      if (message.kind === 'control-change') {
        if (message.controller === 120 || message.controller === 123) {
          player.allNotesOff();
          stateMidiStep({ ...midiStepCell.read(), held: [], gathered: [] });
        }
        return;
      }
      if (message.kind !== 'note-on' && message.kind !== 'note-off') {
        return;
      }
      const name = `midi-${String(message.channel)}-${String(message.note)}`;
      if (mode !== 'step') {
        if (message.kind === 'note-on' && isPitch(message.note)) {
          press(name, message.note, message.velocity);
        } else if (message.kind === 'note-off') {
          releaseHeld(player, name);
        }
        return;
      }
      if (message.kind === 'note-on') {
        const reading = applyMidiStepNoteOn(
          midiStepCell.read(),
          props.settings.layout,
          splits,
          message.note,
          message.velocity,
        );
        stateMidiStep(reading.state);
        if (O.isSome(reading.audition)) {
          press(name, reading.audition.value.pitch, reading.audition.value.velocity);
        }
        applyMidiEffect(reading.effect);
      } else {
        releaseHeld(player, name);
        const reading = applyMidiStepNoteOff(midiStepCell.read(), props.settings.layout, splits, message.note);
        stateMidiStep(reading.state);
        applyMidiEffect(reading.effect);
      }
    });
  });

  /** A pointer as clip pixels, and where on the canvas it stands. */
  const pointOf = (
    event: ReactPointerEvent<HTMLCanvasElement> | ReactMouseEvent<HTMLCanvasElement>,
  ): { readonly canvasX: number; readonly canvasY: number; readonly clip: PixelPoint } => {
    const rect = event.currentTarget.getBoundingClientRect();
    const canvasX = event.clientX - rect.left;
    const canvasY = event.clientY - rect.top;
    return {
      canvasX,
      canvasY,
      clip: {
        xPixels: canvasX - GUTTER_PIXELS + scrollX,
        yPixels: canvasY - RULER_PIXELS + scrollY,
      },
    };
  };

  /** The velocity a lane pixel states, inside the lane's painted span. */
  const laneVelocity = (canvasY: number): Velocity =>
    velocityAtPixels(VELOCITY_PIXELS - 10, canvasY - laneTop - 5);

  /**
   * The ruler cue at a pixel, snapped as the roll is: the step cursor
   * stands there, a sounding clip audition restarts there, and where
   * no audition sounds a placed clip cues the song transport at the
   * same music. A drag states it again at every pixel, so the playhead
   * follows the hand playing or stopped (ADR 0032).
   */
  const cueAt = (xPixels: number): void => {
    const tick = cellTickAtPixels(layout, snap, signature, xPixels);
    setStep((standing) => stepInputCursorAt(signature, clip, standing, tick));
    if (O.isSome(player.clipAuditionTick())) {
      player.seekClipAudition(tick);
      return;
    }
    const song = songTickAtClipTick(plan, tick);
    if (O.isSome(song)) {
      player.seek(song.value);
    }
  };

  /** A press: gutter auditions, ruler seeks, lane edits velocity, roll edits notes. */
  const down = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (event.button !== 0) {
      // The right button is the context menu's (ADR 0032), never a
      // note drawn or dragged by the press that asked for a menu.
      return;
    }
    if (!event.isPrimary) {
      // A later finger is a pinch, never an edit of its own: the
      // preview the first finger held is discarded whole, and this
      // landing draws, drags, and selects nothing (ADR 0042). The
      // zoom shell states the same, in whichever order the events
      // arrive.
      setGesture({ kind: 'none' });
      return;
    }
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    const at = pointOf(event);
    if (at.canvasX < GUTTER_PIXELS && at.canvasY >= RULER_PIXELS && at.canvasY < laneTop) {
      const pitch = pitchAtPixels(layout, at.clip.yPixels);
      if (O.isSome(pitch)) {
        audition(pitch.value, DEFAULT_VELOCITY);
      }
      return;
    }
    if (at.canvasY < RULER_PIXELS) {
      setGesture({ kind: 'ruler' });
      if (event.pointerType !== 'touch') {
        // A finger cues on its travel or its release, so a pinch
        // landing in the ruler moves no playhead (ADR 0042).
        cueAt(at.clip.xPixels);
      }
      return;
    }
    if (at.canvasY >= laneTop) {
      const stem = velocityStemAtPixels(layout, clip, at.clip.xPixels);
      if (O.isNone(stem)) {
        return;
      }
      const chosen = selectionIncludes(held, stem.value) ? held : singleNoteSelection(stem.value);
      if (event.pointerType !== 'touch') {
        setSelection(chosen);
      }
      const edit = setSelectedVelocity(clip, chosen, laneVelocity(at.canvasY));
      setGesture({
        kind: 'velocity',
        origin: clip,
        selection: chosen,
        preview: E.isRight(edit) ? edit.right : undefined,
        refusal: E.isLeft(edit) ? renderNoteEditError(edit.left) : undefined,
      });
      return;
    }
    const hit = noteAtPixels(layout, clip, at.clip);
    if (O.isSome(hit)) {
      if (event.shiftKey) {
        setSelection(toggleNoteSelection(held, hit.value.index));
        return;
      }
      const chosen = selectionIncludes(held, hit.value.index)
        ? held
        : singleNoteSelection(hit.value.index);
      if (event.pointerType !== 'touch') {
        // A finger selects and sounds the note on its release, if
        // the press stayed a press: its landing may be half of a
        // pinch, and a pinch selects and sounds nothing.
        setSelection(chosen);
        audition(hit.value.note.pitch, hit.value.note.velocity);
      }
      if (hit.value.zone === 'body') {
        setGesture({
          kind: 'move',
          origin: clip,
          selection: chosen,
          copy: event.altKey ? 'copy' : 'move',
          anchor: at.clip,
          anchorTick: hit.value.note.start,
          preview: undefined,
          refusal: undefined,
        });
      } else {
        const edge = hit.value.zone === 'resize-start' ? 'start' : 'end';
        setGesture({
          kind: 'resize',
          origin: clip,
          selection: chosen,
          edge,
          anchorXPixels: at.clip.xPixels,
          anchorTick:
            edge === 'start'
              ? hit.value.note.start
              : tickOfProven(hit.value.note.start + hit.value.note.duration),
          preview: undefined,
          refusal: undefined,
        });
      }
      return;
    }
    if (tool === 'select') {
      setGesture({
        kind: 'marquee',
        anchor: at.clip,
        current: at.clip,
        base: event.shiftKey ? held : emptySelection(),
      });
      return;
    }
    const pitch = pitchAtPixels(layout, at.clip.yPixels);
    if (O.isNone(pitch)) {
      return;
    }
    const start = cellTickAtPixels(layout, snap, signature, at.clip.xPixels);
    const edit = addNote(signature, clip, {
      pitch: pitch.value,
      start,
      duration: noteSnapStepTicks(duration, signature),
      velocity: DEFAULT_VELOCITY,
    });
    if (event.pointerType !== 'touch') {
      audition(pitch.value, DEFAULT_VELOCITY);
    }
    setGesture({
      kind: 'add',
      origin: clip,
      pitch: pitch.value,
      start,
      anchorXPixels: at.clip.xPixels,
      preview: E.isRight(edit) ? edit.right : undefined,
      refusal: E.isLeft(edit) ? renderNoteEditError(edit.left) : undefined,
    });
  };

  /** A drag: the preview is the pure edit read from the whole delta. */
  const move = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (!event.isPrimary) {
      return;
    }
    const at = pointOf(event);
    if (gesture.kind === 'ruler') {
      cueAt(at.clip.xPixels);
      return;
    }
    if (gesture.kind === 'marquee') {
      setGesture({ ...gesture, current: at.clip });
      return;
    }
    if (gesture.kind === 'add') {
      const dragged = Math.abs(at.clip.xPixels - gesture.anchorXPixels) >= DRAG_PIXELS;
      const edit = addNote(signature, gesture.origin, {
        pitch: gesture.pitch,
        start: gesture.start,
        duration: dragged
          ? noteDurationForDrag(layout, snap, signature, gesture.start, at.clip.xPixels)
          : noteSnapStepTicks(duration, signature),
        velocity: DEFAULT_VELOCITY,
      });
      setGesture({
        ...gesture,
        preview: E.isRight(edit) ? edit.right : undefined,
        refusal: E.isLeft(edit) ? renderNoteEditError(edit.left) : undefined,
      });
      return;
    }
    if (gesture.kind === 'move') {
      const deltaTicks = snappedDragDeltaTicks(
        layout,
        snap,
        signature,
        gesture.anchorTick,
        at.clip.xPixels - gesture.anchor.xPixels,
      );
      const deltaPitch = pitchDeltaForDrag(layout, at.clip.yPixels - gesture.anchor.yPixels);
      const edit =
        deltaTicks === 0 && deltaPitch === 0
          ? undefined
          : gesture.copy === 'copy'
            ? duplicateSelectedNotes(signature, gesture.origin, gesture.selection, {
                deltaTicks,
                deltaPitch,
              })
            : moveSelectedNotes(signature, gesture.origin, gesture.selection, {
                deltaTicks,
                deltaPitch,
              });
      setGesture({
        ...gesture,
        preview: edit !== undefined && E.isRight(edit) ? edit.right : undefined,
        refusal: edit !== undefined && E.isLeft(edit) ? renderNoteEditError(edit.left) : undefined,
      });
      return;
    }
    if (gesture.kind === 'resize') {
      const deltaTicks = snappedDragDeltaTicks(
        layout,
        snap,
        signature,
        gesture.anchorTick,
        at.clip.xPixels - gesture.anchorXPixels,
      );
      const edit =
        deltaTicks === 0
          ? undefined
          : resizeSelectedNotes(signature, gesture.origin, gesture.selection, {
              edge: gesture.edge,
              deltaTicks,
              minimumDuration: noteSnapStepTicks(snap, signature),
            });
      setGesture({
        ...gesture,
        preview: edit !== undefined && E.isRight(edit) ? edit.right : undefined,
        refusal: edit !== undefined && E.isLeft(edit) ? renderNoteEditError(edit.left) : undefined,
      });
      return;
    }
    if (gesture.kind === 'velocity') {
      const edit = setSelectedVelocity(gesture.origin, gesture.selection, laneVelocity(at.canvasY));
      setGesture({
        ...gesture,
        preview: E.isRight(edit) ? edit.right : undefined,
        refusal: E.isLeft(edit) ? renderNoteEditError(edit.left) : undefined,
      });
    }
  };

  /**
   * A release: one command where a preview stands, a selection
   * where a marquee does. A finger's selection and audition stand
   * here too, on the release that proved the press no pinch, no
   * scroll, and no menu (ADR 0042); a gesture a pinch or a
   * cancellation discarded reaches this release as none.
   */
  const up = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (!event.isPrimary) {
      return;
    }
    if (gesture.kind === 'ruler' && event.pointerType === 'touch') {
      cueAt(pointOf(event).clip.xPixels);
    } else if (gesture.kind === 'marquee') {
      setSelection(shownSelection);
    } else if (gesture.kind !== 'none' && gesture.kind !== 'ruler') {
      if (gesture.preview !== undefined) {
        commitEdit(gesture.preview);
        if (gesture.kind === 'add' && event.pointerType === 'touch') {
          audition(gesture.pitch, DEFAULT_VELOCITY);
        }
      } else if (gesture.refusal !== undefined) {
        props.onNotice({ kind: 'error', message: gesture.refusal });
      } else if (gesture.kind === 'move' || gesture.kind === 'resize') {
        setSelection(gesture.selection);
        const note =
          gesture.selection.indices.length === 1
            ? gesture.origin.notes[gesture.selection.indices[0] ?? -1]
            : undefined;
        if (note !== undefined && event.pointerType === 'touch') {
          audition(note.pitch, note.velocity);
        }
      }
    }
    setGesture({ kind: 'none' });
  };

  /** Duplicates a selection one span later, where the clip holds the copies. */
  const duplicateSelection = (chosen: NoteSelection): void => {
    const bounds = selectedNotesBounds(clip, chosen);
    if (O.isNone(bounds)) {
      props.onNotice({ kind: 'error', message: 'No notes are selected.' });
      return;
    }
    applyEdit(
      duplicateSelectedNotes(signature, clip, chosen, {
        deltaTicks: bounds.value.endTick - bounds.value.startTick,
        deltaPitch: 0,
      }),
    );
  };

  /** Duplicates the selection standing. */
  const duplicate = (): void => {
    duplicateSelection(held);
  };

  /** A selection copied, or its refusal stated; the clipboard stands either way it was. */
  const copySelection = (chosen: NoteSelection): void => {
    const heldNotes = copyNotes(clip, chosen);
    if (E.isLeft(heldNotes)) {
      props.onNotice({ kind: 'error', message: 'No notes are selected.' });
      return;
    }
    editing.onClipboard(heldNotes.right);
    props.onNotice({ kind: 'info', message: `Copied ${clipboardWords(heldNotes.right)}.` });
  };

  /** A selection cut: held only where the deletion was accepted, one undo step. */
  const cutSelection = (chosen: NoteSelection): void => {
    const heldNotes = copyNotes(clip, chosen);
    if (E.isLeft(heldNotes)) {
      props.onNotice({ kind: 'error', message: 'No notes are selected.' });
      return;
    }
    if (applyEdit(deleteSelectedNotes(clip, chosen)) === 'accepted') {
      editing.onClipboard(heldNotes.right);
    }
  };

  /** The held notes pasted at a tick, whole or refused in words. */
  const pasteAt = (tick: Tick): void => {
    const edit = pasteNotes(signature, clip, editing.clipboard, tick);
    if (E.isLeft(edit)) {
      props.onNotice({ kind: 'error', message: renderClipboardError(edit.left) });
      return;
    }
    commitEdit(edit.right);
  };

  /**
   * The roll's own menu (ADR 0032): on a note, that note's selection
   * and its verbs - a note outside the selection becomes the selection
   * first, so the menu never acts on music elsewhere; on empty grid,
   * a note here, the held notes here, and the whole clip in hand.
   */
  const rollMenu = (event: ReactMouseEvent<HTMLCanvasElement>): void => {
    const at = pointOf(event);
    if (at.canvasX < GUTTER_PIXELS || at.canvasY < RULER_PIXELS || at.canvasY >= laneTop) {
      return;
    }
    const tick = cellTickAtPixels(layout, snap, signature, at.clip.xPixels);
    const paste: ContextItem = {
      kind: 'action',
      label: 'Paste here',
      shortcut: 'Ctrl/Cmd+V',
      standing: editing.clipboard.kind === 'notes' ? 'enabled' : 'disabled',
      onSelect: () => {
        pasteAt(tick);
      },
    };
    const selectAll: ContextItem = {
      kind: 'action',
      label: 'Select all notes',
      shortcut: 'Ctrl/Cmd+A',
      onSelect: () => {
        setSelection(allNotesSelection(clip));
      },
    };
    const hit = noteAtPixels(layout, clip, at.clip);
    if (O.isSome(hit)) {
      const chosen = selectionIncludes(held, hit.value.index)
        ? held
        : singleNoteSelection(hit.value.index);
      setSelection(chosen);
      editing.openMenu(event, 'Notes', [
        { kind: 'action', label: 'Cut', shortcut: 'Ctrl/Cmd+X', onSelect: () => { cutSelection(chosen); } },
        { kind: 'action', label: 'Copy', shortcut: 'Ctrl/Cmd+C', onSelect: () => { copySelection(chosen); } },
        paste,
        { kind: 'action', label: 'Duplicate', shortcut: 'Ctrl/Cmd+D', onSelect: () => { duplicateSelection(chosen); } },
        { kind: 'rule' },
        { kind: 'action', label: 'Quantize starts', onSelect: () => { applyEdit(quantizeSelectedStarts(signature, clip, chosen, snap)); } },
        { kind: 'action', label: 'Delete', shortcut: 'Delete', onSelect: () => { applyEdit(deleteSelectedNotes(clip, chosen)); } },
        { kind: 'rule' },
        selectAll,
      ]);
      return;
    }
    const pitch = pitchAtPixels(layout, at.clip.yPixels);
    editing.openMenu(event, 'Piano roll', [
      {
        kind: 'action',
        label: 'Add note here',
        standing: O.isSome(pitch) ? 'enabled' : 'disabled',
        onSelect: () => {
          if (O.isSome(pitch)) {
            applyEdit(
              addNote(signature, clip, {
                pitch: pitch.value,
                start: tick,
                duration: noteSnapStepTicks(duration, signature),
                velocity: DEFAULT_VELOCITY,
              }),
            );
          }
        },
      },
      paste,
      { kind: 'rule' },
      selectAll,
    ]);
  };

  useEffect(() => {
    /**
     * The keyboard: two rows of notes by physical code, auditioning
     * always and writing in step mode; brackets shift the octave,
     * because Z and X are notes here. Arrows nudge the selection, or
     * walk the step cursor in step mode; Delete deletes, Backspace
     * takes back a step, and ordinary undo, redo, select-all, and
     * duplicate pass through. Fields are never intercepted.
     */
    const onKey = (event: KeyboardEvent): void => {
      const focus = focusStandingOf(event.target);
      const overlay = overlayStandingNow();
      if (!screenShortcutsApply(focus, overlay)) {
        return;
      }
      const command = event.metaKey || event.ctrlKey;
      const pitch = pitchForKeyCode(event.code, step.octave);
      if (
        !command &&
        !event.altKey &&
        !event.repeat &&
        props.settings.computerKeyboard === 'on' &&
        O.isSome(pitch)
      ) {
        event.preventDefault();
        press(`roll-key-${event.code}`, pitch.value, step.velocity);
        if (mode === 'step') {
          const written = stepInputNote(signature, clip, step, pitch.value);
          if (E.isLeft(written)) {
            props.onNotice({ kind: 'error', message: renderNoteEditError(written.left) });
          } else if (commitEdit(written.right.edit) === 'accepted') {
            setStep(written.right.state);
          }
        }
        return;
      }
      if (event.code === 'BracketLeft' || event.code === 'BracketRight') {
        event.preventDefault();
        setStep((standing) => ({
          ...standing,
          octave: shiftKeyboardOctave(standing.octave, event.code === 'BracketLeft' ? 'down' : 'up'),
        }));
      } else if (event.key === ' ' && !command && spaceTogglesTransport(focus, overlay)) {
        event.preventDefault();
        props.onTogglePlay();
      } else if (command && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          props.onRedo();
        } else {
          props.onUndo();
        }
      } else if (command && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        props.onRedo();
      } else if (command && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        setSelection(allNotesSelection(clip));
      } else if (command && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        duplicate();
      } else if (clipboardKeyOf(event.key, command ? 'command' : 'none') === 'copy') {
        event.preventDefault();
        copySelection(held);
      } else if (clipboardKeyOf(event.key, command ? 'command' : 'none') === 'cut') {
        event.preventDefault();
        cutSelection(held);
      } else if (clipboardKeyOf(event.key, command ? 'command' : 'none') === 'paste') {
        // At the cursor the ruler states, so a paste lands where the
        // hand last pointed, never on top of its own originals.
        event.preventDefault();
        pasteAt(step.cursorTick);
      } else if (event.key === 'Escape') {
        // A gesture or selection standing is discarded first; an
        // idle editor closes, as its frame promises.
        if (gesture.kind === 'none' && held.indices.length === 0) {
          props.onClose();
        } else {
          setGesture({ kind: 'none' });
          setSelection(emptySelection());
        }
      } else if (event.key === 'Delete') {
        event.preventDefault();
        applyEdit(deleteSelectedNotes(clip, held));
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        if (mode === 'step') {
          const taken = stepInputDeleteBefore(clip, step);
          if (O.isNone(taken.edit) || commitEdit(taken.edit.value) === 'accepted') {
            setStep(taken.state);
          }
        } else {
          applyEdit(deleteSelectedNotes(clip, held));
        }
      } else if (event.key.startsWith('Arrow')) {
        event.preventDefault();
        if (mode === 'step' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
          setStep((standing) =>
            event.key === 'ArrowLeft'
              ? stepInputBack(standing)
              : stepInputRest(signature, clip, standing),
          );
          return;
        }
        const ticks = event.shiftKey ? barTicks(signature) : noteSnapStepTicks(snap, signature);
        const delta =
          event.key === 'ArrowLeft'
            ? { deltaTicks: 0 - ticks, deltaPitch: 0 }
            : event.key === 'ArrowRight'
              ? { deltaTicks: ticks, deltaPitch: 0 }
              : event.key === 'ArrowUp'
                ? { deltaTicks: 0, deltaPitch: event.shiftKey ? 12 : 1 }
                : { deltaTicks: 0, deltaPitch: event.shiftKey ? -12 : -1 };
        applyEdit(moveSelectedNotes(signature, clip, held, delta));
      }
    };
    /** A key let go ends its own press, wherever focus has gone since. */
    const onKeyUp = (event: KeyboardEvent): void => {
      releaseHeld(player, `roll-key-${event.code}`);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  });

  const bounds = selectedNotesBounds(clip, held);
  const splits = splitsOf(props.settings);
  const midiKeys = keyMapOf(props.settings.layout, splits, 12, 96).filter(
    (key) => key.zone === 'function' || key.zone === 'velocity',
  );

  return (
    <section
      className={styles['editor']}
      aria-label={`Piano roll, clip ${clip.id}`}
      data-piano-roll={clip.id}
      data-note-count={clip.notes.length}
      data-selected-count={held.indices.length}
      data-step={mode}
      data-step-cursor={step.cursorTick}
    >
      <div className={styles['bar']} role="toolbar" aria-label="Piano roll">
        <label className={styles['field']}>
          Clip
          <select
            className={styles['select']}
            data-field="clip"
            value={clip.id}
            onChange={(event) => {
              const next = noteClips(project).find((c) => c.id === event.currentTarget.value);
              if (next !== undefined) {
                const nextPlan = clipLoopPlan(project, next, O.none);
                props.onSession({
                  clip: next.id,
                  track: nextPlan.kind === 'placed' ? nextPlan.placement.track : track.index,
                  placement:
                    nextPlan.kind === 'placed' ? O.some(nextPlan.placement.id) : O.none,
                });
              }
            }}
          >
            {noteClips(project).map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} / {String(c.bars)} bar{c.bars === 1 ? '' : 's'}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`} data-action="new-clip" aria-label="New clip" title="New clip" onClick={props.onNewClip}>
          <Plus size={15} aria-hidden="true" />
        </button>
        <span className={styles['field']}>Bars</span>
        <ToolbarSelection
          label="Bars"
          tap="dialog"
          icon={<Ruler size={15} aria-hidden="true" />}
          field="bars"
          value={String(clip.bars)}
          options={[...new Set([1, 2, 4, 8, 16, 32, clip.bars])]
            .toSorted((a, b) => a - b)
            .map((bars) => ({ value: String(bars), label: String(bars) }))}
          onValue={(value) => {
            const bars = parseBarCount(Number(value));
            if (E.isRight(bars)) {
              applyEdit(resizeNoteClipBars(signature, clip, held, bars.right));
            }
          }}
        />
      </div>

      <div className={styles['bar']} role="toolbar" aria-label="Notes">
        <ToolbarSelection
          label="Tool"
          value={tool}
          options={[
            { value: 'draw', label: 'Draw', compact: <Pencil size={16} aria-hidden="true" />, action: 'tool-draw' },
            { value: 'select', label: 'Select', compact: <MousePointer2 size={16} aria-hidden="true" />, action: 'tool-select' },
          ]}
          onValue={setTool}
        />
        <span className={styles['field']}>Snap</span>
        <ToolbarSelection
          label="Snap"
          icon={<Magnet size={15} aria-hidden="true" />}
          field="snap"
          value={snap}
          options={NOTE_SNAPS.map((entry) => ({ value: entry, label: SNAP_LABELS[entry] }))}
          onValue={setSnap}
        />
        {zoomButtons === 'pinch' ? null : (
          <>
        <button
          type="button"
          className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`}
          aria-label="Zoom out"
          onClick={() => {
            setZoom(pianoRollZoomOut(zoom));
          }}
        >
          -
        </button>
        <button
          type="button"
          className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`}
          aria-label="Zoom in"
          onClick={() => {
            setZoom(pianoRollZoomIn(zoom));
          }}
        >
          +
        </button>
          </>
        )}
        <ToggleButton
          label="Follow playhead"
          title="Follow playhead"
          action="follow-playhead"
          pressed={props.settings.playheadFollow === 'on' ? 'pressed' : 'unpressed'}
          onPress={() => {
            props.onPlayheadFollow(props.settings.playheadFollow === 'on' ? 'off' : 'on');
          }}
        >
          <LocateFixed size={15} aria-hidden="true" />
        </ToggleButton>
        <button
          type="button"
          className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`}
          data-action="quantize" aria-label="Quantize" title="Quantize"
          onClick={() => {
            applyEdit(quantizeSelectedStarts(signature, clip, held, snap));
          }}
        >
          <WandSparkles size={15} aria-hidden="true" />
        </button>
        <button type="button" className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`} data-action="duplicate-notes" aria-label="Duplicate notes" title="Duplicate notes" onClick={duplicate}>
          <Copy size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`}
          data-action="delete-notes" aria-label="Delete notes" title="Delete notes"
          onClick={() => {
            applyEdit(deleteSelectedNotes(clip, held));
          }}
        >
          <Trash2 size={15} aria-hidden="true" />
        </button>
        <span className={styles['divider']} aria-hidden="true" />
        <ToggleButton
          action="step-input" label="Step input" title="Step input"
          pressed={mode === 'step' ? 'pressed' : 'unpressed'}
          onPress={() => {
            setMode(mode === 'step' ? 'play' : 'step');
            canvas.current?.focus();
          }}
        >
          <Footprints size={15} aria-hidden="true" />
        </ToggleButton>
        <span className={styles['field']}>Length</span>
        <ToolbarSelection
          label="Length"
          icon={<Timer size={15} aria-hidden="true" />}
          field="length"
          value={duration}
          options={DURATIONS.map((entry) => ({ value: entry, label: SNAP_LABELS[entry] }))}
          onValue={(next) => {
            setDuration(next);
            setStep((standing) => ({
              ...standing,
              duration: noteSnapStepTicks(next, signature),
            }));
          }}
        />
        <button
          type="button"
          className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`}
          aria-label="Octave down"
          title="Octave down"
          onClick={() => {
            setStep((s) => ({ ...s, octave: shiftKeyboardOctave(s.octave, 'down') }));
          }}
        >
          <ChevronDown size={15} aria-hidden="true" />
        </button>
        <span className={styles['readout']} data-octave={step.octave}>
          C{String(step.octave)}
        </span>
        <button
          type="button"
          className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`}
          aria-label="Octave up"
          title="Octave up"
          onClick={() => {
            setStep((s) => ({ ...s, octave: shiftKeyboardOctave(s.octave, 'up') }));
          }}
        >
          <ChevronUp size={15} aria-hidden="true" />
        </button>
        {mode === 'step' ? (
          <>
            <button
              type="button"
              className={styles['key']}
              data-action="step-rest"
              onClick={() => {
                setStep((s) => stepInputRest(signature, clip, s));
              }}
            >
              Rest
            </button>
            <button
              type="button"
              className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`}
              data-action="step-back"
              aria-label="Back"
              title="Back"
              onClick={() => {
                setStep((s) => stepInputBack(s));
              }}
            >
              <Delete size={15} aria-hidden="true" />
            </button>
          </>
        ) : null}
      </div>

      {mode === 'step' ? (
        <div
          className={styles['midiStrip']}
          data-midi-strip="true"
          data-midi-layout={props.settings.layout}
          data-midi-value={midiStep.value}
          data-midi-modifier={midiStep.modifier}
          data-midi-velocity={midiStep.velocity}
          data-midi-ticks={durationTicksOf(midiStep.value, midiStep.modifier)}
        >
          <span className={styles['field']}>
            MIDI {props.settings.layout === 'compressed' ? '25 keys' : props.settings.layout}
          </span>
          <ToolbarSelection
            label="MIDI step duration"
            icon={<Timer size={15} aria-hidden="true" />}
            field="midi-duration"
            value={midiStep.value}
            options={NOTE_VALUES.map((value) => ({ value, label: labelOfNoteValue(value) }))}
            onValue={(value) => {
              stateMidiStep({ ...midiStepCell.read(), value, modifier: 'plain' });
            }}
          />
          <ToggleButton
            action="midi-dot"
            pressed={midiStep.modifier === 'dotted' ? 'pressed' : 'unpressed'}
            onPress={() => {
              stateMidiStep({
                ...midiStepCell.read(),
                modifier: midiStep.modifier === 'dotted' ? 'plain' : 'dotted',
              });
            }}
          >
            Dot
          </ToggleButton>
          <ToggleButton
            action="midi-triplet"
            pressed={midiStep.modifier === 'triplet' ? 'pressed' : 'unpressed'}
            onPress={() => {
              stateMidiStep({
                ...midiStepCell.read(),
                modifier: midiStep.modifier === 'triplet' ? 'plain' : 'triplet',
              });
            }}
          >
            Triplet
          </ToggleButton>
          <span className={styles['readout']}>
            vel {String(midiStep.velocity)}
            {props.settings.layout === 'regular'
              ? ' / touch velocity'
              : ` / pitch from ${keyPitchLabel(splits.high)}`}
          </span>
          <span className={styles['midiMap']} aria-label="MIDI key map">
            {midiKeys.map((key) => (
              <span key={key.note} className={styles['midiKey']} data-zone={key.zone} data-mapped-key={key.note}>
                {keyPitchLabel(key.note)} {key.label}
              </span>
            ))}
          </span>
        </div>
      ) : null}

      <p className={styles['status']} data-roll-status="true">
        {clip.id} / {String(clip.notes.length)} notes / {String(held.indices.length)} selected
        {O.isSome(bounds)
          ? ` / ${pitchLabel(bounds.value.lowestPitch)}-${pitchLabel(bounds.value.highestPitch)}`
          : ''}
        {plan.kind === 'unplaced' ? ' / not placed yet' : ''}
        {mode === 'step'
          ? ` / step cursor bar ${String(Math.floor(step.cursorTick / barTicks(signature)) + 1)}`
          : ''}
      </p>

      <div className={styles['wrap']} ref={wrap}>
        <canvas
          ref={canvas}
          className={styles['canvas']}
          data-canvas="piano-roll"
          tabIndex={0}
          aria-label={`Piano roll canvas for clip ${clip.id}: ${String(clip.notes.length)} notes over ${String(clip.bars)} bars. Notes are drawn, not listed; the keyboard auditions and writes here, and the toolbars carry the same edits.`}
          data-long-press-menu="true"
          onContextMenu={rollMenu}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => {
            setGesture({ kind: 'none' });
          }}
        />
      </div>

      <div className={styles['scrolls']}>
        <label className={styles['field']}>
          Time
          <input
            type="range"
            min={0}
            max={Math.max(0, contentWidth - clipViewportPixels(size.width))}
            value={scrollX}
            onChange={(event) => {
              // The hand stating a place in time, as a sideways
              // wheel is: follow suspends for the run. A page the
              // follow itself turned states no change here, and the
              // pitch slider beside it suspends nothing.
              follow.suspend();
              setScroll((s) => ({ ...s, x: Number(event.currentTarget.value) }));
            }}
          />
        </label>
        <label className={styles['field']}>
          Pitch
          <input
            type="range"
            min={0}
            max={Math.max(0, contentHeight - rollViewportPixels(size.height))}
            value={scrollY}
            onChange={(event) => {
              setScroll((s) => ({ ...s, y: Number(event.currentTarget.value) }));
            }}
          />
        </label>
        <span className={styles['help']}>
          Keys Z-M and Q-P play; [ ] octave; arrows nudge, or walk the step cursor; Delete
          deletes; Escape cancels. Snap states no triplets.
        </span>
      </div>
    </section>
  );
};
