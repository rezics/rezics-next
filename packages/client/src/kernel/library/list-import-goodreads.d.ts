import type { Actor } from '../request/access.ts';
import { createEntryCommands, type ReviewedEntrySource } from './entries.ts';
import { type GoodreadsCsvRow } from './list-import-goodreads-parser.ts';
export declare const GOODREADS_PAGE_SIZE = 8;
export declare const GOODREADS_CANDIDATE_LIMIT = 8;
export type GoodreadsCatalogueReader = (row: GoodreadsCsvRow, languages: readonly string[], deadline: number) => Promise<{
    complete: boolean;
    editions: {
        id: string;
        label: string;
    }[];
}>;
type Candidate = {
    id: string;
    label: string;
    states: {
        id: string;
        label: string;
    }[];
    existingState: string | null;
};
export declare function createGoodreadsImport(dependencies: Parameters<typeof createEntryCommands>[0] & {
    match: GoodreadsCatalogueReader;
    normalizeIsbn: (row: GoodreadsCsvRow) => string | null;
    now: () => number;
}): {
    preview: (actor: Actor, csv: string, after: number, languages: readonly string[], deadline: number) => Promise<{
        after: number;
        next: number | null;
        total: number;
        rows: {
            readonly ordinal: number;
            readonly title: string;
            readonly author: string | null;
            readonly isbn: string | null;
            readonly isbn13: string | null;
            readonly exclusiveShelf: string | null;
            readonly match: "duplicate" | "exact" | "incomplete" | "multiple" | "unmatched";
            readonly candidates: Candidate[];
            readonly rowToken: string | null;
        }[];
    }>;
    review: (actor: Actor, rowToken: string, targetId: string, state: string, deadline: number) => Promise<{
        ordinal: number;
        targetId: string;
        state: string;
        reviewToken: string;
    }>;
    apply: (actor: Actor, rows: {
        reviewToken: string;
    }[], record: (outcome: Awaited<ReturnType<(actor: Actor, subjectId: string, input: unknown, requestKey: string, guard?: import("./list-import-bangumi-model.ts").BangumiGuard | ReviewedEntrySource | import("./list-import-vndb-admission.ts").VndbEntryReview | {
        subjectId: string;
        pin: unknown;
        epoch: string;
    } | undefined) => Promise<import("../command/command.ts").CommandOutcome<{
        entry: import("./entry-model.ts").Entry;
        created: boolean;
    }>>>>) => void, requireLive: () => void) => Promise<{
        rows: {
            ordinal: number;
            targetId: string;
            state: string;
            outcome: "applied" | "stale";
        }[];
    }>;
};
export {};
