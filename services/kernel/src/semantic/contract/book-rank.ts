/** Bounds one call to Search's native managed Book cut reader. */
export const DISCOVERY_BOOK_RANK_CUT_KEYS = 9;
/** The indexed three-row candidate prefix and its immutable query definition. */
export const DISCOVERY_BOOK_RANK_SCOPED_KEYS = 4;
/** The native claim also reads one strict Book cut. */
export const DISCOVERY_BOOK_RANK_CLAIM_BASE_KEYS = 13;
/** Bounded native opening history in four authority rows and one retained definition. */
export const DISCOVERY_BOOK_RANK_OPEN_HISTORY_KEYS = 5;
/** The exact first-page retain, including its publication lock and reference keys. */
export const DISCOVERY_BOOK_RANK_RETENTION_KEYS = 19;

export type BookRankCopyCuts = Readonly<{
  original: Readonly<Record<string, unknown>>;
  current: Readonly<Record<string, unknown>>;
}>;
export type BookRankStableSeal = Readonly<{
  page: string;
  transaction: string;
  cut: BookRankCopyCuts['original'];
  retention?: Readonly<{
    /** Search-owned retention for this exact seal. Extend only the named Source FINAL. */
    statement(final: string, values: readonly unknown[]): { text: string; values: unknown[] };
    confirm(): void;
  }>;
}>;
export type RankedBookPitOwner = Readonly<{ consumer: string; cut: BookRankCopyCuts['original'] }>;
