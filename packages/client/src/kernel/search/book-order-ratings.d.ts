import type { Pool } from 'pg';
import type { BookOrderRatings } from './book-orders.ts';
/** The published score and its display projection must come from the same owner snapshot. */
export declare function readBookOrderRatings(pool: Pool, ids: readonly string[], deadline: number): Promise<BookOrderRatings>;
