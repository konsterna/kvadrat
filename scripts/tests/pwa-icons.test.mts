import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { PWA_ICONS, pwaIconPng, pwaIconSvg } from '../pwa-icons.mts';

/**
 * The chunks of one PNG, walked from its signature: kind and payload,
 * the shape a decoder reads, stated here so the test judges the file
 * rather than trusting the encoder that wrote it.
 */
const chunksOf = (png: Uint8Array): readonly { readonly kind: string; readonly data: Uint8Array }[] => {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  /** The chunks from one offset onward. */
  const walk = (at: number): readonly { readonly kind: string; readonly data: Uint8Array }[] => {
    if (at >= png.length) {
      return [];
    }
    const length = view.getUint32(at);
    const kind = new TextDecoder().decode(png.slice(at + 4, at + 8));
    return [{ kind, data: png.slice(at + 8, at + 8 + length) }, ...walk(at + 12 + length)];
  };
  return walk(8);
};

/**
 * One pixel of a decoded icon as red, green, blue, alpha. Every
 * scanline stands unfiltered, which the test asserts on the way past
 * rather than assuming.
 */
const pixelOf = (png: Uint8Array, size: number, x: number, y: number): readonly number[] => {
  const idat = chunksOf(png).find((chunk) => chunk.kind === 'IDAT');
  expect(idat).toBeDefined();
  const raw = inflateSync(idat?.data ?? new Uint8Array());
  expect(raw.length).toBe(size * (1 + size * 4));
  expect(raw[y * (1 + size * 4)]).toBe(0);
  const at = y * (1 + size * 4) + 1 + x * 4;
  return [raw[at] ?? -1, raw[at + 1] ?? -1, raw[at + 2] ?? -1, raw[at + 3] ?? -1];
};

describe('the install icons, drawn from one geometry', () => {
  it('states the sizes installability asks for, the maskable and touch icons beside them', () => {
    expect(PWA_ICONS).toEqual([
      { fileName: 'icon-192.png', size: 192, framing: 'any' },
      { fileName: 'icon-512.png', size: 512, framing: 'any' },
      { fileName: 'icon-maskable-512.png', size: 512, framing: 'maskable' },
      { fileName: 'apple-touch-icon.png', size: 180, framing: 'any' },
    ]);
  });

  it('writes a real PNG at the stated size, opaque, deterministic', () => {
    const png = pwaIconPng(512, 'any');
    expect([...png.slice(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const ihdr = chunksOf(png).find((chunk) => chunk.kind === 'IHDR');
    const view = new DataView(
      (ihdr?.data ?? new Uint8Array()).buffer,
      (ihdr?.data ?? new Uint8Array()).byteOffset,
      (ihdr?.data ?? new Uint8Array()).byteLength,
    );
    expect(view.getUint32(0)).toBe(512);
    expect(view.getUint32(4)).toBe(512);
    expect(ihdr?.data[8]).toBe(8);
    expect(ihdr?.data[9]).toBe(6);
    expect(chunksOf(png).at(-1)?.kind).toBe('IEND');
    expect(pwaIconPng(512, 'any')).toEqual(png);
    expect(pixelOf(png, 512, 0, 0)[3]).toBe(255);
  });

  it('draws the panel, the red square, and the cream square wave', () => {
    const png = pwaIconPng(512, 'any');
    // 512 pixels over a 32-unit grid: 16 pixels a unit.
    expect(pixelOf(png, 512, 8, 8)).toEqual([0x16, 0x16, 0x1a, 255]);
    expect(pixelOf(png, 512, 26 * 16, 26 * 16)).toEqual([0xd3, 0x3a, 0x2c, 255]);
    // A rising edge of the wave, inside the ink square.
    expect(pixelOf(png, 512, 9 * 16, 13 * 16)).toEqual([0xf0, 0xe6, 0xd2, 255]);
    expect(pixelOf(png, 512, 13 * 16 + 8, 20 * 16)).toEqual([0x10, 0x10, 0x13, 255]);
  });

  it('keeps the maskable artwork inside the safe zone, the background to the edge', () => {
    const maskable = pwaIconPng(512, 'maskable');
    const any = pwaIconPng(512, 'any');
    expect(maskable).not.toEqual(any);
    // The red square reaches unit 28 of 32 unframed; framed at three
    // quarters about the center it stops well inside, so a circular
    // mask cannot cut it, and the corner is panel either way.
    expect(pixelOf(any, 512, 27 * 16, 27 * 16)).toEqual([0xd3, 0x3a, 0x2c, 255]);
    expect(pixelOf(maskable, 512, 27 * 16, 27 * 16)).toEqual([0x16, 0x16, 0x1a, 255]);
    expect(pixelOf(maskable, 512, 256, 256)[3]).toBe(255);
  });

  it('holds the committed SVG to the same geometry, so the two cannot drift', () => {
    const committed = readFileSync(
      join(import.meta.dirname, '..', '..', 'apps', 'web', 'public', 'icons', 'icon.svg'),
      'utf8',
    );
    expect(committed).toBe(pwaIconSvg());
  });
});
