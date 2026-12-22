import { readFileSync } from 'node:fs';

import type { Preset } from '@kvadrat/domain/preset';
import { parseIdentifier } from '@kvadrat/domain/primitives';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';

import type { FactoryPresetCatalog } from '../src/factory-catalog.ts';
import { createFactoryPresetCatalog } from '../src/factory-catalog.ts';
import type { ParseResult } from '../src/json-errors.ts';
import type { SongError } from '../src/song-errors.ts';
import { renderSongErrors } from '../src/song-errors.ts';
import { rightOf } from './notation-fixtures.ts';

/**
 * One plain preset of a stated name, for catalogs a test injects. The 64
 * factory presets are M2; nothing here pretends these are them, only that
 * the names the fixtures reference exist in the catalog a shell supplies.
 */
export const presetNamed = (name: string): Preset => ({
  name: rightOf(parseIdentifier(name)),
  voice: { kind: 'pulse', duty: 50, dutyEnvelope: O.none },
  volumeEnvelope: O.none,
  pitchEnvelope: O.none,
  arpeggio: O.none,
  vibrato: O.none,
});

/**
 * The small factory catalog the song tests inject: the four names the
 * repository examples use, in slot order.
 */
export const TEST_CATALOG: FactoryPresetCatalog = rightOf(
  createFactoryPresetCatalog(
    ['square-lead', 'pulse-arp', 'soft-pad', 'triangle-bass'].map(presetNamed),
  ),
);

/**
 * The bytes of a shared JSON fixture, read as a shell would read a file.
 */
export const fixtureBytes = (relative: string): Uint8Array =>
  readFileSync(new URL(`../fixtures/json/${relative}`, import.meta.url));

/**
 * The rendered errors of a song that must be rejected, so a test asserts
 * the exact messages an author corrects from.
 */
export const songErrorsOf = <Value>(result: ParseResult<SongError, Value>): string => {
  if (E.isRight(result)) {
    throw new Error('Expected song errors, got a project');
  }
  return renderSongErrors(result.left);
};

/**
 * A minimal valid song as plain data, with stated fields replaced. Tests
 * break one rule at a time from here, as the fixtures do.
 */
export const songWith = (
  patch: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> => ({
  format: 'kvadrat',
  formatVersion: '0.2',
  title: 'Test Song',
  tempo: 120,
  tracks: [{ id: 'lead', role: 'lead', preset: 'square-lead' }],
  clips: { melody: { bars: 1, notes: 'C5 4n E5 G5 E5' } },
  sections: [{ name: 'main', bars: 4, clips: { lead: 'melody' } }],
  ...patch,
});
