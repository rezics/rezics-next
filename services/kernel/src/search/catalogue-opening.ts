import type { OpenSearch } from './opensearch.ts';
import type { PublicFilterConsumerContext } from './public-filter-consumer-contract.ts';

const openings = new WeakMap<PublicFilterConsumerContext, { search: OpenSearch; prefix: string; generation: number }>();

/** Carry the serving request's observed alias into one terminal attempt on the same transport. */
export function catalogueOpeningContext(
  deadline: number,
  search: OpenSearch,
  prefix: string,
  generation: number,
): PublicFilterConsumerContext {
  const context = Object.freeze({ deadline });
  openings.set(context, { search, prefix, generation });
  return context;
}

export function takeCatalogueOpening(context: PublicFilterConsumerContext, search: OpenSearch, prefix: string) {
  const opened = openings.get(context);
  openings.delete(context);
  if (opened?.search === search && opened.prefix === prefix && Date.now() < context.deadline) return opened.generation;
}
