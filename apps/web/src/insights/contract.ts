import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import * as v from 'valibot';
import type { PrivateReaderOrigin } from '../moderation/private-reader-origin';
import { locales } from '../paraglide/runtime.js';
import { hostedId, hostedOwnerBinding } from '../studio/hosted-contract';
import type { HostedOwnerBinding } from '../studio/hosted-contract';
import type { Activity, BookSummary } from './activity';

export const realmId = v.pipe(
  hostedId,
  v.check((id) => id !== PAGE_GLOBAL_CONTEXT),
);
const cursor = v.pipe(v.string(), v.minLength(1), v.maxLength(4096));
const scope = v.variant('kind', [
  v.strictObject({ kind: v.literal('realm'), id: realmId }),
  v.strictObject({ kind: v.literal('book'), id: hostedId }),
  v.strictObject({ kind: v.literal('version'), id: hostedId, revisionId: hostedId, cursor: v.nullable(cursor) }),
  v.strictObject({
    kind: v.literal('inventory'),
    page: v.nullable(v.strictObject({ cursor, expected: hostedOwnerBinding })),
  }),
]);
export const insightsInput = v.strictObject({ scope, locale: v.picklist(locales) });
export type Scope = v.InferOutput<typeof scope>;

export type Inventory = {
  kind: 'inventory';
  books: BookSummary[];
  binding: HostedOwnerBinding;
  next: string | null;
};
export type Version = BookSummary & {
  kind: 'version';
  revisionId: string;
  withdrawn: boolean;
  items: Array<{ kind: 'part' | 'chapter'; title: string | null }>;
  next: string | null;
};
export type Result = Activity | Inventory | Version | { kind: 'denied' } | { kind: 'unavailable' } | { kind: 'stale' };
export type Response = { readerOrigin: PrivateReaderOrigin | null; result: Result };
