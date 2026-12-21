/**
 * The operations each hand does best, as pure readings (ADR 0039):
 * a finger holds still for the menu a right press opens, two
 * fingers pinch the zoom levels a modified wheel steps, and the
 * music under the anchor stays under it either way. The shells own
 * the events and the timers; every judgment - how long a hold is,
 * how far a travel cancels it, where a pinch crosses a level - is
 * stated here and tested without a browser.
 */

/** One point a hand stands at, in client pixels. */
export type HandPoint = { readonly xPixels: number; readonly yPixels: number };

/** How long a still finger holds before the menu is its, in milliseconds. */
export const LONG_PRESS_MILLISECONDS = 550;

/**
 * How far a finger may drift and still be holding, in pixels. Past
 * it the press is a scroll or a drag, and a menu over either would
 * be a gesture trapping the one the hand meant.
 */
export const LONG_PRESS_STILL_PIXELS = 10;

/** The travel one zoom level asks a modified wheel for, in delta units. */
export const WHEEL_ZOOM_DELTA = 50;

/** The distance between two points, in pixels. */
export const pointDistance = (one: HandPoint, other: HandPoint): number =>
  Math.hypot(one.xPixels - other.xPixels, one.yPixels - other.yPixels);

/** The ground between two points. */
export const pointMidpoint = (one: HandPoint, other: HandPoint): HandPoint => ({
  xPixels: (one.xPixels + other.xPixels) / 2,
  yPixels: (one.yPixels + other.yPixels) / 2,
});

/**
 * A press read at one moment: still waiting, the menu standing, or
 * travelled into the scroll or drag it always was. Travel is judged
 * first, however long the hold, so a slow scroll never becomes a
 * menu halfway.
 *
 * @param origin - Where the finger landed.
 * @param current - Where it stands now.
 * @param elapsedMilliseconds - How long it has stood.
 * @returns The standing.
 */
export const longPressStanding = (
  origin: HandPoint,
  current: HandPoint,
  elapsedMilliseconds: number,
): 'waiting' | 'standing' | 'travelled' =>
  pointDistance(origin, current) > LONG_PRESS_STILL_PIXELS
    ? 'travelled'
    : elapsedMilliseconds >= LONG_PRESS_MILLISECONDS
      ? 'standing'
      : 'waiting';

/**
 * The zoom levels a pinch has crossed from where it began. The
 * levels double, so a level is crossed where the span's ratio
 * crosses half of one - the nearest level to the span in hand,
 * never a level a finger must overshoot to earn. A pinch with no
 * span states nothing.
 *
 * @param startPixels - The span when the second finger landed.
 * @param currentPixels - The span now.
 * @returns Whole levels, wider positive.
 */
export const pinchSteps = (startPixels: number, currentPixels: number): number =>
  startPixels <= 0 || currentPixels <= 0
    ? 0
    : Math.round(Math.log2(currentPixels / startPixels));

/** What a zoom is handed to keep its anchor: the scroll, the anchor in the window, the ground that does not zoom, and the ratio. */
export type ZoomAnchor = {
  readonly scrollPixels: number;
  readonly anchorPixels: number;
  readonly fixedPixels: number;
  readonly ratio: number;
};

/**
 * The scroll that keeps the music under the anchor under the
 * anchor after a zoom. The fixed ground - a sticky header column,
 * a pitch gutter - does not zoom, so only the music past it is
 * scaled; the start is a wall, never a negative scroll.
 *
 * @param anchor - The scroll, anchor, fixed ground, and ratio.
 * @returns The scroll after the zoom, in pixels.
 */
export const anchoredScrollPixels = (anchor: ZoomAnchor): number =>
  Math.max(
    0,
    anchor.fixedPixels +
      (anchor.scrollPixels + anchor.anchorPixels - anchor.fixedPixels) * anchor.ratio -
      anchor.anchorPixels,
  );

/**
 * A modified wheel gathered into whole levels: a trackpad pinch
 * arrives as many small deltas, a wheel notch as one large one,
 * and both state the same levels with the rest kept for the next
 * event rather than dropped. Toward the hand is wider, as every
 * canvas reads it.
 *
 * @param rest - The delta kept from earlier events.
 * @param delta - This event's delta.
 * @returns The whole levels crossed, and the rest now.
 */
export const wheelZoomSteps = (
  rest: number,
  delta: number,
): { readonly steps: number; readonly rest: number } => {
  const gathered = rest + delta;
  const crossed = Math.trunc(gathered / WHEEL_ZOOM_DELTA);
  return { steps: crossed === 0 ? 0 : -crossed, rest: gathered - crossed * WHEEL_ZOOM_DELTA };
};
