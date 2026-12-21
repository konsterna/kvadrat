import { parseBarCount, parseDurationTicks, parseIdentifier, parseTick } from '@kvadrat/domain/primitives';
import { createEmptyProject, createProject } from '@kvadrat/domain/project';
import { parseTrackIndex } from '@kvadrat/domain/track-index';
import { decodeBinaryProject } from '@kvadrat/project-format/binary-decode';
import { encodeBinaryProject } from '@kvadrat/project-format/binary-encode';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import { describe, expect, it } from 'vitest';

import { parseCliRequest, planFileRequest, SHIPPED_FACTORY_CATALOG } from '../src/cli.ts';

/** The value of a result a test states must succeed, or a loud failure. */
const rightOf = <Left, Right>(result: Either<Left, Right>): Right => {
  if (E.isLeft(result)) {
    throw new Error(`Expected success, got ${JSON.stringify(result.left)}`);
  }
  return result.right;
};

/** A binary fresh project, nothing placed anywhere. */
const empty = (): Uint8Array =>
  rightOf(encodeBinaryProject(rightOf(createEmptyProject('Template Song'))));

/** One template invocation planned whole, from raw arguments. */
const plan = (args: readonly string[], bytes: Uint8Array) => {
  const request = rightOf(parseCliRequest(args));
  if (request.kind !== 'template') {
    throw new Error('not a template request');
  }
  return planFileRequest(SHIPPED_FACTORY_CATALOG, request, bytes);
};

describe('kvadrat template', () => {
  it('writes the pop form into a validated binary project, deterministically', () => {
    const args = ['template', 'song.kvadrat', 'out.kvadrat'];
    const first = plan(args, empty());
    const second = plan(args, empty());
    expect(first).toEqual(second);
    if (first.kind !== 'write') {
      throw new Error(`expected a write, got ${JSON.stringify(first)}`);
    }
    const project = rightOf(decodeBinaryProject(first.bytes));
    expect(project.sectionDefinitions.map((section) => section.name)).toEqual([
      'Intro',
      'Verse',
      'Pre-chorus',
      'Chorus',
      'Bridge',
    ]);
    expect(project.sequence).toHaveLength(10);
    expect(project.clips).toHaveLength(0);
  });

  it('states suggested chords only where asked', () => {
    const suggested = plan(['template', '--harmony=suggested', 'a', 'b'], empty());
    if (suggested.kind !== 'write') {
      throw new Error(`expected a write, got ${JSON.stringify(suggested)}`);
    }
    const project = rightOf(decodeBinaryProject(suggested.bytes));
    expect(
      project.sectionDefinitions.every((section) => O.isSome(section.chords)),
    ).toBe(true);
    const plain = plan(['template', '--template=aaba', 'a', 'b'], empty());
    if (plain.kind !== 'write') {
      throw new Error(`expected a write, got ${JSON.stringify(plain)}`);
    }
    expect(rightOf(decodeBinaryProject(plain.bytes)).sequence).toHaveLength(4);
  });

  it('refuses usage it cannot state, naming the option', () => {
    expect(E.isLeft(parseCliRequest(['template', '--template=metal', 'a', 'b']))).toBe(true);
    expect(E.isLeft(parseCliRequest(['template', '--harmony=loud', 'a', 'b']))).toBe(true);
    expect(E.isLeft(parseCliRequest(['template', '--seed=1', 'a', 'b']))).toBe(true);
    expect(E.isLeft(parseCliRequest(['template', 'a']))).toBe(true);
    expect(
      E.isLeft(parseCliRequest(['template', '--template=aaba', '--template=aaba', 'a', 'b'])),
    ).toBe(true);
  });

  it('refuses a project whose part already holds a placement, writing nothing', () => {
    const base = rightOf(createEmptyProject('Template Song'));
    const placed = rightOf(
      createProject({
        ...base,
        clips: [
          {
            kind: 'note',
            id: rightOf(parseIdentifier('lead-a')),
            bars: rightOf(parseBarCount(1)),
            notes: [],
          },
        ],
        sectionDefinitions: base.sectionDefinitions.map((section) => ({
          ...section,
          placements: [
            {
              id: rightOf(parseIdentifier('block-1')),
              track: rightOf(parseTrackIndex(0)),
              clip: rightOf(parseIdentifier('lead-a')),
              start: rightOf(parseTick(0)),
              offset: rightOf(parseTick(0)),
              length: rightOf(parseDurationTicks(1920)),
            },
          ],
        })),
      }),
    );
    const bytes = rightOf(encodeBinaryProject(placed));
    const refused = plan(['template', 'a', 'b'], bytes);
    expect(refused.kind).toBe('finish');
    if (refused.kind === 'finish') {
      expect(refused.code).toBe(1);
      expect(refused.stderr).toContain('already holds placed clips');
    }
  });
});
