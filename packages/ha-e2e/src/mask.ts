/** Replaces every literal occurrence of `secret` in `text` by `***` (no pattern, empty secret ignored). */
export function maskSecret(text: string, secret: string | undefined): string {
  return secret ? text.replaceAll(secret, "***") : text;
}

/**
 * Masks `secret` in place in message and stack of an error and, recursively, in its `cause` and in
 * the `errors` of an `AggregateError`. Returns the same error; non-errors are returned unchanged.
 */
export function maskError<T>(error: T, secret: string | undefined, seen = new Set<unknown>()): T {
  if (!secret || !(error instanceof Error) || seen.has(error)) return error;
  seen.add(error);
  error.message = maskSecret(error.message, secret);
  if (error.stack !== undefined) error.stack = maskSecret(error.stack, secret);
  maskError(error.cause, secret, seen);
  if (error instanceof AggregateError) {
    for (const nested of error.errors) maskError(nested, secret, seen);
  }
  return error;
}
