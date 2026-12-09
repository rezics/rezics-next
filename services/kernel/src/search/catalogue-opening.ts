import type { FilterRelease } from '@rezics/filter';
import type { Pool } from 'pg';
import type { OpenSearch } from './opensearch.ts';
import type { PublicFilterConsumerContext } from './public-filter-consumer-contract.ts';

export type CatalogueOpening = Readonly<{
  generation: number;
  meaning?: Readonly<{ digest: string; release: FilterRelease }> | undefined;
  admitSortFormat?: () => void;
}>;

const openings = new WeakMap<
  PublicFilterConsumerContext,
  { pool: Pool; search: OpenSearch; prefix: string; opening: CatalogueOpening }
>();

/** Carry the serving request's observed alias and meaning into one terminal attempt on the same owners. */
export function catalogueOpeningContext(
  deadline: number,
  pool: Pool,
  search: OpenSearch,
  prefix: string,
  opening: CatalogueOpening,
): PublicFilterConsumerContext {
  const context = Object.freeze({ deadline });
  openings.set(context, { pool, search, prefix, opening });
  return context;
}

export function takeCatalogueOpening(
  context: PublicFilterConsumerContext,
  pool: Pool,
  search: OpenSearch,
  prefix: string,
): CatalogueOpening | undefined {
  const opened = openings.get(context);
  openings.delete(context);
  if (opened?.pool === pool && opened.search === search && opened.prefix === prefix && Date.now() < context.deadline)
    return opened.opening;
}
