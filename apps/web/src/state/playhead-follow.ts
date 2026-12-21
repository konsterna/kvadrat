import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

/**
 * Playhead follow, read purely: given where the playhead stands and
 * where a scroller stands, the scroll the page should flip to, or no
 * move at all. A page at a time, as a DAW turns one, never continuous
 * centering - the music holds still under the eye while the playhead
 * crosses it, and the page turns once, shortly before the playhead
 * would vanish past the right edge, or at once where a loop wrap, a
 * seek, or playing from far away left it outside the page entirely.
 * The shell measures, asks, and scrolls; nothing here touches the DOM,
 * and the per-frame playhead stays out of React state as it always has.
 */

/**
 * Whether playback may turn the page: following, or suspended where a
 * hand took the scroll for itself and the page stays where it was put
 * until the caller resumes following. The setting says whether follow
 * exists at all; this says where one surface stands right now.
 */
export type FollowStanding = 'following' | 'suspended';

/**
 * One scroller's standing, in CSS pixels. The playhead is in content
 * coordinates, the sticky header column included, so the song start
 * stands at `stickyPixels` on a DOM timeline whose headers sit inside
 * the scroller; a surface measuring otherwise, the piano roll among
 * them, states its coordinates consistently with this reading before
 * asking. The visible music area is what the header leaves of the
 * viewport, from `scrollPixels + stickyPixels` to
 * `scrollPixels + viewportPixels`.
 */
export type FollowWindow = {
  readonly playheadPixels: number;
  readonly scrollPixels: number;
  readonly viewportPixels: number;
  readonly stickyPixels: number;
  readonly contentPixels: number;
};

/**
 * The most music left unread past the trigger, in pixels. On a wide
 * screen the page turns with about a bar of warning still showing,
 * rather than the instant the playhead touches the edge; more would
 * turn pages the eye had not finished.
 */
const TRIGGER_MARGIN_PIXELS = 64;

/**
 * The trigger margin as a share of the music area, where that is less.
 * A phone's music area may hold only a few hundred pixels, and a flat
 * 64 would flip the page while a quarter of it stood unread; 15%
 * keeps the warning proportional and the trigger always clear of the
 * header, however narrow the window.
 */
const TRIGGER_MARGIN_SHARE = 0.15;

/**
 * Where a flipped page lands the playhead, as a share of the music
 * area from its left. Enough lead-in to read what just sounded and to
 * see the playhead arrive in context, little enough that nearly the
 * whole page ahead is new music; well short of the trigger at every
 * width, so a page just turned never asks to turn again.
 */
const LEAD_IN_SHARE = 0.12;

/**
 * The least travel worth a move, in pixels. Scroll positions are
 * fractional and a clamp at either end can leave a fraction of a
 * pixel outstanding; moving for it is invisible churn, and asking
 * again for it every frame is how a page jitters.
 */
const LEAST_MOVE_PIXELS = 1;

/** Every measurement finite: a torn reading moves nothing. */
const measuredWhole = (window: FollowWindow): boolean =>
  [
    window.playheadPixels,
    window.scrollPixels,
    window.viewportPixels,
    window.stickyPixels,
    window.contentPixels,
  ].every((pixels) => Number.isFinite(pixels));

/**
 * The scroll one page flip asks for, or none where the playhead stands
 * comfortably visible or there is nowhere better to stand.
 *
 * Comfortable is at or after the sticky header's edge and before the
 * trigger near the right edge. Past the trigger, under the header, or
 * off the page entirely, the target lands the playhead a lead-in into
 * the music area, held to the scroll a browser would allow. Content
 * that fits, a header swallowing the viewport, a non-finite
 * measurement, and a target already stood at - the end of the song
 * above all, where the playhead crosses the trigger with no page
 * left - are all no move, so asking again after any move rests.
 */
export const followPagePixels = (window: FollowWindow): Option<number> => {
  const musicPixels = window.viewportPixels - window.stickyPixels;
  const furthestPixels = Math.max(0, window.contentPixels - window.viewportPixels);
  const marginPixels = Math.min(TRIGGER_MARGIN_PIXELS, musicPixels * TRIGGER_MARGIN_SHARE);
  const triggerPixels = window.scrollPixels + window.viewportPixels - marginPixels;
  const visible =
    window.playheadPixels >= window.scrollPixels + window.stickyPixels &&
    window.playheadPixels < triggerPixels;
  const targetPixels = Math.min(
    furthestPixels,
    Math.max(
      0,
      window.playheadPixels - window.stickyPixels - musicPixels * LEAD_IN_SHARE,
    ),
  );
  return !measuredWhole(window) ||
    musicPixels <= 0 ||
    furthestPixels <= 0 ||
    visible ||
    Math.abs(targetPixels - window.scrollPixels) < LEAST_MOVE_PIXELS
    ? O.none
    : O.some(targetPixels);
};
