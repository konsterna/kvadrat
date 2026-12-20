import * as E from 'fp-ts/lib/Either.js';

/**
 * What a page offers playback, judged before any audio API is
 * touched. `AudioWorklet` exists only in a secure context - HTTPS,
 * or `localhost` - so a page served over plain HTTP at some other
 * host (`http://[::]:8000`, a LAN address) or opened as a file
 * carries an `AudioContext` whose `audioWorklet` is simply absent,
 * and reaching for it states a property error in the platform's
 * words rather than the reason. The shell observes the page, this
 * module names the refusal, and the screen shows words a person can
 * act on.
 */

/**
 * The facts the shell observes about its page: where it stands, and
 * how much of Web Audio the browser carries. `without-worklet` is
 * the insecure-context shape as well as an older browser's, which
 * is why security is stated beside it rather than guessed from it.
 */
export type AudioEnvironment = {
  readonly protocol: string;
  readonly origin: string;
  readonly contextSecurity: 'secure' | 'insecure';
  readonly webAudio: 'absent' | 'without-worklet' | 'with-worklet';
};

/** Why playback cannot start on this page, one variant per remedy. */
export type AudioSupportError =
  | { readonly kind: 'file-protocol' }
  | { readonly kind: 'insecure-context'; readonly origin: string }
  | { readonly kind: 'audio-context-unavailable' }
  | { readonly kind: 'audioworklet-unavailable' };

/**
 * Judges an observed page, most actionable refusal first: a file
 * page and an insecure origin are fixed by serving the page
 * elsewhere, whatever the browser carries, and only a secure page
 * can blame the browser itself.
 */
export const checkAudioSupport = (
  environment: AudioEnvironment,
): E.Either<AudioSupportError, 'supported'> => {
  if (environment.protocol === 'file:') {
    return E.left({ kind: 'file-protocol' });
  }
  if (environment.contextSecurity === 'insecure') {
    return E.left({ kind: 'insecure-context', origin: environment.origin });
  }
  switch (environment.webAudio) {
    case 'absent':
      return E.left({ kind: 'audio-context-unavailable' });
    case 'without-worklet':
      return E.left({ kind: 'audioworklet-unavailable' });
    case 'with-worklet':
      return E.right('supported');
  }
};

/** A refusal in words a person can act on, remedy included. */
export const renderAudioSupportError = (error: AudioSupportError): string => {
  switch (error.kind) {
    case 'file-protocol':
      return (
        'audio: AudioWorklet playback cannot run from a file:// page. ' +
        'Serve the built page over HTTPS, or over http://localhost for local use.'
      );
    case 'insecure-context':
      return (
        `audio: AudioWorklet is unavailable because ${error.origin} is not a secure context. ` +
        'Open this page over HTTPS, or over http://localhost for local use.'
      );
    case 'audio-context-unavailable':
      return (
        'audio: this browser has no Web Audio (AudioContext), so playback cannot start. ' +
        'Use a current browser.'
      );
    case 'audioworklet-unavailable':
      return (
        'audio: this browser has Web Audio but no AudioWorklet, so playback cannot start. ' +
        'Use a current browser.'
      );
  }
};
