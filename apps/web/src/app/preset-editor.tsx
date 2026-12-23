'use client';

import { FACTORY_PRESET_CATEGORIES, FACTORY_PRESET_ENTRIES } from '@kvadrat/audio-core/factory-presets';
import type { Command } from '@kvadrat/domain/commands';
import type { DomainError } from '@kvadrat/domain/errors';
import type { Envelope, Preset, PresetVoice, Vibrato } from '@kvadrat/domain/preset';
import { DUTY_CYCLES, isDutyCycle } from '@kvadrat/domain/preset';
import type { PresetSlot } from '@kvadrat/domain/primitives';
import type { Pitch, Velocity } from '@kvadrat/domain/primitives';
import { isPitch, isVelocity, parsePitch } from '@kvadrat/domain/primitives';
import type { Project } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';
import { Copy, Minus, Play, Plus, Save, Search, Trash2 } from 'lucide-react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';

import type { Player } from '../audio/player';
import {
  DEFAULT_KEYBOARD_OCTAVE,
  keyboardBasePitch,
  pitchForKeyCode,
  shiftKeyboardOctave,
} from '../piano-roll/keyboard';
import type { PanelRange } from '../presets/panel';
import {
  arpeggioSemitoneAtPixels,
  envelopeGridLines,
  envelopeValueLabel,
  frameTicks,
  frameTickUnit,
  framesSecondsLabel,
  PANEL_RANGES,
  pianoKeys,
  pitchLabel,
  pixelsForSemitone,
  rateLabel,
  signedLabel,
  sliderFillPercent,
  vibratoPoints,
  waveformPoints,
} from '../presets/panel';
import type { EnvelopeKind, FrameEdit, PresetSlotView, SlotFilter } from '../presets/presets';
import {
  clearPresetCommand,
  defaultEnvelope,
  deleteFrame,
  duplicatePreset,
  envelopeKindsFor,
  envelopeOf,
  envelopeRange,
  filterPresetSlots,
  frameAtPixels,
  freshPresetName,
  insertFrame,
  newPreset,
  paintFrames,
  pixelsForValue,
  presetCommand,
  presetSlotViews,
  renamedPreset,
  valueAtPixels,
  voiceLabel,
  withArpeggio,
  withBaseDuty,
  withEnvelope,
  withLoopStart,
  withVibrato,
  withVoiceKind,
} from '../presets/presets';
import { savePresetAs } from '../presets/sounds';
import { renderDomainError } from '../state/editor-state';
import { screenShortcutsApply, spaceTogglesTransport } from '../state/keyboard-guard';
import type { MidiInput } from '../midi/web-midi';
import type { AppSettings } from '../settings/app-settings';
import { useEditing } from './editing-shell';
import { pressHeld, releaseHeld, useHeldNoteGuard } from './held-notes';
import { focusStandingOf, overlayStandingNow } from './keyboard-standing';
import type { EditorNotice } from './piano-roll';
import styles from './preset-editor.module.css';
import { SegmentedControl, ToggleButton } from './shell';

/**
 * The preset browser and the synth panel (ADR 0033): all 256 slots as
 * real buttons beside one preset edited whole, in modules the way the
 * sound is built - oscillator, envelope, arpeggio, vibrato - over a
 * keyboard that sounds it. No rule of its own: the filing, the frame
 * geometry, the panel readings, and every edit are the pure presets
 * modules, and this component turns pointers, keys, and fields into
 * those readings and states refusals in the domain's words.
 *
 * A slider is a native range input dressed from the tokens, never a
 * drawn control: the keyboard, the reader, and the platform already
 * know it. It previews while it travels and commits once, on release,
 * a key let go, or blur, so one drag is one undoable command and an
 * unchanged slider states none. Its bounds are the domain's, so it can
 * state nothing the model would refuse; the exact value a step cannot
 * state - one cent of pitch - keeps a numeric field beside it.
 *
 * An envelope is drawn as the frames the domain stores - one stepped
 * bar per 1/60-second frame in SVG, axes and time under it, no curve
 * fitted over them - and a drag paints frames, previewing the edit and
 * committing it as one command on release, Escape discarding it. The
 * pointer is never the only route: the frame values stand in text, and
 * sliders and fields state any frame, its exact value, insert, delete,
 * and the loop start.
 *
 * Audition is the core's own chip voice, the preset alone, no mixer
 * or sends. The keyboard under the panel, the computer keyboard's two
 * rows (the piano roll's own mapping, brackets shifting the octave),
 * and a MIDI keyboard hold their notes in the worklet (ADR 0034 and
 * 0035); ADR 0019's fixed buffer stands for the one-shot click.
 *
 * Sounds makes sounds and assigns nothing (ADR 0031): SONG stands over
 * TRACK stands over SOUND, so the sound a track plays is chosen on the
 * track, in Song. Which tracks name a slot stays stated on its row and
 * beside the panel - information, never a control here. A slot's
 * right-click states its own verbs (ADR 0032), the same verbs the
 * panel's buttons state.
 */

/** The envelope plot in its own units; CSS scales it whole. */
const PLOT = { width: 720, height: 172, left: 52, top: 14, plotWidth: 656, plotHeight: 120 } as const;

/** The arpeggio surface in its own units. */
const ARP = { width: 656, height: 116, left: 40, top: 10, plotWidth: 604, plotHeight: 78 } as const;

/** Envelope kinds as shown. */
const KIND_LABELS: Readonly<Record<EnvelopeKind, string>> = {
  volume: 'Volume',
  pitch: 'Pitch',
  duty: 'Duty',
};

/** A slot number padded as hardware states it. */
const slotText = (slot: number): string => String(slot).padStart(3, '0');

/** Drawn points as an SVG polyline's words. */
const polyline = (points: readonly { readonly x: number; readonly y: number }[]): string =>
  points.map((point) => `${String(point.x)},${String(point.y)}`).join(' ');

/** Props: the project, the player, and the studio's effects. */
export type PresetEditorProps = {
  readonly project: Project;
  readonly player: Player;
  readonly settings: AppSettings;
  readonly midi: MidiInput;
  readonly onCommand: (command: Command) => 'accepted' | 'refused';
  readonly onNotice: (notice: EditorNotice) => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
};

/** What a module is handed: the preset, and how an edit lands. */
type SectionProps = {
  readonly preset: Preset;
  readonly onEdit: (edit: Either<DomainError, Preset>) => void;
};

/**
 * One module of the panel: a titled plate, its power or readout at the
 * right of the title, the controls under it. Modules are how the sound
 * is built, stated by the furniture rather than by sentences.
 *
 * @param props - Title, the header's right hand, and the controls.
 * @returns The module.
 */
const Module = (props: {
  readonly title: string;
  readonly area: string;
  readonly aside?: ReactNode;
  readonly children: ReactNode;
}) => (
  <section className={`${styles['module'] ?? ''} ${styles[props.area] ?? ''}`} aria-label={props.title}>
    <div className={styles['moduleHead']}>
      <h3 className={styles['moduleTitle']}>{props.title}</h3>
      {props.aside}
    </div>
    {props.children}
  </section>
);

/** What one slider states: its name, bound, standing value, and landing. */
type ParamSliderProps = {
  readonly label: string;
  readonly field: string;
  readonly value: number;
  readonly range: PanelRange;
  readonly readout: (value: number) => string;
  readonly onDraft?: (value: number) => void;
  readonly onCommit: (value: number) => void;
};

/**
 * One parameter: a native range input at the domain's bound, its exact
 * readout in its own unit beside the label, previewing while it
 * travels and committing once - release, a key let go, or blur - so a
 * drag is one undo step and a slider put back where it stood states no
 * command at all. A draft is screen state; the project moves only at
 * the commit.
 *
 * @param props - The parameter and how it lands.
 * @returns The slider.
 */
const ParamSlider = (props: ParamSliderProps) => {
  const [draft, setDraft] = useState<Option<number>>(O.none);
  const shown = O.isSome(draft) ? draft.value : props.value;
  /** The gesture whole: the draft stated once, where it moved anything. */
  const commit = (): void => {
    if (O.isSome(draft)) {
      setDraft(O.none);
      if (draft.value !== props.value) {
        props.onCommit(draft.value);
      }
    }
  };
  return (
    <label className={styles['slider']}>
      <span className={styles['sliderHead']}>
        <span className={styles['sliderLabel']}>{props.label}</span>
        <span className={styles['lcd']} data-readout={props.field}>
          {props.readout(shown)}
        </span>
      </span>
      <input
        className={styles['range']}
        type="range"
        data-field={props.field}
        min={props.range.min}
        max={props.range.max}
        step={props.range.step}
        value={shown}
        style={{
          backgroundImage: `linear-gradient(90deg, var(--red) ${String(sliderFillPercent(shown, props.range.min, props.range.max))}%, var(--ink) ${String(sliderFillPercent(shown, props.range.min, props.range.max))}%)`,
        }}
        onChange={(event) => {
          const next = Number(event.currentTarget.value);
          setDraft(O.some(next));
          props.onDraft?.(next);
        }}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
    </label>
  );
};

/**
 * One voice as a small drawing: the pulse at its duty, the triangle,
 * the noise shape. Decoration beside a word, never instead of one.
 *
 * @param props - The voice and the drawing's size.
 * @returns The glyph.
 */
const WaveGlyph = (props: {
  readonly voice: PresetVoice;
  readonly width: number;
  readonly height: number;
  readonly className?: string | undefined;
}) => (
  <svg
    className={props.className ?? styles['glyph']}
    viewBox={`0 0 ${String(props.width)} ${String(props.height)}`}
    aria-hidden="true"
    preserveAspectRatio="none"
  >
    <polyline
      points={polyline(waveformPoints(props.voice, props.width, props.height - 2))}
      transform="translate(0 1)"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      vectorEffect="non-scaling-stroke"
    />
  </svg>
);

/**
 * The oscillator: the waveform drawn at the duty it stands at,
 * waveform and duty picked as connected segments (ADR 0030 - one of
 * many), duty standing only where duty exists.
 *
 * @param props - Preset and the two commands' routes.
 * @returns The oscillator module.
 */
const OscillatorModule = (props: {
  readonly preset: Preset;
  readonly onVoice: (kind: PresetVoice['kind']) => void;
  readonly onDuty: (duty: number) => void;
}) => {
  const { preset } = props;
  /** One waveform segment: its drawing over its word. */
  const segment = (voice: PresetVoice, word: string): ReactNode => (
    <span className={styles['waveSegment']}>
      <WaveGlyph voice={voice} width={44} height={16} />
      {word}
    </span>
  );
  return (
    <Module
      title="Oscillator"
      area="oscillator"
      aside={<span className={styles['lcd']}>{voiceLabel(preset)}</span>}
    >
      <div className={styles['scope']} data-scope={preset.voice.kind}>
        <WaveGlyph voice={preset.voice} width={320} height={84} className={styles['scopeTrace']} />
      </div>
      <SegmentedControl
        label="Waveform"
        field="waveform"
        value={preset.voice.kind}
        options={[
          { value: 'pulse', label: segment({ kind: 'pulse', duty: 50, dutyEnvelope: O.none }, 'Pulse') },
          { value: 'triangle', label: segment({ kind: 'triangle' }, 'Triangle') },
          { value: 'noise', label: segment({ kind: 'noise' }, 'Noise') },
        ]}
        onValue={props.onVoice}
      />
      {preset.voice.kind === 'pulse' ? (
        <div className={styles['stack']}>
          <span className={styles['sliderLabel']}>Base duty</span>
          <SegmentedControl
            label="Base duty"
            field="base-duty"
            value={String(preset.voice.duty)}
            options={DUTY_CYCLES.map((duty) => ({
              value: String(duty),
              label: segment(
                { kind: 'pulse', duty, dutyEnvelope: O.none },
                `${String(duty)}%`,
              ),
            }))}
            onValue={(value) => {
              props.onDuty(Number(value));
            }}
          />
        </div>
      ) : (
        <p className={styles['readout']}>
          {preset.voice.kind === 'triangle' ? 'No duty on a triangle.' : 'Noise: shape, not register state.'}
        </p>
      )}
    </Module>
  );
};

/**
 * One envelope against its axes: the stepped frames, the loop region
 * standing in red, a drag that paints as one command, and sliders and
 * fields to the same frames. Absent, the module stands dark with its
 * power toggle; the toggle is an LED button (ADR 0030), the kind
 * above it a selection.
 *
 * @param props - Preset, kind, the kind selection, and the edit effect.
 * @returns The envelope module.
 */
const EnvelopeModule = (
  props: SectionProps & { readonly kind: EnvelopeKind; readonly selection: ReactNode },
) => {
  const { preset, kind } = props;
  const standing = envelopeOf(preset, kind);
  const [frame, setFrame] = useState(0);
  const [drag, setDrag] = useState<
    { readonly kind: 'none' } | { readonly kind: 'paint'; readonly edits: readonly FrameEdit[] }
  >({ kind: 'none' });

  useEffect(() => {
    if (drag.kind === 'none') {
      return undefined;
    }
    /** Escape discards a drag whole; nothing was committed. */
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setDrag({ kind: 'none' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  });

  /** The power toggle: an envelope stated at its default, or taken away. */
  const power = (
    <ToggleButton
      action={O.isSome(standing) ? 'remove-envelope' : 'add-envelope'}
      pressed={O.isSome(standing) ? 'pressed' : 'unpressed'}
      label={`${KIND_LABELS[kind]} envelope`}
      onPress={() => {
        props.onEdit(
          withEnvelope(
            preset,
            kind,
            O.isSome(standing) ? O.none : O.some(defaultEnvelope(preset, kind)),
          ),
        );
      }}
    >
      On
    </ToggleButton>
  );

  if (O.isNone(standing)) {
    return (
      <Module title="Envelope" area="envelopeModule" aside={power}>
        {props.selection}
        <p className={styles['dark']} data-envelope-absent={kind}>
          No {kind} envelope.
        </p>
      </Module>
    );
  }

  const envelope = standing.value;
  const values = drag.kind === 'paint' ? paintFrames(envelope.values, drag.edits) : envelope.values;
  const held = Math.min(Math.max(0, frame), values.length - 1);
  const range = envelopeRange(kind);
  const frameWidth = PLOT.plotWidth / values.length;
  const baseValue = kind === 'pitch' ? 0 : range.min;
  const baseY = PLOT.top + pixelsForValue(kind, baseValue, PLOT.plotHeight);
  const loop = envelope.loopStart;

  /** The frame and value a pointer on the plot states. */
  const editAt = (event: ReactPointerEvent<SVGSVGElement>): FrameEdit => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * PLOT.width - PLOT.left;
    const y = ((event.clientY - rect.top) / rect.height) * PLOT.height - PLOT.top;
    return {
      frame: frameAtPixels(x, PLOT.plotWidth, values.length),
      value: valueAtPixels(kind, y, PLOT.plotHeight),
    };
  };

  /** One envelope edit stated whole, judged by the domain parser. */
  const state = (next: Envelope<number>): void => {
    props.onEdit(withEnvelope(preset, kind, O.some(next)));
  };

  /** The held frame's value stated, whole envelope, one command. */
  const stateFrame = (value: number): void => {
    state({ ...envelope, values: paintFrames(envelope.values, [{ frame: held, value }]) });
  };

  /** The drag released: its one command, where it changed anything. */
  const release = (): void => {
    if (drag.kind !== 'paint') {
      return;
    }
    const painted = paintFrames(envelope.values, drag.edits);
    setDrag({ kind: 'none' });
    if (painted.some((value, index) => value !== envelope.values[index])) {
      state({ ...envelope, values: painted });
    }
  };

  return (
    <Module
      title="Envelope"
      area="envelopeModule"
      aside={
        <span className={styles['headRight']}>
          <span className={styles['lcd']} data-envelope-length={values.length}>
            {String(values.length)} f / {framesSecondsLabel(values.length)}
          </span>
          {power}
        </span>
      }
    >
      {props.selection}
      <svg
        className={styles['envelope']}
        viewBox={`0 0 ${String(PLOT.width)} ${String(PLOT.height)}`}
        role="img"
        aria-label={`${KIND_LABELS[kind]} envelope, ${String(values.length)} frames of 1/60 second. The sliders and fields below edit the same frames.`}
        data-envelope={kind}
        data-values={values.join(',')}
        onPointerDown={(event) => {
          if (!event.isPrimary) {
            // A second finger discards the paint whole (ADR 0042).
            setDrag({ kind: 'none' });
            return;
          }
          event.currentTarget.setPointerCapture(event.pointerId);
          const edit = editAt(event);
          setFrame(edit.frame);
          setDrag({ kind: 'paint', edits: [edit] });
        }}
        onPointerMove={(event) => {
          if (drag.kind === 'paint' && event.isPrimary) {
            const edit = editAt(event);
            setFrame(edit.frame);
            setDrag({ kind: 'paint', edits: [...drag.edits, edit] });
          }
        }}
        onPointerUp={release}
        onPointerCancel={() => {
          setDrag({ kind: 'none' });
        }}
      >
        {O.isNone(loop) ? null : (
          <rect
            x={PLOT.left + loop.value * frameWidth}
            y={PLOT.top}
            width={PLOT.plotWidth - loop.value * frameWidth}
            height={PLOT.plotHeight}
            className={styles['loopRegion']}
          />
        )}
        {envelopeGridLines(kind).map((line) => {
          const y = PLOT.top + pixelsForValue(kind, line.value, PLOT.plotHeight);
          return (
            <g key={line.value}>
              <line
                x1={PLOT.left}
                x2={PLOT.left + PLOT.plotWidth}
                y1={y}
                y2={y}
                className={line.standing === 'axis' ? styles['axis'] : styles['grid']}
              />
              <text x={PLOT.left - 6} y={y + 3} textAnchor="end" className={styles['axisText']}>
                {line.label}
              </text>
            </g>
          );
        })}
        {frameTicks(values.length).map((tick) => (
          <g key={tick.frame}>
            <line
              x1={PLOT.left + tick.frame * frameWidth}
              x2={PLOT.left + tick.frame * frameWidth}
              y1={PLOT.top + PLOT.plotHeight}
              y2={PLOT.top + PLOT.plotHeight + 5}
              className={styles['axis']}
            />
            <text
              x={PLOT.left + tick.frame * frameWidth}
              y={PLOT.top + PLOT.plotHeight + 18}
              textAnchor="middle"
              className={styles['axisText']}
            >
              {tick.label}
            </text>
          </g>
        ))}
        <text
          x={PLOT.left + PLOT.plotWidth}
          y={PLOT.top + PLOT.plotHeight + 18}
          textAnchor="end"
          className={styles['axisText']}
        >
          {range.unit} / {frameTickUnit(values.length)}
        </text>
        {values.map((value, index) => {
          const y = PLOT.top + pixelsForValue(kind, value, PLOT.plotHeight);
          return (
            <g key={index}>
              <rect
                x={PLOT.left + index * frameWidth + 0.5}
                y={Math.min(y, baseY)}
                width={Math.max(1, frameWidth - 1)}
                height={Math.max(2, Math.abs(baseY - y))}
                className={
                  index === held
                    ? styles['frameHeld']
                    : O.isSome(loop) && index >= loop.value
                      ? styles['frameLoop']
                      : styles['frame']
                }
              />
              {kind === 'volume' && values.length <= 32 ? (
                <text
                  x={PLOT.left + (index + 0.5) * frameWidth}
                  y={Math.min(y, baseY) - 3}
                  textAnchor="middle"
                  className={styles['frameText']}
                >
                  {String(value)}
                </text>
              ) : null}
            </g>
          );
        })}
        {O.isNone(loop) ? null : (
          <g>
            <line
              x1={PLOT.left + loop.value * frameWidth}
              x2={PLOT.left + loop.value * frameWidth}
              y1={PLOT.top - 4}
              y2={PLOT.top + PLOT.plotHeight}
              className={styles['loopMark']}
            />
            <text
              x={PLOT.left + loop.value * frameWidth + 4}
              y={PLOT.top + 4}
              className={styles['loopText']}
            >
              LOOP {String(loop.value)}
            </text>
          </g>
        )}
      </svg>
      <div className={styles['sliderRow']}>
        <ParamSlider
          label="Frame"
          field="frame"
          value={held}
          range={{ min: 0, max: values.length - 1, step: 1 }}
          readout={(value) => `F${String(value).padStart(3, '0')}`}
          onDraft={setFrame}
          onCommit={setFrame}
        />
        {kind === 'duty' ? (
          <div className={styles['stack']}>
            <span className={styles['sliderLabel']}>Duty</span>
            <SegmentedControl
              label="Duty"
              field="frame-duty"
              value={String(values[held] ?? 50)}
              options={DUTY_CYCLES.map((duty) => ({
                value: String(duty),
                label: `${String(duty)}%`,
              }))}
              onValue={(value) => {
                const duty = Number(value);
                if (isDutyCycle(duty)) {
                  stateFrame(duty);
                }
              }}
            />
          </div>
        ) : (
          <ParamSlider
            label={KIND_LABELS[kind]}
            field="frame-value-slider"
            value={values[held] ?? 0}
            range={{
              min: range.min,
              max: range.max,
              step: kind === 'pitch' ? 10 : 1,
            }}
            readout={(value) => envelopeValueLabel(kind, value)}
            onCommit={stateFrame}
          />
        )}
        {O.isSome(loop) ? (
          <ParamSlider
            label="Loop from"
            field="loop-start"
            value={loop.value}
            range={{ min: 0, max: values.length - 1, step: 1 }}
            readout={(value) => `F${String(value).padStart(3, '0')}`}
            onCommit={(value) => {
              state(withLoopStart(envelope, O.some(value)));
            }}
          />
        ) : null}
      </div>
      <div className={styles['row']}>
        {kind === 'duty' ? null : (
          <label className={styles['field']}>
            Exact
            <input
              key={`${String(held)}-${String(values[held] ?? 0)}`}
              className={styles['number']}
              type="number"
              min={range.min}
              max={range.max}
              defaultValue={values[held] ?? 0}
              data-field="frame-value"
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.currentTarget.blur();
                }
              }}
              onBlur={(event) => {
                const next = Number(event.currentTarget.value);
                if (next !== values[held]) {
                  stateFrame(next);
                }
              }}
            />
            <span className={styles['unit']}>{range.unit}</span>
          </label>
        )}
        <button
          type="button"
          className={styles['key']}
          data-action="insert-frame"
          title="Insert a frame after the held one"
          onClick={() => {
            state(insertFrame(envelope, held));
            setFrame(held + 1);
          }}
        >
          <Plus size={14} aria-hidden="true" /> Frame
        </button>
        <button
          type="button"
          className={styles['key']}
          data-action="delete-frame"
          title="Delete the held frame"
          onClick={() => {
            state(deleteFrame(envelope, held));
          }}
        >
          <Minus size={14} aria-hidden="true" /> Frame
        </button>
        <ToggleButton
          action={O.isSome(loop) ? 'no-loop' : 'loop-from-frame'}
          pressed={O.isSome(loop) ? 'pressed' : 'unpressed'}
          onPress={() => {
            state(withLoopStart(envelope, O.isSome(loop) ? O.none : O.some(held)));
          }}
        >
          Loop
        </ToggleButton>
        <span className={styles['readout']} data-envelope-readout={kind}>
          {O.isSome(loop) ? `loop F${String(loop.value)}: ` : 'holds: '}
          <span data-envelope-values={kind}>{values.join(' ')}</span>
        </span>
      </div>
    </Module>
  );
};

/**
 * The arpeggio: semitone steps against a zero axis, painted by drag
 * as one command, the held step and the frames a step on sliders at
 * the domain's bounds. Two frames a step is the classic chip blur,
 * and the readout says the step's duration so nobody counts frames.
 *
 * @param props - Preset and the edit effect.
 * @returns The arpeggio module.
 */
const ArpeggioModule = (props: SectionProps) => {
  const standing = props.preset.arpeggio;
  const [step, setStep] = useState(0);
  const [drag, setDrag] = useState<
    { readonly kind: 'none' } | { readonly kind: 'paint'; readonly edits: readonly FrameEdit[] }
  >({ kind: 'none' });

  useEffect(() => {
    if (drag.kind === 'none') {
      return undefined;
    }
    /** Escape discards a drag whole; nothing was committed. */
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setDrag({ kind: 'none' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  });

  /** The power toggle: a major arpeggio stated, or taken away. */
  const power = (
    <ToggleButton
      action={O.isSome(standing) ? 'remove-arpeggio' : 'add-arpeggio'}
      pressed={O.isSome(standing) ? 'pressed' : 'unpressed'}
      label="Arpeggio"
      onPress={() => {
        props.onEdit(
          withArpeggio(
            props.preset,
            O.isSome(standing) ? O.none : O.some({ semitones: [0, 4, 7, 12], framesPerStep: 2 }),
          ),
        );
      }}
    >
      On
    </ToggleButton>
  );

  if (O.isNone(standing)) {
    return (
      <Module title="Arpeggio" area="arpeggio" aside={power}>
        <p className={styles['dark']} data-arpeggio="none">
          No arpeggio.
        </p>
      </Module>
    );
  }

  const arpeggio = standing.value;
  const steps = drag.kind === 'paint' ? paintFrames(arpeggio.semitones, drag.edits) : arpeggio.semitones;
  const held = Math.min(Math.max(0, step), steps.length - 1);
  const stepWidth = ARP.plotWidth / steps.length;
  const zeroY = ARP.top + pixelsForSemitone(0, ARP.plotHeight);

  /** The arpeggio stated whole, judged by the domain parser. */
  const state = (semitones: readonly number[], framesPerStep: number): void => {
    props.onEdit(withArpeggio(props.preset, O.some({ semitones, framesPerStep })));
  };

  /** The step and semitone a pointer on the surface states. */
  const editAt = (event: ReactPointerEvent<SVGSVGElement>): FrameEdit => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * ARP.width - ARP.left;
    const y = ((event.clientY - rect.top) / rect.height) * ARP.height - ARP.top;
    return {
      frame: frameAtPixels(x, ARP.plotWidth, steps.length),
      value: arpeggioSemitoneAtPixels(y, ARP.plotHeight),
    };
  };

  /** The drag released: its one command, where it changed anything. */
  const release = (): void => {
    if (drag.kind !== 'paint') {
      return;
    }
    const painted = paintFrames(arpeggio.semitones, drag.edits);
    setDrag({ kind: 'none' });
    if (painted.some((value, index) => value !== arpeggio.semitones[index])) {
      state(painted, arpeggio.framesPerStep);
    }
  };

  return (
    <Module
      title="Arpeggio"
      area="arpeggio"
      aside={
        <span className={styles['headRight']}>
          <span className={styles['lcd']}>{steps.map(signedLabel).join(' ')}</span>
          {power}
        </span>
      }
    >
      <svg
        className={styles['envelope']}
        viewBox={`0 0 ${String(ARP.width)} ${String(ARP.height)}`}
        role="img"
        aria-label={`Arpeggio, ${String(steps.length)} steps of semitones: ${steps.map(signedLabel).join(', ')}. The sliders below edit the same steps.`}
        data-arpeggio={steps.join(',')}
        onPointerDown={(event) => {
          if (!event.isPrimary) {
            setDrag({ kind: 'none' });
            return;
          }
          event.currentTarget.setPointerCapture(event.pointerId);
          const edit = editAt(event);
          setStep(edit.frame);
          setDrag({ kind: 'paint', edits: [edit] });
        }}
        onPointerMove={(event) => {
          if (drag.kind === 'paint' && event.isPrimary) {
            const edit = editAt(event);
            setStep(edit.frame);
            setDrag({ kind: 'paint', edits: [...drag.edits, edit] });
          }
        }}
        onPointerUp={release}
        onPointerCancel={() => {
          setDrag({ kind: 'none' });
        }}
      >
        {[24, 12, 0, -12, -24].map((value) => {
          const y = ARP.top + pixelsForSemitone(value, ARP.plotHeight);
          return (
            <g key={value}>
              <line
                x1={ARP.left}
                x2={ARP.left + ARP.plotWidth}
                y1={y}
                y2={y}
                className={value === 0 ? styles['axis'] : styles['grid']}
              />
              <text x={ARP.left - 6} y={y + 3} textAnchor="end" className={styles['axisText']}>
                {signedLabel(value)}
              </text>
            </g>
          );
        })}
        {steps.map((value, index) => {
          const y = ARP.top + pixelsForSemitone(value, ARP.plotHeight);
          return (
            <g key={index}>
              <rect
                x={ARP.left + index * stepWidth + stepWidth * 0.18}
                y={Math.min(y, zeroY)}
                width={Math.max(2, stepWidth * 0.64)}
                height={Math.max(2, Math.abs(zeroY - y))}
                className={index === held ? styles['frameHeld'] : styles['frame']}
              />
              <text
                x={ARP.left + (index + 0.5) * stepWidth}
                y={value >= 0 ? Math.min(y, zeroY) - 4 : Math.max(y, zeroY) + 13}
                textAnchor="middle"
                className={styles['frameText']}
              >
                {signedLabel(value)}
              </text>
              <text
                x={ARP.left + (index + 0.5) * stepWidth}
                y={ARP.top + ARP.plotHeight + 18}
                textAnchor="middle"
                className={styles['axisText']}
              >
                {String(index + 1)}
              </text>
            </g>
          );
        })}
      </svg>
      <div className={styles['sliderRow']}>
        <ParamSlider
          label={`Step ${String(held + 1)}`}
          field="arp-step"
          value={steps[held] ?? 0}
          range={PANEL_RANGES.arpeggioSemitone}
          readout={(value) => `${signedLabel(value)} st`}
          onCommit={(value) => {
            state(paintFrames(arpeggio.semitones, [{ frame: held, value }]), arpeggio.framesPerStep);
          }}
        />
        <ParamSlider
          label="Frames / step"
          field="arp-frames"
          value={arpeggio.framesPerStep}
          range={PANEL_RANGES.arpeggioFrames}
          readout={(value) => `${String(value)} f`}
          onCommit={(value) => {
            state(arpeggio.semitones, value);
          }}
        />
      </div>
      <div className={styles['row']}>
        <button
          type="button"
          className={styles['key']}
          data-action="arp-add-step"
          disabled={steps.length >= 16}
          onClick={() => {
            state([...arpeggio.semitones, 0], arpeggio.framesPerStep);
            setStep(steps.length);
          }}
        >
          <Plus size={14} aria-hidden="true" /> Step
        </button>
        <button
          type="button"
          className={styles['key']}
          data-action="arp-remove-step"
          disabled={steps.length <= 2}
          onClick={() => {
            state(arpeggio.semitones.slice(0, -1), arpeggio.framesPerStep);
          }}
        >
          <Minus size={14} aria-hidden="true" /> Step
        </button>
        <span className={styles['readout']}>
          {String(steps.length)} steps, {framesSecondsLabel(arpeggio.framesPerStep)} each, cycle{' '}
          {framesSecondsLabel(steps.length * arpeggio.framesPerStep)}
        </span>
      </div>
    </Module>
  );
};

/**
 * The vibrato: delay, rate, and depth on sliders at the domain's
 * bounds, the curve the oscillator states drawn over them and moving
 * with a slider's draft, so a shallow late vibrato looks like one
 * before it is committed.
 *
 * @param props - Preset and the edit effect.
 * @returns The vibrato module.
 */
const VibratoModule = (props: SectionProps) => {
  const standing = props.preset.vibrato;
  const [draft, setDraft] = useState<Option<Vibrato>>(O.none);

  /** The power toggle: a held-note vibrato stated, or taken away. */
  const power = (
    <ToggleButton
      action={O.isSome(standing) ? 'remove-vibrato' : 'add-vibrato'}
      pressed={O.isSome(standing) ? 'pressed' : 'unpressed'}
      label="Vibrato"
      onPress={() => {
        setDraft(O.none);
        props.onEdit(
          withVibrato(
            props.preset,
            O.isSome(standing) ? O.none : O.some({ delayFrames: 30, rateHz: 5.5, depthCents: 40 }),
          ),
        );
      }}
    >
      On
    </ToggleButton>
  );

  if (O.isNone(standing)) {
    return (
      <Module title="Vibrato" area="vibrato" aside={power}>
        <p className={styles['dark']} data-vibrato="none">
          No vibrato.
        </p>
      </Module>
    );
  }

  const vibrato = standing.value;
  const shown = O.isSome(draft) ? draft.value : vibrato;
  /** One parameter stated whole with the others standing, one command. */
  const state = (next: typeof vibrato): void => {
    setDraft(O.none);
    props.onEdit(withVibrato(props.preset, O.some(next)));
  };

  return (
    <Module title="Vibrato" area="vibrato" aside={power}>
      <svg
        className={styles['curve']}
        viewBox="0 0 320 72"
        role="img"
        aria-label={`Vibrato over two seconds: delay ${String(vibrato.delayFrames)} frames, ${rateLabel(vibrato.rateHz)}, ${String(vibrato.depthCents)} cents.`}
        data-vibrato={`${String(vibrato.delayFrames)},${String(vibrato.rateHz)},${String(vibrato.depthCents)}`}
        preserveAspectRatio="none"
      >
        <line x1={0} x2={320} y1={36} y2={36} className={styles['axis']} />
        <polyline
          points={polyline(vibratoPoints(shown, 320, 64, 2))}
          transform="translate(0 4)"
          className={styles['trace']}
        />
      </svg>
      <ParamSlider
        label="Delay"
        field="vibrato-delay"
        value={vibrato.delayFrames}
        range={PANEL_RANGES.vibratoDelay}
        readout={(value) => `${String(value)} f / ${framesSecondsLabel(value)}`}
        onDraft={(value) => {
          setDraft(O.some({ ...shown, delayFrames: value }));
        }}
        onCommit={(value) => {
          state({ ...vibrato, delayFrames: value });
        }}
      />
      <ParamSlider
        label="Rate"
        field="vibrato-rate"
        value={vibrato.rateHz}
        range={PANEL_RANGES.vibratoRate}
        readout={rateLabel}
        onDraft={(value) => {
          setDraft(O.some({ ...shown, rateHz: value }));
        }}
        onCommit={(value) => {
          state({ ...vibrato, rateHz: value });
        }}
      />
      <ParamSlider
        label="Depth"
        field="vibrato-depth"
        value={vibrato.depthCents}
        range={PANEL_RANGES.vibratoDepth}
        readout={(value) => `${String(value)} cents`}
        onDraft={(value) => {
          setDraft(O.some({ ...shown, depthCents: value }));
        }}
        onCommit={(value) => {
          state({ ...vibrato, depthCents: value });
        }}
      />
    </Module>
  );
};

/**
 * The audition keyboard under the panel: two octaves of real buttons,
 * the octave stepped, velocity on a slider, the last note stated. A
 * pointer holds its note for as long as it stands - gliding
 * retriggers the one voice, letting go, cancelling, or leaving the
 * key ends it (ADR 0034) - Enter sounds the focused key once, and
 * the computer keyboard's two rows hold the same notes from the
 * screen's own handler. The preset alone, as ever.
 *
 * @param props - The octave, velocity, last pitch, and their routes.
 * @returns The keyboard strip.
 */
const AuditionKeyboard = (props: {
  readonly basePitch: number;
  readonly velocity: number;
  readonly lastPitch: number;
  readonly standing: 'occupied' | 'empty';
  readonly onNote: (pitch: number) => void;
  readonly onPress: (name: string, pitch: number) => void;
  readonly onRelease: (name: string) => void;
  readonly onOctave: (direction: 'up' | 'down') => void;
  readonly onVelocity: (velocity: number) => void;
}) => {
  const keys = pianoKeys(props.basePitch, 2);
  const whites = keys.filter((key) => key.color === 'white').length;
  return (
    <div className={styles['keyboard']} data-audition-keyboard="true">
      <div className={styles['keyboardSide']}>
        <span className={styles['sliderLabel']}>
          Audition / alone, held
        </span>
        <div className={styles['row']}>
          <span className={styles['lcdBig']} data-last-note={props.lastPitch}>
            {pitchLabel(props.lastPitch)}
          </span>
          <button
            type="button"
            className={styles['key']}
            data-action="octave-down"
            aria-label="Octave down"
            onClick={() => {
              props.onOctave('down');
            }}
          >
            <Minus size={14} aria-hidden="true" />
          </button>
          <span className={styles['lcd']} data-keyboard-base={props.basePitch}>
            {pitchLabel(props.basePitch)}
          </span>
          <button
            type="button"
            className={styles['key']}
            data-action="octave-up"
            aria-label="Octave up"
            onClick={() => {
              props.onOctave('up');
            }}
          >
            <Plus size={14} aria-hidden="true" />
          </button>
        </div>
        <ParamSlider
          label="Velocity"
          field="audition-velocity"
          value={props.velocity}
          range={PANEL_RANGES.velocity}
          readout={(value) => String(value)}
          onDraft={props.onVelocity}
          onCommit={props.onVelocity}
        />
      </div>
      <div className={styles['keys']} role="group" aria-label="Audition keyboard">
        {keys.map((key) => (
          <button
            key={key.pitch}
            type="button"
            className={key.color === 'white' ? styles['whiteKey'] : styles['blackKey']}
            data-audition-key={key.pitch}
            data-standing={key.pitch === props.lastPitch ? 'last' : 'standing'}
            aria-label={`Audition ${key.label}`}
            disabled={props.standing === 'empty'}
            style={
              key.color === 'white'
                ? { left: `${String((key.position / whites) * 100)}%`, width: `${String(100 / whites)}%` }
                : {
                    left: `${String((key.position / whites) * 100)}%`,
                    width: `${String(62 / whites)}%`,
                  }
            }
            onPointerDown={(event) => {
              event.preventDefault();
              props.onPress(`sounds-pointer-${String(event.pointerId)}`, key.pitch);
            }}
            onPointerEnter={(event) => {
              if (event.buttons > 0) {
                props.onPress(`sounds-pointer-${String(event.pointerId)}`, key.pitch);
              }
            }}
            onPointerUp={(event) => {
              props.onRelease(`sounds-pointer-${String(event.pointerId)}`);
            }}
            onPointerCancel={(event) => {
              props.onRelease(`sounds-pointer-${String(event.pointerId)}`);
            }}
            onPointerLeave={(event) => {
              if (event.buttons > 0) {
                props.onRelease(`sounds-pointer-${String(event.pointerId)}`);
              }
            }}
            onClick={(event) => {
              if (event.detail === 0) {
                props.onNote(key.pitch);
              }
            }}
          >
            {key.color === 'white' && key.label.startsWith('C') ? (
              <span className={styles['keyWord']}>{key.label}</span>
            ) : null}
          </button>
        ))}
      </div>
    </div>
  );
};

/**
 * The preset browser and synth panel screen.
 *
 * @param props - Project, player, and effects.
 * @returns The editor screen.
 */
export const PresetEditor = (props: PresetEditorProps) => {
  const { project, player } = props;
  const editing = useEditing();
  useHeldNoteGuard(player);
  const [slotNumber, setSlotNumber] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SlotFilter>('all');
  const [kind, setKind] = useState<EnvelopeKind>('volume');
  const [octave, setOctave] = useState(DEFAULT_KEYBOARD_OCTAVE);
  const [velocity, setVelocity] = useState(100);
  const [lastPitch, setLastPitch] = useState(60);
  const [clearAsked, setClearAsked] = useState<'none' | 'asked'>('none');
  const [saveAs, setSaveAs] = useState<'none' | 'asked'>('none');
  const nameField = useRef<HTMLInputElement>(null);
  const saveAsField = useRef<HTMLInputElement>(null);

  const views = presetSlotViews(project, FACTORY_PRESET_ENTRIES);
  const shown = filterPresetSlots(views, query, filter);
  const view = views[slotNumber];

  /** One preset sounded alone at one pitch, a refusal stated. */
  const sound = (preset: Preset, pitch: number): void => {
    const parsed = parsePitch(pitch);
    if (E.isLeft(parsed) || !isVelocity(velocity)) {
      return;
    }
    setLastPitch(pitch);
    void player.audition(preset, parsed.right, velocity).then((done) => {
      if (E.isLeft(done)) {
        props.onNotice({ kind: 'error', message: done.left });
      }
    });
  };

  /** The standing preset sounded at a pitch, an empty slot silent. */
  const audition = (pitch: number): void => {
    if (props.settings.audition === 'on' && view?.state.kind === 'occupied') {
      sound(view.state.preset, pitch);
    }
  };

  /**
   * One press held through the standing preset, the snapshot at the
   * press: a pointer, a computer key, or a MIDI key, each by its own
   * name, at the velocity its hand states.
   */
  const press = (name: string, pitch: Pitch, struck: Velocity): void => {
    if (props.settings.audition === 'on' && view?.state.kind === 'occupied') {
      setLastPitch(pitch);
      pressHeld(player, name, view.state.preset, pitch, struck, (message) => {
        props.onNotice({ kind: 'error', message });
      });
    }
  };

  /** One on-screen press, at the slider's velocity. */
  const pressKey = (name: string, pitch: number): void => {
    const parsed = parsePitch(pitch);
    if (E.isRight(parsed) && isVelocity(velocity)) {
      press(name, parsed.right, velocity);
    }
  };

  useEffect(() => {
    // A MIDI keyboard in Sounds simply plays the standing preset,
    // every key its pitch at its touch whatever layout step input
    // stands in: the split governs writing, not listening.
    return props.midi.subscribe((message) => {
      if (message.kind === 'note-on' && isPitch(message.note)) {
        press(
          `midi-${String(message.channel)}-${String(message.note)}`,
          message.note,
          message.velocity,
        );
      } else if (message.kind === 'note-off') {
        releaseHeld(player, `midi-${String(message.channel)}-${String(message.note)}`);
      } else if (
        message.kind === 'control-change' &&
        (message.controller === 120 || message.controller === 123)
      ) {
        player.allNotesOff();
      }
    });
  });

  useEffect(() => {
    /**
     * The keyboard: two rows of notes by physical code - the piano
     * roll's mapping whole, brackets shifting the octave - Space the
     * last note again, never the song, whose transport stands in Song,
     * and undo and redo passing through. Fields are never intercepted,
     * so a name being typed keeps its letters and a slider keeps its
     * arrows; Escape during a drag is the surface's own.
     */
    const onKey = (event: KeyboardEvent): void => {
      const focus = focusStandingOf(event.target);
      const overlay = overlayStandingNow();
      if (!screenShortcutsApply(focus, overlay)) {
        return;
      }
      const command = event.metaKey || event.ctrlKey;
      const pitch = pitchForKeyCode(event.code, octave);
      if (
        !command &&
        !event.altKey &&
        !event.repeat &&
        props.settings.computerKeyboard === 'on' &&
        O.isSome(pitch) &&
        isVelocity(velocity)
      ) {
        event.preventDefault();
        press(`sounds-key-${event.code}`, pitch.value, velocity);
      } else if (!command && (event.code === 'BracketLeft' || event.code === 'BracketRight')) {
        event.preventDefault();
        setOctave((standing) =>
          shiftKeyboardOctave(standing, event.code === 'BracketLeft' ? 'down' : 'up'),
        );
      } else if (
        event.key === ' ' &&
        !command &&
        !event.repeat &&
        spaceTogglesTransport(focus, overlay)
      ) {
        event.preventDefault();
        pressKey('sounds-space', lastPitch);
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
      }
    };
    /** A key let go ends its own press, wherever focus has gone since. */
    const onKeyUp = (event: KeyboardEvent): void => {
      releaseHeld(player, `sounds-key-${event.code}`);
      if (event.code === 'Space') {
        releaseHeld(player, 'sounds-space');
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  });

  if (view === undefined) {
    return null;
  }
  const slot: PresetSlot = view.slot;
  const preset = view.state.kind === 'occupied' ? view.state.preset : undefined;
  const kinds = preset === undefined ? [] : envelopeKindsFor(preset);
  const heldKind = kinds.includes(kind) ? kind : 'volume';

  /** A slot stated: the panel follows, a clear warning does not. */
  const show = (next: number): void => {
    setSlotNumber(next);
    setClearAsked('none');
    setSaveAs('none');
  };

  /** One pure edit landed: a domain refusal in its words, or one command. */
  const edit = (result: Either<DomainError, Preset>): void => {
    if (E.isLeft(result)) {
      props.onNotice({ kind: 'error', message: renderDomainError(result.left) });
      return;
    }
    props.onCommand(presetCommand(slot, result.right));
  };

  /**
   * The standing preset saved under the stated name, and shown where
   * it landed. Edits to a slot save the moment they are made, as every
   * command does; this is the explicit copy that leaves the source -
   * and every track naming it - exactly as it stood.
   */
  const saveCopy = (): void => {
    const done = savePresetAs(project, slot, saveAsField.current?.value.trim() ?? '');
    if (E.isLeft(done)) {
      props.onNotice({
        kind: 'error',
        message:
          done.left.kind === 'no-empty-slot'
            ? 'No empty slot stands to save into.'
            : done.left.kind === 'empty-slot'
              ? `Slot ${slotText(done.left.slot)} is empty.`
              : done.left.kind === 'name-taken'
                ? `Another slot already holds ${done.left.name}.`
                : renderDomainError(done.left.error),
      });
      return;
    }
    if (props.onCommand(done.right.command) === 'accepted') {
      show(done.right.slot);
      props.onNotice({ kind: 'info', message: `Saved as slot ${slotText(done.right.slot)}.` });
    }
  };

  /** One slot duplicated whole into the first empty slot, and shown there. */
  const duplicate = (entry: PresetSlotView): void => {
    const done = duplicatePreset(project, entry.slot);
    if (E.isLeft(done)) {
      props.onNotice({
        kind: 'error',
        message:
          done.left.kind === 'no-empty-slot'
            ? 'No empty slot stands to duplicate into.'
            : `Slot ${slotText(done.left.slot)} is empty.`,
      });
      return;
    }
    if (props.onCommand(done.right.command) === 'accepted') {
      show(done.right.slot);
      props.onNotice({ kind: 'info', message: `Duplicated to slot ${slotText(done.right.slot)}.` });
    }
  };

  /** One slot cleared, a referenced slot warned about first. */
  const clear = (entry: PresetSlotView): void => {
    if (entry.usedBy.length > 0 && (clearAsked === 'none' || entry.slot !== slot)) {
      show(entry.slot);
      setClearAsked('asked');
      props.onNotice({
        kind: 'error',
        message: `Track ${entry.usedBy.map((track) => String(track + 1)).join(', ')} names slot ${slotText(entry.slot)}; clearing it leaves silence there. Clear anyway?`,
      });
      return;
    }
    setClearAsked('none');
    props.onCommand(clearPresetCommand(entry.slot));
  };

  /** A new preset in an empty slot. */
  const makeNew = (entry: PresetSlotView): void => {
    show(entry.slot);
    props.onCommand(presetCommand(entry.slot, newPreset(freshPresetName(project, 'preset'))));
  };

  return (
    <div className={styles['editor']} data-preset-editor="true">
      <div className={styles['work']}>
        <section className={styles['browser']} aria-label="Preset slots">
          <div className={styles['browserHead']}>
            <h2 className={styles['title']}>Sounds</h2>
            <span className={styles['lcd']}>
              {String(views.filter((entry) => entry.state.kind === 'occupied').length)} / 256
            </span>
          </div>
          <label className={styles['searchField']}>
            <Search size={14} aria-hidden="true" />
            <span className={styles['srOnly']}>Search</span>
            <input
              className={styles['search']}
              type="search"
              placeholder="Search name, voice, slot"
              value={query}
              data-field="preset-search"
              onChange={(event) => {
                setQuery(event.currentTarget.value);
              }}
            />
          </label>
          <div className={styles['row']}>
            <label className={styles['field']}>
              Show
              <select
                className={styles['select']}
                value={filter}
                data-field="preset-filter"
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  const known: readonly SlotFilter[] = [
                    'all', 'occupied', 'custom', 'empty', ...FACTORY_PRESET_CATEGORIES,
                  ];
                  setFilter(known.find((entry) => entry === value) ?? 'all');
                }}
              >
                <option value="all">All 256</option>
                <option value="occupied">Occupied</option>
                <option value="custom">Custom</option>
                <option value="empty">Empty</option>
                {FACTORY_PRESET_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </label>
            <span className={styles['readout']} data-slot-count={shown.length}>
              {String(shown.length)} slots
            </span>
          </div>
          <div className={styles['slots']}>
            {shown.map((entry) => (
              <button
                key={entry.slot}
                type="button"
                className={entry.state.kind === 'empty' ? styles['slotEmpty'] : styles['slot']}
                aria-pressed={entry.slot === slot}
                data-preset-slot={entry.slot}
                onClick={() => {
                  show(entry.slot);
                }}
                onDoubleClick={() => {
                  if (entry.state.kind === 'occupied') {
                    sound(entry.state.preset, lastPitch);
                  }
                }}
                data-long-press-menu="true"
                onContextMenu={(event) => {
                  show(entry.slot);
                  editing.openMenu(
                    event,
                    `Slot ${slotText(entry.slot)}`,
                    entry.state.kind === 'empty'
                      ? [
                          {
                            kind: 'action',
                            label: 'New preset',
                            onSelect: () => {
                              makeNew(entry);
                            },
                          },
                        ]
                      : [
                          {
                            kind: 'action',
                            label: `Audition ${pitchLabel(lastPitch)}`,
                            onSelect: () => {
                              if (entry.state.kind === 'occupied') {
                                sound(entry.state.preset, lastPitch);
                              }
                            },
                          },
                          {
                            kind: 'action',
                            label: 'Duplicate',
                            onSelect: () => {
                              duplicate(entry);
                            },
                          },
                          {
                            kind: 'action',
                            label: 'Save as...',
                            onSelect: () => {
                              setSaveAs('asked');
                            },
                          },
                          { kind: 'rule' },
                          {
                            kind: 'action',
                            label: 'Clear slot',
                            onSelect: () => {
                              clear(entry);
                            },
                          },
                        ],
                  );
                }}
              >
                <span className={styles['slotNumber']}>{slotText(entry.slot)}</span>
                {entry.state.kind === 'occupied' ? (
                  <WaveGlyph voice={entry.state.preset.voice} width={30} height={12} />
                ) : (
                  <span className={styles['glyphEmpty']} aria-hidden="true" />
                )}
                <span className={styles['slotName']}>
                  {entry.state.kind === 'occupied' ? entry.state.preset.name : 'empty'}
                </span>
                <span className={styles['slotMeta']}>
                  {entry.state.kind === 'occupied'
                    ? O.isSome(entry.category)
                      ? entry.category.value
                      : 'custom'
                    : ''}
                </span>
                {entry.usedBy.length > 0 ? (
                  <span
                    className={styles['usedBadge']}
                    title={`Track ${entry.usedBy.map((track) => String(track + 1)).join(', ')}`}
                  >
                    T{entry.usedBy.map((track) => String(track + 1)).join(',')}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
          <span className={styles['saved']} data-saved="immediate">
            Edits save immediately
          </span>
        </section>
        <section className={styles['panel']} aria-label="Preset editor">
          <div className={styles['panelHead']}>
            <span className={styles['lcdBig']} data-current-slot={slot}>
              {slotText(slot)}
            </span>
            <h2 className={styles['presetName']}>{preset?.name ?? 'empty'}</h2>
            {O.isSome(view.category) ? (
              <span className={styles['chip']}>factory / {view.category.value}</span>
            ) : preset === undefined ? null : (
              <span className={styles['chip']}>custom</span>
            )}
            {view.usedBy.length > 0 ? (
              <span className={styles['usedBadge']} data-used-by={view.usedBy.join(',')}>
                track {view.usedBy.map((track) => String(track + 1)).join(', ')}
              </span>
            ) : null}
            {preset === undefined ? null : (
              <>
                <label className={styles['field']}>
                  <span className={styles['srOnly']}>Name</span>
                  <input
                    key={`${String(slot)}-${preset.name}`}
                    ref={nameField}
                    className={styles['name']}
                    type="text"
                    defaultValue={preset.name}
                    data-field="preset-name"
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        edit(renamedPreset(preset, nameField.current?.value ?? ''));
                      }
                    }}
                  />
                </label>
                <button
                  type="button"
                  className={styles['key']}
                  data-action="rename-preset"
                  onClick={() => {
                    edit(renamedPreset(preset, nameField.current?.value ?? ''));
                  }}
                >
                  Rename
                </button>
              </>
            )}
            <span className={styles['headSpacer']} />
            {preset === undefined ? null : (
              <>
                <button
                  type="button"
                  className={styles['play']}
                  data-action="audition-preset"
                  onClick={() => {
                    audition(lastPitch);
                  }}
                >
                  <Play size={14} aria-hidden="true" /> {pitchLabel(lastPitch)}
                </button>
                <button
                  type="button"
                  className={`${styles['key'] ?? ''} ${styles['iconKey'] ?? ''}`}
                  data-action="duplicate-preset"
                  aria-label="Duplicate preset"
                  title="Duplicate preset"
                  onClick={() => {
                    duplicate(view);
                  }}
                >
                  <Copy size={14} aria-hidden="true" />
                </button>
                <ToggleButton
                  action="save-preset-as"
                  label="Save as..."
                  title="Save as..."
                  pressed={saveAs === 'asked' ? 'pressed' : 'unpressed'}
                  onPress={() => {
                    setSaveAs(saveAs === 'asked' ? 'none' : 'asked');
                  }}
                >
                  <Save size={14} aria-hidden="true" />
                </ToggleButton>
                <button
                  type="button"
                  className={clearAsked === 'asked' ? styles['keyWarn'] : styles['key']}
                  data-action="clear-preset"
                  onClick={() => {
                    clear(view);
                  }}
                >
                  <Trash2 size={14} aria-hidden="true" />{' '}
                  {clearAsked === 'asked' ? 'Clear anyway' : 'Clear'}
                </button>
              </>
            )}
          </div>
          {preset === undefined ? (
            <div className={styles['emptyPanel']}>
              <p className={styles['dark']}>Empty slot: silence by the model.</p>
              <button
                type="button"
                className={`${styles['play'] ?? ''} ${styles['iconKey'] ?? ''}`}
                data-action="new-preset"
                aria-label="New preset"
                title="New preset"
                onClick={() => {
                  makeNew(view);
                }}
              >
                <Plus size={14} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <>
              {saveAs === 'asked' ? (
                <div className={styles['nameRow']}>
                  <span className={styles['row']} role="group" aria-label="Save preset as">
                    <label className={styles['field']}>
                      New name
                      <input
                        key={`${String(slot)}-${preset.name}-copy`}
                        ref={saveAsField}
                        className={styles['name']}
                        type="text"
                        defaultValue={freshPresetName(project, `${preset.name}-copy`)}
                        data-field="save-as-name"
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            saveCopy();
                          }
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className={styles['play']}
                      data-action="save-preset-copy"
                      onClick={saveCopy}
                    >
                      Save copy
                    </button>
                    <button
                      type="button"
                      className={styles['key']}
                      onClick={() => {
                        setSaveAs('none');
                      }}
                    >
                      Cancel
                    </button>
                  </span>
                </div>
              ) : null}
              <div className={styles['modules']}>
                <OscillatorModule
                  preset={preset}
                  onVoice={(next) => {
                    const dropsDuty =
                      preset.voice.kind === 'pulse' &&
                      next !== 'pulse' &&
                      O.isSome(preset.voice.dutyEnvelope);
                    if (
                      props.onCommand(presetCommand(slot, withVoiceKind(preset, next))) ===
                        'accepted' &&
                      dropsDuty
                    ) {
                      props.onNotice({
                        kind: 'info',
                        message: 'Duty and its envelope dropped: duty belongs to a pulse. Undo holds them.',
                      });
                    }
                  }}
                  onDuty={(duty) => {
                    if (isDutyCycle(duty)) {
                      props.onCommand(presetCommand(slot, withBaseDuty(preset, duty)));
                    }
                  }}
                />
                <EnvelopeModule
                  key={`${String(slot)}-${heldKind}`}
                  preset={preset}
                  kind={heldKind}
                  onEdit={edit}
                  selection={
                    <SegmentedControl
                      label="Envelope"
                      value={heldKind}
                      options={kinds.map((entry) => ({
                        value: entry,
                        label: (
                          <span className={styles['kindSegment']}>
                            <span
                              className={
                                O.isSome(envelopeOf(preset, entry))
                                  ? styles['dotOn']
                                  : styles['dotOff']
                              }
                              aria-hidden="true"
                            />
                            {KIND_LABELS[entry]}
                          </span>
                        ),
                        mark: ['data-envelope-kind', entry] as const,
                      }))}
                      onValue={setKind}
                    />
                  }
                />
                <ArpeggioModule key={`arp-${String(slot)}`} preset={preset} onEdit={edit} />
                <VibratoModule key={`vib-${String(slot)}`} preset={preset} onEdit={edit} />
              </div>
            </>
          )}
          <AuditionKeyboard
            basePitch={keyboardBasePitch(octave)}
            velocity={velocity}
            lastPitch={lastPitch}
            standing={preset === undefined ? 'empty' : 'occupied'}
            onNote={audition}
            onPress={pressKey}
            onRelease={(name) => {
              releaseHeld(player, name);
            }}
            onOctave={(direction) => {
              setOctave((standing) => shiftKeyboardOctave(standing, direction));
            }}
            onVelocity={setVelocity}
          />
        </section>
      </div>
    </div>
  );
};
