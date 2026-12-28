export type SitemapRetryPolicy = {
  limit: number;
  delay(error: unknown, retry: number): number;
  shouldRetry(error: unknown): boolean;
};

const retryLimit = 5;
const retryBaseMs = 10_000;

export class NoProgressError extends Error {
  constructor(feed: string) {
    super(`Feed ${feed} made no progress in item order`);
    this.name = 'NoProgressError';
  }
}

export class CursorRestartError extends Error {
  constructor(feed: string) {
    super(`Feed ${feed} rejected its cursor twice`);
    this.name = 'CursorRestartError';
  }
}

export class StaleIndexError extends Error {
  constructor() {
    super('Sitemap export could not conditionally replace a newer index');
    this.name = 'StaleIndexError';
  }
}

export function record(error: unknown): Record<string, unknown> {
  return error !== null && typeof error === 'object' ? (error as Record<string, unknown>) : {};
}

function statusOf(error: unknown): number | undefined {
  const value = record(error);
  if (typeof value.status === 'number') return value.status;
  const response = record(value.response);
  return typeof response.status === 'number' ? response.status : undefined;
}

export function isCursorRejection(error: unknown): boolean {
  return statusOf(error) === 400;
}

function retryAfterMs(error: unknown): number {
  const value = record(error);
  const direct = value.retryAfterMs ?? value.retryAfter;
  if (typeof direct === 'number' && Number.isFinite(direct)) return direct > 1_000 ? direct : direct * 1_000;
  const headers = record(value.headers);
  const response = record(value.response);
  const responseHeaders = record(response.headers);
  const raw =
    typeof headers.get === 'function'
      ? (headers.get as (name: string) => string | null)('retry-after')
      : typeof responseHeaders.get === 'function'
        ? (responseHeaders.get as (name: string) => string | null)('retry-after')
        : undefined;
  if (typeof raw !== 'string') return 0;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1_000);
  const date = Date.parse(raw);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 0;
}

export function sitemapRetryDelay(error: unknown, retry: number): number {
  const exponential = retryBaseMs * 2 ** Math.max(0, retry - 1);
  return Math.max(exponential, retryAfterMs(error));
}

export function shouldRetrySitemapStep(error: unknown): boolean {
  return !(error instanceof NoProgressError || error instanceof CursorRestartError || error instanceof StaleIndexError);
}

export function sitemapStepRetryPolicy(): SitemapRetryPolicy {
  return { limit: retryLimit, delay: sitemapRetryDelay, shouldRetry: shouldRetrySitemapStep };
}
