import type { TimeSignature } from '@kvadrat/domain/music';
import type { Tick } from '@kvadrat/domain/primitives';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type {
  NoteClip,
  NoteSelection,
  NoteSnap,
  PianoRollLayout,
  PixelPoint,
} from '../piano-roll/geometry';
import type { ChordMark } from '../piano-roll/chord-tones';
import {
  clipGridLines,
  clipTickToPixels,
  noteRects,
  pitchRows,
  selectionIncludes,
  velocityStems,
} from '../piano-roll/geometry';

/**
 * The piano roll's drawing shell, and the one marked Canvas module
 * of ADR 0019: a `CanvasRenderingContext2D` is mutable by platform
 * design - fill style, path, and transform are assignments - so
 * this file alone stands outside the immutable-data rule, the way
 * the DSP kernel stands outside the loop rule. No `let`, no loops,
 * no rules: geometry, hit testing, snapping, and edits are the pure
 * piano-roll modules, and this file only paints what they state,
 * in clip order so a later note stands on top, as hit testing
 * reads it. Colors mirror the panel tokens in `globals.css` and
 * the track colors in `studio.module.css`, which Canvas cannot
 * read; labels and positions carry the meaning beside them.
 */

/** The keyboard gutter, in pixels. */
export const GUTTER_PIXELS = 68;

/** The bar ruler over the roll, in pixels. */
export const RULER_PIXELS = 26;

/** The velocity lane under the roll, in pixels. */
export const VELOCITY_PIXELS = 78;

/** Track colors by track index: Okabe-Ito, lightened, as the arrange rows state them. */
export const TRACK_COLORS: readonly string[] = [
  '#e69f00',
  '#56b4e9',
  '#1dbb8e',
  '#f0e442',
  '#4d9fd8',
  '#e8762b',
  '#cc79a7',
  '#b9b0a0',
];

/** The panel tokens, as Canvas paint. */
const INK = '#101013';
/** The raised panel. */
const RAISED = '#1f1f25';
/** A black key's row. */
const BLACK_ROW = '#141419';
/** Cream text and selection. */
const CREAM = '#f0e6d2';
/** Dim cream. */
const DIM = '#b9b0a0';
/** Constructivist red: playhead and clip end. */
const RED = '#d33a2c';
/** Grid lines. */
const LINE = '#34343d';
/** Beat lines. */
const BEAT = '#26262f';
/** The mono face, as the panels state it. */
const MONO = '10px ui-monospace, Menlo, Consolas, monospace';

/** How tall the roll itself stands inside a canvas of the stated height. */
export const rollViewportPixels = (heightPixels: number): number =>
  Math.max(0, heightPixels - RULER_PIXELS - VELOCITY_PIXELS);

/** How wide the clip area stands inside a canvas of the stated width. */
export const clipViewportPixels = (widthPixels: number): number =>
  Math.max(0, widthPixels - GUTTER_PIXELS);

/**
 * Everything one frame states: the clip as shown (a gesture's
 * preview where one stands), the selection over it, where the
 * viewport looks in clip pixels, the playhead in fractional clip
 * ticks where the placement plays, the step cursor where step
 * input stands, a marquee in clip pixels, and the placement window
 * outside which notes are shaded as unplayed.
 */
export type PianoRollFrame = {
  readonly layout: PianoRollLayout;
  readonly signature: TimeSignature;
  readonly clip: NoteClip;
  readonly selection: NoteSelection;
  readonly snap: NoteSnap;
  readonly scrollXPixels: number;
  readonly scrollYPixels: number;
  readonly widthPixels: number;
  readonly heightPixels: number;
  readonly trackColor: string;
  readonly playheadTick: Option<number>;
  readonly stepCursor: Option<Tick>;
  readonly marquee: Option<{ readonly anchor: PixelPoint; readonly current: PixelPoint }>;
  readonly clipWindow: Option<{ readonly start: Tick; readonly end: Tick }>;
  readonly chords: readonly ChordMark[];
};

/** Paints one rectangle. */
const rect = (
  context: CanvasRenderingContext2D,
  color: string,
  x: number,
  y: number,
  width: number,
  height: number,
): void => {
  context.fillStyle = color;
  context.fillRect(x, y, width, height);
};

/** Paints one text label, left-aligned at the stated baseline. */
const text = (
  context: CanvasRenderingContext2D,
  color: string,
  value: string,
  x: number,
  y: number,
): void => {
  context.fillStyle = color;
  context.font = MONO;
  context.fillText(value, x, y);
};

/** Sizes a canvas's backing store for the stated CSS size and ratio. */
export const sizeCanvas = (
  canvas: HTMLCanvasElement,
  widthPixels: number,
  heightPixels: number,
  devicePixelRatio: number,
): void => {
  canvas.width = Math.round(widthPixels * devicePixelRatio);
  canvas.height = Math.round(heightPixels * devicePixelRatio);
};

/**
 * Paints one whole frame: ruler, keyboard gutter, grid, notes,
 * velocity lane, cursor, marquee, and playhead, at the stated
 * device pixel ratio. Only what the viewport holds is painted, so
 * a frame costs the screen, not the clip.
 */
export const drawPianoRoll = (
  context: CanvasRenderingContext2D,
  frame: PianoRollFrame,
  devicePixelRatio: number,
): void => {
  const { layout, widthPixels: width, heightPixels: height } = frame;
  const rollHeight = rollViewportPixels(height);
  const laneTop = RULER_PIXELS + rollHeight;
  /** A clip pixel as a canvas pixel, across. */
  const x = (clipPixels: number): number => GUTTER_PIXELS + clipPixels - frame.scrollXPixels;
  /** A clip pixel as a canvas pixel, down the roll. */
  const y = (clipPixels: number): number => RULER_PIXELS + clipPixels - frame.scrollYPixels;
  /** A tick as a canvas pixel. */
  const tickX = (ticks: number): number => x(clipTickToPixels(layout, ticks));
  const rows = pitchRows(layout).filter(
    (row) =>
      y(row.topPixels + row.heightPixels) > RULER_PIXELS && y(row.topPixels) < laneTop,
  );
  const lines = clipGridLines(layout, frame.signature, frame.clip.bars, frame.snap).filter(
    (line) => x(line.pixels) >= GUTTER_PIXELS - 1 && x(line.pixels) <= width + 1,
  );

  context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  rect(context, INK, 0, 0, width, height);

  // The clip area, clipped so nothing paints over gutter or lane.
  context.save();
  context.beginPath();
  context.rect(GUTTER_PIXELS, RULER_PIXELS, width - GUTTER_PIXELS, rollHeight);
  context.clip();
  rows.forEach((row) => {
    if (row.key === 'black') {
      rect(context, BLACK_ROW, GUTTER_PIXELS, y(row.topPixels), width, row.heightPixels);
    }
    if (row.pitch % 12 === 0) {
      rect(context, LINE, GUTTER_PIXELS, y(row.topPixels + row.heightPixels) - 1, width, 1);
    }
  });
  lines.forEach((line) => {
    const color =
      line.kind === 'bar' || line.kind === 'clip-end'
        ? LINE
        : line.kind === 'beat'
          ? BEAT
          : '#1b1b21';
    rect(context, color, x(line.pixels), RULER_PIXELS, line.kind === 'clip-end' ? 2 : 1, rollHeight);
  });
  frame.chords.forEach((mark) => {
    // The chord standing over this span: its tone rows lit, so the
    // harmony is visible under the hand (ADR 0044). Assistance, not
    // correction - every row still takes a note.
    const left = Math.max(GUTTER_PIXELS, tickX(mark.start));
    const right = Math.min(width, tickX(mark.end));
    if (right <= left) {
      return;
    }
    rows.forEach((row) => {
      if (mark.pitchClasses.includes(row.pitch % 12)) {
        context.fillStyle = 'rgba(240, 230, 210, 0.07)';
        context.fillRect(left, y(row.topPixels), right - left, row.heightPixels);
      }
    });
  });
  if (O.isSome(frame.clipWindow)) {
    // What the placement does not play stands shaded, window stated.
    context.fillStyle = 'rgba(16, 16, 19, 0.62)';
    context.fillRect(GUTTER_PIXELS, RULER_PIXELS, tickX(frame.clipWindow.value.start) - GUTTER_PIXELS, rollHeight);
    context.fillRect(tickX(frame.clipWindow.value.end), RULER_PIXELS, width, rollHeight);
  }
  noteRects(layout, frame.clip).forEach((note) => {
    const selected = selectionIncludes(frame.selection, note.index);
    const left = x(note.leftPixels);
    const top = y(note.topPixels);
    const noteWidth = Math.max(3, note.widthPixels - 1);
    // A note outside the chord standing at its start is dimmed,
    // never forbidden (ADR 0044): it may be exactly what the
    // melody wants, and the roll says so quietly.
    const source = frame.clip.notes[note.index];
    const standing =
      source === undefined
        ? undefined
        : frame.chords.find((mark) => source.start >= mark.start && source.start < mark.end);
    context.globalAlpha =
      standing !== undefined &&
      source !== undefined &&
      !standing.pitchClasses.includes(source.pitch % 12)
        ? 0.42
        : 1;
    rect(
      context,
      selected ? CREAM : frame.trackColor,
      left,
      top + 1,
      noteWidth,
      note.heightPixels - 2,
    );
    if (selected) {
      rect(context, RED, left, top + 1, noteWidth, 2);
    } else {
      context.fillStyle = 'rgba(16, 16, 19, 0.35)';
      context.fillRect(left, top + note.heightPixels - 4, noteWidth, 3);
    }
    context.globalAlpha = 1;
  });
  if (O.isSome(frame.marquee)) {
    const { anchor, current } = frame.marquee.value;
    context.strokeStyle = CREAM;
    context.fillStyle = 'rgba(240, 230, 210, 0.12)';
    const left = x(Math.min(anchor.xPixels, current.xPixels));
    const top = y(Math.min(anchor.yPixels, current.yPixels));
    const marqueeWidth = Math.abs(current.xPixels - anchor.xPixels);
    const marqueeHeight = Math.abs(current.yPixels - anchor.yPixels);
    context.fillRect(left, top, marqueeWidth, marqueeHeight);
    context.strokeRect(left, top, marqueeWidth, marqueeHeight);
  }
  context.restore();

  // Ruler: bar numbers, and the placement window in red.
  rect(context, RAISED, 0, 0, width, RULER_PIXELS);
  if (O.isSome(frame.clipWindow)) {
    context.fillStyle = 'rgba(211, 58, 44, 0.18)';
    context.fillRect(
      tickX(frame.clipWindow.value.start),
      0,
      tickX(frame.clipWindow.value.end) - tickX(frame.clipWindow.value.start),
      RULER_PIXELS,
    );
  }
  lines.forEach((line) => {
    if (line.kind === 'bar') {
      text(context, DIM, String(line.bar), x(line.pixels) + 4, 17);
      rect(context, LINE, x(line.pixels), 0, 1, RULER_PIXELS);
    }
  });
  frame.chords.forEach((mark) => {
    // The chord's name stands in the ruler where it takes over.
    const at = tickX(mark.start);
    if (at >= GUTTER_PIXELS && at <= width) {
      text(context, CREAM, mark.label, at + 20, 17);
    }
  });

  // Keyboard gutter: keys as they stand, every C named.
  context.save();
  context.beginPath();
  context.rect(0, RULER_PIXELS, GUTTER_PIXELS, rollHeight);
  context.clip();
  rect(context, RAISED, 0, RULER_PIXELS, GUTTER_PIXELS, rollHeight);
  rows.forEach((row) => {
    const top = y(row.topPixels);
    rect(context, CREAM, 0, top, GUTTER_PIXELS - 18, row.heightPixels - 1);
    if (row.key === 'black') {
      rect(context, INK, 0, top, GUTTER_PIXELS - 34, row.heightPixels - 1);
    }
    if (row.pitch % 12 === 0) {
      text(context, DIM, row.label, GUTTER_PIXELS - 16, top + row.heightPixels - 3);
    }
  });
  context.restore();

  // Velocity lane: one stem a note, the selection in cream.
  rect(context, RAISED, 0, laneTop, width, VELOCITY_PIXELS);
  text(context, DIM, 'VEL', 8, laneTop + 16);
  context.save();
  context.beginPath();
  context.rect(GUTTER_PIXELS, laneTop, width - GUTTER_PIXELS, VELOCITY_PIXELS);
  context.clip();
  lines.forEach((line) => {
    if (line.kind === 'bar') {
      rect(context, LINE, x(line.pixels), laneTop, 1, VELOCITY_PIXELS);
    }
  });
  velocityStems(layout, frame.clip, VELOCITY_PIXELS - 10).forEach((stem) => {
    const selected = selectionIncludes(frame.selection, stem.index);
    rect(
      context,
      selected ? CREAM : frame.trackColor,
      x(stem.xPixels) - 1,
      laneTop + 5 + stem.topPixels,
      3,
      stem.heightPixels,
    );
    rect(context, selected ? RED : frame.trackColor, x(stem.xPixels) - 3, laneTop + 5 + stem.topPixels, 7, 4);
  });
  context.restore();

  if (O.isSome(frame.stepCursor)) {
    context.strokeStyle = CREAM;
    context.setLineDash([5, 4]);
    context.beginPath();
    context.moveTo(tickX(frame.stepCursor.value), RULER_PIXELS);
    context.lineTo(tickX(frame.stepCursor.value), laneTop);
    context.stroke();
    context.setLineDash([]);
  }
  if (O.isSome(frame.playheadTick)) {
    rect(context, RED, tickX(frame.playheadTick.value), 0, 2, laneTop + VELOCITY_PIXELS);
  }
};
