import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';

import type { AutosaveStorage } from './autosave';

/**
 * The browser adapter for the autosave port: one `localStorage`
 * key, every platform throw (quota, storage refused, private
 * browsing) converted to words at this boundary. Construct it in
 * the browser only; static rendering never touches it.
 */

/** The one key, versioned in the envelope rather than in the name. */
export const AUTOSAVE_KEY = 'kvadrat.autosave';

/** A platform failure in words. */
const words = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Autosave storage over `localStorage`. A quota refusal on write is
 * returned, never swallowed: the screen must be able to say the
 * autosave did not happen while file save still works.
 */
export const localAutosaveStorage = (): AutosaveStorage => ({
  read: () => {
    try {
      return E.right(O.fromNullable(window.localStorage.getItem(AUTOSAVE_KEY)));
    } catch (error) {
      return E.left(words(error));
    }
  },
  write: (text) => {
    try {
      window.localStorage.setItem(AUTOSAVE_KEY, text);
      return E.right('written');
    } catch (error) {
      return E.left(words(error));
    }
  },
  clear: () => {
    try {
      window.localStorage.removeItem(AUTOSAVE_KEY);
      return E.right('cleared');
    } catch (error) {
      return E.left(words(error));
    }
  },
});

/** The application settings key, versioned inside the text like the autosave. */
export const SETTINGS_KEY = 'kvadrat.settings';

/**
 * Settings text from `localStorage`, absent where storage refuses or
 * holds nothing - the parser's defaults answer both, so a browser
 * that will not store settings still opens a working studio.
 */
export const readSettingsText = (): O.Option<string> => {
  try {
    return O.fromNullable(window.localStorage.getItem(SETTINGS_KEY));
  } catch {
    return O.none;
  }
};

/** Settings text kept, a refusal in words where storage will not. */
export const writeSettingsText = (text: string): E.Either<string, 'written'> => {
  try {
    window.localStorage.setItem(SETTINGS_KEY, text);
    return E.right('written');
  } catch (error) {
    return E.left(words(error));
  }
};
