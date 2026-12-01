export declare const GOODREADS_CSV_MAX_BYTES: number;
export declare const GOODREADS_CSV_MAX_ROWS = 5000;
export type GoodreadsCsvRow = {
    ordinal: number;
    title: string;
    author: string | null;
    isbn: string | null;
    isbn13: string | null;
    exclusiveShelf: string | null;
};
declare const failures: {
    readonly invalid_text: 'Expected UTF-8 text';
    readonly too_large: 'Upload exceeds 2 MiB';
    readonly invalid_header: 'Expected a Title column and unique, nonempty headings';
    readonly malformed_csv: 'Malformed CSV or too many columns';
    readonly too_many_rows: 'Upload exceeds 5,000 rows';
    readonly invalid_row: 'Expected the declared columns, a title and source fields of at most 1,024 characters';
};
export declare class GoodreadsCsvError extends Error {
    readonly code: keyof typeof failures;
    readonly ordinal: number | null;
    constructor(code: keyof typeof failures, ordinal?: number | null);
}
export declare function parseGoodreadsCsv(csv: string): GoodreadsCsvRow[];
export {};
