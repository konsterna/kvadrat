'use client';

import type { LoopSetting } from '@kvadrat/audio-core/transport';
import type { Command } from '@kvadrat/domain/commands';
import type { DrumKit, DrumSound } from '@kvadrat/domain/music';
import { DRUM_SOUNDS } from '@kvadrat/domain/music';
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
  drumTrack,
  freeDrumPlacementFor,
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
  StepPosition,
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
import { freshIdentifier } from '../state/editor-state';
import { screenShortcutsApply, spaceTogglesTransport } from '../state/keyboard-guard';
import { focusStandingOf, overlayStandingNow } from './keyboard-standing';
import styles from './drum-sequencer.module.css';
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
 * cell. Kit and swing are project commands like any edit - the kit
 * never changes the pattern, the sampled kit is fetched and judged by
 * the core's contract and refused by name, and swing is the song's,
 * delaying odd sixteenths on every track, labeled so. Looping a
 * pattern loops a placement of it through the one transport; an
 * unplaced pattern is offered a placement, never a shadow project.
 */

/** Which pattern the editor holds, through which placement. */
export type DrumSession = {
  readonly clip: Identifier;
  readonly placement: Option<Identifier>;
};

/** A paint or erase drag in flight, or none. */
type Gesture =
  | { readonly kind: 'none' }
  | { readonly kind: 'steps'; readonly mode: GestureMode; readonly cells: readonly StepCell[] };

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
  readonly onCommand: (command: Command) => 'accepted' | 'refused';
  readonly onNotice: (notice: EditorNotice) => void;
  readonly onSession: (session: DrumSession) => void;
  readonly onClose: () => void;
  readonly onNewClip: () => void;
  readonly onLoop: (loop: LoopSetting) => void;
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
  const signature = project.timeSignature;
  const [resolution, setResolution] = useState<StepResolution>('sixteenth');
  const [brush, setBrush] = useState<StepBrush>('normal');
  const [page, setPage] = useState(0);
  const [gesture, setGesture] = useState<Gesture>({ kind: 'none' });
  const [focus, setFocus] = useState<CellFocus>({ soundIndex: 0, step: 0 });
  const [swingPreview, setSwingPreview] = useState<number | undefined>(undefined);
  const [samples, setSamples] = useState<KitSamples>({ kind: 'synth' });
  const grid = useRef<HTMLDivElement>(null);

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
    // The sampled kit judged where the project states it: fetched
    // once, kept by the player module, refused by name. The project
    // data is the user's either way; playback is what refuses.
    if (project.drumKit === 'electronic') {
      setSamples({ kind: 'synth' });
      return;
    }
    setSamples({ kind: 'loading' });
    void loadAcousticKit().then((kit) => {
      setSamples(
        E.isLeft(kit) ? { kind: 'refused', message: kit.left } : { kind: 'ready' },
      );
    });
  }, [project.drumKit]);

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
      const tick = clipTickAtSongTick(plan, player.currentTick());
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
    /** A pointer released anywhere: the drag's one command, once. */
    const up = (): void => {
      setGesture({ kind: 'none' });
      if (O.isSome(preview)) {
        props.onCommand(preview.value.command);
      }
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  });

  /** Sounds one drum through the project kit, a refusal stated. */
  const audition = (sound: DrumSound, level: HitLevel): void => {
    void player.auditionDrum(sound, levelVelocity(level)).then((done) => {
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
      if (event.key === 'Escape') {
        setGesture({ kind: 'none' });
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

  /** The kit restated as project data, one undoable command. */
  const setKit = (kit: DrumKit): void => {
    if (kit !== project.drumKit) {
      props.onCommand({ kind: 'set-drum-kit', drumKit: kit });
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

  /** Places an unplaced pattern in the first free gap, one command. */
  const place = (): void => {
    if (O.isNone(drumTrack(project))) {
      props.onNotice({
        kind: 'error',
        message: 'This song holds no drum track, so the pattern has nowhere to stand.',
      });
      return;
    }
    const found = freeDrumPlacementFor(project, clip, freshIdentifier(project, clip.id));
    if (O.isNone(found)) {
      props.onNotice({
        kind: 'error',
        message: 'The drum track holds this pattern whole at no bar line. Place it in Arrange.',
      });
      return;
    }
    if (props.onCommand({ kind: 'place-clip', placement: found.value }) === 'accepted') {
      props.onSession({ clip: clip.id, placement: O.some(found.value.id) });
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

  /** Whether a step stands outside the placed window, dimmed not hidden. */
  const outsideWindow = (position: StepPosition): boolean =>
    plan.kind === 'placed' &&
    (position.tick < plan.clipWindow.start || position.tick >= plan.clipWindow.end);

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
      data-kit={project.drumKit}
      data-swing={project.swing}
      data-page={heldPage}
    >
      <div className={styles['bar']} role="toolbar" aria-label="Drum pattern">
        <button type="button" className={styles['key']} data-action="back" onClick={props.onClose}>
          Arrange
        </button>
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
        <button type="button" className={styles['key']} data-action="new-clip" onClick={props.onNewClip}>
          New pattern
        </button>
        <label className={styles['field']}>
          Bars
          <select
            className={styles['select']}
            data-field="bars"
            value={clip.bars}
            onChange={(event) => {
              const bars = parseBarCount(Number(event.currentTarget.value));
              if (E.isRight(bars)) {
                const edit = resizeDrumClipBars(signature, clip, bars.right);
                if (E.isLeft(edit)) {
                  props.onNotice({ kind: 'error', message: renderDrumBarsError(edit.left) });
                } else {
                  props.onCommand(edit.right.command);
                }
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
            Loop pattern
          </button>
        ) : (
          <button type="button" className={styles['keyWarn']} data-action="place-clip" onClick={place}>
            Place pattern
          </button>
        )}
        <span className={styles['divider']} aria-hidden="true" />
        <span className={styles['field']}>Kit</span>
        <button
          type="button"
          className={styles['key']}
          data-action="kit-acoustic"
          aria-pressed={project.drumKit === 'acoustic'}
          onClick={() => {
            setKit('acoustic');
          }}
        >
          Acoustic
        </button>
        <button
          type="button"
          className={styles['key']}
          data-action="kit-electronic"
          aria-pressed={project.drumKit === 'electronic'}
          onClick={() => {
            setKit('electronic');
          }}
        >
          Electronic
        </button>
        <span className={styles['readout']} data-kit-status={samples.kind}>
          {kitText}
        </span>
      </div>

      <div className={styles['bar']} role="toolbar" aria-label="Steps">
        {BRUSHES.map((entry) => (
          <button
            key={entry.brush}
            type="button"
            className={styles['key']}
            data-brush={entry.brush}
            aria-pressed={brush === entry.brush}
            onClick={() => {
              setBrush(entry.brush);
            }}
          >
            {entry.label}
          </button>
        ))}
        <span className={styles['divider']} aria-hidden="true" />
        <button
          type="button"
          className={styles['key']}
          data-action="steps-16"
          aria-pressed={resolution === 'sixteenth'}
          onClick={() => {
            showPage(heldPage, 'sixteenth');
          }}
        >
          1/16
        </button>
        <button
          type="button"
          className={styles['key']}
          data-action="steps-32"
          aria-pressed={resolution === 'thirty-second'}
          onClick={() => {
            showPage(heldPage, 'thirty-second');
          }}
        >
          1/32
        </button>
        <span className={styles['divider']} aria-hidden="true" />
        <button
          type="button"
          className={styles['key']}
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
          className={styles['key']}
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
      {plan.kind === 'placed' && plan.coverage === 'placement-window' ? (
        <p className={styles['status']}>
          Placed window only: dimmed steps do not sound in this placement.
        </p>
      ) : plan.kind === 'unplaced' ? (
        <p className={styles['status']}>Unplaced: steps audition, the song does not play them yet.</p>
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
                    outsideWindow(position) ? styles['outside'] : '',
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
                    if (event.button !== 0 && event.button !== 2) {
                      return;
                    }
                    event.preventDefault();
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                      event.currentTarget.releasePointerCapture(event.pointerId);
                    }
                    event.currentTarget.focus();
                    const mode: GestureMode =
                      event.button === 2
                        ? { kind: 'erase' }
                        : gestureModeFor(clip, sound, position.tick, brush);
                    setGesture({ kind: 'steps', mode, cells: [{ sound, tick: position.tick }] });
                    if (mode.kind === 'paint') {
                      audition(sound, mode.level);
                    }
                  }}
                  onPointerEnter={() => {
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
        Drag paints, right drag erases. Enter toggles, X/A/G level, Delete erases, arrows move.
        Space plays.
      </p>
    </section>
  );
};
