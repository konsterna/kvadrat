import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { DrumKitDefinition } from './drums.ts';
import type { EngineError } from './engine.ts';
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
 * edit, and a transport command is the transport's own data.
 */
export type WorkletCommand =
  | { readonly kind: 'set-acoustic-kit'; readonly kit: Option<DrumKitDefinition> }
  | { readonly kind: 'set-plan'; readonly revision: PlanRevision; readonly plan: RenderPlan }
  | { readonly kind: 'transport'; readonly command: TransportCommand }
  | { readonly kind: 'request-position' };

/**
 * Everything the audio thread can say back. A position states the
 * transport whole, the fractional tick for a playhead, the revision
 * sounding, and the context frame the block stood at - the one number
 * only the shell can know, so the main thread can place the report on
 * the context clock and interpolate between reports instead of asking
 * every quantum. How often a position is sent is the shell's stated
 * choice (ADR 0016); what one means is this type. A refusal names the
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
  | { readonly kind: 'ended'; readonly revision: Option<PlanRevision> }
  | {
      readonly kind: 'refused';
      readonly revision: Option<PlanRevision>;
      readonly error: EngineError;
    };
