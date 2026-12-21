'use client';

import { X } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { MidiLayout, SplitPoints } from '../midi/split-step';
import { keyMapOf } from '../midi/split-step';
import type { MidiStatus } from '../midi/web-midi';
import { renderMidiStatus } from '../midi/web-midi';
import { pianoKeys, pitchLabel } from '../presets/panel';
import type { AppSettings, SettingSwitch } from '../settings/app-settings';
import { splitsOf, withSplits } from '../settings/app-settings';
import styles from './app-settings.module.css';
import { SegmentedControl, ToggleButton } from './shell';

/**
 * The application settings (ADR 0035), drawn as the thing they
 * govern: a keyboard with its registers colored and every key
 * wearing its function, the split points standing on the keys they
 * divide and dragged along them. No field asks for a note number,
 * because nobody thinks in note numbers - the hand points at the
 * key where pitch should start, and that is the setting. The song's
 * settings stand in Song and are not here; these are the hand's.
 */

/** The span a layout is drawn over: five octaves, or the twenty-five keys whole. */
const spanOf = (layout: MidiLayout): { readonly first: number; readonly octaves: number } =>
  layout === 'compressed' ? { first: 48, octaves: 2 } : { first: 24, octaves: 5 };

/** A layout in words, with what it is for. */
const LAYOUT_WORDS: Readonly<Record<MidiLayout, string>> = {
  regular: 'Every key is its pitch, at the touch it was struck with.',
  split: 'Duration and operations low, velocity in the middle, pitch high. Drag the red handles.',
  compressed:
    'Twenty-five keys: nine functions, three velocities, C to C. The modifier key cycles dot and triplet; tie and erase stay on the screen.',
};

/** Props: the settings, where MIDI stands, and the routes out. */
export type AppSettingsProps = {
  readonly settings: AppSettings;
  readonly midi: MidiStatus;
  readonly onSettings: (settings: AppSettings) => void;
  readonly onRequestMidi: () => void;
  readonly onClose: () => void;
};

/**
 * One switch of the screen, an LED toggle like every toggle here.
 *
 * @param props - Its name, standing, and route.
 * @returns The toggle.
 */
const Switch = (props: {
  readonly label: string;
  readonly action: string;
  readonly value: SettingSwitch;
  readonly onValue: (value: SettingSwitch) => void;
}) => (
  <ToggleButton
    action={props.action}
    pressed={props.value === 'on' ? 'pressed' : 'unpressed'}
    onPress={() => {
      props.onValue(props.value === 'on' ? 'off' : 'on');
    }}
  >
    {props.label}
  </ToggleButton>
);

/**
 * The settings screen.
 *
 * @param props - Settings, MIDI standing, and effects.
 * @returns The screen.
 */
export const AppSettingsScreen = (props: AppSettingsProps) => {
  const { settings, midi } = props;
  const [dragging, setDragging] = useState<'none' | 'low' | 'high'>('none');
  const [inspected, setInspected] = useState<number | undefined>(undefined);
  const splits = splitsOf(settings);
  const span = spanOf(settings.layout);
  const keys = pianoKeys(span.first, span.octaves);
  const whites = keys.filter((key) => key.color === 'white').length;
  const mapped = keyMapOf(
    settings.layout,
    splits,
    span.first,
    span.first + span.octaves * 12,
  );
  const standing = mapped.find((key) => key.note === inspected);
  const chosen = settings.device.kind === 'device' ? settings.device : undefined;

  useEffect(() => {
    /** A drag ends wherever the pointer lets go. */
    const up = (): void => {
      setDragging('none');
    };
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointerup', up);
    };
  }, []);

  /** One split point restated at a key, the other standing. */
  const move = (which: 'low' | 'high', note: number): void => {
    const next: SplitPoints =
      which === 'low' ? { low: note, high: splits.high } : { low: splits.low, high: note };
    props.onSettings(withSplits(settings, next));
  };

  /** Where a boundary before a note stands, as a share of the keyboard. */
  const boundary = (note: number): number => {
    const key = keys.find((entry) => entry.pitch >= note);
    return key === undefined ? 100 : (key.position / whites) * 100;
  };

  /** One split handle: dragged, or walked by arrows where a pointer cannot. */
  const handle = (which: 'low' | 'high', label: string) => (
    <button
      type="button"
      className={styles['handle']}
      data-split-handle={which}
      data-split-note={which === 'low' ? splits.low : splits.high}
      aria-label={`${label} split point at ${pitchLabel(which === 'low' ? splits.low : splits.high)}. Drag, or use the arrow keys.`}
      style={{ left: `${String(boundary(which === 'low' ? splits.low : splits.high))}%` }}
      onPointerDown={(event) => {
        event.preventDefault();
        // A second finger drags no split point (ADR 0042).
        setDragging(event.isPrimary ? which : 'none');
      }}
      onKeyDown={(event) => {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (step !== 0) {
          event.preventDefault();
          move(which, (which === 'low' ? splits.low : splits.high) + step);
        }
      }}
    >
      <span className={styles['handleWord']}>{label}</span>
    </button>
  );

  return (
    <section
      className={styles['screen']}
      aria-label="Settings"
      data-app-settings="true"
      data-layout={settings.layout}
      data-midi-status={midi.kind}
    >
      <div className={styles['head']}>
        <h2 className={styles['title']}>Settings</h2>
        <span className={styles['headNote']}>The hand, not the song. Kept in this browser.</span>
        <span className={styles['spacer']} />
        <button
          type="button"
          className={styles['key']}
          data-action="close-settings"
          aria-label="Close settings"
          onClick={props.onClose}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div className={styles['row']}>
        <span className={styles['field']}>MIDI keyboard</span>
        <SegmentedControl
          label="MIDI keyboard layout"
          field="midi-layout"
          value={settings.layout}
          options={[
            { value: 'regular', label: 'Regular', action: 'layout-regular' },
            { value: 'split', label: 'Split', action: 'layout-split' },
            { value: 'compressed', label: '25 keys', action: 'layout-compressed' },
          ]}
          onValue={(layout) => {
            props.onSettings({ ...settings, layout });
          }}
        />
        <span className={styles['note']}>{LAYOUT_WORDS[settings.layout]}</span>
      </div>

      <div className={styles['zones']} aria-hidden="true">
        <span data-zone-word="function">Duration / operations</span>
        <span data-zone-word="velocity">Velocity</span>
        <span data-zone-word="pitch">Pitch</span>
      </div>

      <div className={styles['keyboardWrap']}>
        {settings.layout === 'regular' ? null : (
          <>
            {handle('low', 'Velocity')}
            {handle('high', 'Pitch')}
          </>
        )}
        <div className={styles['keys']} role="group" aria-label="MIDI keyboard map">
          {keys.map((key) => {
            const reading = mapped.find((entry) => entry.note === key.pitch);
            return (
              <button
                key={key.pitch}
                type="button"
                className={key.color === 'white' ? styles['whiteKey'] : styles['blackKey']}
                data-mapped-key={key.pitch}
                data-zone={reading?.zone ?? 'unassigned'}
                aria-label={`${key.label}: ${reading?.label === undefined || reading.label === '' ? 'unassigned' : reading.label}`}
                style={
                  key.color === 'white'
                    ? {
                        left: `${String((key.position / whites) * 100)}%`,
                        width: `${String(100 / whites)}%`,
                      }
                    : {
                        left: `${String((key.position / whites) * 100)}%`,
                        width: `${String(64 / whites)}%`,
                      }
                }
                onPointerEnter={() => {
                  setInspected(key.pitch);
                  if (dragging !== 'none') {
                    move(dragging, key.pitch);
                  }
                }}
                onClick={() => {
                  setInspected(key.pitch);
                }}
              >
                <span className={styles['cap']}>{reading?.label ?? ''}</span>
                {key.color === 'white' && key.label.startsWith('C') ? (
                  <span className={styles['keyName']}>{key.label}</span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <p className={styles['readout']} data-settings-readout="true">
        {standing === undefined
          ? settings.layout === 'regular'
            ? 'Point at a key to read it.'
            : `Velocity from ${pitchLabel(splits.low)}, pitch from ${pitchLabel(splits.high)}. Point at a key to read it.`
          : `${pitchLabel(standing.note)} - ${standing.zone}${standing.label === '' ? '' : `: ${standing.label}`}`}
      </p>

      <div className={styles['row']}>
        <span className={styles['field']}>Device</span>
        <span className={styles['note']} data-midi-words="true">
          {renderMidiStatus(midi)}
        </span>
        {midi.kind === 'not-requested' || midi.kind === 'refused' ? (
          <button
            type="button"
            className={styles['key']}
            data-action="request-midi"
            onClick={props.onRequestMidi}
          >
            Ask for MIDI
          </button>
        ) : null}
        {midi.kind === 'ready' && midi.devices.length > 0 ? (
          <label className={styles['field']}>
            Listen to
            <select
              className={styles['select']}
              data-field="midi-device"
              value={settings.device.kind === 'device' ? settings.device.id : 'any'}
              onChange={(event) => {
                const device = midi.devices.find((entry) => entry.id === event.currentTarget.value);
                props.onSettings({
                  ...settings,
                  device:
                    device === undefined
                      ? { kind: 'any' }
                      : { kind: 'device', id: device.id, name: device.name },
                });
              }}
            >
              <option value="any">Every input</option>
              {midi.devices.map((device) => (
                <option key={device.id} value={device.id}>
                  {device.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {chosen !== undefined &&
        (midi.kind !== 'ready' || !midi.devices.some((entry) => entry.id === chosen.id)) ? (
          <span className={styles['note']}>Chosen: {chosen.name}, not plugged in now.</span>
        ) : null}
      </div>

      <div className={styles['row']}>
        <Switch
          label="MIDI input"
          action="setting-midi"
          value={settings.midiInput}
          onValue={(midiInput) => {
            props.onSettings({ ...settings, midiInput });
          }}
        />
        <Switch
          label="Audition"
          action="setting-audition"
          value={settings.audition}
          onValue={(audition) => {
            props.onSettings({ ...settings, audition });
          }}
        />
        <Switch
          label="Computer keyboard"
          action="setting-keyboard"
          value={settings.computerKeyboard}
          onValue={(computerKeyboard) => {
            props.onSettings({ ...settings, computerKeyboard });
          }}
        />
        <Switch
          label="Autosave"
          action="setting-autosave"
          value={settings.autosave}
          onValue={(autosave) => {
            props.onSettings({ ...settings, autosave });
          }}
        />
        <Switch
          label="Follow playhead"
          action="setting-follow"
          value={settings.playheadFollow}
          onValue={(playheadFollow) => {
            props.onSettings({ ...settings, playheadFollow });
          }}
        />
      </div>
      <p className={styles['note']}>
        Step input stands in the piano roll: switch it on there and the split keyboard writes -
        a chord commits when every pitch key is released. In Sounds, and in the roll with step
        input off, the keyboard simply plays.
      </p>
    </section>
  );
};
