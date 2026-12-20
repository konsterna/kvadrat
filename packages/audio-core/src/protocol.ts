import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { HeldAuditionNote, HeldNoteId } from './audition.ts';
import type { DrumKitDefinition } from './drums.ts';
import type { EngineError } from './engine.ts';
import type { LoopEngineCommand, LoopEngineError, LoopPosition } from './loop-engine.ts';
import type { LoopPlan } from './loop-plan.ts';
import type { RenderPlan } from './plan.ts';
import type { Transport, TransportCommand } from './transport.ts';

declare const planRevisionBrand: unique symbol;

/**
 * Which compiled plan a message is about: a whole number from 0, one
 * more for every plan a shell sends. Edits can outrun blocks, so a
 * shell never has to guess whether the plan it hears is the plan it
 * last sent - the worklet names the revision it applied, and a
 * revision skipped between blocks was simply never heard.
 */
export type PlanRevision = number & { readonly [planRevisionBrand]: 'PlanRevision' };

/**
 * Type predicate for a legal plan revision.
 */
const isPlanRevision = (value: number): value is PlanRevision =>
  Number.isSafeInteger(value) && value >= 0;

/**
 * Parses a number into a {@link PlanRevision}, refusing a fractional
 * or negative one as data.
 */
export const parsePlanRevision = (
  value: number,
): Either<{ readonly kind: 'invalid-plan-revision'; readonly value: number }, PlanRevision> =>
  isPlanRevision(value)
    ? E.right(value)
    : E.left({ kind: 'invalid-plan-revision', value });

/**
 * Everything a shell can say to the audio thread, as plain cloneable
 * data - no `SharedArrayBuffer`, no functions, no shared mutation, so
 * plain static hosting works and the thread boundary is this type and
 * nothing else. It lives in the pure core, not the web shell, because
 * both ends must agree on it exactly and only one of them is a browser:
 * the engine and its tests state the contract, the shell merely
 * carries it. The acoustic kit travels once, when it has loaded (its
 * buffers are the shell's to transfer or clone; the electronic kit is
 * recipes the worklet builds itself), a plan travels whole on every
 * edit, and a transport command is the transport's own data. A loop
 * plan is the same statement for the loop machine (ADR 0022): sending
 * one where the arrangement stands enters loop mode stopped, sending
 * one where loop mode stands is an edit to land on the next bar, and
 * an arrangement plan sent where loop mode stands leaves it, stopped.
 * One revision count covers both, because one project is being edited.
 * A loop command is the loop engine's own data whole - transport,
 * launches, stops, and performance mute - and a command for the mode
 * that is not sounding says nothing, as a command before any plan does.
 * A held note is a hand beside either engine (ADR 0034): the note
 * whole at its press, a release by the press's name, and every press
 * let go at once. It states no rate, plan, or track - the plan
 * standing states the one rate the context has, a note before any
 * plan says nothing as every command for sound does, and the preset
 * alone sounds, so no track is borrowed. Messages stand in the order
 * they were posted and land between quanta, which is the whole of a
 * held note's timing: a press sounds from the next block, never part
 * way through one.
 */
export type WorkletCommand =
  | { readonly kind: 'set-acoustic-kit'; readonly kit: Option<DrumKitDefinition> }
  | { readonly kind: 'set-plan'; readonly revision: PlanRevision; readonly plan: RenderPlan }
  | { readonly kind: 'set-loop-plan'; readonly revision: PlanRevision; readonly plan: LoopPlan }
  | { readonly kind: 'transport'; readonly command: TransportCommand }
  | { readonly kind: 'loop'; readonly command: LoopEngineCommand }
  | ({ readonly kind: 'held-note-on' } & HeldAuditionNote)
  | { readonly kind: 'held-note-off'; readonly id: HeldNoteId }
  | { readonly kind: 'held-all-notes-off' }
  | { readonly kind: 'request-position' };

/**
 * Everything the audio thread can say back. A position states the
 * transport whole, the fractional tick for a playhead, the revision
 * sounding, and the context frame the block stood at - the one number
 * only the shell can know, so the main thread can place the report on
 * the context clock and interpolate between reports instead of asking
 * every quantum. How often a position is sent is the shell's stated
 * choice (ADR 0016); what one means is this type. A loop position is
 * the performance whole - bar, samples, playing, queued, and muted -
 * reported on the same cadence and at every bar entered, so a grid
 * draws a launch landing when it lands. A refusal names the
 * revision it refused where one was stated, and the engine's own
 * error data, never a string to parse.
 */
export type WorkletEvent =
  | { readonly kind: 'ready' }
  | { readonly kind: 'plan-applied'; readonly revision: PlanRevision }
  | {
      readonly kind: 'position';
      readonly revision: Option<PlanRevision>;
      readonly transport: Transport;
      readonly tick: number;
      readonly contextFrame: number;
    }
  | {
      readonly kind: 'loop-position';
      readonly revision: Option<PlanRevision>;
      readonly position: LoopPosition;
      readonly contextFrame: number;
    }
  | { readonly kind: 'ended'; readonly revision: Option<PlanRevision> }
  | {
      readonly kind: 'refused';
      readonly revision: Option<PlanRevision>;
      readonly error: EngineError | LoopEngineError;
    };
