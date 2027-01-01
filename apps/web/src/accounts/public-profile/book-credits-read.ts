import type { KernelClient } from '@rezics/client';
import { holderItems } from '../../features/pages/overview-holder-items';
import { SUBJECT_VIEW_CURSOR_LIMIT } from '../../features/pages/view-cursor';
import { profileReadFailure } from './read';
import { publicAccountRead } from './request';
import type { ProfileAuthor } from './book-credits';

const limit = 20;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const validCursor = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= SUBJECT_VIEW_CURSOR_LIMIT &&
  !/[\u0000-\u001f\u007f]/u.test(value);

type Book = {
  id: string;
  statement: string;
  label: string;
  year?: string;
  description?: { value: string; language: string };
};
export type BookCredits =
  | { state: 'unavailable' | 'invalid-cursor' | 'denied' | 'preparing'; retryAt?: number }
  | { state: 'ready'; books: Book[]; next: string | null; partial: boolean };

/** Only the resolved Person supplies a target. A query can select a page, never bind an account. */
export async function readBookCredits(
  client: KernelClient,
  author: ProfileAuthor,
  params: URLSearchParams,
  locale: string,
  signal?: AbortSignal,
): Promise<BookCredits> {
  const cursors = params.getAll('bookCursor');
  const cursor = cursors[0];
  if (cursors.length > 1 || (cursor !== undefined && !validCursor(cursor))) return { state: 'invalid-cursor' };
  try {
    const result = await publicAccountRead(
      client,
      (c) =>
        c.subjects({ id: author.id }).links.get({
          query: { type: 'schema:Book', property: 'schema:author', limit, ...(cursor ? { cursor } : {}) },
          fetch: { credentials: 'omit', cache: 'no-store', redirect: 'manual' },
        }),
      signal,
    );
    if (result.status !== 200 || result.error || !result.data) {
      if (result.status === 404) return { state: 'denied' };
      if (cursor && [409, 410, 422].includes(result.status)) return { state: 'invalid-cursor' };
      return profileReadFailure(result.status, result.headers);
    }
    const body = result.data;
    if (
      !Array.isArray(body.links) ||
      body.links.length > limit ||
      (body.next !== null && (!validCursor(body.next) || body.next === cursor))
    )
      return { state: 'unavailable' };
    const page = holderItems(body, limit, locale);
    if (!page) return { state: 'unavailable' };
    const books: Book[] = [];
    const seen = new Set<string>();
    for (const row of page.items) {
      const statement = row.credit?.statement;
      if (
        row.gated ||
        !row.summary ||
        row.summary.id !== row.id ||
        row.summary.type !== 'schema:Book' ||
        row.property !== 'schema:author' ||
        !uuid.test(row.id) ||
        !statement ||
        (statement.rank !== 'preferred' && statement.rank !== 'normal') ||
        statement.value.type !== 'value' ||
        statement.value.content !== author.id ||
        !uuid.test(statement.id) ||
        seen.has(statement.id)
      )
        continue;
      seen.add(statement.id);
      const year = typeof row.date === 'string' ? /^-?\d{4,}/.exec(row.date)?.[0] : undefined;
      const description = row.summary.description;
      books.push({
        ...(description && typeof description.value === 'string' && typeof description.language === 'string'
          ? { description: { value: description.value, language: description.language } }
          : {}),
        id: row.id,
        statement: statement.id,
        label: row.label.text,
        ...(year ? { year } : {}),
      });
    }
    return {
      state: 'ready',
      books,
      next: body.next,
      partial: body.partial === true || body.freshness?.caught_up !== true || books.length !== body.links.length,
    };
  } catch {
    signal?.throwIfAborted();
    return { state: 'unavailable' };
  }
}
