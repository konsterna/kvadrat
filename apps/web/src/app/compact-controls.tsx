'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { Check, Gauge, Magnet, Minus, Plus, X } from 'lucide-react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { useState } from 'react';

import type { SnapMode } from '../arrange/geometry';

import {
  selectionPresentation,
  selectionStep,
  TEMPO_MAXIMUM,
  TEMPO_MINIMUM,
  tempoDraftOf,
  zoomControl,
} from '../state/compact-controls';
import styles from './compact-controls.module.css';
import type { ControlStanding, Segment } from './shell';
import { SegmentedControl, ShellDialog } from './shell';
import { useCoarsePointer, useSmallWindow } from './use-window-axes';

/**
 * The compact chrome of ADR 0040: a toolbar selection collapsed to
 * the value standing, the tempo as one readout and a slider, the
 * Song bar's snap as one button and a dialog (ADR 0056), and
 * an inspector as a bottom sheet - the instance inspector as a
 * full modal screen, by that ADR's addendum of 2026-12-26. The
 * judgments of where each shape stands are pure in
 * `state/compact-controls`; this file is the presses, the
 * dialogs, and the sheet. Nothing here knows what a song is.
 */

/** How a pinching surface is zoomed under the hand standing now. */
export const useZoomControl = (): 'pinch' | 'buttons' => zoomControl(useCoarsePointer());

/** One choice of a toolbar selection: a segment, and its compact dress. */
export type ToolbarChoice<Value extends string> = Segment<Value> & {
  /** The value in words, where the value itself is not the word. */
  readonly words?: string;
  /** What the one compact button shows, where the segment is too wide. */
  readonly compact?: ReactNode;
};

/** What a toolbar selection states: its name, its icon, its choices. */
type ToolbarSelectionProps<Value extends string> = {
  readonly label: string;
  readonly value: Value;
  readonly options: readonly ToolbarChoice<Value>[];
  readonly field?: string;
  readonly standing?: ControlStanding;
  readonly icon?: ReactNode;
  /**
   * What a tap does in the small window. Cycling is for view state
   * a press may walk through - snap, a tool, a grid. A choice that
   * edits the music on the way past, a clip's bars above all, opens
   * the dialog on the tap itself, so no intermediate value is ever
   * committed by passing through it.
   */
  readonly tap?: 'cycle' | 'dialog';
  readonly onValue: (value: Value) => void;
};

/**
 * One of many in a toolbar. Wide, it is the connected segmented
 * control of ADR 0030, unchanged. Small, the segments side by side
 * are the width and the wrapped rows a phone cannot afford, so one
 * button stands: the control's icon and the value standing, a tap
 * cycling to the next value (or opening the dialog, where cycling
 * would edit), and the whole list in a dialog on a long press.
 * The long press is the one installed shell of ADR 0039 - the
 * button states `data-long-press-menu`, travel or a scroll cancels
 * it, and the release after it states no click, so opening the
 * dialog never also cycles. A long press alone would not be a
 * route, so the same dialog stands on a right press and on the
 * down arrow, and the arrows beside walk the values; the button's
 * name says all of it. Independent toggles are not this control:
 * an LED toggle is already one press and keeps its shape.
 *
 * @returns The selection, in the shape the size states.
 */
export const ToolbarSelection = <Value extends string>(props: ToolbarSelectionProps<Value>) => {
  const size = useSmallWindow();
  const [dialog, setDialog] = useState<'open' | 'closed'>('closed');
  if (selectionPresentation(size) === 'segmented') {
    return (
      <SegmentedControl
        label={props.label}
        value={props.value}
        options={props.options}
        {...(props.field === undefined ? {} : { field: props.field })}
        {...(props.standing === undefined ? {} : { standing: props.standing })}
        onValue={props.onValue}
      />
    );
  }
  const standing = props.options.find((option) => option.value === props.value);
  const words = standing?.words ?? props.value;
  const tap = props.tap ?? 'cycle';
  /** The values alone, in segment order, for the pure step. */
  const values = props.options.map((option) => option.value);
  /** Arrows: beside walks a cycling selection, down opens the list. */
  const arrows = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setDialog('open');
    } else if (tap === 'cycle' && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      event.preventDefault();
      props.onValue(
        selectionStep(values, props.value, event.key === 'ArrowRight' ? 'next' : 'previous'),
      );
    }
  };
  return (
    <>
      <button
        type="button"
        className={styles['compact']}
        data-compact-selection={props.label}
        data-field={props.field}
        data-value={props.value}
        data-long-press-menu="true"
        aria-haspopup="dialog"
        aria-label={
          tap === 'cycle'
            ? `${props.label}: ${words}. Press for the next, long press, right-click, or the down arrow for every choice`
            : `${props.label}: ${words}. Press for every choice`
        }
        disabled={props.standing === 'disabled'}
        onClick={() => {
          if (tap === 'cycle') {
            props.onValue(selectionStep(values, props.value, 'next'));
          } else {
            setDialog('open');
          }
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          setDialog('open');
        }}
        onKeyDown={arrows}
      >
        {props.icon}
        <span className={styles['compactValue']}>{standing?.compact ?? standing?.label ?? words}</span>
      </button>
      <ShellDialog
        title={props.label}
        description={`Every ${props.label} choice, the one standing marked.`}
        standing={dialog}
        onStanding={setDialog}
      >
        <div className={styles['choices']} role="radiogroup" aria-label={props.label}>
          {props.options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              className={styles['choice']}
              aria-checked={option.value === props.value}
              data-compact-option={option.value}
              data-action={option.action}
              onClick={() => {
                props.onValue(option.value);
                setDialog('closed');
              }}
            >
              <span className={styles['choiceMark']} aria-hidden="true">
                {option.value === props.value ? <Check size={16} aria-hidden="true" /> : null}
              </span>
              {option.label}
            </button>
          ))}
        </div>
      </ShellDialog>
    </>
  );
};

/** What the tempo readout states: the tempo, and the one command route. */
type TempoButtonProps = {
  readonly value: number;
  readonly onValue: (value: number) => void;
};

/**
 * The tempo, at every size and under every hand (ADR 0055,
 * superseding ADR 0040's stepper branch): the number itself is
 * the button, and its dialog holds a slider at the domain's 40
 * to 240, steppers and a field for the exact beat, and the draft
 * stated large. Sliding states a draft and nothing else - no
 * command, no undo step, no autosave per pixel - Done commits
 * the one tempo command, and Cancel, Escape, or the close
 * discards the draft whole. That is the preview-then-commit-once
 * shape the synth sliders already use, with the commit on the
 * word rather than the release, because a dialog owes a way
 * back. The keyboard keeps a route that needs no dialog: the
 * inline stepper this readout replaced stated its keys as
 * separate tab stops, and the closest equivalent on one button
 * is the vertical arrows - up and down step the standing tempo
 * by one beat, committed at once through the same route as
 * Done, the bounds holding as the stepper's disabled keys held
 * them. The dialog's own slider, keys, and field answer the
 * keyboard as they always did.
 *
 * @returns The readout and its dialog.
 */
export const TempoButton = (props: TempoButtonProps) => {
  const [dialog, setDialog] = useState<'open' | 'closed'>('closed');
  const [draft, setDraft] = useState(props.value);
  /** The dialog opened on the tempo standing, never a stale draft. */
  const open = (): void => {
    setDraft(props.value);
    setDialog('open');
  };
  /** The arrows on the readout: one beat, committed at once. */
  const arrows = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
      return;
    }
    event.preventDefault();
    const stepped = tempoDraftOf(props.value + (event.key === 'ArrowUp' ? 1 : -1), props.value);
    if (stepped !== props.value) {
      props.onValue(stepped);
    }
  };
  return (
    <>
      <button
        type="button"
        className={styles['tempo']}
        data-action="bpm"
        data-value={props.value}
        aria-haspopup="dialog"
        aria-label={`Tempo ${String(props.value)} BPM. Press to change it, or step it with the up and down arrows`}
        onClick={open}
        onKeyDown={arrows}
      >
        <Gauge size={15} aria-hidden="true" />
        {String(props.value)}
      </button>
      <ShellDialog
        title="Tempo"
        description="The song tempo in beats a minute, 40 to 240. Done states it, Cancel keeps the tempo standing."
        standing={dialog}
        onStanding={setDialog}
      >
        <div className={styles['tempoBody']}>
          <output className={styles['tempoReadout']} data-tempo-draft={draft} aria-label="Tempo draft">
            {String(draft)}
            <span className={styles['tempoUnit']}>BPM</span>
          </output>
          <input
            type="range"
            className={styles['tempoSlider']}
            data-field="bpm-slider"
            aria-label="Tempo in BPM"
            min={TEMPO_MINIMUM}
            max={TEMPO_MAXIMUM}
            step={1}
            value={draft}
            onChange={(event) => {
              setDraft(tempoDraftOf(Number(event.currentTarget.value), draft));
            }}
          />
          <div className={styles['tempoRow']}>
            <button
              type="button"
              className={styles['key']}
              aria-label="Tempo down"
              data-action="bpm-down"
              onClick={() => {
                setDraft(tempoDraftOf(draft - 1, draft));
              }}
            >
              <Minus size={16} aria-hidden="true" />
            </button>
            <label className={styles['tempoField']}>
              <span className={styles['visuallyHidden']}>Exact tempo in BPM</span>
              <input
                type="number"
                className={styles['tempoNumber']}
                data-field="bpm-number"
                min={TEMPO_MINIMUM}
                max={TEMPO_MAXIMUM}
                step={1}
                value={draft}
                onChange={(event) => {
                  setDraft(tempoDraftOf(Number(event.currentTarget.value), draft));
                }}
              />
            </label>
            <button
              type="button"
              className={styles['key']}
              aria-label="Tempo up"
              data-action="bpm-up"
              onClick={() => {
                setDraft(tempoDraftOf(draft + 1, draft));
              }}
            >
              <Plus size={16} aria-hidden="true" />
            </button>
          </div>
          <div className={styles['tempoRow']}>
            <button
              type="button"
              className={styles['key']}
              data-action="bpm-cancel"
              onClick={() => {
                setDialog('closed');
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className={styles['primary']}
              data-action="bpm-done"
              onClick={() => {
                setDialog('closed');
                if (draft !== props.value) {
                  props.onValue(draft);
                }
              }}
            >
              Done
            </button>
          </div>
        </div>
      </ShellDialog>
    </>
  );
};

/** What the snap button states: the standing mode, and the one route that restates it. */
type SnapButtonProps = {
  readonly value: SnapMode;
  readonly onValue: (value: SnapMode) => void;
};

/** One snap choice as its dialog row states it: the word, and what the grid does under it. */
const SNAP_CHOICES: readonly {
  readonly value: SnapMode;
  readonly label: string;
  readonly meta: string;
}[] = [
  { value: 'bar', label: 'Bar', meta: 'Land on bar lines' },
  { value: 'beat', label: 'Beat', meta: 'Land on beats' },
  { value: 'off', label: 'Off', meta: 'Land anywhere' },
];

/** The word a snap mode stands under, on the button and in its name. */
const snapWords = (value: SnapMode): string =>
  SNAP_CHOICES.find((choice) => choice.value === value)?.label ?? value;

/**
 * The Song bar's snap, one button and a dialog (ADR 0056): the
 * magnet and the standing word, and every choice a row in the
 * dialog, the one standing pressed - the same shape the clip's
 * temporary sound is chosen in, because a choice among named
 * values is read whole before it is made, where a segmented
 * strip in the bar stated the values and nothing of what they
 * do. One press in the dialog states the mode and closes; the
 * View menu keeps its own route to the same state. Snapping is
 * view behavior over the domain's ticks, here as everywhere.
 *
 * @returns The snap button and its dialog.
 */
export const SnapButton = (props: SnapButtonProps) => {
  const [dialog, setDialog] = useState<'open' | 'closed'>('closed');
  /** One choice made: stated through the route, and the dialog put down. */
  const choose = (value: SnapMode): void => {
    props.onValue(value);
    setDialog('closed');
  };
  return (
    <>
      <button
        type="button"
        className={styles['compact']}
        data-field="snap"
        data-value={props.value}
        aria-haspopup="dialog"
        aria-label={`Snap: ${snapWords(props.value)}. Press for every choice`}
        onClick={() => {
          setDialog('open');
        }}
      >
        <Magnet size={15} aria-hidden="true" />
        <span className={styles['compactValue']}>{snapWords(props.value)}</span>
      </button>
      <ShellDialog
        title="Snap"
        description="Choose what a drag or a scrub lands on in the song timeline: bar lines, beats, or anywhere. The choice is view state and edits nothing."
        standing={dialog}
        onStanding={setDialog}
      >
        <ul className={styles['snapList']} data-snap-dialog="true">
          {SNAP_CHOICES.map((choice) => {
            const chosen = choice.value === props.value;
            return (
              <li key={choice.value}>
                <button
                  type="button"
                  className={chosen ? styles['snapRowChosen'] : styles['snapRow']}
                  data-snap-option={choice.value}
                  aria-pressed={chosen}
                  onClick={() => {
                    choose(choice.value);
                  }}
                >
                  <span className={styles['snapRowMain']}>{choice.label}</span>
                  <span className={styles['snapRowMeta']}>{choice.meta}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </ShellDialog>
    </>
  );
};

/** What a bottom sheet states: whose settings, and the way out. */
type BottomSheetProps = {
  readonly title: string;
  readonly description: string;
  readonly mark: string;
  /**
   * The sheet's form in the small window. `sheet` is the
   * half-modal foot sheet of ADR 0040, the default every caller
   * keeps. `screen` is the full modal: the whole window, the page
   * behind it inert, in the form a modal dialog takes at this
   * size (ADR 0052) - the instance inspector's alone, by the
   * addendum of 2026-12-26, because its exception grid is the one
   * sheet whose work the half height starved.
   */
  readonly form?: 'sheet' | 'screen';
  readonly onClose: () => void;
  readonly children: ReactNode;
};

/**
 * A half-modal bottom sheet (ADR 0040): the settings of the one
 * thing in hand, over the foot of a small window at no more than
 * about half its height, the timeline still standing above it.
 * It is the Radix dialog primitive non-modal, on purpose: the
 * music above stays reachable and pressing another block or
 * instance restates the sheet rather than being refused by an
 * overlay, while Escape, the close, and a drag on the handle all
 * put it away. The sheet scrolls inside itself, keeps the
 * platform's safe area at its foot, and states no height the
 * window did not give it. Wide, the same settings stay docked;
 * this shape is the small window's alone.
 *
 * One caller takes the other form (ADR 0040, addendum
 * 2026-12-26): the Song instance inspector, whose exception grid
 * the half sheet squeezed against the timeline's head on a real
 * phone, stands in the `screen` form - modal, the whole window,
 * no handle to drag - while its content, its close, and its
 * putting the selection down are the sheet's own, unchanged.
 * The track and block sheets keep the half form: their settings
 * are short, and the timeline above them is the work.
 *
 * @returns The sheet.
 */
export const BottomSheet = (props: BottomSheetProps) => {
  const [grab, setGrab] = useState<number | undefined>(undefined);
  return (
    <Dialog.Root
      open
      modal={props.form === 'screen'}
      onOpenChange={(open) => {
        if (!open) {
          props.onClose();
        }
      }}
    >
      <Dialog.Portal>
        {props.form === 'screen' ? (
          <Dialog.Overlay className={styles['sheetOverlay']} data-screen-overlay={props.mark} />
        ) : null}
        <Dialog.Content
          className={props.form === 'screen' ? styles['sheetScreen'] : styles['sheet']}
          {...(props.form === 'screen'
            ? { 'data-screen-sheet': props.mark }
            : { 'data-bottom-sheet': props.mark })}
          aria-label={props.title}
          onInteractOutside={(event) => {
            if (props.form === 'screen') {
              // A modal's outside is its overlay, and a press
              // there is the dialog's own dismissal, not a pick.
              return;
            }
            // Non-modal on purpose: the timeline above is still the
            // surface, and a press there picks the next thing.
            event.preventDefault();
          }}
        >
          {props.form === 'screen' ? null : (
          <div
            className={styles['sheetHandle']}
            data-sheet-handle="true"
            aria-hidden="true"
            onPointerDown={(event) => {
              if (!event.isPrimary) {
                setGrab(undefined);
                return;
              }
              setGrab(event.clientY);
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (grab !== undefined && event.isPrimary && event.clientY - grab > 56) {
                setGrab(undefined);
                props.onClose();
              }
            }}
            onPointerUp={() => {
              setGrab(undefined);
            }}
            onPointerCancel={() => {
              setGrab(undefined);
            }}
          />
          )}
          <div className={styles['sheetHeader']}>
            <Dialog.Title className={styles['sheetTitle']}>{props.title}</Dialog.Title>
            <button
              type="button"
              className={styles['key']}
              aria-label={`Close ${props.title}`}
              data-action="sheet-close"
              onClick={props.onClose}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <Dialog.Description className={styles['visuallyHidden']}>
            {props.description}
          </Dialog.Description>
          <div className={styles['sheetBody']}>{props.children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
