import type { Project } from '@kvadrat/domain/project';
import { createEmptyProject, createProject } from '@kvadrat/domain/project';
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

/** A binary project whose one section states Am, F, C, G and nothing else. */
const chorded = (): Uint8Array => {
  const base = rightOf(createEmptyProject('Draft Song'));
  /** One chord bar. */
  const bar = (root: 0 | 5 | 7 | 9, quality: 'major' | 'm') => [
    { kind: 'chord' as const, chord: { root, quality, bass: O.none } },
  ];
  return rightOf(
    encodeBinaryProject(
      rightOf(
        createProject({
          ...base,
          sectionDefinitions: base.sectionDefinitions.map((section) => ({
            ...section,
            chords: O.some([bar(9, 'm'), bar(5, 'major'), bar(0, 'major'), bar(7, 'major')]),
          })),
        }),
      ),
    ),
  );
};

/**
 * A chorded song whose tracks name factory presets, built through
 * JSON: the shape binary-to-json can state exactly, which the empty
 * project (tracks on empty preset slots) is not.
 */
const presetSong = (): Uint8Array => {
  const text = JSON.stringify({
    format: 'kvadrat',
    formatVersion: '0.2',
    title: 'Round Trip',
    tempo: 120,
    timeSignature: '4/4',
    tracks: [
      { id: 'lead', role: 'lead', preset: 'square-lead' },
      { id: 'arp', role: 'arp', preset: 'pulse-arp' },
      { id: 'pad', role: 'pad', preset: 'soft-pad' },
      { id: 'bass', role: 'bass', preset: 'triangle-bass' },
      { id: 'drums', role: 'drums' },
    ],
    clips: { seed: { bars: 1, notes: 'C4 4n . . .' } },
    sections: [{ name: 'section-1', bars: 2, chords: ['C G Am F', 'C G Am F'] }],
    sequence: [{ section: 'section-1' }],
  });
  const request = rightOf(parseCliRequest(['json-to-binary', 'song.json', 'song.kvadrat']));
  if (request.kind !== 'json-to-binary') {
    throw new Error('not a json-to-binary request');
  }
  const planned = planFileRequest(
    SHIPPED_FACTORY_CATALOG,
    request,
    new TextEncoder().encode(text),
  );
  if (planned.kind !== 'write') {
    throw new Error(`expected a write, got ${JSON.stringify(planned)}`);
  }
  return planned.bytes;
};

/** One draft invocation planned whole, from raw arguments. */
const plan = (args: readonly string[], bytes: Uint8Array) => {
  const request = rightOf(parseCliRequest(args));
  if (request.kind !== 'draft') {
    throw new Error('not a draft request');
  }
  return planFileRequest(SHIPPED_FACTORY_CATALOG, request, bytes);
};

describe('kvadrat draft', () => {
  it('drafts the whole band into a validated binary project, deterministically', () => {
    const args = ['draft', '--section=section-1', '--style=chiptune', 'song.kvadrat', 'out.kvadrat'];
    const first = plan(args, chorded());
    const second = plan(args, chorded());
    expect(first).toEqual(second);
    if (first.kind !== 'write') {
      throw new Error(`expected a write, got ${JSON.stringify(first)}`);
    }
    const project = rightOf(decodeBinaryProject(first.bytes));
    expect(project.clips).toHaveLength(4);
    expect(project.sectionDefinitions[0]?.placements).toHaveLength(4);
  });

  it('states parts and refuses an occupied track without --replace, writing nothing', () => {
    const drafted = plan(
      ['draft', '--section=section-1', '--parts=bass,drums', 'a', 'b'],
      chorded(),
    );
    if (drafted.kind !== 'write') {
      throw new Error('expected a write');
    }
    expect(rightOf(decodeBinaryProject(drafted.bytes)).clips).toHaveLength(2);
    const again = plan(['draft', '--section=section-1', 'a', 'b'], drafted.bytes);
    expect(again.kind).toBe('finish');
    expect(again.kind === 'finish' ? again.code : 0).toBe(1);
    expect(again.kind === 'finish' ? again.stderr : '').toContain('--replace');
    const replaced = plan(['draft', '--section=section-1', '--replace', 'a', 'b'], drafted.bytes);
    expect(replaced.kind).toBe('write');
  });

  it('drafts in every style round-trip through exact JSON, clips identical', () => {
    // The draft's fine lengths (210, 100 ticks) and drum velocities
    // between the step levels state exactly in format 0.2 (fraction
    // durations, velocity suffixes): binary-to-json without --lossy
    // succeeds, and the JSON rebuilds the same clips.
    const styles = ['technopop', 'chiptune', 'lullaby'] as const;
    styles.forEach((style) => {
      const drafted = plan(
        ['draft', '--section=section-1', `--style=${style}`, 'a', 'b'],
        presetSong(),
      );
      if (drafted.kind !== 'write') {
        throw new Error('expected a write');
      }
      const toJson = rightOf(parseCliRequest(['binary-to-json', 'b', 'c.json']));
      if (toJson.kind !== 'binary-to-json') {
        throw new Error('not a binary-to-json request');
      }
      const json = planFileRequest(SHIPPED_FACTORY_CATALOG, toJson, drafted.bytes);
      if (json.kind !== 'write') {
        throw new Error(`expected exact JSON for ${style}, got ${JSON.stringify(json)}`);
      }
      const back = rightOf(parseCliRequest(['json-to-binary', 'c.json', 'd']));
      if (back.kind !== 'json-to-binary') {
        throw new Error('not a json-to-binary request');
      }
      const rebuilt = planFileRequest(SHIPPED_FACTORY_CATALOG, back, json.bytes);
      if (rebuilt.kind !== 'write') {
        throw new Error('expected a rebuild');
      }
      // Clip order is the exporter's sorted order, not the
      // generator's, and a drum clip's hits are stated per lane in
      // JSON but generated per sound; the clips must be identical
      // once both orderings are normalized away.
      /** A clip with its drum hits in start order, for comparison. */
      const normalized = (clip: Project['clips'][number]) =>
        clip.kind === 'drum'
          ? {
              ...clip,
              hits: [...clip.hits].sort((a, b) => {
                const byStart = a.start - b.start;
                return byStart !== 0 ? byStart : a.sound.localeCompare(b.sound);
              }),
            }
          : clip;
      /** The clips of a project, by id. */
      const byId = (bytes: Uint8Array) =>
        new Map(
          rightOf(decodeBinaryProject(bytes)).clips.map((clip) => [clip.id, normalized(clip)]),
        );
      expect(byId(rebuilt.bytes)).toEqual(byId(drafted.bytes));
    });
  });

  it('unknown styles, parts, options, and a missing section are usage errors', () => {
    expect(E.isLeft(parseCliRequest(['draft', '--section=section-1', '--style=metal', 'a', 'b']))).toBe(true);
    expect(E.isLeft(parseCliRequest(['draft', '--section=section-1', '--parts=lead', 'a', 'b']))).toBe(true);
    expect(E.isLeft(parseCliRequest(['draft', '--section=section-1', '--seed=1', 'a', 'b']))).toBe(true);
    expect(E.isLeft(parseCliRequest(['draft', 'a', 'b']))).toBe(true);
    expect(E.isLeft(parseCliRequest(['draft', '--section=a', '--section=b', 'a', 'b']))).toBe(true);
  });

  it('a section without chords is refused by name, exit 1', () => {
    const empty = rightOf(encodeBinaryProject(rightOf(createEmptyProject('Empty'))));
    const refused = plan(['draft', '--section=section-1', 'a', 'b'], empty);
    expect(refused.kind === 'finish' ? refused.stderr : '').toContain('no chords');
  });
});
