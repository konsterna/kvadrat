import * as E from 'fp-ts/lib/Either.js';
import { describe, expect, it } from 'vitest';

import type { AudioEnvironment } from '../src/audio/audio-support';
import { checkAudioSupport, renderAudioSupportError } from '../src/audio/audio-support';

/** A page where playback can start, varied one fact at a time below. */
const supported: AudioEnvironment = {
  protocol: 'http:',
  origin: 'http://localhost:8000',
  contextSecurity: 'secure',
  webAudio: 'with-worklet',
};

describe('audio support', () => {
  it('accepts a secure page whose browser carries a worklet', () => {
    expect(checkAudioSupport(supported)).toEqual(E.right('supported'));
    expect(
      checkAudioSupport({ ...supported, protocol: 'https:', origin: 'https://example.com' }),
    ).toEqual(E.right('supported'));
  });

  it('names an insecure origin and says where to open the page instead', () => {
    const checked = checkAudioSupport({
      ...supported,
      origin: 'http://[::]:8000',
      contextSecurity: 'insecure',
      webAudio: 'without-worklet',
    });
    expect(checked).toEqual(E.left({ kind: 'insecure-context', origin: 'http://[::]:8000' }));
    expect(E.isLeft(checked) ? renderAudioSupportError(checked.left) : '').toBe(
      'audio: AudioWorklet is unavailable because http://[::]:8000 is not a secure context. ' +
        'Open this page over HTTPS, or over http://localhost for local use.',
    );
  });

  it('refuses a file page by name, secure context or not', () => {
    const checked = checkAudioSupport({
      ...supported,
      protocol: 'file:',
      origin: 'null',
    });
    expect(checked).toEqual(E.left({ kind: 'file-protocol' }));
    expect(E.isLeft(checked) ? renderAudioSupportError(checked.left) : '').toBe(
      'audio: AudioWorklet playback cannot run from a file:// page. ' +
        'Serve the built page over HTTPS, or over http://localhost for local use.',
    );
  });

  it('distinguishes no Web Audio from Web Audio without a worklet', () => {
    expect(checkAudioSupport({ ...supported, webAudio: 'absent' })).toEqual(
      E.left({ kind: 'audio-context-unavailable' }),
    );
    expect(renderAudioSupportError({ kind: 'audio-context-unavailable' })).toBe(
      'audio: this browser has no Web Audio (AudioContext), so playback cannot start. ' +
        'Use a current browser.',
    );
    expect(checkAudioSupport({ ...supported, webAudio: 'without-worklet' })).toEqual(
      E.left({ kind: 'audioworklet-unavailable' }),
    );
    expect(renderAudioSupportError({ kind: 'audioworklet-unavailable' })).toBe(
      'audio: this browser has Web Audio but no AudioWorklet, so playback cannot start. ' +
        'Use a current browser.',
    );
  });
});
