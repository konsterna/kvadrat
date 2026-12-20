'use client';

import { useEffect, useRef, useState } from 'react';

import type { PlayerStatus } from '../audio/player';
import { createPlayer } from '../audio/player';
import styles from './transport.module.css';

/**
 * The transport panel: the example song, its counter, play and stop.
 *
 * The player lives outside React and is made once; React holds only
 * the coarse status, and the counter element is handed to the player,
 * which writes it directly per frame. Audio starts in the play
 * handler, a user gesture, and nowhere else.
 *
 * @returns The transport panel.
 */
export const Transport = () => {
  const [status, setStatus] = useState<PlayerStatus>({ kind: 'loading' });
  const [player] = useState(() => createPlayer(setStatus));
  const counter = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    void player.load();
  }, [player]);

  useEffect(
    () => (counter.current === null ? undefined : player.bindPosition(counter.current)),
    [player],
  );

  const song = status.kind === 'stopped' || status.kind === 'playing' ? status.song : undefined;
  return (
    <section className={styles['panel']} aria-label="Example song">
      <div className={styles['row']}>
        <span className={styles['lamp']} data-on={status.kind === 'playing'} aria-hidden="true" />
        <span className={styles['songTitle']}>{song?.title ?? '—'}</span>
        <span className={styles['counter']} ref={counter}>
          001.1
        </span>
      </div>
      <div className={styles['row']}>
        <span className={styles['meta']}>
          {song === undefined
            ? ''
            : `${String(song.tempo)} BPM / ${String(song.bars)} bars / ${song.kit}`}
        </span>
        <span className={styles['buttons']}>
          <button
            type="button"
            className={styles['play']}
            disabled={song === undefined || status.kind === 'playing'}
            onClick={() => {
              void player.play();
            }}
          >
            Play
          </button>
          <button
            type="button"
            className={styles['stop']}
            disabled={status.kind !== 'playing'}
            onClick={() => {
              player.stop();
            }}
          >
            Stop
          </button>
        </span>
      </div>
      {status.kind === 'failed' ? (
        <p className={styles['error']} role="alert">
          {status.message}
        </p>
      ) : null}
    </section>
  );
};
