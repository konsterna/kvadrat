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

/**
 * How far a finger may drift and still be tapping, in pixels: the
 * long press's own stillness, because one hand states both and two
 * numbers would let a press be still for one and travelled for the
 * other. Past it the press is a swipe, a scroll, or a drag.
 */
export const TAP_STILL_PIXELS = LONG_PRESS_STILL_PIXELS;

/**
 * How long a tap's verdict waits for the click it answers, in
 * milliseconds. The click a release states follows it at once; a
 * verdict no click collected - a scroll the browser took, a pinch
 * that stated none - goes stale rather than eating a later press.
 */
export const TAP_CLICK_MILLISECONDS = 1000;

/** What one finished touch press was: a tap on its subject, or no tap at all. */
export type TapVerdict =
  | { readonly kind: 'tap'; readonly subject: string }
  | { readonly kind: 'refused' };

/**
 * One touch press standing on a surface that answers a tap (ADR
 * 0042): nothing, a finger still where it landed, a press spent
 * whole by travel or a second finger and waiting for every finger
 * to leave, or a verdict waiting for the click the release states.
 * The subject is the surface's own name for what was landed on - a
 * block, a row, a chip - so a click stated on other ground is
 * refused rather than answered for the wrong thing.
 */
export type TapPress =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'pressed';
      readonly pointerId: number;
      readonly origin: HandPoint;
      readonly subject: string;
    }
  | { readonly kind: 'spent'; readonly pointerIds: readonly number[] }
  | { readonly kind: 'answered'; readonly verdict: TapVerdict; readonly atMilliseconds: number };

/** One touch event as the tap machine reads it; a landing names its subject. */
export type TapPointer =
  | {
      readonly kind: 'down';
      readonly pointerId: number;
      readonly point: HandPoint;
      readonly subject: string;
    }
  | { readonly kind: 'move' | 'up' | 'cancel'; readonly pointerId: number; readonly point: HandPoint };

/** A verdict standing at one moment, waiting for its click. */
const answered = (verdict: TapVerdict, atMilliseconds: number): TapPress => ({
  kind: 'answered',
  verdict,
  atMilliseconds,
});

/**
 * One touch event read into the tap standing. A tap is answered on
 * the release and never on the landing: a finger that travels past
 * stillness is the swipe or drag it looked like, a second finger is
 * a pinch spending the press whole however still the first stood,
 * and a cancellation - a scroll the browser claimed, a long press
 * menu standing - is no tap either. Travelling back buys nothing
 * back, and a spent press answers nothing until every finger has
 * left, so the click a pinch's last release may state is refused
 * like the rest. A new landing starts clean, whatever verdict the
 * last press left uncollected.
 *
 * @param standing - The press as it stands.
 * @param event - The touch event, in client pixels.
 * @param atMilliseconds - When it arrived, the event's own stamp.
 * @returns The standing now.
 */
export const tapPressStep = (
  standing: TapPress,
  event: TapPointer,
  atMilliseconds: number,
): TapPress => {
  switch (standing.kind) {
    case 'idle':
    case 'answered':
      return event.kind === 'down'
        ? { kind: 'pressed', pointerId: event.pointerId, origin: event.point, subject: event.subject }
        : standing;
    case 'pressed': {
      if (event.kind === 'down') {
        return event.pointerId === standing.pointerId
          ? standing
          : { kind: 'spent', pointerIds: [standing.pointerId, event.pointerId] };
      }
      if (event.pointerId !== standing.pointerId) {
        return standing;
      }
      if (event.kind === 'cancel') {
        return answered({ kind: 'refused' }, atMilliseconds);
      }
      const still = pointDistance(standing.origin, event.point) <= TAP_STILL_PIXELS;
      if (event.kind === 'move') {
        return still ? standing : { kind: 'spent', pointerIds: [standing.pointerId] };
      }
      return answered(
        still ? { kind: 'tap', subject: standing.subject } : { kind: 'refused' },
        atMilliseconds,
      );
    }
    case 'spent': {
      if (event.kind === 'down') {
        return standing.pointerIds.includes(event.pointerId)
          ? standing
          : { kind: 'spent', pointerIds: [...standing.pointerIds, event.pointerId] };
      }
      if (event.kind === 'move') {
        return standing;
      }
      const left = standing.pointerIds.filter((pointerId) => pointerId !== event.pointerId);
      return left.length === 0
        ? answered({ kind: 'refused' }, atMilliseconds)
        : { kind: 'spent', pointerIds: left };
    }
  }
};

/**
 * The click a surface is handed, judged against the touch press
 * standing. The click stays the committing event - a real button
 * keeps its semantics, its focus, and its double click - and this
 * is only its gate: where a finger stood, the click acts exactly
 * where that finger tapped, still, alone, and uncancelled, and is
 * refused for a swipe, a pinch, a scroll, or a long press however
 * the platform states it. Where no finger stood the click is the
 * mouse's or the pen's own and acts as it always did, a keyboard
 * click acts whatever a finger left, and a verdict gone stale acts
 * rather than eating a press it never judged. A collected verdict
 * is spent, never answered twice.
 *
 * @param standing - The press as it stands.
 * @param subject - What the click stands on, in the surface's names.
 * @param atMilliseconds - When the click arrived, its own stamp.
 * @param source - A keyboard click states no pointer; the rest do.
 * @returns Whether the click acts, and the standing now.
 */
export const tapClick = (
  standing: TapPress,
  subject: string,
  atMilliseconds: number,
  source: 'pointer' | 'keyboard',
): { readonly outcome: 'act' | 'refuse'; readonly standing: TapPress } => {
  if (source === 'keyboard' || standing.kind === 'idle') {
    return { outcome: 'act', standing: { kind: 'idle' } };
  }
  if (standing.kind !== 'answered') {
    // A finger still standing, or a pinch not yet let go: no click
    // of theirs is a tap, and the press stands until it finishes.
    return { outcome: 'refuse', standing };
  }
  const fresh = atMilliseconds - standing.atMilliseconds <= TAP_CLICK_MILLISECONDS;
  const tapped = standing.verdict.kind === 'tap' && standing.verdict.subject === subject;
  return {
    outcome: !fresh || tapped ? 'act' : 'refuse',
    standing: { kind: 'idle' },
  };
};
