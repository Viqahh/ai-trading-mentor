// Single source for the error contract (DATA-CONTRACTS §6).
export const ERRORS = {
  MALFORMED: { status: 400, retryable: false },
  UNAUTHENTICATED: { status: 401, retryable: false },
  FORBIDDEN: { status: 403, retryable: false },
  NOT_FOUND: { status: 404, retryable: false },
  INVALID_INPUT: { status: 422, retryable: false },
  CONTEXT_UNAVAILABLE: { status: 422, retryable: false },
  CONTEXT_CHANGED: { status: 409, retryable: false },
  IMAGE_UNREADABLE: { status: 422, retryable: false },
  FILE_TOO_LARGE: { status: 413, retryable: false },
  UNSUPPORTED_MEDIA: { status: 415, retryable: false },
  IMAGE_STORAGE_FULL: { status: 429, retryable: false },
  PREFERENCES_CONFLICT: { status: 409, retryable: true },
  PREFERENCES_UNSUPPORTED: { status: 422, retryable: false },
  STATE_CONFLICT: { status: 409, retryable: true },
  TURN_ACTIVE: { status: 409, retryable: true },
  IDEMPOTENCY_CONFLICT: { status: 409, retryable: false },
  FEATURE_UNAVAILABLE: { status: 422, retryable: false },
  OUTPUT_INVALID: { status: 502, retryable: true },
  PROVIDER_UNAVAILABLE: { status: 502, retryable: true },
  PROVIDER_TIMEOUT: { status: 504, retryable: true },
  PROVIDER_UNCONFIGURED: { status: 503, retryable: false },
  RATE_LIMITED: { status: 429, retryable: true },
  INTERNAL: { status: 500, retryable: false },
} as const;

export type ErrorCode = keyof typeof ERRORS;
/** D-68: observer output cut at its token cap (OWNER-TRIAL R01; provider reason max_output_tokens only). Shown as is: the generic
 * OUTPUT_INVALID text blamed the mentor's answer. */
export const OBSERVER_TRUNCATED = "Pembacaan gambar terpotong karena terlalu banyak teks pada gambar, jadi tidak dipakai (jatah uji tetap terpakai). Coba kirim gambar yang dipotong ke area chart utama.";
/** D-68 review F2: incomplete observer reading for another or unreported reason — no guess at the cause. */
export const OBSERVER_INCOMPLETE = "Pembacaan gambar tidak selesai di penyedia AI, jadi tidak dipakai (jatah uji tetap terpakai).";

export type ApiError = { code: ErrorCode; message: string; retryable: boolean; request_id: string };

export class MentorError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public retryable: boolean = ERRORS[code].retryable,
    /** seconds, sent as Retry-After (TA6 M1 rate limits and turn slots) */ public retryAfter?: number,
  ) {
    super(message);
  }
}
