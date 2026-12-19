import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

declare const trackIndexBrand: unique symbol;

/**
 * The number of tracks in every Kvadrat project.
 *
 * Eight tracks total, drums included, is a product invariant rather
 * than a setting, so it lives here as a constant the types can use.
 */
export const TRACK_COUNT = 8;

/**
 * A track position in a project, guaranteed to be an integer in
 * `0..TRACK_COUNT - 1`. Construct it only through {@link parseTrackIndex}.
 */
export type TrackIndex = number & { readonly [trackIndexBrand]: 'TrackIndex' };

/**
 * Why a value is not a track index. The offending value is kept so that
 * shells can write an actionable message without re-deriving it.
 */
export type TrackIndexError =
  | { readonly kind: 'track-index-not-an-integer'; readonly value: number }
  | { readonly kind: 'track-index-out-of-range'; readonly value: number };

/**
 * Type predicate that carries the brand without a type assertion.
 *
 * @param value - A candidate track index.
 * @returns Whether the value is an integer inside the eight tracks.
 */
const isTrackIndex = (value: number): value is TrackIndex =>
  Number.isInteger(value) && value >= 0 && value < TRACK_COUNT;

/**
 * Parses untrusted input into a {@link TrackIndex}.
 *
 * Non-integer input is rejected, never rounded: a project file or JSON
 * document that says track 1.5 is wrong, and guessing would hide it.
 *
 * @param value - The untrusted candidate.
 * @returns The track index, or the exact reason it is not one.
 */
export const parseTrackIndex = (value: number): Either<TrackIndexError, TrackIndex> => {
  if (!Number.isInteger(value)) {
    return E.left({ kind: 'track-index-not-an-integer', value });
  }
  return isTrackIndex(value)
    ? E.right(value)
    : E.left({ kind: 'track-index-out-of-range', value });
};
