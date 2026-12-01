import { canonicalLanguageKey } from '@rezics/definitions';
import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck, type Access, type Actor, type Resource } from '../request/access.ts';
import { executeCatalogueSearch } from '../search/http/catalogue-search.ts';
import { createCatalogueResponseAdapter } from '../search/http/catalogue.ts';
import type { SearchServiceContract } from '../search/service-contract.ts';
import { boundedActiveRelease } from '../semantic/definitions.ts';
import { isNormalizedEditionIsbn, MAX_ISBN_EDITIONS, readIsbnEditions } from '../semantic/isbn-editions.ts';

type IsbnFields = { isbn: string | null; isbn13: string | null };
type CatalogueResult = { complete: boolean; editions: { id: string; label: string }[] };
type CatalogueDependencies = {
  pool: Pool;
  access: Access;
  routeKey: Uint8Array;
  search?: Pick<SearchServiceContract, 'search'>;
  clock: KernelClock;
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

/** Read current public catalogue candidates without recording the uploaded text as a search submission. */
export function createGoodreadsCatalogueReader({ pool, access, routeKey, search, clock }: CatalogueDependencies) {
  const actor: Actor = { kind: 'anonymous' };
  const catalogue = createCatalogueResponseAdapter({ pool, routeKey });

  return async (
    row: IsbnFields & { title: string },
    languages: readonly string[],
    deadline: number,
  ): Promise<CatalogueResult> => {
    const isbn = goodreadsRowIsbn(row);
    if (isbn) {
      const result = await readIsbnEditions({ pool, access, routeKey }, { isbn, languages, deadline });
      if (!result.complete || result.editions.length > 0) return result;
    }

    const title = titleKey(row.title);
    if (!title) return { complete: true, editions: [] };
    if (!search) return { complete: false, editions: [] };

    // The ranked window can offer exact matches even when it has another page. Check the current public
    // summary so an older indexed label cannot supply the title match.
    const preferredLanguages = [
      ...new Set(languages.map(canonicalLanguageKey).filter((language) => language !== null)),
    ];
    try {
      const active = await boundedActiveRelease(pool, deadline, () => new ProblemError('deadline_exceeded'));
      if (!active) return { complete: false, editions: [] };
      const result = await executeCatalogueSearch({
        search,
        body: {
          text: row.title,
          filter: { type: { in: ['bf:Instance'] } },
          limit: MAX_ISBN_EDITIONS,
          languages: preferredLanguages,
        },
        now: clock().getTime(),
        active,
        actor,
        authorize: (resource: Resource) => accessCheck(access, actor, 'subject:read', resource, { pool, deadline }),
        catalogue,
        context: { scope: { access, actor, routeKey, deadline }, deadline },
      });
      const editions = result.subjects.flatMap(({ id, type, summary }) => {
        if (type !== 'bf:Instance' || summary?.type !== 'bf:Instance' || summary.id !== id) return [];
        const label = summary.label?.value;
        return label && titleKey(label) === title ? [{ id, label }] : [];
      });
      const complete = result.next === null && (result.freshness?.state ?? 'current') === 'current';
      return { complete, editions };
    } catch {
      // Search failures remain private and distinguishable from a complete window with no matching labels.
      return { complete: false, editions: [] };
    }
  };
}
