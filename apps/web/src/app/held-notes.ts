'use client';

import type { HeldNoteId } from '@kvadrat/audio-core/audition';
import { parseHeldNoteId } from '@kvadrat/audio-core/audition';
import type { Pitch, Velocity } from '@kvadrat/domain/primitives';
import type { Preset } from '@kvadrat/domain/preset';
import * as E from 'fp-ts/lib/Either.js';
import { useEffect } from 'react';

import type { Player } from '../audio/player';

/**
 * Held presses, and the letting go a screen owes them (ADR 0034 and
 * 0035). A press is named by the hand that made it - one pointer,
 * one computer key code, one MIDI channel and note - so a glide
 * retriggers its own voice, a chord is as many voices as keys, and
 * no release ever has to guess which note it ends. The preset is the
 * snapshot standing at the press, as the engine states it; editing
 * a sound under a held key governs the next note.
 */

/** One press's name, through the core parser. A bad name here is a programmer bug. */
export const heldIdOf = (name: string): HeldNoteId => {
  const parsed = parseHeldNoteId(name);
  if (E.isLeft(parsed)) {
    throw new Error(`A held press was named nothing: ${name}`);
  }
  return parsed.right;
};

/** One press sounded and held, a refusal stated in the player's words. */
export const pressHeld = (
  player: Player,
  name: string,
  preset: Preset,
  pitch: Pitch,
  velocity: Velocity,
  onError: (message: string) => void,
): void => {
  void player.noteOn(heldIdOf(name), preset, pitch, velocity).then((done) => {
    if (E.isLeft(done)) {
      onError(done.left);
    }
  });
};

/** One press let go by its name; a press that never sounded is nothing to end. */
export const releaseHeld = (player: Player, name: string): void => {
  player.noteOff(heldIdOf(name));
};

/**
 * The obligation ADR 0034 states, in one place: a screen that holds
 * presses lets every one go when it closes, when the window loses
 * focus, and when the page is hidden - the three ways a release can
 * be lost, after which a held square would drone with no hand on it.
 */
export const useHeldNoteGuard = (player: Player): void => {
  useEffect(() => {
    /** Every press let go, the statement for a press no longer accounted for. */
    const letGo = (): void => {
      player.allNotesOff();
    };
    /** Hidden is a lost release; visible again is nothing to do. */
    const visibility = (): void => {
      if (document.visibilityState === 'hidden') {
        letGo();
      }
    };
    window.addEventListener('blur', letGo);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('blur', letGo);
      document.removeEventListener('visibilitychange', visibility);
      letGo();
    };
  }, [player]);
};
