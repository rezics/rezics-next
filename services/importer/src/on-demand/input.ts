export const RECORD_BYTE_LIMIT = 1024 * 1024;

export class OnDemandInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OnDemandInputError';
  }
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function publicCitation(value: unknown): string {
  if (typeof value === 'string' && value.length <= 1500 && /^https:\/\//iu.test(value) && !/\s/u.test(value)) {
    const url = URL.parse(value);
    if (url?.protocol === 'https:' && !url.username && !url.password && Buffer.byteLength(url.href) <= 1500)
      return url.href;
  }
  throw new OnDemandInputError('Expected an HTTPS citation URL without embedded credentials.');
}

export const isSubjectId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(value);
