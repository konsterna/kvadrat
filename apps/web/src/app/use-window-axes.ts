'use client';

import type { RefObject } from 'react';
import { useEffect, useState, useSyncExternalStore } from 'react';

import { midiCell } from '../midi/web-midi';
import type { HandPoint, TapPointer, TapPress } from '../state/touch-gestures';
import {
  anchoredScrollPixels,
  LONG_PRESS_MILLISECONDS,
  longPressStanding,
  pinchSteps,
  pointDistance,
  pointMidpoint,
  TAP_CLICK_MILLISECONDS,
  tapClick,
  tapPressStep,
  wheelZoomSteps,
} from '../state/touch-gestures';
import { COARSE_POINTER_QUERY, MEDIUM_WINDOW_QUERY, SMALL_WINDOW_QUERY } from '../state/window-axes';

/**
 * The window axes and the hand's operations as shells (ADR 0039):
 * the queries the stylesheets state, read where a number in script
 * must agree with them (a header column, a canvas row), a long
 * press opening the menu a right press opens, and a pinch or a
 * modified wheel stepping the zoom a surface states. The judgments
 * are pure in `state/touch-gestures`; this file is events, timers,
 * and the cells they stand in.
 */

/** Watches one query crossing. */
const subscribeQuery =
  (query: string) =>
  (onChange: () => void): (() => void) => {
    const media = window.matchMedia(query);
    media.addEventListener('change', onChange);
    return () => {
      media.removeEventListener('change', onChange);
    };
  };

/** Whether one query stands now. */
const queryStanding = (query: string) => (): 'standing' | 'absent' =>
  window.matchMedia(query).matches ? 'standing' : 'absent';

/** The standing before a window exists: the wide panel under a mouse, as drawn. */
const queryOnServer = (): 'standing' | 'absent' => 'absent';

/** Whether the window is the small one, layout alone. */
export const useSmallWindow = (): 'small' | 'wide' =>
  useSyncExternalStore(
    subscribeQuery(SMALL_WINDOW_QUERY),
    queryStanding(SMALL_WINDOW_QUERY),
    queryOnServer,
  ) === 'standing'
    ? 'small'
    : 'wide';

/**
 * Whether the window is the large one, the only size where the
 * menubar stands (ADR 0052): below large the bar's verbs stand as
 * tool buttons instead, because a menu is a mouse's shape at the
 * tablet's width too. Layout alone, like every size reading here.
 */
export const useLargeWindow = (): 'large' | 'below-large' =>
  useSyncExternalStore(
    subscribeQuery(MEDIUM_WINDOW_QUERY),
    queryStanding(MEDIUM_WINDOW_QUERY),
    queryOnServer,
  ) === 'standing'
    ? 'below-large'
    : 'large';

/** Whether the primary pointer is coarse, the hand alone. */
export const useCoarsePointer = (): 'coarse' | 'fine' =>
  useSyncExternalStore(
    subscribeQuery(COARSE_POINTER_QUERY),
    queryStanding(COARSE_POINTER_QUERY),
    queryOnServer,
  ) === 'standing'
    ? 'coarse'
    : 'fine';

/** A finger holding still where a menu stands, and its timer. */
type Holding = {
  readonly element: Element;
  readonly pointerId: number;
  readonly origin: HandPoint;
  readonly current: HandPoint;
  readonly timer: ReturnType<typeof setTimeout>;
};

/**
 * The long press, installed whole: a touch that holds still on a
 * surface stating a menu opens that surface's own context menu,
 * the same event a right press states, so no surface keeps a
 * second menu for the finger. Travel, a scroll, a second finger,
 * or a release cancels it - the press was the scroll or drag it
 * looked like. Where the menu stands, the gesture the press began
 * is cancelled first, as the platform cancels one, so a note, a
 * step, or a block previewed under the finger is discarded rather
 * than committed under the menu, and the click the release would
 * state is the menu's, not the surface's. Fields are never taken:
 * a name being typed keeps the platform's own press. A pen and a
 * mouse are not read here at all - both state a right press
 * themselves. Where the platform already states a context menu
 * for a long press, that menu stands and this one stands down.
 *
 * @returns The way to take it down.
 */
export const installLongPressMenu = (): (() => void) => {
  const holding = midiCell<Holding | undefined>(undefined);
  const suppressClick = midiCell<'suppress' | 'pass'>('pass');
  /** The hold let go, its timer with it. */
  const letGo = (): void => {
    const standing = holding.read();
    if (standing !== undefined) {
      clearTimeout(standing.timer);
    }
    holding.write(undefined);
  };
  /** A touch landing where a menu stands, held against its timer. */
  const down = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch') {
      return;
    }
    if (holding.read() !== undefined) {
      // A second finger is a pinch or a scroll, never a menu.
      letGo();
      return;
    }
    const target = event.target instanceof Element ? event.target : undefined;
    const element = target?.closest('[data-long-press-menu]');
    if (
      target === undefined ||
      element === null ||
      element === undefined ||
      target.closest('input, select, textarea, [contenteditable]') !== null
    ) {
      return;
    }
    const origin = { xPixels: event.clientX, yPixels: event.clientY };
    const timer = setTimeout(() => {
      const standing = holding.read();
      if (
        standing === undefined ||
        longPressStanding(standing.origin, standing.current, LONG_PRESS_MILLISECONDS) !==
          'standing'
      ) {
        return;
      }
      holding.write(undefined);
      suppressClick.write('suppress');
      setTimeout(() => {
        suppressClick.write('pass');
      }, 1000);
      standing.element.dispatchEvent(
        new PointerEvent('pointercancel', {
          bubbles: true,
          pointerId: standing.pointerId,
          pointerType: 'touch',
          clientX: standing.current.xPixels,
          clientY: standing.current.yPixels,
        }),
      );
      standing.element.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          button: 2,
          clientX: standing.current.xPixels,
          clientY: standing.current.yPixels,
        }),
      );
    }, LONG_PRESS_MILLISECONDS);
    holding.write({ element, pointerId: event.pointerId, origin, current: origin, timer });
  };
  /** A finger travelling is a scroll or a drag; the menu stands down. */
  const move = (event: PointerEvent): void => {
    const standing = holding.read();
    if (standing?.pointerId !== event.pointerId) {
      return;
    }
    const current = { xPixels: event.clientX, yPixels: event.clientY };
    if (longPressStanding(standing.origin, current, 0) === 'travelled') {
      letGo();
      return;
    }
    holding.write({ ...standing, current });
  };
  /** A release, a cancellation, or a scroll: no menu. */
  const end = (): void => {
    letGo();
  };
  /** The platform's own long-press menu, where it states one: one menu, not two. */
  const native = (): void => {
    if (holding.read() !== undefined) {
      suppressClick.write('suppress');
      setTimeout(() => {
        suppressClick.write('pass');
      }, 1000);
    }
    letGo();
  };
  /** The release after a menu states no click on the work under it. */
  const click = (event: MouseEvent): void => {
    if (suppressClick.read() === 'suppress') {
      suppressClick.write('pass');
      event.preventDefault();
      event.stopPropagation();
    }
  };
  window.addEventListener('pointerdown', down, true);
  window.addEventListener('pointermove', move, true);
  window.addEventListener('pointerup', end, true);
  window.addEventListener('pointercancel', end, true);
  window.addEventListener('scroll', end, true);
  window.addEventListener('contextmenu', native);
  window.addEventListener('click', click, true);
  return () => {
    letGo();
    window.removeEventListener('pointerdown', down, true);
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerup', end, true);
    window.removeEventListener('pointercancel', end, true);
    window.removeEventListener('scroll', end, true);
    window.removeEventListener('contextmenu', native);
    window.removeEventListener('click', click, true);
  };
};

/** What a zoomable surface states: the levels crossed, and a pinch beginning. */
export type ZoomGestures = {
  readonly onZoom: (steps: number, anchor: HandPoint) => void;
  readonly onPinchStart: () => void;
};

/** One touch standing on a zoomable surface. */
type StandingTouch = { readonly pointerId: number; readonly point: HandPoint };

/** The gesture shell's standing: the touches, the pinch, the wheel's rest. */
type GestureStanding = {
  readonly touches: readonly StandingTouch[];
  readonly pinch: { readonly spanPixels: number; readonly steps: number } | undefined;
  readonly wheelRest: number;
  readonly pinchClickRefusedUntil: number;
};

/**
 * Pinch and modified wheel over one surface, stepping its stated
 * zoom levels (ADR 0039). One finger is never read here - it
 * scrolls, drags, or draws as the surface states - and the second
 * finger beginning a pinch tells the surface first, so the edit
 * the first finger previewed is discarded rather than committed
 * under the zoom. A trackpad pinch and a control or command wheel
 * state the same levels; a plain wheel is the scroll it always
 * was. The surface states where the scroll lands, because only it
 * knows its header, its gutter, and its levels.
 *
 * @param element - The surface, where it stands.
 * @param gestures - What the surface does with the levels.
 */
export const useZoomGestures = <Surface extends HTMLElement>(
  element: RefObject<Surface | null>,
  gestures: ZoomGestures,
): void => {
  const [stated] = useState(() => midiCell(gestures));
  stated.write(gestures);
  const [standing] = useState(() =>
    midiCell<GestureStanding>({ touches: [], pinch: undefined, wheelRest: 0, pinchClickRefusedUntil: 0 }),
  );
  const [attached] = useState(() =>
    midiCell<{ readonly element: Element; readonly down: () => void } | undefined>(undefined),
  );
  useEffect(() => {
    const surface = element.current;
    if (surface === null || attached.read()?.element === surface) {
      return;
    }
    attached.read()?.down();
    /** A touch landing; the second begins the pinch and cancels the edit. */
    const down = (event: PointerEvent): void => {
      if (event.pointerType !== 'touch') {
        return;
      }
      const before = standing.read();
      const touches = [
        ...before.touches.filter((touch) => touch.pointerId !== event.pointerId),
        { pointerId: event.pointerId, point: { xPixels: event.clientX, yPixels: event.clientY } },
      ];
      const [one, other] = touches;
      if (touches.length === 2 && one !== undefined && other !== undefined) {
        stated.read().onPinchStart();
        standing.write({
          ...before,
          touches,
          pinch: { spanPixels: pointDistance(one.point, other.point), steps: 0 },
          pinchClickRefusedUntil: Number.POSITIVE_INFINITY,
        });
        return;
      }
      standing.write({
        ...before,
        touches,
        // A fresh first finger is a new press, never the pinch's
        // click: that click, if any, stood before this landing.
        pinchClickRefusedUntil: before.touches.length === 0 ? 0 : before.pinchClickRefusedUntil,
      });
    };
    /** Two fingers travelling: the levels crossed since the last word. */
    const move = (event: PointerEvent): void => {
      const before = standing.read();
      if (before.pinch === undefined || event.pointerType !== 'touch') {
        return;
      }
      const touches = before.touches.map((touch) =>
        touch.pointerId === event.pointerId
          ? { ...touch, point: { xPixels: event.clientX, yPixels: event.clientY } }
          : touch,
      );
      const [one, other] = touches;
      if (one === undefined || other === undefined) {
        return;
      }
      const steps = pinchSteps(before.pinch.spanPixels, pointDistance(one.point, other.point));
      standing.write({ ...before, touches, pinch: { ...before.pinch, steps } });
      if (steps !== before.pinch.steps) {
        stated.read().onZoom(steps - before.pinch.steps, pointMidpoint(one.point, other.point));
      }
    };
    /** A finger leaving: the pinch is over, the rest stands. */
    const end = (event: PointerEvent): void => {
      const before = standing.read();
      const touches = before.touches.filter((touch) => touch.pointerId !== event.pointerId);
      standing.write({
        ...before,
        touches,
        pinch: touches.length < 2 ? undefined : before.pinch,
        // The last finger gone, the refusal outlives it just long
        // enough for the click its release may state (ADR 0042).
        pinchClickRefusedUntil:
          touches.length === 0 && before.pinchClickRefusedUntil === Number.POSITIVE_INFINITY
            ? event.timeStamp + TAP_CLICK_MILLISECONDS
            : before.pinchClickRefusedUntil,
      });
    };
    /**
     * No click of a pinch acts, on any ground in the surface: a
     * toggle or a header stating no tap gate of its own is still
     * never pressed by half a zoom, whatever click the platform
     * states for a release.
     */
    const click = (event: MouseEvent): void => {
      if (event.timeStamp <= standing.read().pinchClickRefusedUntil) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    /** A modified wheel: the pointer's pinch, the plain wheel untouched. */
    const wheel = (event: WheelEvent): void => {
      if (!event.ctrlKey && !event.metaKey) {
        return;
      }
      event.preventDefault();
      const before = standing.read();
      const read = wheelZoomSteps(before.wheelRest, event.deltaY);
      standing.write({ ...before, wheelRest: read.rest });
      if (read.steps !== 0) {
        stated.read().onZoom(read.steps, { xPixels: event.clientX, yPixels: event.clientY });
      }
    };
    surface.addEventListener('pointerdown', down);
    surface.addEventListener('pointermove', move);
    surface.addEventListener('pointerup', end);
    surface.addEventListener('pointercancel', end);
    surface.addEventListener('wheel', wheel, { passive: false });
    surface.addEventListener('click', click, true);
    attached.write({
      element: surface,
      down: () => {
        surface.removeEventListener('pointerdown', down);
        surface.removeEventListener('pointermove', move);
        surface.removeEventListener('pointerup', end);
        surface.removeEventListener('pointercancel', end);
        surface.removeEventListener('wheel', wheel);
        surface.removeEventListener('click', click, true);
      },
    });
  });
  useEffect(
    () => () => {
      attached.read()?.down();
    },
    [attached],
  );
};

/**
 * A timeline's scroll after its zoom is stated: the music under
 * the anchor kept under it, read before the new width lands and
 * stated once it has, because a scroll asked of the old width is
 * clamped by it.
 *
 * @param element - The scrolling frame.
 * @param anchor - Where the hand stands, in client pixels.
 * @param fixedPixels - The ground that does not zoom, a header column.
 * @param ratio - The new level over the old.
 */
export const scrollAfterZoom = (
  element: HTMLElement,
  anchor: HandPoint,
  fixedPixels: number,
  ratio: number,
): void => {
  const left = anchoredScrollPixels({
    scrollPixels: element.scrollLeft,
    anchorPixels: anchor.xPixels - element.getBoundingClientRect().left,
    fixedPixels,
    ratio,
  });
  requestAnimationFrame(() => {
    element.scrollTo({ left });
  });
};

/** A pointer event as the tap gate reads it, React's or the platform's alike. */
export type TapEvent = {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly isPrimary: boolean;
  readonly clientX: number;
  readonly clientY: number;
  readonly timeStamp: number;
};

/** A click as the tap gate reads it: its stamp, and the detail a keyboard states none of. */
export type TapClickEvent = { readonly detail: number; readonly timeStamp: number };

/** One surface's tap gate: the press fed in, the click judged, a pinch refusing whole. */
export type TapGate = {
  readonly down: (subject: string, event: TapEvent) => void;
  readonly move: (event: TapEvent) => void;
  readonly up: (event: TapEvent) => void;
  readonly cancel: (event: TapEvent) => void;
  readonly refuse: (atMilliseconds: number) => void;
  readonly click: (subject: string, event: TapClickEvent) => 'act' | 'refuse';
};

/**
 * A surface's tap gate (ADR 0042): a touch press read through the
 * pure machine in `state/touch-gestures`, so selection and
 * activation commit on the release of a still, lone, uncancelled
 * finger and never on its landing, where a pinch, a swipe, and a
 * scroll all begin looking exactly like a tap. The click stays the
 * committing event - real buttons keep their semantics - and the
 * gate only answers for the finger: a mouse or a pen landing
 * clears it whole, because their press is their own and stands as
 * it always did, and a keyboard click is never a finger's to
 * refuse. A pinch beginning anywhere on the surface refuses the
 * press whole, including a finger that landed on ground stating
 * no tap of its own. The surface feeds moves, releases, and
 * cancellations from its frame, where every subject's events
 * arrive by bubbling; a subject states only its landing and its
 * click.
 *
 * @returns The gate, standing for the component's life.
 */
export const useTapGate = (): TapGate => {
  const [standing] = useState(() => midiCell<TapPress>({ kind: 'idle' }));
  /** One touch event into the machine; any other hand is not read here. */
  const step = (event: TapPointer, source: TapEvent): void => {
    if (source.pointerType !== 'touch') {
      return;
    }
    const current = standing.read();
    if (current.kind === 'answered' && current.verdict.kind === 'refused' && event.kind !== 'down') {
      // Fingers a pinch or a menu already refused, still travelling
      // or letting go: the refusal stands as fresh as their last
      // word, however long the pinch held, so the click a last
      // release may state is the one it refuses.
      standing.write({ ...current, atMilliseconds: source.timeStamp });
      return;
    }
    standing.write(tapPressStep(current, event, source.timeStamp));
  };
  /** Where an event stands, in client pixels. */
  const point = (event: TapEvent): HandPoint => ({
    xPixels: event.clientX,
    yPixels: event.clientY,
  });
  return {
    down: (subject, event) => {
      if (event.pointerType !== 'touch') {
        standing.write({ kind: 'idle' });
        return;
      }
      const current = standing.read();
      if (!event.isPrimary && (current.kind === 'idle' || current.kind === 'answered')) {
        // A later finger where no press stands tracked - the first
        // landed on ground stating no tap, or a pinch refused it
        // before this landing was read: no tap begins with a second
        // finger, ever.
        standing.write({
          kind: 'answered',
          verdict: { kind: 'refused' },
          atMilliseconds: event.timeStamp,
        });
        return;
      }
      step({ kind: 'down', pointerId: event.pointerId, point: point(event), subject }, event);
    },
    move: (event) => {
      step({ kind: 'move', pointerId: event.pointerId, point: point(event) }, event);
    },
    up: (event) => {
      step({ kind: 'up', pointerId: event.pointerId, point: point(event) }, event);
    },
    cancel: (event) => {
      step({ kind: 'cancel', pointerId: event.pointerId, point: point(event) }, event);
    },
    refuse: (atMilliseconds) => {
      standing.write({ kind: 'answered', verdict: { kind: 'refused' }, atMilliseconds });
    },
    click: (subject, event) => {
      const judged = tapClick(
        standing.read(),
        subject,
        event.timeStamp,
        event.detail === 0 ? 'keyboard' : 'pointer',
      );
      standing.write(judged.standing);
      return judged.outcome;
    },
  };
};
