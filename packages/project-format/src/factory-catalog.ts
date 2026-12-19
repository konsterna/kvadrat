import type { Preset } from '@kvadrat/domain/preset';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

/**
 * The preset slots the factory set owns: the first 64 of the project's
 * 256. The schema's 192 custom presets are the rest, and a custom preset
 * takes a slot beyond this bound whatever catalog a shell injects, so a
 * song imported before the factory set is finished does not move when it
 * is.
 */
export const FACTORY_PRESET_SLOTS = 64;

declare const factoryCatalogBrand: unique symbol;

/**
 * The factory presets a JSON song may name, in slot order: the first
 * preset is slot 0. Injected by the shell, never stated here, because the
 * 64 factory presets and their names are an M2 sound-engine decision
 * (`docs/json-format.md` section 7) and this package must not invent
 * them. Import places the whole catalog in the project, so a track naming
 * a factory preset plays it and export can name it back; a catalog
 * shorter than 64 leaves the remaining factory slots empty.
 */
export type FactoryPresetCatalog = {
  readonly presets: readonly Preset[];
  readonly [factoryCatalogBrand]: 'FactoryPresetCatalog';
};

/**
 * Why a catalog a shell offered is not one: more presets than factory
 * slots, or a name stated twice, which would make a reference ambiguous.
 * These are shell bugs, not author errors, so they are their own type and
 * never appear in a song's error list.
 */
export type FactoryCatalogError =
  | { readonly kind: 'factory-catalog-too-large'; readonly count: number; readonly max: number }
  | { readonly kind: 'factory-catalog-duplicate'; readonly name: string };

/**
 * Why these presets are not a catalog, absent when they are.
 */
const catalogError = (presets: readonly Preset[]): FactoryCatalogError | undefined => {
  if (presets.length > FACTORY_PRESET_SLOTS) {
    return { kind: 'factory-catalog-too-large', count: presets.length, max: FACTORY_PRESET_SLOTS };
  }
  const names = presets.map((preset) => preset.name);
  const duplicate = names.find((name, index) => names.indexOf(name) !== index);
  return duplicate === undefined
    ? undefined
    : { kind: 'factory-catalog-duplicate', name: duplicate };
};

/**
 * Type predicate that carries the brand without a type assertion: a
 * catalog is exactly presets with no catalog error.
 */
const isCatalog = (
  value: { readonly presets: readonly Preset[] },
): value is FactoryPresetCatalog => catalogError(value.presets) === undefined;

/**
 * A factory catalog from presets in slot order, or why it is not one.
 */
export const createFactoryPresetCatalog = (
  presets: readonly Preset[],
): Either<FactoryCatalogError, FactoryPresetCatalog> => {
  const error = catalogError(presets);
  if (error !== undefined) {
    return E.left(error);
  }
  const catalog = { presets: [...presets] };
  if (!isCatalog(catalog)) {
    throw new Error('Presets passed and failed the same catalog rules');
  }
  return E.right(catalog);
};
