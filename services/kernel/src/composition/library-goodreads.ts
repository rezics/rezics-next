import type { Pool } from 'pg';
import type { Access, Actor } from '../request/access.ts';
import type { SearchServiceContract } from '../search/service-contract.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
import { isNormalizedEditionIsbn, readIsbnEditions } from '../semantic/isbn-editions.ts';

type IsbnFields = { isbn: string | null; isbn13: string | null };
type CatalogueResult = { basis: 'isbn' | 'title'; complete: boolean; editions: { id: string; label: string }[] };
type CatalogueDependencies = {
  pool: Pool;
  access: Access;
  routeKey: Uint8Array;
  search?: Pick<SearchServiceContract, 'readEditionTitleCandidates'>;
};

function normalizeIsbn(input: string | null): string | null {
  if (input === null || input.length > 64) return null;
  const digits = input.replace(/[\s-]/gu, '').toUpperCase();
  if (isNormalizedEditionIsbn(digits)) return digits;
  if (!/^[0-9]{9}[0-9X]$/u.test(digits)) return null;
  const check10 = [...digits].reduce(
    (sum, digit, index) => sum + (digit === 'X' ? 10 : Number(digit)) * (10 - index),
    0,
  );
  if (check10 % 11 !== 0) return null;
  const prefix = `978${digits.slice(0, 9)}`;
  const sum13 = [...prefix].reduce((sum, digit, index) => sum + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return `${prefix}${(10 - (sum13 % 10)) % 10}`;
}

/** Disagreeing valid identifiers are ambiguous source evidence. */
export function goodreadsRowIsbn(row: IsbnFields): string | null {
  const isbn10 = normalizeIsbn(row.isbn);
  const isbn13 = normalizeIsbn(row.isbn13);
  if (isbn10 && isbn13 && isbn10 !== isbn13) return null;
  return isbn13 ?? isbn10;
}

function titleKey(title: string): string {
  return title.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

/** Index hits are candidate keys; Semantic independently confirms current public Edition labels. */
export function createGoodreadsCatalogueReader({ pool, access, routeKey, search }: CatalogueDependencies) {
  const actor: Actor = { kind: 'anonymous' };

  return async (
    row: IsbnFields & { title: string },
    languages: readonly string[],
    deadline: number,
  ): Promise<CatalogueResult> => {
    const isbn = goodreadsRowIsbn(row);
    if (isbn) {
      const result = await readIsbnEditions({ pool, access, routeKey }, { isbn, languages, deadline });
      if (!result.complete || result.editions.length > 0) return { ...result, basis: 'isbn' };
    }

    const title = titleKey(row.title);
    if (!title) return { basis: 'title', complete: true, editions: [] };
    if (!search?.readEditionTitleCandidates) return { basis: 'title', complete: false, editions: [] };
    try {
      const { complete, ids } = await search.readEditionTitleCandidates(title, deadline);
      if (!ids.length) return { basis: 'title', complete, editions: [] };
      const { summaries, verify } = await readCurrentSubjectSummaries({ pool, access, routeKey, actor, deadline }, ids);
      const editions = ids.flatMap((id) => {
        const summary = summaries.get(id);
        if (summary?.type !== 'bf:Instance' || summary.id !== id) return [];
        const label = summary.label?.value;
        return label && titleKey(label) === title ? [{ id, label }] : [];
      });
      await verify();
      return { basis: 'title', complete, editions };
    } catch {
      // Search failures remain private and distinguishable from a complete window with no matching labels.
      return { basis: 'title', complete: false, editions: [] };
    }
  };
}
