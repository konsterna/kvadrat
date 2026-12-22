import type { DomainError } from '@kvadrat/domain/errors';

import { BINARY_FORMAT_VERSION_TEXT } from './format-version.ts';

/**
 * Every way a `.kvadrat` file can be wrong, as data, in the order a
 * reader meets them: the file and its header, chunk structure and
 * integrity, limits, then the fields inside a chunk, and finally the
 * project the fields state. `docs/binary-format.md` is the
 * specification; this union is its error half.
 *
 * One error, not a collected list, unlike JSON. A JSON author corrects
 * independent fields from independent messages; a binary file past a
 * bad length, a bad CRC, or a field that does not parse has no
 * trustworthy offset for a second error to stand on, so the reader
 * reports the first thing that is wrong and nothing built on it.
 * Integrity is judged before meaning: every chunk CRC is checked while
 * scanning, before any payload is interpreted, so a corrupt file is
 * reported as corrupt rather than as whatever its flipped bytes
 * happen to spell.
 *
 * Offsets are absolute byte offsets in the file. `chunk` is the
 * four-letter chunk type. A `truncated` error names what was being
 * read, how many bytes it needed from that offset, and how many
 * remained in the file or the chunk, whichever bounded the read.
 * `invalid-field` carries the domain parser's own error for one field,
 * and `invalid-project` the domain's refusal of the whole project:
 * a hostile file can state overlapping placements with correct CRCs,
 * and that is a refusal by name, never a repair.
 */
export type BinaryError =
  | { readonly kind: 'file-too-large'; readonly bytes: number; readonly maxBytes: number }
  | { readonly kind: 'bad-magic'; readonly found: readonly number[] }
  | {
      readonly kind: 'truncated';
      readonly what: string;
      readonly offset: number;
      readonly neededBytes: number;
      readonly availableBytes: number;
    }
  | { readonly kind: 'header-crc-mismatch'; readonly stored: number; readonly computed: number }
  | {
      readonly kind: 'chunk-crc-mismatch';
      readonly chunk: string;
      readonly offset: number;
      readonly stored: number;
      readonly computed: number;
    }
  | {
      readonly kind: 'invalid-version';
      readonly formatVersion: number;
      readonly requiredVersion: number;
    }
  | { readonly kind: 'version-legacy'; readonly found: number }
  | { readonly kind: 'version-incompatible'; readonly found: string; readonly supported: string }
  | {
      readonly kind: 'version-not-guaranteed';
      readonly found: string;
      readonly supported: string;
    }
  | { readonly kind: 'invalid-header-flags'; readonly flags: number }
  | { readonly kind: 'invalid-chunk-type'; readonly offset: number; readonly bytes: readonly number[] }
  | {
      readonly kind: 'invalid-chunk-flags';
      readonly chunk: string;
      readonly offset: number;
      readonly flags: number;
      readonly reserved: readonly number[];
    }
  | { readonly kind: 'too-many-chunks'; readonly maxChunks: number }
  | {
      readonly kind: 'limit-exceeded';
      readonly chunk: string;
      readonly field: string;
      readonly value: number;
      readonly max: number;
      readonly offset: number;
    }
  | { readonly kind: 'duplicate-chunk'; readonly chunk: string; readonly offset: number }
  | { readonly kind: 'missing-chunk'; readonly chunk: string }
  | { readonly kind: 'unknown-critical-chunk'; readonly chunk: string; readonly offset: number }
  | {
      readonly kind: 'unsupported-chunk-version';
      readonly chunk: string;
      readonly offset: number;
      readonly version: number;
      readonly supported: number;
    }
  | { readonly kind: 'trailing-bytes'; readonly offset: number; readonly bytes: number }
  | {
      readonly kind: 'chunk-trailing-bytes';
      readonly chunk: string;
      readonly offset: number;
      readonly bytes: number;
    }
  | {
      readonly kind: 'invalid-string';
      readonly chunk: string;
      readonly field: string;
      readonly offset: number;
    }
  | {
      readonly kind: 'invalid-code';
      readonly chunk: string;
      readonly field: string;
      readonly offset: number;
      readonly code: number;
      readonly expected: string;
    }
  | {
      readonly kind: 'invalid-field';
      readonly chunk: string;
      readonly field: string;
      readonly offset: number;
      readonly error: DomainError;
    }
  | { readonly kind: 'invalid-project'; readonly error: DomainError };

/**
 * The one way a valid project cannot be written. The domain bounds
 * every count in a project except the notes and hits inside a clip,
 * and the format bounds those too, so that a reader can judge a count
 * before allocating for it. Encoding reports that clip by name instead
 * of writing a file its own reader would refuse.
 */
export type BinaryEncodeError = {
  readonly kind: 'too-many-events';
  readonly clip: string;
  readonly events: number;
  readonly max: number;
};

/**
 * Bytes as two-digit hexadecimal, space separated, as a hex editor
 * states them.
 */
const hexBytes = (bytes: readonly number[]): string =>
  bytes.map((byte) => byte.toString(16).padStart(2, '0')).join(' ');

/**
 * A CRC as eight hexadecimal digits.
 */
const hexCrc = (crc: number): string => `0x${crc.toString(16).padStart(8, '0')}`;

/**
 * One domain refusal as a clause, in musical terms. The binary layer
 * adds where in the file it was found; the domain owns what rule broke.
 */
export const renderDomainError = (error: DomainError): string => {
  switch (error.kind) {
    case 'out-of-range':
      return `${error.field} is ${String(error.value)}, outside ${String(error.min)} to ${String(error.max)}`;
    case 'not-an-integer':
      return `${error.field} is ${String(error.value)}, not a whole number`;
    case 'invalid-identifier':
      return `"${error.value}" is not an identifier (a lowercase letter, then lowercase letters, digits, or hyphens, at most 32 characters)`;
    case 'invalid-time-signature':
      return `${String(error.numerator)}/${String(error.denominator)} is not a meter (1 to 32 over 2, 4, or 8)`;
    case 'invalid-duty-cycle':
      return `${String(error.value)} is not a duty cycle (12.5, 25, 50, or 75)`;
    case 'empty':
      return `${error.field} is empty`;
    case 'too-long':
      return `${error.field} is ${String(error.length)} long, past the limit of ${String(error.max)}`;
    case 'duplicate':
      return `${error.field} "${error.value}" is stated twice`;
    case 'not-found':
      return `there is no ${error.field} "${error.value}"`;
    case 'wrong-clip-kind':
      return `clip "${error.clip}" is the wrong kind for track ${String(error.track)}`;
    case 'track-count':
      return `the project holds ${String(error.count)} tracks, and a Kvadrat project holds eight`;
    case 'multiple-drum-tracks':
      return 'the project holds more than one drum track, and drums occupy one of the eight';
    case 'preset-slot-count':
      return `the project holds ${String(error.count)} preset slots, and a Kvadrat project holds 256`;
    case 'section-count':
      return `the project holds ${String(error.count)} sections, outside 1 to 64`;
    case 'song-too-long':
      return `the song is ${String(error.bars)} bars, past the limit of 512`;
    case 'placement-count':
      return `the project holds ${String(error.count)} placements, past the limit of 4096`;
    case 'placement-outside-song':
      return `placement "${error.placement}" runs past the end of its section`;
    case 'placement-outside-clip':
      return `placement "${error.placement}" runs past the end of clip "${error.clip}"`;
    case 'placements-overlap':
      return `placements "${error.first}" and "${error.second}" overlap on track ${String(error.track)}`;
    case 'chord-chain-broken':
      return 'a chord continuation has no chord before it to continue';
    case 'chord-slot-count':
      return `a chord bar holds ${String(error.slots)} slots, and a bar holds one slot or one per beat`;
    case 'note-outside-clip':
      return `a note in clip "${error.clip}" runs past the end of the clip`;
    case 'hit-outside-clip':
      return `a drum hit in clip "${error.clip}" starts at or past the end of the clip`;
    case 'clip-count':
      return `the project holds ${String(error.count)} clips, past the limit of 256`;
    case 'scene-count':
      return `the project holds ${String(error.count)} scenes, past the limit of 32`;
    case 'envelope-loop-out-of-range':
      return `an envelope loop starts at frame ${String(error.loopStart)} of ${String(error.length)} frames`;
    case 'draft-no-chords':
      return `section "${error.section}" states no chords to draft from`;
    case 'draft-no-parts':
      return 'a draft states no parts';
    case 'draft-no-track':
      return `no track has the role the draft ${error.part} plays on`;
    case 'draft-track-occupied':
      return `track ${String(error.track)} already holds material where the draft ${error.part} would stand`;
    case 'draft-section-too-long':
      return `section "${error.section}" is ${String(error.bars)} bars, past a draft clip`;
    case 'template-would-discard':
      return `section "${error.section}" already holds placed clips, so a structure template would discard them`;
    case 'pattern-does-not-fit':
      return `the drum pattern "${error.pattern}" states more steps than this meter gives it`;
    case 'invalid-envelope':
    case 'invalid-project':
      return error.reason;
  }
};

/**
 * One binary error as the sentence a person acts on: where, what was
 * found, what was expected, and the fix where one exists. The switch
 * is exhaustive, so a new variant is a compile error here until its
 * message exists. Error messages are user interface, and the exact
 * sentences are tested.
 */
export const renderBinaryError = (error: BinaryError): string => {
  switch (error.kind) {
    case 'file-too-large':
      return `the file is ${String(error.bytes)} bytes; a Kvadrat project is at most ${String(error.maxBytes)} bytes.`;
    case 'bad-magic':
      return `this is not a Kvadrat project file: its first bytes are ${hexBytes(error.found)}, not the Kvadrat magic (89 4b 56 44 0d 0a 1a 0a).`;
    case 'truncated':
      return `the file ends in ${error.what} at offset ${String(error.offset)}: ${String(error.neededBytes)} bytes are needed and ${String(error.availableBytes)} remain. The file is truncated.`;
    case 'header-crc-mismatch':
      return `the file header is corrupt: its CRC is ${hexCrc(error.stored)}, and the header bytes give ${hexCrc(error.computed)}.`;
    case 'chunk-crc-mismatch':
      return `chunk ${error.chunk} at offset ${String(error.offset)} is corrupt: its CRC is ${hexCrc(error.stored)}, and its bytes give ${hexCrc(error.computed)}.`;
    case 'invalid-version':
      return `format version ${String(error.formatVersion)} requiring reader version ${String(error.requiredVersion)} is not a Kvadrat version; both are at least 1, and the required version is never newer than the format version.`;
    case 'version-legacy':
      return `this project states the integer format version ${String(error.found)} from before the binary format versioned itself; that shape is not read by this build, which reads ${BINARY_FORMAT_VERSION_TEXT}. Re-export the project from a build that writes ${BINARY_FORMAT_VERSION_TEXT}.`;
    case 'version-incompatible':
      return `this project states format version ${error.found}, which is not compatible with this build, which reads ${error.supported}: a different major version is a different format. Update Kvadrat, or re-export the project from a build that writes ${error.supported}.`;
    case 'version-not-guaranteed':
      return `this project states format version ${error.found}, which carries no compatibility guarantee with this build, which reads ${error.supported}: before 1.0, compatibility between minors is not guaranteed. Re-export the project from a build that writes ${error.supported}.`;
    case 'invalid-header-flags':
      return `the file header states flags ${String(error.flags)}; the only header flag is the semver flag (1), and a file that needs another must state a version this reader refuses first.`;
    case 'invalid-chunk-type':
      return `the chunk at offset ${String(error.offset)} has type bytes ${hexBytes(error.bytes)}; a chunk type is four uppercase letters or digits.`;
    case 'invalid-chunk-flags':
      return `chunk ${error.chunk} at offset ${String(error.offset)} states flags ${String(error.flags)} and reserved bytes ${hexBytes(error.reserved)}; the only flag is critical (1), known chunks are critical, and the reserved bytes are zero.`;
    case 'too-many-chunks':
      return `the file holds more than ${String(error.maxChunks)} chunks; a Kvadrat project holds at most ${String(error.maxChunks)}.`;
    case 'limit-exceeded':
      return `chunk ${error.chunk} at offset ${String(error.offset)} states ${String(error.value)} for ${error.field}; the limit is ${String(error.max)}.`;
    case 'duplicate-chunk':
      return `chunk ${error.chunk} appears again at offset ${String(error.offset)}; a known chunk appears exactly once.`;
    case 'missing-chunk':
      return `the file has no ${error.chunk} chunk; every Kvadrat project states one.`;
    case 'unknown-critical-chunk':
      return `chunk ${error.chunk} at offset ${String(error.offset)} is critical and this build does not know it, so the project cannot be read without losing music. Update Kvadrat to open it.`;
    case 'unsupported-chunk-version':
      return `chunk ${error.chunk} at offset ${String(error.offset)} is payload version ${String(error.version)}; this build reads version ${String(error.supported)} of it. Update Kvadrat to open it.`;
    case 'trailing-bytes':
      return `${String(error.bytes)} bytes follow the TAIL chunk at offset ${String(error.offset)}; TAIL ends the file.`;
    case 'chunk-trailing-bytes':
      return `chunk ${error.chunk} holds ${String(error.bytes)} ${error.bytes === 1 ? 'byte' : 'bytes'} past its last field at offset ${String(error.offset)}; a chunk states its fields and nothing else.`;
    case 'invalid-string':
      return `the ${error.field} in chunk ${error.chunk} at offset ${String(error.offset)} is not WTF-8; strings are WTF-8, with no overlong forms.`;
    case 'invalid-code':
      return `the ${error.field} in chunk ${error.chunk} at offset ${String(error.offset)} is code ${String(error.code)}; expected ${error.expected}.`;
    case 'invalid-field':
      return `the ${error.field} in chunk ${error.chunk} at offset ${String(error.offset)} is invalid: ${renderDomainError(error.error)}.`;
    case 'invalid-project':
      return `the project in the file is not a valid project: ${renderDomainError(error.error)}.`;
  }
};

/**
 * An encoding refusal as a sentence, naming the clip to thin out.
 */
export const renderBinaryEncodeError = (error: BinaryEncodeError): string =>
  `clip "${error.clip}" holds ${String(error.events)} notes or hits; a Kvadrat project file holds at most ${String(error.max)} in one clip.`;
