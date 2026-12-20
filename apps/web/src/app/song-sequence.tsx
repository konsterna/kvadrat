'use client';

import type { Command } from '@kvadrat/domain/commands';
import type { Identifier } from '@kvadrat/domain/primitives';
import type { Project, Track } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { ChevronLeft, ChevronRight, Copy, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';

import type { InstanceRow } from '../sections/sequence';
import {
  duplicateInstance,
  insertInstance,
  instanceRows,
  labelInstanceCommand,
  overrideClips,
  overrideCommand,
  removeInstanceCommand,
  silenceInstanceCommands,
} from '../sections/sequence';
import type { CommandOutcome } from './arrange-dialogs';
import styles from './song-sequence.module.css';
import { ToggleButton } from './shell';

/**
 * The song's sequence and one instance's exceptions (ADR 0028): the
 * appearances in order as presses with their badges, and the
 * inspector of the appearance in hand - its label, its place, the
 * tracks it drops, and its per-bar replacements and silences.
 *
 * Exceptions are stated by instance, track, and 1-based bar of the
 * part, never by an expanded block: the timeline below is a display
 * reading, and this is where the dropped chorus and the fill are
 * actually written. A dropped chorus is a few presses - duplicate,
 * then silence the tracks that fall away, overrides on a silenced
 * track cleared on the way - and every exception clears alone, or
 * all of them in one command. Legality is the domain's: an override
 * past the part, overlapping another, or naming a silenced track is
 * refused in its words.
 */

/** What the sequence surfaces are handed: the project, the selection, the routes. */
export type SequenceProps = {
  readonly project: Project;
  readonly selectedId: string | undefined;
  readonly onSelect: (id: string | undefined) => void;
  readonly onCommand: (command: Command) => CommandOutcome;
  readonly onCommands: (commands: readonly Command[]) => CommandOutcome;
  readonly onNotice: (message: string) => void;
  readonly onOpenSection: (id: Identifier) => void;
};

/** A track's name as shown: the stated name, or its identifier. */
const trackName = (track: Track): string => (O.isSome(track.name) ? track.name.value : track.id);

/** The tracks in track order. */
const orderedTracks = (project: Project): readonly Track[] =>
  [...project.tracks].sort((first, second) => first.index - second.index);

/**
 * The appearances in order, and one more part sequenced at the end or
 * after the appearance in hand. A click selects; a double-click opens
 * the part itself in Sections.
 *
 * @param props - The sequence standing and routes.
 * @returns The sequence strip.
 */
export const SequenceBar = (props: SequenceProps) => {
  const { project } = props;
  const rows = instanceRows(project);
  const [adding, setAdding] = useState<string>(project.sectionDefinitions[0]?.id ?? '');
  const selected = rows.find((row) => row.instance.id === props.selectedId);
  const definition =
    project.sectionDefinitions.find((candidate) => candidate.id === adding) ??
    project.sectionDefinitions[0];
  /** The picked part sequenced, after the selection or at the end, and selected. */
  const add = (): void => {
    if (definition === undefined) {
      return;
    }
    const made = insertInstance(
      project,
      definition.id,
      selected === undefined ? O.none : O.some(selected.index + 1),
    );
    if (props.onCommand(made.command).kind === 'accepted') {
      props.onSelect(made.instance.id);
    }
  };
  return (
    <div className={styles['strip']} data-sequence="true">
      <span className={styles['stripLabel']}>Song</span>
      <div className={styles['chips']}>
        {rows.map((row) => (
          <button
            key={row.instance.id}
            type="button"
            className={row.instance.id === props.selectedId ? styles['chipSelected'] : styles['chip']}
            data-instance={row.instance.id}
            aria-pressed={row.instance.id === props.selectedId}
            aria-label={`Instance ${String(row.index + 1)}, ${row.label}, bar ${String(row.startBar)}${row.badges.length === 0 ? '' : `, ${row.badges.join(', ')}`}`}
            onClick={() => {
              props.onSelect(row.instance.id);
            }}
            onDoubleClick={() => {
              props.onOpenSection(row.definition.id);
            }}
          >
            <span className={styles['chipName']}>
              {String(row.index + 1)}. {row.label}
            </span>
            <span className={styles['chipMeta']}>
              bar {String(row.startBar)} / {String(row.definition.bars)}b
              {row.badges.map((badge) => (
                <span key={badge} className={styles['badge']} data-instance-badge={badge}>
                  {badge}
                </span>
              ))}
            </span>
          </button>
        ))}
      </div>
      <label className={styles['field']}>
        Add
        <select
          className={styles['select']}
          data-field="add-instance-section"
          value={definition?.id ?? ''}
          onChange={(event) => {
            setAdding(event.currentTarget.value);
          }}
        >
          {project.sectionDefinitions.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.name} ({String(candidate.bars)}b)
            </option>
          ))}
        </select>
      </label>
      <button type="button" className={styles['primary']} data-action="add-instance" onClick={add}>
        <Plus size={14} aria-hidden="true" /> {selected === undefined ? 'At end' : 'After this'}
      </button>
    </div>
  );
};

/**
 * One appearance in hand: label, place, drops, and per-bar exceptions.
 *
 * @param props - The sequence routes, and the row standing selected.
 * @returns The instance inspector.
 */
const Inspector = (props: SequenceProps & { readonly row: InstanceRow }) => {
  const { project, row } = props;
  const { instance, definition } = row;
  const [label, setLabel] = useState(O.isSome(instance.name) ? instance.name.value : '');
  const [trackValue, setTrackValue] = useState('0');
  const [barValue, setBarValue] = useState('1');
  const [clipValue, setClipValue] = useState('silence');
  const tracks = orderedTracks(project);
  const track = tracks.find((candidate) => String(candidate.index) === trackValue) ?? tracks[0];
  const clips = track === undefined ? [] : overrideClips(project, track.index);
  const clip = clips.find((candidate) => candidate.id === clipValue);

  /** One reading judged: its refusal stated, or its command run. */
  const run = (command: E.Either<string, Command>): 'accepted' | 'refused' => {
    if (E.isLeft(command)) {
      props.onNotice(command.left);
      return 'refused';
    }
    return props.onCommand(command.right).kind;
  };
  /** This appearance again right after itself, the copy in hand. */
  const duplicate = (): void => {
    const made = duplicateInstance(project, instance.id);
    if (E.isLeft(made)) {
      props.onNotice(made.left);
    } else if (props.onCommand(made.right.command).kind === 'accepted') {
      props.onSelect(made.right.instance.id);
    }
  };
  /** This appearance removed, where the song keeps another. */
  const remove = (): void => {
    if (run(removeInstanceCommand(project, instance.id)) === 'accepted') {
      props.onSelect(undefined);
    }
  };
  /** The per-bar exception the form states, as its one command. */
  const setOverride = (): void => {
    if (track !== undefined) {
      run(
        overrideCommand(
          instance.id,
          track.index,
          Number(barValue),
          clip === undefined ? O.none : O.some(clip.id),
        ),
      );
    }
  };

  return (
    <section className={styles['inspector']} aria-label={`Instance ${row.label}`} data-instance-inspector={instance.id}>
      <div className={styles['line']}>
        <strong className={styles['title']}>
          {String(row.index + 1)}. {row.label}
        </strong>
        <span className={styles['meta']}>
          {definition.name} / bar {String(row.startBar)}-{String(row.startBar + definition.bars - 1)}
          {row.badges.length === 0 ? ' / part whole' : ` / ${row.badges.join(' / ')}`}
        </span>
        <label className={styles['field']}>
          Label
          <input
            className={styles['input']}
            data-field="instance-label"
            type="text"
            value={label}
            placeholder={definition.name}
            onChange={(event) => {
              setLabel(event.currentTarget.value);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                props.onCommand(labelInstanceCommand(instance.id, label));
              }
            }}
          />
        </label>
        <button type="button" className={styles['key']} data-action="instance-label-set" onClick={() => { props.onCommand(labelInstanceCommand(instance.id, label)); }}>
          Set label
        </button>
        <span className={styles['lineEnd']}>
          <button type="button" className={styles['key']} aria-label="Move earlier" data-action="instance-earlier" disabled={row.index === 0} onClick={() => { props.onCommand({ kind: 'move-instance', instance: instance.id, to: row.index - 1 }); }}>
            <ChevronLeft size={14} aria-hidden="true" />
          </button>
          <button type="button" className={styles['key']} aria-label="Move later" data-action="instance-later" disabled={row.index >= project.sequence.length - 1} onClick={() => { props.onCommand({ kind: 'move-instance', instance: instance.id, to: row.index + 1 }); }}>
            <ChevronRight size={14} aria-hidden="true" />
          </button>
          <button type="button" className={styles['key']} data-action="duplicate-instance" onClick={duplicate}>
            <Copy size={14} aria-hidden="true" /> Duplicate
          </button>
          <button type="button" className={styles['key']} data-action="edit-instance-section" onClick={() => { props.onOpenSection(definition.id); }}>
            <Pencil size={14} aria-hidden="true" /> Edit section
          </button>
          <button type="button" className={styles['key']} data-action="delete-instance" onClick={remove}>
            <Trash2 size={14} aria-hidden="true" /> Remove
          </button>
        </span>
      </div>

      <div className={styles['line']} role="group" aria-label="Silenced tracks for this instance">
        <span className={styles['groupLabel']}>Drop tracks</span>
        {tracks.map((candidate) => {
          const silenced = instance.silencedTracks.includes(candidate.index);
          const held = instance.overrides.filter((override) => override.track === candidate.index).length;
          return (
            <ToggleButton
              key={candidate.id}
              mark={['data-silence-track', String(candidate.index)]}
              pressed={silenced ? 'pressed' : 'unpressed'}
              label={`${silenced ? 'Sound' : 'Silence'} ${trackName(candidate)} in ${row.label}${held === 0 || silenced ? '' : `, clearing ${String(held)} override${held === 1 ? '' : 's'} first`}`}
              onPress={() => {
                props.onCommands(
                  silenceInstanceCommands(project, instance.id, candidate.index, silenced ? 'sounding' : 'silenced'),
                );
              }}
            >
              {String(candidate.index + 1)} {trackName(candidate)}
            </ToggleButton>
          );
        })}
      </div>

      <div className={styles['line']} role="group" aria-label="Per-bar override">
        <span className={styles['groupLabel']}>Bar exception</span>
        <label className={styles['field']}>
          Track
          <select className={styles['select']} data-field="override-track" value={track === undefined ? '' : String(track.index)} onChange={(event) => { setTrackValue(event.currentTarget.value); setClipValue('silence'); }}>
            {tracks.map((candidate) => (
              <option key={candidate.id} value={candidate.index}>
                {String(candidate.index + 1)} {trackName(candidate)}
                {instance.silencedTracks.includes(candidate.index) ? ' (silenced)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className={styles['field']}>
          Bar
          <select className={styles['select']} data-field="override-bar" value={barValue} onChange={(event) => { setBarValue(event.currentTarget.value); }}>
            {Array.from({ length: definition.bars }, (_, index) => (
              <option key={index + 1} value={index + 1}>
                {String(index + 1)} of {definition.name}
              </option>
            ))}
          </select>
        </label>
        <label className={styles['field']}>
          Plays
          <select className={styles['select']} data-field="override-clip" value={clip === undefined ? 'silence' : clip.id} onChange={(event) => { setClipValue(event.currentTarget.value); }}>
            <option value="silence">Silence, this bar</option>
            {clips.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.id} ({String(candidate.bars)}b)
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={styles['primary']} data-action="set-override" onClick={setOverride}>
          Set exception
        </button>
        {track !== undefined && instance.silencedTracks.includes(track.index) ? (
          <span className={styles['meta']}>That track is dropped here; sound it first.</span>
        ) : null}
      </div>

      {row.exceptionCount === 0 ? null : (
        <div className={styles['line']} data-instance-exceptions="true">
          <span className={styles['groupLabel']}>Exceptions</span>
          {instance.silencedTracks.map((index) => {
            const standing = tracks.find((candidate) => candidate.index === index);
            return (
              <span key={`silence-${String(index)}`} className={styles['exception']}>
                {standing === undefined ? `track ${String(index + 1)}` : trackName(standing)} silenced
                <button type="button" className={styles['clear']} aria-label={`Clear silence on track ${String(index + 1)}`} data-clear-silence={index} onClick={() => { props.onCommand({ kind: 'set-instance-silence', instance: instance.id, track: index, state: 'sounding' }); }}>
                  <X size={12} aria-hidden="true" />
                </button>
              </span>
            );
          })}
          {[...instance.overrides]
            .sort((first, second) => (first.track === second.track ? first.bar - second.bar : first.track - second.track))
            .map((override) => {
              const standing = tracks.find((candidate) => candidate.index === override.track);
              return (
                <span key={`override-${String(override.track)}-${String(override.bar)}`} className={styles['exception']} data-override={`${String(override.track)}-${String(override.bar)}`}>
                  {standing === undefined ? `track ${String(override.track + 1)}` : trackName(standing)} bar {String(override.bar)}: {O.isSome(override.clip) ? override.clip.value : 'silence'}
                  <button type="button" className={styles['clear']} aria-label={`Clear override on track ${String(override.track + 1)} bar ${String(override.bar)}`} data-clear-override={`${String(override.track)}-${String(override.bar)}`} onClick={() => { props.onCommand({ kind: 'clear-instance-override', instance: instance.id, track: override.track, bar: override.bar }); }}>
                    <X size={12} aria-hidden="true" />
                  </button>
                </span>
              );
            })}
          <button type="button" className={styles['key']} data-action="clear-instance-exceptions" onClick={() => { props.onCommand({ kind: 'clear-instance-exceptions', instance: instance.id }); }}>
            Clear all exceptions
          </button>
        </div>
      )}
    </section>
  );
};

/**
 * The inspector of the appearance in hand, or the way to pick one.
 *
 * @param props - The sequence standing and routes.
 * @returns The inspector, keyed to its instance.
 */
export const InstanceInspector = (props: SequenceProps) => {
  const row = instanceRows(props.project).find((candidate) => candidate.instance.id === props.selectedId);
  return row === undefined ? (
    <p className={styles['hint']} data-instance-hint="true">
      Click a section in the song to drop tracks or except a bar. Double-click edits the part
      itself, for every instance.
    </p>
  ) : (
    <Inspector key={row.instance.id} {...props} row={row} />
  );
};
