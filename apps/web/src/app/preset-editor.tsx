'use client';

import { FACTORY_PRESET_CATEGORIES, FACTORY_PRESET_ENTRIES } from '@kvadrat/audio-core/factory-presets';
import type { Command } from '@kvadrat/domain/commands';
import type { DomainError } from '@kvadrat/domain/errors';
import type { Envelope, Preset } from '@kvadrat/domain/preset';
import { DUTY_CYCLES, isDutyCycle } from '@kvadrat/domain/preset';
import type { PresetSlot, Velocity } from '@kvadrat/domain/primitives';
import { isPresetSlot, isVelocity, parsePitch } from '@kvadrat/domain/primitives';
import type { Project } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useEffect, useRef, useState } from 'react';

import { AUDITION_SECONDS } from '../audio/audition';
import type { Player } from '../audio/player';
import { chipTracks } from '../piano-roll/clips';
import type { EnvelopeKind, FrameEdit, SlotFilter } from '../presets/presets';
import {
  clearPresetCommand,
  defaultEnvelope,
  deleteFrame,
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
import { savePresetAs, trackSoundRows } from '../presets/sounds';
import { renderDomainError } from '../state/editor-state';
import type { EditorNotice } from './piano-roll';
import { screenShortcutsApply, spaceTogglesTransport } from '../state/keyboard-guard';
import { focusStandingOf, overlayStandingNow } from './keyboard-standing';
import styles from './preset-editor.module.css';

/**
 * The preset browser and editor: all 256 slots as real buttons, one
 * preset edited whole, and no rule of its own. The filing, the
 * search, the frame geometry, and every edit are the pure presets
 * module; this component turns pointers, keys, and fields into those
 * readings and states refusals in the domain's words.
 *
 * An envelope is drawn as the frames the domain stores - one stepped
 * bar per 1/60-second frame in SVG, no curve fitted over them - and a
 * drag paints frames, previewing the edit and committing it as one
 * command on release, Escape discarding it. SVG rather than a second
 * Canvas: the surface needs no marked mutation exception (ADR 0019
 * asked for a decision before one), and the frames are elements. The
 * pointer is never the only route: the frame list stands in text, and
 * numeric fields state any frame, its exact value, insert, delete,
 * and the loop start, so everything a drag can do a keyboard can do,
 * pitch to one cent where a drag states ten.
 *
 * Audition is ADR 0019's rendered buffer: the core's own chip voice,
 * the preset alone at a stated length, no mixer, sends, or limiter,
 * and the screen says so. Slots are editable in a project, factory
 * slots included; a category stands only while a slot holds a factory
 * preset whole, because category is catalog metadata, not song data.
 */

/** The envelope surface in its own units; CSS scales it whole. */
const SURFACE = { width: 640, height: 160 } as const;

/** The velocity an audition sounds at. */
const AUDITION_VELOCITY: Velocity = (() => {
  const value = 100;
  if (!isVelocity(value)) {
    throw new Error('The audition velocity was not a velocity');
  }
  return value;
})();

/** Audition pitches offered, middle C among them. */
const AUDITION_PITCHES: readonly { readonly pitch: number; readonly label: string }[] = [
  { pitch: 36, label: 'C2' },
  { pitch: 48, label: 'C3' },
  { pitch: 60, label: 'C4' },
  { pitch: 72, label: 'C5' },
  { pitch: 84, label: 'C6' },
];

/** Envelope kinds as shown. */
const KIND_LABELS: Readonly<Record<EnvelopeKind, string>> = {
  volume: 'Volume',
  pitch: 'Pitch',
  duty: 'Duty',
};

/** A slot number padded as hardware states it. */
const slotText = (slot: number): string => String(slot).padStart(3, '0');

/** Props: the project, the player, and the studio's effects. */
export type PresetEditorProps = {
  readonly project: Project;
  readonly player: Player;
  readonly onCommand: (command: Command) => 'accepted' | 'refused';
  readonly onNotice: (notice: EditorNotice) => void;
  readonly onTogglePlay: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
};

/** What an editor section is handed: the preset, and how an edit lands. */
type SectionProps = {
  readonly preset: Preset;
  readonly onEdit: (edit: Either<DomainError, Preset>) => void;
};

/**
 * One envelope: the stepped frames, a drag that paints them as one
 * command, and the numeric route to the same frames.
 *
 * @param props - Preset, kind, and the edit effect.
 * @returns The envelope section.
 */
const EnvelopeSection = (props: SectionProps & { readonly kind: EnvelopeKind }) => {
  const { preset, kind } = props;
  const standing = envelopeOf(preset, kind);
  const [frame, setFrame] = useState(0);
  const [drag, setDrag] = useState<
    { readonly kind: 'none' } | { readonly kind: 'paint'; readonly edits: readonly FrameEdit[] }
  >({ kind: 'none' });
  const valueField = useRef<HTMLInputElement>(null);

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

  if (O.isNone(standing)) {
    return (
      <div className={styles['section']}>
        <p className={styles['readout']} data-envelope-absent={kind}>
          No {kind} envelope.
        </p>
        <button
          type="button"
          className={styles['key']}
          data-action="add-envelope"
          onClick={() => {
            props.onEdit(withEnvelope(preset, kind, O.some(defaultEnvelope(preset, kind))));
          }}
        >
          Add {kind} envelope
        </button>
      </div>
    );
  }

  const envelope = standing.value;
  const values = drag.kind === 'paint' ? paintFrames(envelope.values, drag.edits) : envelope.values;
  const held = Math.min(Math.max(0, frame), values.length - 1);
  const range = envelopeRange(kind);
  const frameWidth = SURFACE.width / values.length;
  const zeroY = pixelsForValue(kind, kind === 'pitch' ? 0 : range.min, SURFACE.height);

  /** The frame and value a pointer on the surface states. */
  const editAt = (event: ReactPointerEvent<SVGSVGElement>): FrameEdit => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * SURFACE.width;
    const y = ((event.clientY - rect.top) / rect.height) * SURFACE.height;
    return {
      frame: frameAtPixels(x, SURFACE.width, values.length),
      value: valueAtPixels(kind, y, SURFACE.height),
    };
  };

  /** One envelope edit stated whole, judged by the domain parser. */
  const state = (next: Envelope<number>): void => {
    props.onEdit(withEnvelope(preset, kind, O.some(next)));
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
    <div className={styles['section']}>
      <svg
        className={styles['envelope']}
        viewBox={`0 0 ${String(SURFACE.width)} ${String(SURFACE.height)}`}
        role="img"
        aria-label={`${KIND_LABELS[kind]} envelope, ${String(values.length)} frames of 1/60 second. The numeric fields below edit the same frames.`}
        data-envelope={kind}
        data-values={values.join(',')}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          const edit = editAt(event);
          setFrame(edit.frame);
          setDrag({ kind: 'paint', edits: [edit] });
        }}
        onPointerMove={(event) => {
          if (drag.kind === 'paint') {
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
        <line x1={0} x2={SURFACE.width} y1={zeroY} y2={zeroY} className={styles['zero']} />
        {values.map((value, index) => {
          const y = pixelsForValue(kind, value, SURFACE.height);
          return (
            <rect
              key={index}
              x={index * frameWidth + 0.5}
              y={Math.min(y, zeroY)}
              width={Math.max(1, frameWidth - 1)}
              height={Math.max(2, Math.abs(zeroY - y))}
              className={index === held ? styles['frameHeld'] : styles['frame']}
            />
          );
        })}
        {O.isNone(envelope.loopStart) ? null : (
          <line
            x1={envelope.loopStart.value * frameWidth}
            x2={envelope.loopStart.value * frameWidth}
            y1={0}
            y2={SURFACE.height}
            className={styles['loopMark']}
          />
        )}
      </svg>
      <p className={styles['readout']} data-envelope-readout={kind}>
        {String(values.length)} frames, 1/60 s each, {range.unit} {String(range.min)} to{' '}
        {String(range.max)}
        {O.isSome(envelope.loopStart)
          ? `, loop from frame ${String(envelope.loopStart.value)}`
          : ', last frame holds'}
        {': '}
        <span data-envelope-values={kind}>{values.join(' ')}</span>
      </p>
      <div className={styles['row']}>
        <label className={styles['field']}>
          Frame
          <input
            className={styles['number']}
            type="number"
            min={0}
            max={values.length - 1}
            value={held}
            data-field="frame"
            onChange={(event) => {
              setFrame(Number(event.currentTarget.value));
            }}
          />
        </label>
        {kind === 'duty' ? (
          <label className={styles['field']}>
            Duty
            <select
              className={styles['select']}
              value={String(values[held] ?? 50)}
              data-field="frame-duty"
              onChange={(event) => {
                const duty = Number(event.currentTarget.value);
                if (isDutyCycle(duty)) {
                  state({ ...envelope, values: paintFrames(envelope.values, [{ frame: held, value: duty }]) });
                }
              }}
            >
              {DUTY_CYCLES.map((duty) => (
                <option key={duty} value={duty}>
                  {String(duty)}%
                </option>
              ))}
            </select>
          </label>
        ) : (
          <>
            <label className={styles['field']}>
              Value
              <input
                key={`${String(held)}-${String(values[held] ?? 0)}`}
                ref={valueField}
                className={styles['number']}
                type="number"
                min={range.min}
                max={range.max}
                defaultValue={values[held] ?? 0}
                data-field="frame-value"
              />
            </label>
            <button
              type="button"
              className={styles['key']}
              data-action="set-frame"
              onClick={() => {
                state({
                  ...envelope,
                  values: paintFrames(envelope.values, [
                    { frame: held, value: Number(valueField.current?.value ?? '') },
                  ]),
                });
              }}
            >
              Set frame
            </button>
          </>
        )}
        <button
          type="button"
          className={styles['key']}
          data-action="insert-frame"
          onClick={() => {
            state(insertFrame(envelope, held));
            setFrame(held + 1);
          }}
        >
          Insert frame
        </button>
        <button
          type="button"
          className={styles['key']}
          data-action="delete-frame"
          onClick={() => {
            state(deleteFrame(envelope, held));
          }}
        >
          Delete frame
        </button>
        {O.isSome(envelope.loopStart) && envelope.loopStart.value === held ? (
          <button
            type="button"
            className={styles['key']}
            data-action="no-loop"
            onClick={() => {
              state(withLoopStart(envelope, O.none));
            }}
          >
            No loop
          </button>
        ) : (
          <button
            type="button"
            className={styles['key']}
            data-action="loop-from-frame"
            onClick={() => {
              state(withLoopStart(envelope, O.some(held)));
            }}
          >
            Loop from frame
          </button>
        )}
        <button
          type="button"
          className={styles['key']}
          data-action="remove-envelope"
          onClick={() => {
            props.onEdit(withEnvelope(preset, kind, O.none));
          }}
        >
          Remove envelope
        </button>
      </div>
    </div>
  );
};

/**
 * The arpeggio: semitone steps and frames a step, drafted in fields
 * and stated whole, so a half-typed number is never a command.
 *
 * @param props - Preset and the edit effect.
 * @returns The arpeggio section.
 */
const ArpeggioSection = (props: SectionProps) => {
  const standing = props.preset.arpeggio;
  const [steps, setSteps] = useState<readonly string[]>(
    O.isSome(standing) ? standing.value.semitones.map(String) : [],
  );
  const [frames, setFrames] = useState(
    O.isSome(standing) ? String(standing.value.framesPerStep) : '2',
  );
  if (O.isNone(standing)) {
    return (
      <div className={styles['row']}>
        <span className={styles['readout']} data-arpeggio="none">No arpeggio.</span>
        <button
          type="button"
          className={styles['key']}
          data-action="add-arpeggio"
          onClick={() => {
            props.onEdit(withArpeggio(props.preset, O.some({ semitones: [0, 4, 7, 12], framesPerStep: 2 })));
          }}
        >
          Add arpeggio
        </button>
      </div>
    );
  }
  return (
    <div className={styles['row']} data-arpeggio={standing.value.semitones.join(',')}>
      <span className={styles['readout']}>Arpeggio semitones</span>
      {steps.map((step, index) => (
        <label key={index} className={styles['field']}>
          <span className={styles['srOnly']}>Step {String(index + 1)}</span>
          <input
            className={styles['numberSmall']}
            type="number"
            min={-24}
            max={24}
            value={step}
            data-field={`arp-step-${String(index)}`}
            onChange={(event) => {
              setSteps(steps.map((value, at) => (at === index ? event.currentTarget.value : value)));
            }}
          />
        </label>
      ))}
      <label className={styles['field']}>
        Frames/step
        <input
          className={styles['numberSmall']}
          type="number"
          min={1}
          max={30}
          value={frames}
          data-field="arp-frames"
          onChange={(event) => {
            setFrames(event.currentTarget.value);
          }}
        />
      </label>
      <button
        type="button"
        className={styles['key']}
        data-action="arp-add-step"
        onClick={() => {
          setSteps([...steps, '0']);
        }}
      >
        + Step
      </button>
      <button
        type="button"
        className={styles['key']}
        data-action="arp-remove-step"
        onClick={() => {
          setSteps(steps.slice(0, -1));
        }}
      >
        - Step
      </button>
      <button
        type="button"
        className={styles['key']}
        data-action="apply-arpeggio"
        onClick={() => {
          props.onEdit(withArpeggio(props.preset, O.some({
            semitones: steps.map(Number),
            framesPerStep: Number(frames),
          })));
        }}
      >
        Apply arpeggio
      </button>
      <button
        type="button"
        className={styles['key']}
        data-action="remove-arpeggio"
        onClick={() => {
          props.onEdit(withArpeggio(props.preset, O.none));
        }}
      >
        Remove
      </button>
    </div>
  );
};

/**
 * The vibrato: delay frames, rate, and depth, drafted and stated whole.
 *
 * @param props - Preset and the edit effect.
 * @returns The vibrato section.
 */
const VibratoSection = (props: SectionProps) => {
  const standing = props.preset.vibrato;
  const [delay, setDelay] = useState(O.isSome(standing) ? String(standing.value.delayFrames) : '30');
  const [rate, setRate] = useState(O.isSome(standing) ? String(standing.value.rateHz) : '5.5');
  const [depth, setDepth] = useState(O.isSome(standing) ? String(standing.value.depthCents) : '40');
  if (O.isNone(standing)) {
    return (
      <div className={styles['row']}>
        <span className={styles['readout']} data-vibrato="none">No vibrato.</span>
        <button
          type="button"
          className={styles['key']}
          data-action="add-vibrato"
          onClick={() => {
            props.onEdit(withVibrato(props.preset, O.some({ delayFrames: 30, rateHz: 5.5, depthCents: 40 })));
          }}
        >
          Add vibrato
        </button>
      </div>
    );
  }
  /** One drafted number field of the vibrato. */
  const field = (
    label: string,
    name: string,
    value: string,
    set: (next: string) => void,
    step: string,
  ) => (
    <label className={styles['field']}>
      {label}
      <input
        className={styles['numberSmall']}
        type="number"
        step={step}
        value={value}
        data-field={name}
        onChange={(event) => {
          set(event.currentTarget.value);
        }}
      />
    </label>
  );
  return (
    <div
      className={styles['row']}
      data-vibrato={`${String(standing.value.delayFrames)},${String(standing.value.rateHz)},${String(standing.value.depthCents)}`}
    >
      <span className={styles['readout']}>Vibrato</span>
      {field('Delay frames', 'vibrato-delay', delay, setDelay, '1')}
      {field('Rate Hz', 'vibrato-rate', rate, setRate, '0.1')}
      {field('Depth cents', 'vibrato-depth', depth, setDepth, '1')}
      <button
        type="button"
        className={styles['key']}
        data-action="apply-vibrato"
        onClick={() => {
          props.onEdit(withVibrato(props.preset, O.some({
            delayFrames: Number(delay),
            rateHz: Number(rate),
            depthCents: Number(depth),
          })));
        }}
      >
        Apply vibrato
      </button>
      <button
        type="button"
        className={styles['key']}
        data-action="remove-vibrato"
        onClick={() => {
          props.onEdit(withVibrato(props.preset, O.none));
        }}
      >
        Remove
      </button>
    </div>
  );
};

/**
 * The preset browser and editor screen.
 *
 * @param props - Project, player, and effects.
 * @returns The editor screen.
 */
export const PresetEditor = (props: PresetEditorProps) => {
  const { project, player } = props;
  const [slotNumber, setSlotNumber] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SlotFilter>('all');
  const [kind, setKind] = useState<EnvelopeKind>('volume');
  const [pitch, setPitch] = useState(60);
  const [trackIndex, setTrackIndex] = useState<number | undefined>(undefined);
  const [clearAsked, setClearAsked] = useState<'none' | 'asked'>('none');
  const [saveAs, setSaveAs] = useState<'none' | 'asked'>('none');
  const nameField = useRef<HTMLInputElement>(null);
  const saveAsField = useRef<HTMLInputElement>(null);

  const views = presetSlotViews(project, FACTORY_PRESET_ENTRIES);
  const shown = filterPresetSlots(views, query, filter);
  const view = views[slotNumber];
  const tracks = chipTracks(project);
  const target = tracks.find((track) => track.index === trackIndex) ?? tracks[0];

  useEffect(() => {
    /**
     * The keyboard: space plays, undo and redo pass through. Fields
     * are never intercepted, and every control is a real element, so
     * tab reaches the whole screen; Escape during an envelope drag is
     * the envelope's own.
     */
    const onKey = (event: KeyboardEvent): void => {
      const focus = focusStandingOf(event.target);
      const overlay = overlayStandingNow();
      if (!screenShortcutsApply(focus, overlay)) {
        return;
      }
      const command = event.metaKey || event.ctrlKey;
      if (event.key === ' ' && !command && spaceTogglesTransport(focus, overlay)) {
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
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  });

  if (view === undefined) {
    return null;
  }
  const slot: PresetSlot = view.slot;
  const preset = view.state.kind === 'occupied' ? view.state.preset : undefined;
  const kinds = preset === undefined ? [] : envelopeKindsFor(preset);
  const heldKind = kinds.includes(kind) ? kind : 'volume';

  /** A slot stated: the editor follows, a clear warning does not. */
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

  /** The standing preset sounded alone, a refusal stated. */
  const audition = (): void => {
    const parsed = parsePitch(pitch);
    if (preset === undefined || E.isLeft(parsed)) {
      return;
    }
    void player.audition(preset, parsed.right, AUDITION_VELOCITY).then((done) => {
      props.onNotice(
        E.isLeft(done)
          ? { kind: 'error', message: done.left }
          : { kind: 'info', message: `Auditioning ${preset.name}: preset alone, no mixer or effects.` },
      );
    });
  };

  /**
   * The standing preset saved under the stated name, and shown where
   * it landed. Edits to a slot save the moment they are made, as
   * every command does; this is the explicit copy that leaves the
   * source - and every track naming it - exactly as it stood.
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

  /** The slot cleared, a referenced slot warned about first. */
  const clear = (): void => {
    if (view.usedBy.length > 0 && clearAsked === 'none') {
      setClearAsked('asked');
      props.onNotice({
        kind: 'error',
        message: `Track ${view.usedBy.map((track) => String(track + 1)).join(', ')} names slot ${slotText(slot)}; clearing it leaves silence there. Clear anyway?`,
      });
      return;
    }
    setClearAsked('none');
    props.onCommand(clearPresetCommand(slot));
  };

  return (
    <div className={styles['editor']} data-preset-editor="true">
      <div className={styles['bar']}>
        <h2 className={styles['title']}>Sounds</h2>
        <span className={styles['readout']}>
          {String(views.filter((entry) => entry.state.kind === 'occupied').length)} of 256 slots
        </span>
        <span className={styles['saved']} data-saved="immediate">
          Edits save immediately
        </span>
        <span className={styles['help']}>
          Preview: preset alone, {String(AUDITION_SECONDS)} s
        </span>
      </div>
      <div className={styles['tracks']} role="group" aria-label="Track sounds">
        {trackSoundRows(project).map((row) =>
          row.kind === 'drums' ? (
            <div
              key={row.track.index}
              className={styles['trackDrums']}
              data-track-sound={row.track.index}
            >
              <span className={styles['trackNumber']}>{String(row.track.index + 1)}</span>
              <span className={styles['trackName']}>
                {O.isSome(row.track.name) ? row.track.name.value : row.track.id}
              </span>
              <span className={styles['trackPreset']}>{row.kit} kit</span>
            </div>
          ) : (
            <button
              key={row.track.index}
              type="button"
              className={styles['track']}
              data-track-sound={row.track.index}
              aria-pressed={target?.index === row.track.index}
              aria-label={`Track ${String(row.track.index + 1)} ${O.isSome(row.track.name) ? row.track.name.value : row.track.id}, slot ${slotText(row.preset)} ${O.isSome(row.presetName) ? row.presetName.value : 'empty'}`}
              onClick={() => {
                setTrackIndex(row.track.index);
                show(row.preset);
              }}
            >
              <span className={styles['trackNumber']}>{String(row.track.index + 1)}</span>
              <span className={styles['trackName']}>
                {O.isSome(row.track.name) ? row.track.name.value : row.track.id}
              </span>
              <span className={styles['trackPreset']}>
                {slotText(row.preset)}{' '}
                {O.isSome(row.presetName) ? row.presetName.value : 'empty'}
              </span>
            </button>
          ),
        )}
      </div>
      <div className={styles['work']}>
        <section className={styles['browser']} aria-label="Preset slots">
          <div className={styles['row']}>
            <label className={styles['field']}>
              Search
              <input
                className={styles['search']}
                type="search"
                value={query}
                data-field="preset-search"
                onChange={(event) => {
                  setQuery(event.currentTarget.value);
                }}
              />
            </label>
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
          </div>
          <p className={styles['readout']} data-slot-count={shown.length}>
            {String(shown.length)} slots
          </p>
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
              >
                <span>{slotText(entry.slot)}</span>
                <span className={styles['slotName']}>
                  {entry.state.kind === 'occupied' ? entry.state.preset.name : 'empty'}
                </span>
                <span className={styles['slotMeta']}>
                  {entry.state.kind === 'occupied'
                    ? `${voiceLabel(entry.state.preset)}${O.isSome(entry.category) ? ` / ${entry.category.value}` : ''}${entry.usedBy.length > 0 ? ` / track ${entry.usedBy.map((track) => String(track + 1)).join(',')}` : ''}`
                    : entry.usedBy.length > 0
                      ? `track ${entry.usedBy.map((track) => String(track + 1)).join(',')} silent`
                      : ''}
                </span>
              </button>
            ))}
          </div>
        </section>
        <section className={styles['panel']} aria-label="Preset editor">
          <div className={styles['row']}>
            <h2 className={styles['title']} data-current-slot={slot}>
              {slotText(slot)} {preset?.name ?? 'empty'}
            </h2>
            {O.isSome(view.category) ? (
              <span className={styles['readout']}>factory / {view.category.value}</span>
            ) : preset === undefined ? null : (
              <span className={styles['readout']}>custom</span>
            )}
            {view.usedBy.length > 0 ? (
              <span className={styles['readout']} data-used-by={view.usedBy.join(',')}>
                track {view.usedBy.map((track) => String(track + 1)).join(', ')}
              </span>
            ) : null}
          </div>
          <div className={styles['row']}>
            <label className={styles['field']}>
              Track
              <select
                className={styles['select']}
                value={String(target?.index ?? 0)}
                data-field="assign-track"
                onChange={(event) => {
                  setTrackIndex(Number(event.currentTarget.value));
                }}
              >
                {tracks.map((track) => (
                  <option key={track.index} value={track.index}>
                    {String(track.index + 1)} {track.id} / {track.role}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={styles['key']}
              data-action="assign-preset"
              onClick={() => {
                if (target !== undefined && isPresetSlot(slot)) {
                  if (props.onCommand({ kind: 'set-track-preset', track: target.index, preset: slot }) === 'accepted') {
                    props.onNotice({
                      kind: 'info',
                      message: `Track ${String(target.index + 1)} plays slot ${slotText(slot)}${preset === undefined ? ', which is empty and silent' : ` ${preset.name}`}.`,
                    });
                  }
                }
              }}
            >
              {`Assign slot ${slotText(slot)} to track`}
            </button>
          </div>
          {preset === undefined ? (
            <div className={styles['section']}>
              <p className={styles['readout']}>Empty slot: silence by the model.</p>
              <button
                type="button"
                className={styles['key']}
                data-action="new-preset"
                onClick={() => {
                  props.onCommand(presetCommand(slot, newPreset(freshPresetName(project, 'preset'))));
                }}
              >
                New preset
              </button>
            </div>
          ) : (
            <>
              <div className={styles['row']}>
                <label className={styles['field']}>
                  Name
                  <input
                    key={`${String(slot)}-${preset.name}`}
                    ref={nameField}
                    className={styles['name']}
                    type="text"
                    defaultValue={preset.name}
                    data-field="preset-name"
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
                <label className={styles['field']}>
                  Waveform
                  <select
                    className={styles['select']}
                    value={preset.voice.kind}
                    data-field="waveform"
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      const next = value === 'triangle' || value === 'noise' ? value : 'pulse';
                      const dropsDuty =
                        preset.voice.kind === 'pulse' &&
                        next !== 'pulse' &&
                        O.isSome(preset.voice.dutyEnvelope);
                      if (props.onCommand(presetCommand(slot, withVoiceKind(preset, next))) === 'accepted' && dropsDuty) {
                        props.onNotice({
                          kind: 'info',
                          message: 'Duty and its envelope dropped: duty belongs to a pulse. Undo holds them.',
                        });
                      }
                    }}
                  >
                    <option value="pulse">Pulse</option>
                    <option value="triangle">Triangle</option>
                    <option value="noise">Noise</option>
                  </select>
                </label>
                {preset.voice.kind === 'pulse' ? (
                  <label className={styles['field']}>
                    Base duty
                    <select
                      className={styles['select']}
                      value={String(preset.voice.duty)}
                      data-field="base-duty"
                      onChange={(event) => {
                        const duty = Number(event.currentTarget.value);
                        if (isDutyCycle(duty)) {
                          props.onCommand(presetCommand(slot, withBaseDuty(preset, duty)));
                        }
                      }}
                    >
                      {DUTY_CYCLES.map((duty) => (
                        <option key={duty} value={duty}>
                          {String(duty)}%
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <label className={styles['field']}>
                  Pitch
                  <select
                    className={styles['select']}
                    value={String(pitch)}
                    data-field="audition-pitch"
                    onChange={(event) => {
                      setPitch(Number(event.currentTarget.value));
                    }}
                  >
                    {AUDITION_PITCHES.map((entry) => (
                      <option key={entry.pitch} value={entry.pitch}>
                        {entry.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className={styles['play']} data-action="audition-preset" onClick={audition}>
                  Audition
                </button>
                <button
                  type="button"
                  className={styles['key']}
                  data-action="save-preset-as"
                  aria-pressed={saveAs === 'asked'}
                  onClick={() => {
                    setSaveAs(saveAs === 'asked' ? 'none' : 'asked');
                  }}
                >
                  Save as...
                </button>
                <button
                  type="button"
                  className={clearAsked === 'asked' ? styles['keyWarn'] : styles['key']}
                  data-action="clear-preset"
                  onClick={clear}
                >
                  {clearAsked === 'asked' ? 'Clear anyway' : 'Clear slot'}
                </button>
              </div>
              {saveAs === 'asked' ? (
                <div className={styles['row']} role="group" aria-label="Save preset as">
                  <label className={styles['field']}>
                    New name
                    <input
                      key={`${String(slot)}-${preset.name}-copy`}
                      ref={saveAsField}
                      className={styles['name']}
                      type="text"
                      defaultValue={freshPresetName(project, `${preset.name}-copy`)}
                      data-field="save-as-name"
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
                </div>
              ) : null}
              <div className={styles['row']} role="group" aria-label="Envelope">
                {kinds.map((entry) => (
                  <button
                    key={entry}
                    type="button"
                    className={styles['key']}
                    aria-pressed={entry === heldKind}
                    data-envelope-kind={entry}
                    onClick={() => {
                      setKind(entry);
                    }}
                  >
                    {KIND_LABELS[entry]}
                  </button>
                ))}
              </div>
              <EnvelopeSection
                key={`${String(slot)}-${heldKind}`}
                preset={preset}
                kind={heldKind}
                onEdit={edit}
              />
              <ArpeggioSection
                key={`arp-${String(slot)}-${O.isSome(preset.arpeggio) ? `${preset.arpeggio.value.semitones.join(',')}:${String(preset.arpeggio.value.framesPerStep)}` : 'none'}`}
                preset={preset}
                onEdit={edit}
              />
              <VibratoSection
                key={`vib-${String(slot)}-${O.isSome(preset.vibrato) ? `${String(preset.vibrato.value.delayFrames)}:${String(preset.vibrato.value.rateHz)}:${String(preset.vibrato.value.depthCents)}` : 'none'}`}
                preset={preset}
                onEdit={edit}
              />
            </>
          )}
        </section>
      </div>
    </div>
  );
};
