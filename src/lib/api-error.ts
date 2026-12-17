/**
 * Typed transport errors for the web API client.
 *
 * Kept in its own module (separate from `lib/api.ts`) so callers can depend on
 * the error *type* without importing the whole API surface — and so tests that
 * mock `@/lib/api` still see the real error class.
 *
 * `isUncertain` is the key property for mutation idempotency: an uncertain
 * outcome means the request may have committed server-side even though the
 * browser never saw a clean response. In that case a manual retry must reuse
 * the same idempotency key so the backend converges on one record instead of
 * creating a duplicate.
 */
export type ApiErrorKind = 'offline' | 'network' | 'timeout' | 'abort' | 'http';

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status?: number;
  readonly code?: string;

  constructor(
    kind: ApiErrorKind,
    message: string,
    options?: { status?: number; code?: string; cause?: unknown },
  ) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = options?.status;
    this.code = options?.code;
    // Required when targeting ES5-style prototypes; harmless otherwise.
    Object.setPrototypeOf(this, ApiError.prototype);
  }

  /**
   * True when the request may have reached the server despite the error:
   * offline pre-check, dropped connection, timeout, explicit abort, request
   * timeout (408) or any 5xx. These outcomes must NOT rotate an idempotency
   * key — the next manual click is a retry of the same logical intent.
   */
  get isUncertain(): boolean {
    return (
      this.kind === 'offline' ||
      this.kind === 'network' ||
      this.kind === 'timeout' ||
      this.kind === 'abort' ||
      this.status === 408 ||
      (this.status !== undefined && this.status >= 500)
    );
  }
}

/** Narrow an unknown caught value to an uncertain transport failure. */
export function isUncertainFailure(err: unknown): boolean {
  return err instanceof ApiError && err.isUncertain;
}
