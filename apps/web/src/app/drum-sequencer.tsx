'use client';

import type { Command } from '@kvadrat/domain/commands';
import type { DrumKit, DrumSound } from '@kvadrat/domain/music';
import { barTicks, DRUM_SOUNDS } from '@kvadrat/domain/music';
import type { Identifier, Tick } from '@kvadrat/domain/primitives';
import { parseBarCount, parseSwing } from '@kvadrat/domain/primitives';
import type { DrumHit, Project } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';
import { useEffect, useRef, useState } from 'react';

import type { Player } from '../audio/player';
import { loadAcousticKit } from '../audio/player';
import {
  drumClips,
  renderDrumBarsError,
  resizeDrumClipBars,
} from '../drums/clips';
import type {
  CellFocus,
  DrumClip,
  GestureMode,
  HitLevel,
  StepBrush,
  StepCell,
  StepResolution,
} from '../drums/steps';
import {
  cellView,
  deleteHit,
  gestureModeFor,
  levelVelocity,
  moveCellFocus,
  offGridHits,
  positionsOnPage,
  soundLabel,
  stepAtClipTick,
  stepGestureEdit,
  stepPages,
  toggleStep,
} from '../drums/steps';
import { clipLoopPlan, clipTickAtSongTick } from '../piano-roll/clips';
import { tickOfProven } from '../arrange/geometry';
import {
  clearDrumBar,
  clearDrumClip,
  clearDrumRow,
  clipboardKeyOf,
  clipboardWords,
  copyDrumAll,
  copyDrumBar,
  copyDrumRow,
  duplicateDrumBar,
  pasteDrumHits,
  renderClipboardError,
} from '../editing/clipboard';
import { screenShortcutsApply, spaceTogglesTransport } from '../state/keyboard-guard';
import type { HandPoint } from '../state/touch-gestures';
import { pointDistance, TAP_STILL_PIXELS } from '../state/touch-gestures';
import type { ContextItem } from './editing-shell';
import { useEditing } from './editing-shell';
import { focusStandingOf, overlayStandingNow } from './keyboard-standing';
import styles from './drum-sequencer.module.css';
import { ToolbarSelection } from './compact-controls';
import { Brush, Drum, Grid2x2, Plus, Ruler } from 'lucide-react';
import type { EditorNotice } from './piano-roll';

/**
 * The drum step sequencer: one pattern as real buttons, every
 * gesture one domain command, and no rule of its own. The grid, what
 * a cell holds, paint and erase, paging, and keyboard focus are the
 * pure drums modules; this component turns pointers and keys into
 * those readings and states refusals in their words. A drag previews
 * the edit it would commit and commits it once on release, Escape
 * discards it, and the playing step is lit straight in the DOM per
 * frame, never held in React state.
 *
 * The grid is a reading over a domain that allows any tick: hits off
 * the stated resolution are marked in the step they fall in and
 * listed under the grid, kept through every gesture and deletable one
 * at a time, and a custom velocity or a stack states itself on its
 * cell. The kit here is the clip frame's temporary sound, not the
 * project's (ADR 0031): switching it tries the other kit for hit
 * audition and clip-only playback alone - no command, no undo step,
 * no autosave - and the project's kit changes only on the drum
 * track, in Song. The sampled kit is fetched and judged by the
 * core's contract and refused by name whichever kit the project
 * holds, and swing stays the song's, a project command delaying odd
 * sixteenths on every track, labeled so. Looping a
 * pattern loops a placement of it through the one transport; an
 * unplaced pattern is offered a placement, never a shadow project.
 */

/** Which pattern the editor holds, through which placement. */
export type DrumSession = {
  readonly clip: Identifier;
  readonly placement: Option<Identifier>;
};

/**
 * A paint or erase drag in flight, or none. The hand and its
 * landing stand in it (ADR 0042): a mouse paints a run, a finger
 * writes the one step it tapped, and only where its release proves
 * it tapped rather than swiped.
 */
type Gesture =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'steps';
      readonly mode: GestureMode;
      readonly cells: readonly StepCell[];
      readonly hand: 'touch' | 'fine';
      readonly pointerId: number;
      readonly origin: HandPoint;
    };

/**
 * The sampled kit as the screen may state it: not asked for, loading,
 * standing whole, or refused in the core's words, sample by sample.
 */
type KitSamples =
  | { readonly kind: 'synth' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready' }
  | { readonly kind: 'refused'; readonly message: string };

/** Brush names as shown, level first and erase last. */
const BRUSHES: readonly { readonly brush: StepBrush; readonly label: string }[] = [
  { brush: 'normal', label: 'Normal' },
  { brush: 'accent', label: 'Accent' },
  { brush: 'ghost', label: 'Ghost' },
  { brush: 'erase', label: 'Erase' },
];

/** What one cell states to a screen reader and a test alike. */
const cellStateName = (
  view: ReturnType<typeof cellView>,
): 'empty' | HitLevel | 'custom' | 'multiple' =>
  view.state.kind === 'hit' ? view.state.level : view.state.kind;

/** One hit as the off-grid list states it: sound, tick, velocity. */
const hitLabel = (hit: DrumHit): string =>
  `${soundLabel(hit.sound)} tick ${String(hit.start)} v${String(hit.velocity)}`;

/** Props: the project, the session, and the studio's effects. */
export type DrumSequencerProps = {
  readonly project: Project;
  readonly clip: DrumClip;
  readonly session: DrumSession;
  readonly player: Player;
  readonly temporaryKit: DrumKit;
  readonly onTemporaryKit: (kit: DrumKit) => void;
  readonly onCommand: (command: Command) => 'accepted' | 'refused';
  readonly onNotice: (notice: EditorNotice) => void;
  readonly onSession: (session: DrumSession) => void;
  readonly onClose: () => void;
  readonly onNewClip: () => void;
  readonly onTogglePlay: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
};

/**
 * The step sequencer for one pattern.
 *
 * @param props - Project, session, player, and effects.
 * @returns The editor screen.
 */
export const DrumSequencer = (props: DrumSequencerProps) => {
  const { project, clip, player } = props;
  const editing = useEditing();
  const signature = project.timeSignature;
  const [resolution, setResolution] = useState<StepResolution>('sixteenth');
  const [brush, setBrush] = useState<StepBrush>('normal');
  const [page, setPage] = useState(0);
  const [gesture, setGesture] = useState<Gesture>({ kind: 'none' });
  const [focus, setFocus] = useState<CellFocus>({ soundIndex: 0, step: 0 });
  const [swingPreview, setSwingPreview] = useState<number | undefined>(undefined);
  const [samples, setSamples] = useState<KitSamples>({ kind: 'synth' });
  const grid = useRef<HTMLDivElement>(null);
  const [rightPress, setRightPress] = useState<
    | {
        readonly sound: DrumSound;
        readonly tick: Tick;
        readonly xPixels: number;
        readonly yPixels: number;
      }
    | undefined
  >(undefined);
  const [rightAnswered, setRightAnswered] = useState<'answered' | 'open'>('open');

  const plan = clipLoopPlan(project, clip, props.session.placement);
  const pages = stepPages(clip);
  const heldPage = Math.min(Math.max(0, page), pages.length - 1);
  const pageShape = pages[heldPage];
  const positions = positionsOnPage(signature, clip, resolution, heldPage);
  const preview =
    gesture.kind === 'steps'
      ? stepGestureEdit(signature, clip, gesture.mode, gesture.cells)
      : O.none;
  const shown = O.isSome(preview) ? preview.value.clip : clip;
  const offGrid = offGridHits(shown, resolution);
  const firstStep = positions[0]?.step ?? 0;
  const lastStep = positions[positions.length - 1]?.step ?? 0;
  const swing = swingPreview ?? project.swing;

  useEffect(() => {
    // The sampled kit judged where the temporary sound states it,
    // whichever kit the project holds: fetched once, kept by the
    // player module, refused by name. Nothing here is project data;
    // audition and clip playback are what refuse. A kit switched
    // away from while the samples travel states nothing late.
    if (props.temporaryKit === 'electronic') {
      setSamples({ kind: 'synth' });
      return undefined;
    }
    const stopped = new AbortController();
    setSamples({ kind: 'loading' });
    void loadAcousticKit().then((kit) => {
      if (!stopped.signal.aborted) {
        setSamples(
          E.isLeft(kit) ? { kind: 'refused', message: kit.left } : { kind: 'ready' },
        );
      }
    });
    return () => {
      stopped.abort();
    };
  }, [props.temporaryKit]);

  useEffect(() => {
    const stopped = new AbortController();
    /**
     * One frame, straight to the DOM: the step the playhead stands
     * in lit down its column, never React state. A step off this
     * page lights nothing; the page never jumps under a hand.
     */
    const draw = (lit: number | undefined): void => {
      if (stopped.signal.aborted) {
        return;
      }
      const preview = player.clipAuditionTick();
      const tick = O.isSome(preview) ? preview : clipTickAtSongTick(plan, player.currentTick());
      const step = O.isSome(tick)
        ? stepAtClipTick(signature, clip, resolution, tick.value)
        : O.none;
      const next = O.isSome(step) ? step.value : undefined;
      if (next !== lit && grid.current !== null) {
        grid.current
          .querySelectorAll('[data-playing="true"]')
          .forEach((element) => {
            element.removeAttribute('data-playing');
          });
        if (next !== undefined) {
          grid.current
            .querySelectorAll(`[data-step-col="${String(next)}"]`)
            .forEach((element) => {
              element.setAttribute('data-playing', 'true');
            });
        }
      }
      requestAnimationFrame(() => {
        draw(next);
      });
    };
    requestAnimationFrame(() => {
      draw(undefined);
    });
    return () => {
      stopped.abort();
    };
  });

  useEffect(() => {
    if (gesture.kind === 'none') {
      return undefined;
    }
    /**
     * A pointer released anywhere: the drag's one command, once.
     * A finger that travelled past stillness was a swipe the grid
     * had no scroll left to claim, and writes nothing; a finger
     * that tapped sounds its step here, on the release, never on a
     * landing a second finger might have spent (ADR 0042).
     */
    const up = (event: PointerEvent): void => {
      if (event.pointerId !== gesture.pointerId) {
        return;
      }
      setGesture({ kind: 'none' });
      if (
        gesture.hand === 'touch' &&
        pointDistance(gesture.origin, { xPixels: event.clientX, yPixels: event.clientY }) >
          TAP_STILL_PIXELS
      ) {
        return;
      }
      if (O.isSome(preview)) {
        props.onCommand(preview.value.command);
        const cell = gesture.cells[0];
        if (gesture.hand === 'touch' && gesture.mode.kind === 'paint' && cell !== undefined) {
          audition(cell.sound, gesture.mode.level);
        }
      }
    };
    /**
     * A pointer taken away - a phone swipe the browser claimed for
     * scrolling the grid, above all: the gesture is discarded whole,
     * never committed, so scrolling across the steps writes nothing.
     */
    const cancel = (): void => {
      setGesture({ kind: 'none' });
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  });

  /** Sounds one drum through the temporary kit, a refusal stated. */
  const audition = (sound: DrumSound, level: HitLevel): void => {
    void player.auditionDrum(props.temporaryKit, sound, levelVelocity(level)).then((done) => {
      if (E.isLeft(done)) {
        props.onNotice({ kind: 'error', message: done.left });
      }
    });
  };

  /** One pure edit committed where it changes anything. */
  const commit = (edit: Option<{ readonly command: Command }>): void => {
    if (O.isSome(edit)) {
      props.onCommand(edit.value.command);
    }
  };

  /** One fragment copied, or its refusal stated. */
  const copyFragment = (fragment: ReturnType<typeof copyDrumBar>): void => {
    if (E.isLeft(fragment)) {
      props.onNotice({ kind: 'error', message: renderClipboardError(fragment.left) });
      return;
    }
    editing.onClipboard(fragment.right);
    props.onNotice({ kind: 'info', message: `Copied ${clipboardWords(fragment.right)}.` });
  };

  /** One bar cut: held only where the clearing was accepted, one undo step. */
  const cutBar = (barIndex: number): void => {
    const fragment = copyDrumBar(signature, clip, barIndex);
    if (E.isLeft(fragment)) {
      props.onNotice({ kind: 'error', message: renderClipboardError(fragment.left) });
      return;
    }
    const cleared = clearDrumBar(signature, clip, barIndex);
    if (O.isSome(cleared) && props.onCommand(cleared.value.command) === 'accepted') {
      editing.onClipboard(fragment.right);
    }
  };

  /**
   * The held hits pasted: a bar fragment at the bar pointed at, a row
   * or a whole pattern at the clip start, as the fragment's own anchor
   * states. Whole or refused.
   */
  const pasteHits = (barIndex: number): void => {
    const at =
      editing.clipboard.kind === 'drum-hits' && editing.clipboard.anchor === 'bar'
        ? tickOfProven(barIndex * barTicks(signature))
        : tickOfProven(0);
    const edit = pasteDrumHits(signature, clip, editing.clipboard, at);
    if (E.isLeft(edit)) {
      props.onNotice({ kind: 'error', message: renderClipboardError(edit.left) });
      return;
    }
    props.onCommand(edit.right.command);
  };

  /** One bar again in the next, or the refusal where no next bar stands. */
  const duplicateBar = (barIndex: number): void => {
    const edit = duplicateDrumBar(signature, clip, barIndex);
    if (E.isLeft(edit)) {
      props.onNotice({ kind: 'error', message: renderClipboardError(edit.left) });
      return;
    }
    props.onCommand(edit.right.command);
  };

  /**
   * One step's verbs (ADR 0032): its bar, its sound's row, and the
   * pattern whole. The grid holds no selection - a step is a button,
   * not a marquee - so the fragment a hand copies is the musical one
   * it pointed into, stated in the item itself.
   */
  const stepItems = (sound: DrumSound, tick: Tick): readonly ContextItem[] => {
    const barIndex = Math.floor(tick / barTicks(signature));
    const bar = String(barIndex + 1);
    return [
      { kind: 'action', label: `Cut bar ${bar}`, shortcut: 'Ctrl/Cmd+X', onSelect: () => { cutBar(barIndex); } },
      { kind: 'action', label: `Copy bar ${bar}`, shortcut: 'Ctrl/Cmd+C', onSelect: () => { copyFragment(copyDrumBar(signature, clip, barIndex)); } },
      {
        kind: 'action',
        label: 'Paste hits',
        shortcut: 'Ctrl/Cmd+V',
        standing: editing.clipboard.kind === 'drum-hits' ? 'enabled' : 'disabled',
        onSelect: () => { pasteHits(barIndex); },
      },
      { kind: 'action', label: `Duplicate bar ${bar} to the next`, shortcut: 'Ctrl/Cmd+D', onSelect: () => { duplicateBar(barIndex); } },
      { kind: 'action', label: `Clear bar ${bar}`, onSelect: () => { commit(clearDrumBar(signature, clip, barIndex)); } },
      { kind: 'rule' },
      { kind: 'action', label: `Copy ${soundLabel(sound)} row`, onSelect: () => { copyFragment(copyDrumRow(clip, sound)); } },
      { kind: 'action', label: `Clear ${soundLabel(sound)} row`, onSelect: () => { commit(clearDrumRow(clip, sound)); } },
      { kind: 'rule' },
      { kind: 'action', label: 'Copy all hits', onSelect: () => { copyFragment(copyDrumAll(clip)); } },
      { kind: 'action', label: 'Clear pattern', onSelect: () => { commit(clearDrumClip(clip)); } },
    ];
  };

  useEffect(() => {
    /**
     * A right press released: the menu, where the press never became
     * the erase drag it also could have been. The platform's own
     * context menu event arrives before the release on one system and
     * after it on another, so the gesture decides here and that event
     * is answered, never obeyed twice.
     */
    const up = (event: PointerEvent): void => {
      const press = rightPress;
      if (event.button !== 2 || press === undefined) {
        return;
      }
      setRightPress(undefined);
      setRightAnswered('answered');
      if (gesture.kind === 'none') {
        editing.openMenuAt(press.xPixels, press.yPixels, 'Drum step', stepItems(press.sound, press.tick));
      }
    };
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointerup', up);
    };
  });

  /** A page or resolution stated: focus back to its first step. */
  const showPage = (nextPage: number, nextResolution: StepResolution): void => {
    const held = Math.min(Math.max(0, nextPage), pages.length - 1);
    setPage(held);
    setResolution(nextResolution);
    setGesture({ kind: 'none' });
    setFocus({
      soundIndex: focus.soundIndex,
      step: positionsOnPage(signature, clip, nextResolution, held)[0]?.step ?? 0,
    });
  };

  /** Focus moved in data and in the DOM, to the cell it names. */
  const focusCell = (next: CellFocus): void => {
    setFocus(next);
    const sound = DRUM_SOUNDS[next.soundIndex];
    grid.current
      ?.querySelector<HTMLElement>(`[data-cell="${String(sound)}:${String(next.step)}"]`)
      ?.focus();
  };

  /** The clip tick a step of this page stands at, where it stands. */
  const tickOfStep = (step: number): Tick | undefined =>
    positions.find((position) => position.step === step)?.tick;

  useEffect(() => {
    /**
     * The keyboard: space plays, undo and redo pass through, Escape
     * discards a drag, and on a step the arrows walk the grid, X, A,
     * and G strike normal, accent, and ghost, Delete erases, and
     * Enter toggles with the brush through the button itself. Fields
     * are never intercepted, so the swing slider keeps its arrows.
     */
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target;
      const standing = focusStandingOf(event.target);
      const overlay = overlayStandingNow();
      if (!screenShortcutsApply(standing, overlay)) {
        return;
      }
      const command = event.metaKey || event.ctrlKey;
      const onCell = target instanceof HTMLElement && target.dataset['cell'] !== undefined;
      if (event.key === ' ' && !command && spaceTogglesTransport(standing, overlay)) {
        event.preventDefault();
        props.onTogglePlay();
        return;
      }
      if (command && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          props.onRedo();
        } else {
          props.onUndo();
        }
        return;
      }
      if (command && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        props.onRedo();
        return;
      }
      const clipboardKey = clipboardKeyOf(event.key, command ? 'command' : 'none');
      if (clipboardKey !== 'none' && clipboardKey !== 'select-all') {
        // The bar the focused step stands in, as the step's menu
        // states it; the pattern's first bar where no step stands.
        const tick = tickOfStep(focus.step);
        const barIndex = tick === undefined ? 0 : Math.floor(tick / barTicks(signature));
        event.preventDefault();
        if (clipboardKey === 'copy') {
          copyFragment(copyDrumBar(signature, clip, barIndex));
        } else if (clipboardKey === 'cut') {
          cutBar(barIndex);
        } else if (clipboardKey === 'paste') {
          pasteHits(barIndex);
        } else {
          duplicateBar(barIndex);
        }
        return;
      }
      if (event.key === 'Escape') {
        // A drag standing is discarded first; an idle editor closes.
        if (gesture.kind === 'none') {
          props.onClose();
        } else {
          setGesture({ kind: 'none' });
        }
        return;
      }
      if (!onCell || command || event.altKey) {
        return;
      }
      const sound = DRUM_SOUNDS[focus.soundIndex];
      const tick = tickOfStep(focus.step);
      const moves: Readonly<Record<string, 'left' | 'right' | 'up' | 'down' | 'home' | 'end'>> = {
        ArrowLeft: 'left',
        ArrowRight: 'right',
        ArrowUp: 'up',
        ArrowDown: 'down',
        Home: 'home',
        End: 'end',
      };
      const move = moves[event.key];
      if (move !== undefined) {
        event.preventDefault();
        focusCell(moveCellFocus(focus, move, { firstStep, lastStep }));
        return;
      }
      if (sound === undefined || tick === undefined) {
        return;
      }
      const levels: Readonly<Record<string, HitLevel>> = {
        x: 'normal',
        a: 'accent',
        g: 'ghost',
      };
      const level = levels[event.key.toLowerCase()];
      if (level !== undefined) {
        event.preventDefault();
        commit(stepGestureEdit(signature, clip, { kind: 'paint', level }, [{ sound, tick }]));
        audition(sound, level);
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        commit(stepGestureEdit(signature, clip, { kind: 'erase' }, [{ sound, tick }]));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  });

  /**
   * The temporary kit restated, screen state only: hit audition and
   * the frame's clip playback follow it, and no command is stated,
   * so the project, its history, and its autosave stand untouched.
   */
  const setKit = (kit: DrumKit): void => {
    if (kit !== props.temporaryKit) {
      props.onTemporaryKit(kit);
    }
  };

  /** Swing committed once a slider gesture ends, not per pixel. */
  const commitSwing = (): void => {
    if (swingPreview === undefined) {
      return;
    }
    const parsed = parseSwing(swingPreview);
    setSwingPreview(undefined);
    if (E.isRight(parsed) && parsed.right !== project.swing) {
      props.onCommand({ kind: 'set-swing', swing: parsed.right });
    }
  };

  const kitText =
    samples.kind === 'loading'
      ? 'samples loading'
      : samples.kind === 'ready'
        ? '12 samples'
        : samples.kind === 'refused'
          ? 'samples refused'
          : 'synthesized';

  return (
    <section
      className={styles['editor']}
      aria-label={`Drum step sequencer, clip ${clip.id}`}
      data-drum-sequencer={clip.id}
      data-hit-count={shown.hits.length}
      data-resolution={resolution}
      data-temporary-kit={props.temporaryKit}
      data-swing={project.swing}
      data-page={heldPage}
    >
      <div className={styles['bar']} role="toolbar" aria-label="Drum pattern">
        <label className={styles['field']}>
          Pattern
          <select
            className={styles['select']}
            data-field="clip"
            value={clip.id}
            onChange={(event) => {
              const next = drumClips(project).find((c) => c.id === event.currentTarget.value);
              if (next !== undefined) {
                const nextPlan = clipLoopPlan(project, next, O.none);
                props.onSession({
                  clip: next.id,
                  placement:
                    nextPlan.kind === 'placed' ? O.some(nextPlan.placement.id) : O.none,
                });
              }
            }}
          >
            {drumClips(project).map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} / {String(c.bars)} bar{c.bars === 1 ? '' : 's'}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`} data-action="new-clip" aria-label="New pattern" title="New pattern" onClick={props.onNewClip}>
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
              const edit = resizeDrumClipBars(signature, clip, bars.right);
              if (E.isLeft(edit)) {
                props.onNotice({ kind: 'error', message: renderDrumBarsError(edit.left) });
              } else {
                props.onCommand(edit.right.command);
              }
            }
          }}
        />
        <span className={styles['divider']} aria-hidden="true" />
        <span className={styles['field']}>Temporary kit, not saved</span>
        <ToolbarSelection
          label="Temporary kit, not saved"
          icon={<Drum size={15} aria-hidden="true" />}
          value={props.temporaryKit}
          options={[
            { value: 'acoustic', label: 'Acoustic', compact: 'Ac', action: 'kit-acoustic' },
            { value: 'electronic', label: 'Electronic', compact: 'El', action: 'kit-electronic' },
          ]}
          onValue={setKit}
        />
        <span className={styles['readout']} data-kit-status={samples.kind}>
          {kitText}
        </span>
      </div>

      <div className={styles['bar']} role="toolbar" aria-label="Steps">
        <ToolbarSelection
          label="Brush"
          icon={<Brush size={15} aria-hidden="true" />}
          value={brush}
          options={BRUSHES.map((entry) => ({
            value: entry.brush,
            label: entry.label,
            mark: ['data-brush', entry.brush] as const,
          }))}
          onValue={setBrush}
        />
        <span className={styles['divider']} aria-hidden="true" />
        <ToolbarSelection
          label="Grid"
          icon={<Grid2x2 size={15} aria-hidden="true" />}
          value={resolution}
          options={[
            { value: 'sixteenth', label: '1/16', action: 'steps-16' },
            { value: 'thirty-second', label: '1/32', action: 'steps-32' },
          ]}
          onValue={(next) => {
            showPage(heldPage, next);
          }}
        />
        <span className={styles['divider']} aria-hidden="true" />
        <button
          type="button"
          className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`}
          data-action="page-prev"
          aria-label="Previous bars"
          disabled={heldPage === 0}
          onClick={() => {
            showPage(heldPage - 1, resolution);
          }}
        >
          -
        </button>
        <span className={styles['readout']} data-page-label="true">
          {pageShape === undefined
            ? ''
            : pageShape.bars === 1
              ? `Bar ${String(pageShape.firstBar)} of ${String(clip.bars)}`
              : `Bars ${String(pageShape.firstBar)}-${String(pageShape.firstBar + pageShape.bars - 1)} of ${String(clip.bars)}`}
        </span>
        <button
          type="button"
          className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`}
          data-action="page-next"
          aria-label="Next bars"
          disabled={heldPage >= pages.length - 1}
          onClick={() => {
            showPage(heldPage + 1, resolution);
          }}
        >
          +
        </button>
        <span className={styles['divider']} aria-hidden="true" />
        <label className={styles['field']}>
          Swing (song)
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            data-field="swing"
            value={swing}
            onChange={(event) => {
              setSwingPreview(Number(event.currentTarget.value));
            }}
            onPointerUp={commitSwing}
            onKeyUp={commitSwing}
            onBlur={commitSwing}
          />
          <span className={styles['readout']} data-swing-value={swing}>
            {String(swing)}
          </span>
        </label>
      </div>

      {samples.kind === 'refused' ? (
        <p className={styles['refusal']} role="alert" data-kit-refusal="true">
          Acoustic kit refused, nothing substituted: {samples.message}
        </p>
      ) : null}
      {plan.kind === 'unplaced' ? (
        <p className={styles['status']}>Not placed yet.</p>
      ) : null}

      <div
        className={resolution === 'sixteenth' ? styles['grid16'] : styles['grid32']}
        ref={grid}
        role="group"
        aria-label={`${clip.id} steps, ${resolution === 'sixteenth' ? 'sixteenths' : 'thirty-seconds'}`}
        onContextMenu={(event) => {
          event.preventDefault();
        }}
      >
        <div className={styles['row']} aria-hidden="true">
          <span className={styles['corner']} />
          {positions.map((position) => (
            <span
              key={position.step}
              className={
                position.emphasis === 'bar' ? styles['stepNumberBar'] : styles['stepNumber']
              }
              data-step-col={position.step}
            >
              {resolution === 'sixteenth' || position.stepInBar % 2 === 0
                ? String(position.stepInBar + 1)
                : ''}
            </span>
          ))}
        </div>
        {DRUM_SOUNDS.map((sound, soundIndex) => (
          <div key={sound} className={styles['row']} data-row-sound={sound}>
            <button
              type="button"
              className={styles['sound']}
              data-audition={sound}
              aria-label={`Audition ${soundLabel(sound)}`}
              onClick={() => {
                audition(sound, brush === 'erase' ? 'normal' : brush);
              }}
            >
              {soundLabel(sound)}
            </button>
            {positions.map((position) => {
              const view = cellView(shown, sound, position, resolution);
              const state = cellStateName(view);
              return (
                <button
                  key={position.step}
                  type="button"
                  className={[
                    styles['step'],
                    styles[`emphasis-${position.emphasis}`],
                  ].join(' ')}
                  data-cell={`${sound}:${String(position.step)}`}
                  data-sound={sound}
                  data-step={position.step}
                  data-step-col={position.step}
                  data-tick={position.tick}
                  data-state={state}
                  data-off-grid={view.offGrid.length}
                  tabIndex={
                    focus.soundIndex === soundIndex && focus.step === position.step ? 0 : -1
                  }
                  aria-pressed={state !== 'empty'}
                  aria-label={`${soundLabel(sound)}, bar ${String(position.bar)} step ${String(position.stepInBar + 1)}, ${
                    view.state.kind === 'hit'
                      ? view.state.level === 'custom'
                        ? `velocity ${String(view.state.velocity)}`
                        : view.state.level
                      : view.state.kind === 'multiple'
                        ? `${String(view.state.hits.length)} stacked hits`
                        : 'empty'
                  }${view.offGrid.length > 0 ? `, ${String(view.offGrid.length)} off grid` : ''}`}
                  onFocus={() => {
                    setFocus({ soundIndex, step: position.step });
                  }}
                  onPointerDown={(event) => {
                    if (!event.isPrimary) {
                      // A second finger spends the press whole: no
                      // step previewed under the first is committed,
                      // and this landing writes none of its own.
                      setGesture({ kind: 'none' });
                      return;
                    }
                    if (event.button !== 0 && event.button !== 2) {
                      return;
                    }
                    event.preventDefault();
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                      event.currentTarget.releasePointerCapture(event.pointerId);
                    }
                    event.currentTarget.focus();
                    if (event.button === 2) {
                      // Not a gesture yet: a right press is a menu, a
                      // right drag the erase it always was, and only
                      // the release knows which (ADR 0032).
                      setRightAnswered('open');
                      setRightPress({
                        sound,
                        tick: position.tick,
                        xPixels: event.clientX,
                        yPixels: event.clientY,
                      });
                      return;
                    }
                    const mode: GestureMode = gestureModeFor(clip, sound, position.tick, brush);
                    setGesture({
                      kind: 'steps',
                      mode,
                      cells: [{ sound, tick: position.tick }],
                      hand: event.pointerType === 'touch' ? 'touch' : 'fine',
                      pointerId: event.pointerId,
                      origin: { xPixels: event.clientX, yPixels: event.clientY },
                    });
                    if (mode.kind === 'paint' && event.pointerType !== 'touch') {
                      audition(sound, mode.level);
                    }
                  }}
                  data-long-press-menu="true"
                  onContextMenu={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (rightAnswered === 'answered') {
                      setRightAnswered('open');
                      return;
                    }
                    if (rightPress === undefined) {
                      // No pointer stood here: the ContextMenu key,
                      // answered at the step itself.
                      editing.openMenu(event, 'Drum step', stepItems(sound, position.tick));
                    }
                  }}
                  onPointerEnter={(event) => {
                    if (event.pointerType === 'touch') {
                      // A finger writes one step; a run is the mouse's
                      // drag, and a swipe here is the grid's scroll.
                      return;
                    }
                    const press = rightPress;
                    if (
                      press !== undefined &&
                      gesture.kind === 'none' &&
                      (press.sound !== sound || press.tick !== position.tick)
                    ) {
                      setGesture({
                        kind: 'steps',
                        mode: { kind: 'erase' },
                        cells: [
                          { sound: press.sound, tick: press.tick },
                          { sound, tick: position.tick },
                        ],
                        hand: 'fine',
                        pointerId: event.pointerId,
                        origin: { xPixels: press.xPixels, yPixels: press.yPixels },
                      });
                      return;
                    }
                    if (
                      gesture.kind === 'steps' &&
                      !gesture.cells.some(
                        (cell) => cell.sound === sound && cell.tick === position.tick,
                      )
                    ) {
                      setGesture({
                        ...gesture,
                        cells: [...gesture.cells, { sound, tick: position.tick }],
                      });
                    }
                  }}
                  onClick={(event) => {
                    // A pointer gesture already committed on release;
                    // a click with no detail is the keyboard's Enter.
                    if (event.detail === 0) {
                      const mode = gestureModeFor(clip, sound, position.tick, brush);
                      commit(toggleStep(signature, clip, sound, position.tick, brush));
                      if (mode.kind === 'paint') {
                        audition(sound, mode.level);
                      }
                    }
                  }}
                >
                  {view.state.kind === 'hit' && view.state.level === 'custom' ? (
                    <span className={styles['custom']}>{String(view.state.velocity)}</span>
                  ) : view.state.kind === 'multiple' ? (
                    <span className={styles['custom']}>{String(view.state.hits.length)}x</span>
                  ) : (
                    <span className={styles[`led-${state}`]} aria-hidden="true" />
                  )}
                  {view.offGrid.length > 0 ? (
                    <span className={styles['offDot']} aria-hidden="true" />
                  ) : null}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {offGrid.length > 0 ? (
        <div className={styles['offGrid']} data-off-grid-list={offGrid.length}>
          <span className={styles['readout']}>
            {String(offGrid.length)} off the {resolution === 'sixteenth' ? '1/16' : '1/32'} grid,
            kept:
          </span>
          {offGrid.map((hit, index) => (
            <button
              key={`${hitLabel(hit)}-${String(index)}`}
              type="button"
              className={styles['chip']}
              data-delete-hit={hitLabel(hit)}
              aria-label={`Delete ${hitLabel(hit)}`}
              onClick={() => {
                commit(deleteHit(clip, hit));
              }}
            >
              {hitLabel(hit)} x
            </button>
          ))}
        </div>
      ) : null}

      <p className={styles['help']}>
        Drag paints, right drag erases, right-click states the bar's verbs. Enter toggles, X/A/G level, Delete erases, arrows move.
        Space plays.
      </p>
    </section>
  );
};
