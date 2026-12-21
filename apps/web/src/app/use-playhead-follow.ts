'use client';

import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';
import { useEffect, useState } from 'react';

import { midiCell } from '../midi/web-midi';
import type { SettingSwitch } from '../settings/app-settings';
import type { FollowStanding, FollowWindow } from '../state/playhead-follow';
import { followPagePixels } from '../state/playhead-follow';

/**
 * The playhead followed (ADR 0038), as a shell over the pure page
 * reading (`state/playhead-follow`): the pure module says where a view
 * stands when the playhead leaves it, and this hook is when a
 * screen may ask - the setting on, the music sounding, and the
 * hand not having taken the view back - and how the scroll is
 * performed without fighting the hand or itself.
 *
 * A hand scrolling sideways while the music plays takes the view
 * for the rest of that run, the way the large DAWs leave it: follow
 * suspends rather than dragging the timeline back a bar later, and
 * it stands again on the next play or when the switch is turned on
 * again. Scrolling down the tracks takes nothing, because the
 * playhead was never about the vertical. A scroll this hook asked
 * for is known by its corridor - between where the view stood and
 * the page it was sent to, travelling that way - so the events of
 * its own smooth travel never read as the hand, and a hand that
 * grabs the view mid-travel, out of the corridor or back along it,
 * still does.
 *
 * Per-frame values stand in the marked shell's cell, never in React
 * state: a drawing loop asks every frame, and only the standing -
 * following or suspended, a thing a screen may show - re-renders
 * anything. The functions read the cell rather than the render that
 * made them, so a drawing loop may hold one across frames and still
 * hear the setting, the playback, and the standing as they stand
 * now.
 */

/** How near a page counts as standing on it, in pixels. */
const REACHED_PIXELS = 2;

/**
 * How long one asked-for scroll may travel before it is read as
 * over, in milliseconds: past a browser's smooth travel, short
 * enough that a travel cut short without a word - a view resized
 * under it, a scroll the browser dropped - is asked again while the
 * playhead is still near the page it wanted. While one travel
 * stands, no second is asked, so a drawing loop never re-states the
 * same scroll every frame and restarts its easing.
 */
const TRAVEL_MILLISECONDS = 1000;

/**
 * How far sideways a scroll event must move to be a sideways
 * scroll at all, in pixels. Under it the event is the vertical's,
 * or sub-pixel settling, and the view was not taken anywhere.
 */
const STILL_PIXELS = 1;

/** Whether the music a screen shows is sounding. */
type FollowPlayback = 'playing' | 'stopped';

/**
 * One scroll this hook asked for and has not seen land: where the
 * view stood, the page it was sent to, and when, in pixels and
 * `performance.now` milliseconds. An element's travel names the
 * element, because a screen unmounted and mounted again is a new
 * scroller standing at its own place; a page handed to a canvas
 * screen has no element, and that screen applies it.
 */
type PendingScroll =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'element';
      readonly element: HTMLElement;
      readonly fromPixels: number;
      readonly targetPixels: number;
      readonly startedAt: number;
    }
  | {
      readonly kind: 'page';
      readonly fromPixels: number;
      readonly targetPixels: number;
      readonly startedAt: number;
    };

/** The last sideways place an element was seen at, in pixels, or none seen yet. */
type LastScroll =
  | { readonly kind: 'unknown' }
  | { readonly kind: 'known'; readonly element: HTMLElement; readonly pixels: number };

/**
 * What the cell holds whole: the setting, the playback, and the
 * standing as the last render stated them, beside the travel in
 * flight and the last place seen. Immutable data restated whole,
 * as every cell in the shell holds it.
 */
type FollowCellValue = {
  readonly setting: SettingSwitch;
  readonly playback: FollowPlayback;
  readonly standing: FollowStanding;
  readonly pending: PendingScroll;
  readonly last: LastScroll;
};

/**
 * What a screen is handed: the standing to show, an element
 * followed per frame, the page a canvas view should stand on, the
 * suspension an explicit gesture states, and the scroll events of
 * an element, judged hand or travel here rather than in a screen.
 */
export type PlayheadFollow = {
  readonly standing: FollowStanding;
  readonly followElement: (element: HTMLElement, playheadPixels: number, stickyPixels: number) => void;
  readonly pageFor: (window: FollowWindow) => Option<number>;
  readonly suspend: () => void;
  readonly noteElementScroll: (element: HTMLElement) => void;
};

/** Whether follow may move a view now: switched on, sounding, and not taken back. */
const followingNow = (state: FollowCellValue): boolean =>
  state.setting === 'on' && state.playback === 'playing' && state.standing === 'following';

/**
 * Where one asked-for travel stands against a place and a moment:
 * landed, still travelling, or over by the clock. Landed is read
 * first, so a travel that arrives late is an arrival, never a
 * stranger's scroll.
 */
const travelStanding = (
  pending: Exclude<PendingScroll, { readonly kind: 'none' }>,
  pixels: number,
  now: number,
): 'reached' | 'traveling' | 'expired' =>
  Math.abs(pixels - pending.targetPixels) <= REACHED_PIXELS
    ? 'reached'
    : now - pending.startedAt >= TRAVEL_MILLISECONDS
      ? 'expired'
      : 'traveling';

/**
 * Whether a place is this hook's own travel: inside the corridor
 * between where the view stood and the page it was sent to, and
 * not travelling back along it past settling. A smooth scroll is
 * monotonic, so a place outside the corridor or moving against
 * the travel is the hand, however the browser eased the rest.
 */
const ownTravel = (
  pending: Extract<PendingScroll, { readonly kind: 'element' }>,
  lastPixels: number,
  pixels: number,
): boolean => {
  const low = Math.min(pending.fromPixels, pending.targetPixels) - REACHED_PIXELS;
  const high = Math.max(pending.fromPixels, pending.targetPixels) + REACHED_PIXELS;
  const direction = pending.targetPixels >= pending.fromPixels ? 1 : -1;
  return pixels >= low && pixels <= high && (pixels - lastPixels) * direction >= -REACHED_PIXELS;
};

/**
 * Follow for one screen, by the hand's switch and whether that
 * screen's music sounds. A stopped screen is never scrolled - a
 * cue standing off the view is the hand's business until it plays -
 * and each run starts following again, as does the switch turned
 * on again, so a suspension is never a setting to hunt down.
 *
 * `pageFor` states a page at most once a travel: the screen that
 * asks must apply the page it is handed, and asking again while
 * that page is still being reached states nothing, so a canvas
 * scroll held in state is not restated every frame.
 *
 * @param setting - The hand's follow switch, as the settings state it.
 * @param playback - Whether this screen's music sounds now.
 * @returns The standing and the routes a screen follows by.
 */
export const usePlayheadFollow = (
  setting: SettingSwitch,
  playback: 'playing' | 'stopped',
): PlayheadFollow => {
  const [standing, setStanding] = useState<FollowStanding>('following');
  const [cell] = useState(() =>
    midiCell<FollowCellValue>({
      setting,
      playback,
      standing: 'following',
      pending: { kind: 'none' },
      last: { kind: 'unknown' },
    }),
  );
  // The render's standing, stated where the drawing loop reads it,
  // as the piano roll states what its MIDI handler reads: the loop
  // holds a function, never a render.
  cell.write({ ...cell.read(), setting, playback, standing });

  /** The standing restated whole, no travel standing under the new one. */
  const restate = (next: FollowStanding): void => {
    cell.write({ ...cell.read(), standing: next, pending: { kind: 'none' } });
    setStanding(next);
  };

  useEffect(() => {
    // A run beginning follows again: the view the hand took during
    // the last run was taken for that run, not for the song.
    if (playback === 'playing') {
      restate('following');
    }
    // The playback alone is the event; the cell the restating reads
    // is the one cell, however many renders stand between.
  }, [playback]);

  useEffect(() => {
    // The switch turned on is the hand asking for the playhead
    // back, suspension included.
    if (setting === 'on') {
      restate('following');
    }
  }, [setting]);

  /**
   * One frame of an element: its place read from the DOM, the pure
   * page asked where no travel stands, and the page scrolled to
   * smoothly - at once where the hand asks for reduced motion,
   * because a timeline gliding under a playhead is motion nobody
   * needs to be shown. The page is held to what the element can
   * actually scroll, so a target a rounding past the end still
   * lands and is seen to land.
   */
  const followElement = (element: HTMLElement, playheadPixels: number, stickyPixels: number): void => {
    const state = cell.read();
    if (!followingNow(state)) {
      return;
    }
    const scrollPixels = element.scrollLeft;
    const now = performance.now();
    const pending =
      state.pending.kind === 'element' && state.pending.element === element
        ? state.pending
        : undefined;
    if (pending !== undefined && travelStanding(pending, scrollPixels, now) === 'traveling') {
      return;
    }
    const last: LastScroll =
      state.last.kind === 'known' && state.last.element === element
        ? state.last
        : { kind: 'known', element, pixels: scrollPixels };
    if (state.pending.kind !== 'none' || last !== state.last) {
      cell.write({ ...state, pending: { kind: 'none' }, last });
    }
    const page = followPagePixels({
      playheadPixels,
      scrollPixels,
      viewportPixels: element.clientWidth,
      stickyPixels,
      contentPixels: element.scrollWidth,
    });
    if (O.isNone(page)) {
      return;
    }
    const targetPixels = Math.min(
      Math.max(page.value, 0),
      Math.max(0, element.scrollWidth - element.clientWidth),
    );
    if (Math.abs(targetPixels - scrollPixels) <= REACHED_PIXELS) {
      return;
    }
    cell.write({
      ...cell.read(),
      pending: { kind: 'element', element, fromPixels: scrollPixels, targetPixels, startedAt: now },
      last: { kind: 'known', element, pixels: scrollPixels },
    });
    element.scrollTo({
      left: targetPixels,
      // No scroller here states a smooth behavior of its own, so
      // the plain behavior is the instant one.
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  };

  /**
   * One frame of a view with no element to scroll, a canvas roll:
   * the page to stand on, or nothing where the playhead stands in
   * sight, a travel still stands, or follow may not move the view.
   * The page is the pure reading's whole; holding it to a canvas's
   * own bounds is that screen's geometry, stated where its scroll
   * already is.
   */
  const pageFor = (view: FollowWindow): Option<number> => {
    const state = cell.read();
    if (!followingNow(state)) {
      return O.none;
    }
    const now = performance.now();
    const pending = state.pending.kind === 'none' ? undefined : state.pending;
    if (pending !== undefined && travelStanding(pending, view.scrollPixels, now) === 'traveling') {
      return O.none;
    }
    if (pending !== undefined) {
      cell.write({ ...state, pending: { kind: 'none' } });
    }
    const page = followPagePixels(view);
    if (O.isNone(page) || Math.abs(page.value - view.scrollPixels) <= REACHED_PIXELS) {
      return O.none;
    }
    cell.write({
      ...cell.read(),
      pending: { kind: 'page', fromPixels: view.scrollPixels, targetPixels: page.value, startedAt: now },
    });
    return page;
  };

  /**
   * The view taken back by an explicit gesture - a wheel over a
   * canvas, a scrollbar dragged where no scroll event says whose
   * it was. The run goes on unfollowed; the next run follows.
   */
  const suspend = (): void => {
    restate('suspended');
  };

  /**
   * One scroll event of an element, judged: the vertical alone
   * takes nothing, this hook's own travel is its corridor, and a
   * sideways move that is neither is the hand taking the view for
   * the run. Where follow may not move the view anyway - stopped,
   * switched off, suspended already - the place is only remembered,
   * so the next run judges its first event against where the view
   * actually stands. A view clamped sideways by a zoom or a window
   * resized under it reads as the hand here; the event says no
   * more than that the place changed, and leaving the view where
   * it landed for one run is the smaller wrong.
   */
  const noteElementScroll = (element: HTMLElement): void => {
    const state = cell.read();
    const pixels = element.scrollLeft;
    if (state.last.kind !== 'known' || state.last.element !== element) {
      cell.write({
        ...state,
        pending:
          state.pending.kind === 'element' && state.pending.element === element
            ? state.pending
            : { kind: 'none' },
        last: { kind: 'known', element, pixels },
      });
      return;
    }
    if (Math.abs(pixels - state.last.pixels) < STILL_PIXELS) {
      return;
    }
    const pending =
      state.pending.kind === 'element' && state.pending.element === element
        ? state.pending
        : undefined;
    const travel =
      pending === undefined ? undefined : travelStanding(pending, pixels, performance.now());
    if (
      pending !== undefined &&
      travel !== 'expired' &&
      ownTravel(pending, state.last.pixels, pixels)
    ) {
      cell.write({
        ...state,
        pending: travel === 'reached' ? { kind: 'none' } : pending,
        last: { kind: 'known', element, pixels },
      });
      return;
    }
    cell.write({ ...state, pending: { kind: 'none' }, last: { kind: 'known', element, pixels } });
    if (followingNow(state)) {
      restate('suspended');
    }
  };

  return { standing, followElement, pageFor, suspend, noteElementScroll };
};
