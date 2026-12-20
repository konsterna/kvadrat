/**
 * Synthetic WAV bytes for decoder and kit tests, built chunk by chunk
 * from the RIFF layout itself rather than by the production encoder,
 * so a decoder test cannot pass by sharing the encoder's bug. Nothing
 * here reads a bundled sample: the suite must stay green in a checkout
 * whose binary assets have not landed yet, and what the real assets
 * sound like is an audition, not a unit test.
 */

/** One RIFF chunk: tag, little-endian size, body, and the odd-size pad. */
export const wavChunk = (tag: string, body: Uint8Array): Uint8Array => {
  const bytes = new Uint8Array(8 + body.length + (body.length % 2));
  const view = new DataView(bytes.buffer);
  bytes.set(Array.from(tag).map((letter) => letter.charCodeAt(0)), 0);
  view.setUint32(4, body.length, true);
  bytes.set(body, 8);
  return bytes;
};

/** Bytes joined in order. */
export const joinedBytes = (parts: readonly Uint8Array[]): Uint8Array =>
  parts.reduce((all, part) => {
    const bytes = new Uint8Array(all.length + part.length);
    bytes.set(all, 0);
    bytes.set(part, all.length);
    return bytes;
  }, new Uint8Array(0));

/** What a fixture `fmt ` chunk states; every field may be stated wrong. */
export type FmtSpec = {
  readonly formatCode: number;
  readonly channels: number;
  readonly sampleRate: number;
  readonly bitsPerSample: number;
  readonly blockAlign: number;
  readonly extraBytes: number;
};

/** The honest `fmt ` for 16-bit PCM stereo at 48 kHz, spread over in tests. */
export const fmtDefaults = (): FmtSpec => ({
  formatCode: 1,
  channels: 2,
  sampleRate: 48000,
  bitsPerSample: 16,
  blockAlign: 4,
  extraBytes: 0,
});

/** A `fmt ` chunk stating exactly the spec, byte rate derived as writers do. */
export const fmtChunk = (spec: FmtSpec): Uint8Array => {
  const body = new Uint8Array(16 + spec.extraBytes);
  const view = new DataView(body.buffer);
  view.setUint16(0, spec.formatCode, true);
  view.setUint16(2, spec.channels, true);
  view.setUint32(4, spec.sampleRate, true);
  view.setUint32(8, spec.sampleRate * spec.blockAlign, true);
  view.setUint16(12, spec.blockAlign, true);
  view.setUint16(14, spec.bitsPerSample, true);
  return wavChunk('fmt ', body);
};

/** Interleaved signed 16-bit samples as little-endian data bytes. */
export const pcm16Data = (samples: readonly number[]): Uint8Array => {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  samples.forEach((sample, index) => {
    view.setInt16(index * 2, sample, true);
  });
  return bytes;
};

/**
 * A whole RIFF/WAVE file around stated chunks. The stated RIFF size is
 * the true one unless a test states another, and the tags are the true
 * ones unless a test is about a file that is not a WAV at all.
 */
export const riffFile = (
  chunks: readonly Uint8Array[],
  stated: {
    readonly riffTag?: string;
    readonly waveTag?: string;
    readonly riffSize?: number;
  } = {},
): Uint8Array => {
  const body = joinedBytes(chunks);
  const header = new Uint8Array(12);
  const view = new DataView(header.buffer);
  header.set(Array.from(stated.riffTag ?? 'RIFF').map((letter) => letter.charCodeAt(0)), 0);
  view.setUint32(4, stated.riffSize ?? 4 + body.length, true);
  header.set(Array.from(stated.waveTag ?? 'WAVE').map((letter) => letter.charCodeAt(0)), 8);
  return joinedBytes([header, body]);
};

/** A plain valid WAV: one `fmt `, one `data` of interleaved 16-bit samples. */
export const wavFile = (spec: FmtSpec, samples: readonly number[]): Uint8Array =>
  riffFile([fmtChunk(spec), wavChunk('data', pcm16Data(samples))]);
