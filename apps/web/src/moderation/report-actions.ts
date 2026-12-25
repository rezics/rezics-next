export type ReportActionFailure = 'conflict' | 'forbidden' | 'sign-in' | 'unavailable' | 'error';
export type ReportActionResult = { ok: true } | { ok: false; state: ReportActionFailure | 'uncertain' };

export function isReportDeliveryUncertain(error: unknown): boolean {
  return (
    error instanceof TypeError && /^(Failed to fetch|fetch failed|Load failed|NetworkError.*)$/u.test(error.message)
  );
}

/** Only public native status/code categories cross the server-function boundary. */
export function reportActionResult(status: number, error: unknown, response?: Response | null): ReportActionResult {
  if (!error && status >= 200 && status < 300) return { ok: true };
  if (error && typeof error === 'object' && 'effect_status' in error && error.effect_status === 'unknown')
    return { ok: false, state: 'uncertain' };
  // The client classifies a lost fetch as 503 even though it has no native response.
  if (status === 503 && response == null && isReportDeliveryUncertain(error)) return { ok: false, state: 'uncertain' };
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  if (status === 409 || status === 412 || (status === 422 && code === 'idempotency_conflict'))
    return { ok: false, state: 'conflict' };
  if (status === 403) return { ok: false, state: 'forbidden' };
  if (status === 401) return { ok: false, state: 'sign-in' };
  if (status === 404) return { ok: false, state: 'unavailable' };
  throw new Error('The moderation action could not be completed');
}
