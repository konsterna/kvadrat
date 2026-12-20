'use client';

import type { LoopPosition } from '@kvadrat/audio-core/loop-engine';
import type { Command } from '@kvadrat/domain/commands';
import type { Project, Track } from '@kvadrat/domain/project';
import * as O from 'fp-ts/lib/Option.js';
import { useEffect, useRef, useState } from 'react';

import type { Player } from '../audio/player';
import type { LoopCell, LoopSceneReading, LoopTrackReading } from '../loop/grid';
import {
  loopCellCommand,
  loopCellStateLabel,
  loopDrawingKey,
  loopGrid,
  loopKeyCommand,
  performanceMixerCommand,
} from '../loop/grid';
import {
  assignClipCommand,
  compatibleClips,
  newSceneCommand,
  renameSceneCommand,
} from '../loop/scenes';
import { screenShortcutsApply } from '../state/keyboard-guard';
import { focusStandingOf, overlayStandingNow } from './keyboard-standing';
import styles from './loop-machine.module.css';
import type { EditorNotice } from './piano-roll';

/**
 * Reserved, and unused in v1: no mode reaches this screen, no menu
 * or shortcut names it, and the studio does not import it. The
 * screen, its engine, the scenes in the domain, and their place in
 * both formats stand kept and compiled for a later version rather
 * than deleted and re-earned; nothing here may be described as a
 * v1 feature. Its controls also predate the app-wide selection and
 * toggle shapes, to be dressed when it returns.
 *
 * The loop screen: eight tracks by scenes as real buttons, over the
 * same project and player as the arrangement (ADR 0024). What plays is
 * the engine's report whole, read by the pure grid module; a press is
 * one engine command and nothing is applied here, so a queue draws
 * when the engine states it and lands when the engine enters its bar.
 * The bar line is written straight to the DOM per frame, clamped at
 * the boundary the report stood between, and a report that changes
 * nothing a grid draws re-renders nothing.
 *
 * Performing and editing scenes are two faces of the one grid, because
 * they are two kinds of act: a launch is a gesture that is never saved,
 * and an assignment is project data through a domain command, undoable
 * and autosaved, landing on the next bar while playing. Mute and solo
 * here are the performance's own, labeled so, and never the project's.
 */

/** Which face the grid shows: launching, or scene data. */
type LoopView = 'perform' | 'edit';

/** A position and the key of what a grid draws from it. */
type Drawing = { readonly key: string; readonly position: LoopPosition };

/** A track's name as shown: the stated name, or its identifier. */
const trackName = (track: Track): string => (O.isSome(track.name) ? track.name.value : track.id);

/** What a press on a cell will do, in words for its label. */
const pressWords = (cell: LoopCell): string => {
  const command = loopCellCommand(cell);
  switch (command.kind) {
    case 'launch-clip':
      return cell.kind === 'clip' && cell.state === 'playing'
        ? 'Press to queue its restart'
        : 'Press to launch at the next bar';
    case 'cancel-queued':
      return 'Press to cancel the queue';
    case 'stop-track':
      return 'Press to stop the track at the next bar';
    case 'play':
    case 'pause':
    case 'stop':
    case 'launch-scene':
    case 'stop-all':
    case 'set-track-state':
      return '';
  }
};

/** A scene state in words, empty where the band states nothing. */
const sceneStateLabel = (state: LoopSceneReading['state']): string => {
  switch (state) {
    case 'idle':
      return '';
    case 'playing':
      return 'Playing';
    case 'queued':
      return 'Queued';
    case 'armed':
      return 'Armed';
  }
};

/** Props: the project, the player in loop mode, and the studio's effects. */
export type LoopMachineProps = {
  readonly project: Project;
  readonly player: Player;
  readonly onCommand: (command: Command) => 'accepted' | 'refused';
  readonly onNotice: (notice: EditorNotice) => void;
};

/**
 * The loop machine for one project.
 *
 * @param props - Project, player, and effects.
 * @returns The loop screen.
 */
export const LoopMachine = (props: LoopMachineProps) => {
  const { project, player, onNotice } = props;
  const [view, setView] = useState<LoopView>('perform');
  const [drawing, setDrawing] = useState<Drawing | undefined>(() => {
    const standing = player.currentLoop();
    return O.isSome(standing)
      ? { key: loopDrawingKey(standing.value.position), position: standing.value.position }
      : undefined;
  });
  const barLine = useRef<HTMLDivElement>(null);

  useEffect(
    () =>
      player.onLoopPosition((report) => {
        const key = loopDrawingKey(report.position);
        setDrawing((standing) =>
          standing?.key === key ? standing : { key, position: report.position },
        );
      }),
    [player],
  );

  useEffect(
    () =>
      player.onLoopRefusal((message) => {
        onNotice({ kind: 'error', message });
      }),
    [player, onNotice],
  );

  useEffect(() => {
    const stopped = new AbortController();
    /** One bar-line write, straight to the DOM: never React state. */
    const draw = (): void => {
      if (stopped.signal.aborted) {
        return;
      }
      if (barLine.current !== null) {
        const progress = player.loopProgress();
        barLine.current.style.setProperty(
          'transform',
          `scaleX(${String(O.isSome(progress) ? progress.value.fraction : 0)})`,
        );
      }
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
    return () => {
      stopped.abort();
    };
  }, [player]);

  useEffect(() => {
    /**
     * Keyboard launching: a digit launches that scene, zero stops
     * everything, both at the next bar. Space, undo, and the buttons
     * themselves stay the studio's and the browser's; typing in a
     * field or editing scenes is never intercepted.
     */
    const onKey = (event: KeyboardEvent): void => {
      if (
        view === 'edit' ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        !screenShortcutsApply(focusStandingOf(event.target), overlayStandingNow())
      ) {
        return;
      }
      const command = loopKeyCommand(event.key, project.scenes.length);
      if (O.isSome(command)) {
        event.preventDefault();
        player.loopCommand(command.value);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [player, project.scenes.length, view]);

  const reading = loopGrid(
    project,
    drawing === undefined ? O.none : O.some(drawing.position),
  );

  /** A scene added empty, and the grid turned to the data it now holds. */
  const addScene = (): void => {
    if (props.onCommand(newSceneCommand(project)) === 'accepted') {
      setView('edit');
    }
  };

  /** One assignment stated by a picker: a clip, or none. */
  const assign = (scene: number, entry: LoopTrackReading, value: string): void => {
    const clip = project.clips.find((candidate) => candidate.id === value);
    const command = assignClipCommand(
      project,
      scene,
      entry.track.index,
      clip === undefined ? O.none : O.some(clip.id),
    );
    if (O.isSome(command)) {
      props.onCommand(command.value);
    }
  };

  /** One cell, performing: a real button stating clip, state, and phase. */
  const performCell = (scene: LoopSceneReading, entry: LoopTrackReading, cell: LoopCell) =>
    cell.kind === 'empty' ? (
      <button
        key={entry.track.id}
        type="button"
        className={styles['emptyCell']}
        data-loop-cell={`${String(scene.index)}-${String(entry.track.index)}`}
        data-track={entry.track.index}
        data-state={cell.state}
        aria-label={`Empty, track ${String(entry.track.index + 1)} ${trackName(entry.track)}, scene ${scene.scene.name}${cell.state === 'stop-queued' ? ', stop queued' : ''}. ${pressWords(cell)}`}
        onClick={() => {
          player.loopCommand(loopCellCommand(cell));
        }}
      >
        <span className={styles['stopMark']} aria-hidden="true" />
        {cell.state === 'stop-queued' ? (
          <span className={styles['cellState']}>Stop queued</span>
        ) : null}
      </button>
    ) : (
      <button
        key={entry.track.id}
        type="button"
        className={styles['cell']}
        data-loop-cell={`${String(scene.index)}-${String(entry.track.index)}`}
        data-track={entry.track.index}
        data-state={cell.state}
        data-clip={cell.clip.id}
        data-audible={entry.audible}
        aria-label={`${cell.clip.id}, ${String(cell.clip.bars)} bar${cell.clip.bars === 1 ? '' : 's'}, track ${String(entry.track.index + 1)} ${trackName(entry.track)}, scene ${scene.scene.name}, ${cell.state === 'idle' ? 'ready' : loopCellStateLabel(cell.state).toLowerCase()}. ${pressWords(cell)}`}
        onClick={() => {
          player.loopCommand(loopCellCommand(cell));
        }}
      >
        <span className={styles['cellTop']}>
          <span className={styles['playMark']} aria-hidden="true" />
          <span className={styles['clipName']}>{cell.clip.id}</span>
        </span>
        <span className={styles['cellMeta']}>
          {String(cell.clip.bars)} bar{cell.clip.bars === 1 ? '' : 's'}
          {O.isSome(cell.phase)
            ? ` / ${String(cell.phase.value.bar + 1)} of ${String(cell.phase.value.bars)}`
            : ''}
        </span>
        {cell.state === 'idle' ? null : (
          <span className={styles['cellState']}>{loopCellStateLabel(cell.state)}</span>
        )}
      </button>
    );

  return (
    <section className={styles['screen']} aria-label="Loop machine">
      <div className={styles['toolbar']}>
        <span
          className={styles['barCount']}
          data-loop-bar={reading.bar}
          data-transport={reading.transport}
        >
          Bar {String(reading.bar + 1)}
        </span>
        <div className={styles['barTrack']} aria-hidden="true">
          {Array.from({ length: project.timeSignature.numerator }, (_, beat) => (
            <span
              key={beat}
              className={styles['beatMark']}
              style={{ left: `${String((beat / project.timeSignature.numerator) * 100)}%` }}
            />
          ))}
          <div className={styles['barLine']} ref={barLine} data-bar-line="true" />
        </div>
        {reading.pendingPlan.kind === 'waiting' ? (
          <span className={styles['pending']} data-pending="waiting">
            Edit at next bar
          </span>
        ) : null}
        <button
          type="button"
          className={styles['key']}
          data-action="stop-all"
          onClick={() => {
            player.loopCommand({ kind: 'stop-all' });
          }}
        >
          Stop all
        </button>
        <button
          type="button"
          className={styles['key']}
          data-action="edit-scenes"
          aria-pressed={view === 'edit'}
          onClick={() => {
            setView(view === 'edit' ? 'perform' : 'edit');
          }}
        >
          Edit scenes
        </button>
        <button type="button" className={styles['key']} data-action="add-scene" onClick={addScene}>
          Add scene
        </button>
      </div>

      <div className={styles['scroller']}>
        <div className={styles['grid']}>
          <div className={styles['corner']}>Scenes</div>
          {reading.tracks.map((entry) => (
            <div
              key={entry.track.id}
              className={styles['trackHead']}
              data-loop-track={entry.track.index}
              data-track={entry.track.index}
              data-mixer={entry.mixer}
            >
              <span className={styles['trackName']}>
                {String(entry.track.index + 1)} {trackName(entry.track)}
              </span>
              <span className={styles['trackDetail']}>
                {entry.track.kind === 'drums' ? `drums / ${project.drumKit}` : entry.track.role}
              </span>
              <span className={styles['trackKeys']}>
                <button
                  type="button"
                  className={styles['mixerKey']}
                  data-track-mute={entry.track.index}
                  aria-label={`Mute ${trackName(entry.track)} in this performance`}
                  aria-pressed={entry.mixer === 'muted'}
                  onClick={() => {
                    player.loopCommand(
                      performanceMixerCommand(entry.track.index, entry.mixer, 'muted'),
                    );
                  }}
                >
                  M
                </button>
                <button
                  type="button"
                  className={styles['mixerKey']}
                  data-track-solo={entry.track.index}
                  aria-label={`Solo ${trackName(entry.track)} in this performance`}
                  aria-pressed={entry.mixer === 'solo'}
                  onClick={() => {
                    player.loopCommand(
                      performanceMixerCommand(entry.track.index, entry.mixer, 'solo'),
                    );
                  }}
                >
                  S
                </button>
                <button
                  type="button"
                  className={styles['mixerKey']}
                  data-track-stop={entry.track.index}
                  aria-label={`Stop ${trackName(entry.track)} at the next bar`}
                  onClick={() => {
                    player.loopCommand({ kind: 'stop-track', track: entry.track.index });
                  }}
                >
                  <span className={styles['stopMark']} aria-hidden="true" />
                </button>
              </span>
            </div>
          ))}

          {reading.scenes.map((scene) => (
            <div key={scene.index} className={styles['row']} data-scene-row={scene.index}>
              {view === 'perform' ? (
                <button
                  type="button"
                  className={styles['sceneLaunch']}
                  data-scene-launch={scene.index}
                  data-state={scene.state}
                  aria-label={`Launch scene ${scene.scene.name} at the next bar${scene.index < 9 ? `, key ${String(scene.index + 1)}` : ''}${scene.state === 'idle' ? '' : `, ${sceneStateLabel(scene.state).toLowerCase()}`}`}
                  onClick={() => {
                    player.loopCommand({ kind: 'launch-scene', scene: scene.index });
                  }}
                >
                  <span className={styles['sceneTop']}>
                    <span className={styles['playMark']} aria-hidden="true" />
                    <span className={styles['sceneName']}>{scene.scene.name}</span>
                    {scene.index < 9 ? (
                      <span className={styles['sceneKey']}>{String(scene.index + 1)}</span>
                    ) : null}
                  </span>
                  {scene.state === 'idle' ? null : (
                    <span className={styles['cellState']}>{sceneStateLabel(scene.state)}</span>
                  )}
                </button>
              ) : (
                <div className={styles['sceneEdit']}>
                  <input
                    key={scene.scene.name}
                    className={styles['sceneNameInput']}
                    data-scene-name={scene.index}
                    aria-label={`Name of scene ${String(scene.index + 1)}`}
                    defaultValue={scene.scene.name}
                    onBlur={(event) => {
                      if (event.currentTarget.value.trim() !== scene.scene.name) {
                        const command = renameSceneCommand(
                          project,
                          scene.index,
                          event.currentTarget.value,
                        );
                        if (O.isSome(command)) {
                          props.onCommand(command.value);
                        }
                      }
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.currentTarget.blur();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className={styles['key']}
                    data-remove-scene={scene.index}
                    aria-label={`Remove scene ${scene.scene.name}`}
                    onClick={() => {
                      props.onCommand({ kind: 'remove-scene', sceneIndex: scene.index });
                    }}
                  >
                    Remove
                  </button>
                </div>
              )}
              {scene.cells.map((cell, column) => {
                const entry = reading.tracks[column];
                if (entry === undefined) {
                  return null;
                }
                return view === 'perform' ? (
                  performCell(scene, entry, cell)
                ) : (
                  <div
                    key={entry.track.id}
                    className={styles['editCell']}
                    data-loop-cell={`${String(scene.index)}-${String(entry.track.index)}`}
                    data-track={entry.track.index}
                    data-state={cell.state}
                  >
                    <select
                      className={styles['clipPicker']}
                      data-assign={`${String(scene.index)}-${String(entry.track.index)}`}
                      aria-label={`Clip for track ${String(entry.track.index + 1)} ${trackName(entry.track)} in scene ${scene.scene.name}`}
                      value={cell.kind === 'clip' ? cell.clip.id : ''}
                      onChange={(event) => {
                        assign(scene.index, entry, event.currentTarget.value);
                      }}
                    >
                      <option value="">None</option>
                      {compatibleClips(project, entry.track).map((clip) => (
                        <option key={clip.id} value={clip.id}>
                          {clip.id} / {String(clip.bars)} bar{clip.bars === 1 ? '' : 's'}
                        </option>
                      ))}
                    </select>
                    {cell.state === 'idle' ? null : (
                      <span className={styles['cellState']}>
                        {loopCellStateLabel(cell.state)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {reading.scenes.length === 0 ? (
          <div className={styles['bare']} data-no-scenes="true">
            <p className={styles['bareText']}>
              {project.clips.length === 0
                ? 'No scenes, and no clips yet. Write clips in Clips, then add a scene here.'
                : 'No scenes. Add one and assign the clips it launches.'}
            </p>
            <button type="button" className={styles['key']} data-action="add-first-scene" onClick={addScene}>
              Add scene
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
};
