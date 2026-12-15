import type { Pool } from 'pg';
import { type BookRankReceiver } from './book-rank-receiver.ts';
import type { DefaultDiscoverySearchConfig } from './default-discovery.ts';
import type { OpenSearch } from './opensearch.ts';
export declare const readBookRankParentSql: string;
export declare const closeBookRankParentSql: string;
export declare const singleStatementBookRankParentSql: string;
export type BookRankDisclosureRefusal = 'book_rank_window_unproved' | 'book_rank_parent_unproved' | 'book_rank_keyword_changed';
export declare function createBookRankWindowReader(pool: Pool, routeKey: Uint8Array, receiver: Pick<BookRankReceiver, 'rank'> | undefined, search: OpenSearch, lifetime: string | undefined): NonNullable<DefaultDiscoverySearchConfig['readBookRankWindow']>;
