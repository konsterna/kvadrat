import type { TimeSignature } from '@kvadrat/domain/music';
import type { Project } from '@kvadrat/domain/project';
import { createEmptyProject, createProject } from '@kvadrat/domain/project';
import { decodeBinaryProject } from '@kvadrat/project-format/binary-decode';
import { encodeBinaryProject } from '@kvadrat/project-format/binary-encode';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';
import { describe, expect, it } from 'vitest';

import { parseCliRequest, planFileRequest, SHIPPED_FACTORY_CATALOG } from '../src/cli.ts';

/** The value of a result a test states must succeed, or a loud failure. */
const rightOf = <Left, Right>(result: Either<Left, Right>): Right => {
  if (E.isLeft(result)) {
    throw new Error(`Expected success, got ${JSON.stringify(result.left)}`);
  }
  return result.right;
};

/** A binary empty project, in 4/4 unless a meter is stated. */
const empty = (timeSignature?: TimeSignature): Uint8Array => {
  const base = rightOf(createEmptyProject('Pattern Song'));
  const project =
    timeSignature === undefined
      ? base
      : rightOf(createProject({ ...base, timeSignature }));
  return rightOf(encodeBinaryProject(project));
};

/**
 * A song whose tracks name factory presets, built through JSON: the
 * shape binary-to-json can state exactly, which the empty project
 * (tracks on empty preset slots) is not.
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
      { id: 'bass', role: 'bass', preset: 'triangle-bass' },
      { id: 'drums', role: 'drums' },
    ],
    clips: { seed: { bars: 1, steps: { kick: 'x...............' } } },
    sections: [{ name: 'section-1', bars: 1 }],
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

/** One pattern invocation planned whole, from raw arguments. */
const plan = (args: readonly string[], bytes: Uint8Array) => {
  const request = rightOf(parseCliRequest(args));
  if (request.kind !== 'pattern') {
    throw new Error('not a pattern request');
  }
  return planFileRequest(SHIPPED_FACTORY_CATALOG, request, bytes);
};

describe('kvadrat pattern', () => {
  it('adds the named pattern as one drum clip in a validated binary project, deterministically', () => {
    const args = ['pattern', '--pattern=four-on-the-floor', 'song.kvadrat', 'out.kvadrat'];
    const first = plan(args, empty());
    const second = plan(args, empty());
    expect(first).toEqual(second);
    if (first.kind !== 'write') {
      throw new Error(`expected a write, got ${JSON.stringify(first)}`);
    }
    const project = rightOf(decodeBinaryProject(first.bytes));
    expect(project.clips).toHaveLength(1);
    const clip = project.clips[0];
    if (clip?.kind !== 'drum') {
      throw new Error('expected one drum clip');
    }
    expect(clip.id).toBe('four-on-the-floor');
    expect(clip.hits.filter((hit) => hit.sound === 'kick').map((hit) => hit.start)).toEqual([
      0, 480, 960, 1440,
    ]);
  });

  it('states the clip name with --name, and a fill lands whole', () => {
    const written = plan(
      ['pattern', '--pattern=fill-two-bars', '--name=my-fill', 'a', 'b'],
      empty(),
    );
    if (written.kind !== 'write') {
      throw new Error('expected a write');
    }
    const project = rightOf(decodeBinaryProject(written.bytes));
    expect(project.clips[0]?.id).toBe('my-fill');
    expect(project.clips[0]?.bars).toBe(2);
  });

  it('a name already taken is refused by name, exit 1, writing nothing', () => {
    const written = plan(['pattern', '--pattern=eight-beat', 'a', 'b'], empty());
    if (written.kind !== 'write') {
      throw new Error('expected a write');
    }
    const again = plan(['pattern', '--pattern=half-time', '--name=eight-beat', 'a', 'b'], written.bytes);
    expect(again.kind).toBe('finish');
    expect(again.kind === 'finish' ? again.code : 0).toBe(1);
    expect(again.kind === 'finish' ? again.stderr : '').toContain('clip.id "eight-beat" is stated twice');
  });

  it('a fill the meter cannot hold is refused by name, exit 1', () => {
    const refused = plan(
      ['pattern', '--pattern=fill-one-bar', 'a', 'b'],
      empty({ numerator: 3, denominator: 4 }),
    );
    expect(refused.kind).toBe('finish');
    expect(refused.kind === 'finish' ? refused.code : 0).toBe(1);
    expect(refused.kind === 'finish' ? refused.stderr : '').toContain('fill-one-bar');
  });

  it('every pattern round-trips through exact JSON, clips identical', () => {
    // Pattern velocities sit between the step levels; format 0.2
    // states them with suffixes, so exact JSON holds every pattern.
    const patterns = [
      'four-on-the-floor',
      'eight-beat',
      'sixteen-beat',
      'half-time',
      'double-time',
      'fill-one-bar',
      'fill-two-bars',
    ] as const;
    patterns.forEach((pattern) => {
      const written = plan(['pattern', `--pattern=${pattern}`, 'a', 'b'], presetSong());
      if (written.kind !== 'write') {
        throw new Error('expected a write');
      }
      const toJson = rightOf(parseCliRequest(['binary-to-json', 'b', 'c.json']));
      if (toJson.kind !== 'binary-to-json') {
        throw new Error('not a binary-to-json request');
      }
      const json = planFileRequest(SHIPPED_FACTORY_CATALOG, toJson, written.bytes);
      if (json.kind !== 'write') {
        throw new Error(`expected exact JSON for ${pattern}, got ${JSON.stringify(json)}`);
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
      expect(byId(rebuilt.bytes)).toEqual(byId(written.bytes));
    });
  });

  it('unknown patterns, names, options, and a missing pattern are usage errors', () => {
    expect(E.isLeft(parseCliRequest(['pattern', '--pattern=metal', 'a', 'b']))).toBe(true);
    expect(E.isLeft(parseCliRequest(['pattern', '--pattern=eight-beat', '--name=Bad Name', 'a', 'b']))).toBe(true);
    expect(E.isLeft(parseCliRequest(['pattern', '--pattern=eight-beat', '--seed=1', 'a', 'b']))).toBe(true);
    expect(E.isLeft(parseCliRequest(['pattern', 'a', 'b']))).toBe(true);
    expect(E.isLeft(parseCliRequest(['pattern', '--pattern=a', '--pattern=b', 'a', 'b']))).toBe(true);
  });
});
