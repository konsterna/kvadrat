'use client';

import type { LoopSetting } from '@kvadrat/audio-core/transport';
import type { Command } from '@kvadrat/domain/commands';
import { barTicks } from '@kvadrat/domain/music';
import type { Identifier, Pitch, Tick, Velocity } from '@kvadrat/domain/primitives';
import { isPresetSlot, isVelocity, parseBarCount } from '@kvadrat/domain/primitives';
import type { Project } from '@kvadrat/domain/project';
import type { TrackIndex } from '@kvadrat/domain/track-index';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useEffect, useRef, useState } from 'react';

import { tickOfProven } from '../arrange/geometry';
import type { Player } from '../audio/player';
import type { ChipTrack } from '../piano-roll/clips';
import {
  chipTracks,
  clipLoopPlan,
  clipTickAtSongTick,
  freePlacementFor,
  noteClips,
  presetOptions,
  setTrackPresetCommand,
  songTickAtClipTick,
  trackPreset,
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
import { centerPitchOf, clampedScrollPixels } from '../piano-roll/view';
import { freshIdentifier } from '../state/editor-state';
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
import { screenShortcutsApply, spaceTogglesTransport } from '../state/keyboard-guard';
import { focusStandingOf, overlayStandingNow } from './keyboard-standing';
import styles from './piano-roll.module.css';

/**
 * The piano roll screen: one note clip on Canvas, every gesture one
 * domain command, and no rule of its own. Geometry, hit testing,
 * snapping, edits, the keyboard map, step input, and the loop plan
 * are the pure piano-roll modules; painting is the marked drawing
 * shell; this component turns pointers and keys into those readings
 * and states refusals in their words. A gesture previews the edit
 * it would commit and commits it once on release, Escape discards
 * it, and the playhead is read from the player per frame, never
 * held in React state. Looping a clip loops a placement of it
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

/** What the status line states. */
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
    };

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
  readonly onCommand: (command: Command) => 'accepted' | 'refused';
  readonly onNotice: (notice: EditorNotice) => void;
  readonly onSession: (session: PianoRollSession) => void;
  readonly onClose: () => void;
  readonly onNewClip: () => void;
  readonly onLoop: (loop: LoopSetting) => void;
  readonly onTogglePlay: () => void;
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
  const signature = project.timeSignature;
  const [tool, setTool] = useState<'draw' | 'select'>('draw');
  const [snap, setSnap] = useState<NoteSnap>(DEFAULT_NOTE_SNAP);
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
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  const layout = pianoRollLayoutAtZoom(zoom, DEFAULT_ROW_HEIGHT_PIXELS);
  const plan = clipLoopPlan(project, clip, props.session.placement);
  const held = selectionInClip(clip, selection);
  const preview =
    gesture.kind === 'none' || gesture.kind === 'marquee' ? undefined : gesture.preview;
  const shownClip = preview?.clip ?? clip;
  const shownSelection =
    gesture.kind === 'marquee'
      ? unionSelections(
          gesture.base,
          notesInMarquee(layout, clip, gesture.anchor, gesture.current),
        )
      : (preview?.selection ?? held);
  const contentWidth = clipWidthPixels(layout, signature, clip.bars);
  const contentHeight = pianoRollHeightPixels(layout);
  const scrollX = clampedScrollPixels(scroll.x, contentWidth, clipViewportPixels(size.width));
  const scrollY = clampedScrollPixels(scroll.y, contentHeight, rollViewportPixels(size.height));
  const laneTop = RULER_PIXELS + rollViewportPixels(size.height);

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
            playheadTick: clipTickAtSongTick(plan, player.currentTick()),
            stepCursor: mode === 'step' ? O.some(step.cursorTick) : O.none,
            marquee:
              gesture.kind === 'marquee'
                ? O.some({ anchor: gesture.anchor, current: gesture.current })
                : O.none,
            clipWindow: plan.kind === 'placed' ? O.some(plan.clipWindow) : O.none,
          },
          ratio,
        );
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
    /** The wheel scrolls the roll: time across, pitch down, shift for time alone. */
    const wheel = (event: WheelEvent): void => {
      event.preventDefault();
      setScroll((standing) => ({
        x: standing.x + event.deltaX + (event.shiftKey ? event.deltaY : 0),
        y: standing.y + (event.shiftKey ? 0 : event.deltaY),
      }));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => {
      element.removeEventListener('wheel', wheel);
    };
  }, []);

  /** Sounds one pitch through the track's preset, or says the slot is empty. */
  const audition = (pitch: Pitch, velocity: Velocity): void => {
    const preset = trackPreset(project, track.index);
    if (O.isNone(preset)) {
      props.onNotice({
        kind: 'error',
        message: `Slot ${String(track.preset)} is empty, so track ${String(track.index + 1)} is silent. Choose a preset.`,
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

  /** A pointer as clip pixels, and where on the canvas it stands. */
  const pointOf = (
    event: ReactPointerEvent<HTMLCanvasElement>,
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

  /** A press: gutter auditions, ruler seeks, lane edits velocity, roll edits notes. */
  const down = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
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
      const tick = cellTickAtPixels(layout, snap, signature, at.clip.xPixels);
      setStep((standing) => stepInputCursorAt(signature, clip, standing, tick));
      const song = songTickAtClipTick(plan, tick);
      if (O.isSome(song)) {
        player.seek(song.value);
      }
      return;
    }
    if (at.canvasY >= laneTop) {
      const stem = velocityStemAtPixels(layout, clip, at.clip.xPixels);
      if (O.isNone(stem)) {
        return;
      }
      const chosen = selectionIncludes(held, stem.value) ? held : singleNoteSelection(stem.value);
      setSelection(chosen);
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
      setSelection(chosen);
      audition(hit.value.note.pitch, hit.value.note.velocity);
      if (hit.value.zone === 'body') {
        setGesture({
          kind: 'move',
          origin: clip,
          selection: chosen,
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
    audition(pitch.value, DEFAULT_VELOCITY);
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
    const at = pointOf(event);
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

  /** A release: one command where a preview stands, a selection where a marquee does. */
  const up = (): void => {
    if (gesture.kind === 'marquee') {
      setSelection(shownSelection);
    } else if (gesture.kind !== 'none') {
      if (gesture.preview !== undefined) {
        commitEdit(gesture.preview);
      } else if (gesture.refusal !== undefined) {
        props.onNotice({ kind: 'error', message: gesture.refusal });
      }
    }
    setGesture({ kind: 'none' });
  };

  /** Duplicates the selection one span later, where the clip holds the copies. */
  const duplicate = (): void => {
    const bounds = selectedNotesBounds(clip, held);
    if (O.isNone(bounds)) {
      props.onNotice({ kind: 'error', message: 'No notes are selected.' });
      return;
    }
    applyEdit(
      duplicateSelectedNotes(signature, clip, held, {
        deltaTicks: bounds.value.endTick - bounds.value.startTick,
        deltaPitch: 0,
      }),
    );
  };

  /** Places an unplaced clip in the first free bar-aligned gap, one command. */
  const place = (): void => {
    const found = freePlacementFor(project, clip, freshIdentifier(project, clip.id));
    if (O.isNone(found)) {
      props.onNotice({
        kind: 'error',
        message: 'No chip track holds this clip whole at a bar line. Place it in Arrange.',
      });
      return;
    }
    if (props.onCommand({ kind: 'place-clip', placement: found.value }) === 'accepted') {
      props.onSession({
        clip: clip.id,
        track: found.value.track,
        placement: O.some(found.value.id),
      });
    }
  };

  /** Loops the placement through the one transport and plays it. */
  const loopClip = (): void => {
    if (plan.kind !== 'placed') {
      return;
    }
    props.onLoop(plan.loop);
    player.seek(plan.cue);
    void player.play();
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
      if (!command && !event.altKey && !event.repeat && O.isSome(pitch)) {
        event.preventDefault();
        audition(pitch.value, step.velocity);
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
      } else if (event.key === 'Escape') {
        setGesture({ kind: 'none' });
        setSelection(emptySelection());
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
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  });

  const options = presetOptions(project, track.index);
  const bounds = selectedNotesBounds(clip, held);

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
        <button type="button" className={styles['key']} data-action="back" onClick={props.onClose}>
          Arrange
        </button>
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
        <button type="button" className={styles['key']} data-action="new-clip" onClick={props.onNewClip}>
          New clip
        </button>
        <label className={styles['field']}>
          Track
          <select
            className={styles['select']}
            data-field="track"
            value={track.index}
            onChange={(event) => {
              const next = chipTracks(project).find(
                (c) => c.index === Number(event.currentTarget.value),
              );
              if (next !== undefined) {
                props.onSession({ ...props.session, track: next.index });
              }
            }}
          >
            {chipTracks(project).map((c) => (
              <option key={c.id} value={c.index}>
                {String(c.index + 1)} {O.isSome(c.name) ? c.name.value : c.id}
              </option>
            ))}
          </select>
        </label>
        <label className={styles['field']}>
          Preset
          <select
            className={styles['select']}
            data-field="preset"
            value={track.preset}
            onChange={(event) => {
              const slot = Number(event.currentTarget.value);
              if (isPresetSlot(slot)) {
                const command = setTrackPresetCommand(project, track.index, slot);
                if (O.isSome(command)) {
                  props.onCommand(command.value);
                }
              }
            }}
          >
            {(O.isSome(options) ? options.value : []).map((option) => (
              <option key={option.slot} value={option.slot}>
                {String(option.slot)}{' '}
                {option.state.kind === 'occupied' ? option.state.preset.name : '(empty)'}
              </option>
            ))}
          </select>
        </label>
        <label className={styles['field']}>
          Bars
          <select
            className={styles['select']}
            data-field="bars"
            value={clip.bars}
            onChange={(event) => {
              const bars = parseBarCount(Number(event.currentTarget.value));
              if (E.isRight(bars)) {
                applyEdit(resizeNoteClipBars(signature, clip, held, bars.right));
              }
            }}
          >
            {[...new Set([1, 2, 4, 8, 16, 32, clip.bars])].toSorted((a, b) => a - b).map((bars) => (
              <option key={bars} value={bars}>
                {String(bars)}
              </option>
            ))}
          </select>
        </label>
        {plan.kind === 'placed' ? (
          <button type="button" className={styles['key']} data-action="loop-clip" onClick={loopClip}>
            Loop clip
          </button>
        ) : (
          <button type="button" className={styles['keyWarn']} data-action="place-clip" onClick={place}>
            Place clip
          </button>
        )}
      </div>

      <div className={styles['bar']} role="toolbar" aria-label="Notes">
        <button
          type="button"
          className={styles['key']}
          aria-pressed={tool === 'draw'}
          data-action="tool-draw"
          onClick={() => {
            setTool('draw');
          }}
        >
          Draw
        </button>
        <button
          type="button"
          className={styles['key']}
          aria-pressed={tool === 'select'}
          data-action="tool-select"
          onClick={() => {
            setTool('select');
          }}
        >
          Select
        </button>
        <label className={styles['field']}>
          Snap
          <select
            className={styles['select']}
            data-field="snap"
            value={snap}
            onChange={(event) => {
              const next = NOTE_SNAPS.find((c) => c === event.currentTarget.value);
              if (next !== undefined) {
                setSnap(next);
              }
            }}
          >
            {NOTE_SNAPS.map((c) => (
              <option key={c} value={c}>
                {SNAP_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={styles['key']}
          aria-label="Zoom out"
          onClick={() => {
            setZoom(pianoRollZoomOut(zoom));
          }}
        >
          -
        </button>
        <button
          type="button"
          className={styles['key']}
          aria-label="Zoom in"
          onClick={() => {
            setZoom(pianoRollZoomIn(zoom));
          }}
        >
          +
        </button>
        <button
          type="button"
          className={styles['key']}
          data-action="quantize"
          onClick={() => {
            applyEdit(quantizeSelectedStarts(signature, clip, held, snap));
          }}
        >
          Quantize
        </button>
        <button type="button" className={styles['key']} data-action="duplicate-notes" onClick={duplicate}>
          Duplicate
        </button>
        <button
          type="button"
          className={styles['key']}
          data-action="delete-notes"
          onClick={() => {
            applyEdit(deleteSelectedNotes(clip, held));
          }}
        >
          Delete
        </button>
        <span className={styles['divider']} aria-hidden="true" />
        <button
          type="button"
          className={styles['key']}
          aria-pressed={mode === 'step'}
          data-action="step-input"
          onClick={() => {
            setMode(mode === 'step' ? 'play' : 'step');
            canvas.current?.focus();
          }}
        >
          Step input
        </button>
        <label className={styles['field']}>
          Length
          <select
            className={styles['select']}
            data-field="length"
            value={duration}
            onChange={(event) => {
              const next = DURATIONS.find((c) => c === event.currentTarget.value);
              if (next !== undefined) {
                setDuration(next);
                setStep((standing) => ({
                  ...standing,
                  duration: noteSnapStepTicks(next, signature),
                }));
              }
            }}
          >
            {DURATIONS.map((c) => (
              <option key={c} value={c}>
                {SNAP_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className={styles['key']}
          aria-label="Octave down"
          onClick={() => {
            setStep((s) => ({ ...s, octave: shiftKeyboardOctave(s.octave, 'down') }));
          }}
        >
          Oct -
        </button>
        <span className={styles['readout']} data-octave={step.octave}>
          C{String(step.octave)}
        </span>
        <button
          type="button"
          className={styles['key']}
          aria-label="Octave up"
          onClick={() => {
            setStep((s) => ({ ...s, octave: shiftKeyboardOctave(s.octave, 'up') }));
          }}
        >
          Oct +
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
              className={styles['key']}
              data-action="step-back"
              onClick={() => {
                setStep((s) => stepInputBack(s));
              }}
            >
              Back
            </button>
          </>
        ) : null}
      </div>

      <p className={styles['status']} data-roll-status="true">
        {clip.id} / {String(clip.notes.length)} notes / {String(held.indices.length)} selected
        {O.isSome(bounds)
          ? ` / ${pitchLabel(bounds.value.lowestPitch)}-${pitchLabel(bounds.value.highestPitch)}`
          : ''}
        {plan.kind === 'unplaced'
          ? ' / not placed: place it to hear it in the song'
          : plan.coverage === 'placement-window'
            ? ' / trimmed placement: the shaded part does not play'
            : ''}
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
