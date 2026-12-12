import { expectTypeOf } from 'bun:test';
import type { KernelClient } from '../../src/index.ts';
import type { ViewerFactsPage, MAX_VIEWER_FACTS_ROWS } from '../../src/kernel/library/viewer-facts.ts';
type LibraryPage = NonNullable<Awaited<ReturnType<KernelClient['libraryEntries']['get']>>['data']>;
type CollectionPage = Extract<
  NonNullable<Awaited<ReturnType<ReturnType<KernelClient['collections']>['members']['get']>>['data']>,
  { members: unknown[] }
>;
type Facts = NonNullable<LibraryPage['viewerFacts']>;
type CurrentFacts = Extract<Facts, { state: 'current' }>;
expectTypeOf<LibraryPage['viewerFacts']>().toEqualTypeOf<Facts | undefined>();
type CollectionFacts = NonNullable<CollectionPage['viewerFacts']>;
expectTypeOf<CollectionFacts['state']>().toEqualTypeOf<Facts['state']>();
type CollectionCurrent = Extract<CollectionFacts, { state: 'current' }>;
expectTypeOf<CurrentFacts['rows'][number]['entry']>().toMatchTypeOf<CollectionCurrent['rows'][number]['entry']>();
expectTypeOf<CollectionCurrent['rows'][number]['entry']>().toMatchTypeOf<CurrentFacts['rows'][number]['entry']>();
expectTypeOf<CurrentFacts['rows'][number]['vote']>().toMatchTypeOf<CollectionCurrent['rows'][number]['vote']>();
expectTypeOf<CollectionCurrent['rows'][number]['vote']>().toMatchTypeOf<CurrentFacts['rows'][number]['vote']>();
expectTypeOf<Facts['state']>().toEqualTypeOf<'current' | 'unavailable'>();
expectTypeOf<CurrentFacts>().toMatchTypeOf<Extract<ViewerFactsPage, { state: 'current' }>>();
expectTypeOf<CurrentFacts['rows'][number]['entry']['state']>().toEqualTypeOf<'present' | 'absent' | 'unavailable'>();
expectTypeOf<CurrentFacts['rows'][number]['vote']['state']>().toEqualTypeOf<'present' | 'absent' | 'unavailable'>();
expectTypeOf<Extract<ViewerFactsPage, { state: 'unavailable' }>['reason']>().toEqualTypeOf<
  'identity' | 'currentness' | 'response_limit'
>();
expectTypeOf<typeof MAX_VIEWER_FACTS_ROWS>().toEqualTypeOf<100>();
