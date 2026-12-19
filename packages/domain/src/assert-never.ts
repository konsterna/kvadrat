/**
 * Exhaustiveness guard for discriminated unions.
 *
 * Place it in the `default` branch of a `switch` over a union so that
 * adding a variant becomes a compile error at every unhandled site.
 * Reaching it at runtime means a programmer bug, not a domain error,
 * which is why it throws instead of returning data.
 *
 * @param value - The value the compiler has proven cannot occur.
 * @returns Never; it always throws.
 */
export const assertNever = (value: never): never => {
  throw new Error(`Unhandled variant: ${JSON.stringify(value)}`);
};
