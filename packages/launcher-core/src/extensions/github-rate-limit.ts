const day = 86_400;

/** Never quote GitHub response bodies, signed URLs or raw header values in user-facing errors. */
export function gitHubRateLimitMessage({ status, headers }: Response, operation: 'searches' | 'release requests') {
  const remaining = headers.get('x-ratelimit-remaining');
  if (status !== 429 && !(status === 403 && remaining === '0')) return;

  // GitHub gives the primary reset as epoch seconds and secondary Retry-After as a delay.
  const now = Date.now() / 1000;
  const reset = headers.get('x-ratelimit-reset');
  const delay = headers.get('retry-after');
  let retryAt = 0;
  if ((remaining === '0' || remaining === null) && reset && /^\d{10}$/u.test(reset)) {
    const epoch = Number(reset);
    if (epoch > now && epoch <= now + day) retryAt = epoch;
  }
  if (delay && /^\d{1,5}$/u.test(delay) && Number(delay) > 0 && Number(delay) <= day) {
    retryAt = Math.max(retryAt, Math.ceil(now) + Number(delay));
  }
  const when = retryAt ? `after ${new Date(retryAt * 1000).toISOString().slice(0, 19).replace('T', ' ')} UTC` : 'later';
  return `GitHub is rate limiting ${operation}. Try again ${when} or open a local .rezext file.`;
}
