'use client';

import type { MixerState } from '@kvadrat/domain/preset';
import { AudioWaveform } from 'lucide-react';
import type { MouseEvent as ReactMouseEvent } from 'react';

import { mixerBadge } from '../state/track-strip';
import { BottomSheet } from './compact-controls';
import { ToggleButton } from './shell';
import styles from './track-strip.module.css';
import { useTapGate } from './use-window-axes';

/**
 * The track headers of a small window (ADR 0041): two rows of four
 * chips above the timeline, where a wide window keeps its sticky
 * column beside the lanes. One strip for Song and for a part in
 * Sections, because the tracks are the same eight and the price
 * the column took was the same; what a press opens stays the
 * surface's own - a track's controls in Song, where its sound and
 * standing live, the track's menu in a part, where its blocks do.
 * The judgments are pure in `state/track-strip`; this file is the
 * chips and the sheet. No domain rule stands here: mute, solo, and
 * the sound are the commands the column always stated, pressed
 * from a new place.
 */

/** One chip as a surface states it: the track, its standing, its presses. */
export type TrackChip = {
  readonly index: number;
  readonly name: string;
  readonly state: MixerState;
  readonly label: string;
  readonly popup: 'dialog' | 'menu';
  readonly onPress: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  readonly onMenu: (event: ReactMouseEvent<HTMLButtonElement>) => void;
};

/**
 * The strip: eight chips in track order, four to a row, each its
 * color edge, its number, its name cut to the quarter of a window
 * it holds, and the letter of its standing where one stands -
 * never color alone. A press opens what the surface states; a long
 * press or a right press is the track's own menu, the same one its
 * header carried in the column, so mute in Song is still one hold
 * and one press, and never the only route to anything.
 *
 * @param props - The eight chips, in track order.
 * @returns The strip above the timeline.
 */
export const TrackStrip = (props: { readonly chips: readonly TrackChip[] }) => {
  // A chip answers its release, never its landing (ADR 0042): the
  // strip scrolls nothing, so a swipe across a chip states its
  // click whole unless the gate refuses it, and a long press menu
  // or a second finger refuses it the same way.
  const tapGate = useTapGate();
  return (
  <div
    className={styles['strip']}
    role="group"
    aria-label="Tracks"
    data-track-strip="true"
    onPointerMove={(event) => {
      tapGate.move(event);
    }}
    onPointerUp={(event) => {
      tapGate.up(event);
    }}
    onPointerCancel={(event) => {
      tapGate.cancel(event);
    }}
  >
    {props.chips.map((chip) => {
      const badge = mixerBadge(chip.state);
      return (
        <button
          key={chip.index}
          type="button"
          className={styles['chip']}
          data-track-chip={chip.index}
          data-track-state={chip.state}
          aria-haspopup={chip.popup}
          aria-label={chip.label}
          data-long-press-menu="true"
          onContextMenu={chip.onMenu}
          onPointerDown={(event) => {
            tapGate.down(`track-chip:${String(chip.index)}`, event);
          }}
          onClick={(event) => {
            if (tapGate.click(`track-chip:${String(chip.index)}`, event) === 'act') {
              chip.onPress(event);
            }
          }}
        >
          <span className={styles['number']} aria-hidden="true">
            {String(chip.index + 1)}
          </span>
          <span className={styles['name']} aria-hidden="true">
            {chip.name}
          </span>
          {badge === undefined ? null : (
            <span className={styles['badge']} aria-hidden="true">
              {badge}
            </span>
          )}
        </button>
      );
    })}
  </div>
  );
};

/** What the gutter states: the track's number, beside its color. */
type TrackGutterProps = { readonly number: number };

/**
 * What a small timeline keeps where the column stood (ADR 0041):
 * 28 pixels of color edge and number, sticky past the bars, so a
 * lane scrolled sideways still says whose it is and the playhead
 * is counted from an edge that stands. Nothing here is pressed -
 * 28 pixels is no target, and the chip above is the press - and a
 * reader is told the track by the chip and by every block, so the
 * number is the eye's alone.
 *
 * @param props - The track's number.
 * @returns The gutter.
 */
export const TrackGutter = (props: TrackGutterProps) => (
  <div className={styles['gutter']} data-track-gutter="true" aria-hidden="true">
    {String(props.number)}
  </div>
);

/** What a track's sheet states: the track whole, and its three presses. */
type TrackSheetProps = {
  readonly number: number;
  readonly name: string;
  readonly detail: string;
  readonly state: MixerState;
  readonly onMute: () => void;
  readonly onSolo: () => void;
  readonly onSound: () => void;
  readonly onClose: () => void;
};

/**
 * One track's controls in a small window, the half-modal sheet of
 * ADR 0040: the detail the column stated under the name, mute and
 * solo as the LED toggles they always were, word and all rather
 * than the letter a narrow column squeezed them to, and the one
 * route to the track's sound - the same dialog its header opens
 * wide, a preset slot or the project's one kit. Non-modal, so the
 * timeline above stays reachable and another chip restates the
 * sheet; the sound dialog replaces it rather than stacking a modal
 * over it, and closing either leaves the song as it stood.
 *
 * @param props - The track, its standing, and its presses.
 * @returns The sheet.
 */
export const TrackSheet = (props: TrackSheetProps) => (
  <BottomSheet
    title={`Track ${String(props.number)} ${props.name}`}
    description="This track's standing and its sound. The timeline above stays reachable."
    mark="track"
    onClose={props.onClose}
  >
    <p className={styles['detail']}>{props.detail}</p>
    <div className={styles['controls']}>
      <ToggleButton
        label={`Mute ${props.name}`}
        pressed={props.state === 'muted' ? 'pressed' : 'unpressed'}
        mark={['data-track-mute', String(props.number - 1)]}
        onPress={props.onMute}
      >
        Mute
      </ToggleButton>
      <ToggleButton
        label={`Solo ${props.name}`}
        pressed={props.state === 'solo' ? 'pressed' : 'unpressed'}
        mark={['data-track-solo', String(props.number - 1)]}
        onPress={props.onSolo}
      >
        Solo
      </ToggleButton>
      <button
        type="button"
        className={styles['sound']}
        data-track-sound={props.number - 1}
        aria-haspopup="dialog"
        aria-label={`Track ${String(props.number)} ${props.name}, ${props.detail}. Choose its sound`}
        onClick={props.onSound}
      >
        <AudioWaveform size={16} aria-hidden="true" /> Choose sound
      </button>
    </div>
  </BottomSheet>
);
