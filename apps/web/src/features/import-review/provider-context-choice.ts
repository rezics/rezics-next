import type { PageTrail } from '../../search/visited-pages';
import type { identifierPreview } from '@rezics/ui/short-identifier';
import { pickText } from '@rezics/composition';
import type { ContextChoices, ContextChoiceFailure, ContextChoiceRead } from './provider-context-contract';
import { globalReviewContext } from './provider-queue';

export type ProviderContextChoice = {
  id: string;
  label: string;
  preview?: ReturnType<typeof identifierPreview> | undefined;
};
/** Only the query and page addresses survive form edits. Directory entries must be read again. */
export type ProviderContextLookup = {
  query: string;
  position?: { current: string | undefined; trail: PageTrail };
};
export type ProviderContextSource = {
  search(input: { query: string; cursor?: string }): Promise<ContextChoices | ContextChoiceFailure>;
  resolve(id: string): Promise<ContextChoiceRead>;
};
export const unavailableProviderContexts: ProviderContextSource = {
  search: async () => ({ kind: 'unavailable' }),
  resolve: async () => ({ kind: 'unavailable' }),
};
export function providerContextLabel(
  result: Extract<ContextChoiceRead, { context: unknown }>,
  locale: string,
  global: string,
) {
  return {
    id: result.context.id,
    label: result.context.id === globalReviewContext ? global : pickText(result.context.labels, locale).text,
  };
}
/** Canonical launch registrations from the importer contract; arbitrary valid configured aliases remain exact keys. */
export const providerChoices: ReadonlyMap<string, string> = new Map([
  ['bangumi', 'Bangumi'],
  ['vndb', 'VNDB'],
  ['open-library', 'Open Library'],
  ['wikidata', 'Wikidata'],
]);
export function providerSourceLabel(source: string): string {
  return providerChoices.get(source) ?? source;
}
