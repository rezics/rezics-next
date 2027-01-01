import * as t from 'typebox/type';

const urlExpression = /^https:\/\/[^/@?#\s\\]+(?:[/?#][^\s\\]*)?$/;
export const blogUrlSchema = t.String({ maxLength: 2048, pattern: urlExpression.source });

export function isBlogUrl(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    value.length > 2048 ||
    !urlExpression.test(value) ||
    !value.isWellFormed() ||
    /\p{Cc}/u.test(value)
  )
    return false;
  const parsed = URL.parse(value);
  return !!parsed && parsed.protocol === 'https:' && !!parsed.hostname && !parsed.username && !parsed.password;
}

const imagePath = /^\/media\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/blog$/;
export const blogImageSchema = t.Union([blogUrlSchema, t.String({ pattern: imagePath.source, maxLength: 48 })]);

export function blogImageId(value: unknown): string | null {
  return typeof value === 'string' ? (imagePath.exec(value)?.[1] ?? null) : null;
}

export function blogImagePath(mediaId: string): string {
  const path = '/media/' + mediaId + '/blog';
  if (blogImageId(path) !== mediaId) throw new RangeError('Invalid Blog image ID');
  return path;
}

export function isBlogImage(value: unknown): value is string {
  return blogImageId(value) !== null || isBlogUrl(value);
}
