import { AsyncLocalStorage } from 'node:async_hooks';
import type { Release } from '@rezics/definitions';
import type { Pool } from 'pg';
import type { Access, AccessClient, Actor } from '../request/access.ts';
import { currentReadSnapshot } from './read.ts';

type BookSummaryListAuthority = Readonly<{ pool: Pool; access: Access; actor: Actor; deadline: number }>;
type BookSummaryListOpening = BookSummaryListAuthority &
  Readonly<{
    client: AccessClient;
    active: Readonly<{ digest: string; release: Release }>;
    /** Actual activation observed with active route zero on this same snapshot. */
    catalogueHead?: number;
    allowed: ReadonlySet<string>;
  }>;

const openings = new AsyncLocalStorage<BookSummaryListOpening>();

export function withBookSummaryListOpening<T>(opening: BookSummaryListOpening, read: () => Promise<T>): Promise<T> {
  return openings.run(opening, read);
}

/** Only the live native summary transaction can supply this opening. */
export function currentBookSummaryListOpening(authority: BookSummaryListAuthority) {
  const opening = openings.getStore();
  if (
    opening &&
    opening.pool === authority.pool &&
    opening.actor === authority.actor &&
    opening.access === authority.access &&
    opening.deadline === authority.deadline &&
    currentReadSnapshot(authority.pool) === opening.client
  )
    return opening;
}
