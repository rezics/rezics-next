import type { Item, ItemStatement } from './contract/item-values.ts';
export declare const bookPublicationStates: readonly ['ongoing', 'paused', 'cancelled', 'completed', 'reopened'];
export type BookPublicationState = (typeof bookPublicationStates)[number];
/** Trusted editorial bindings to native identities, independent of translations and external labels. */
export type BookPublicationScheme = Readonly<Record<BookPublicationState | 'serialized' | 'scheme', string>>;
/** Only the server composition root supplies this setting. Never resolve identities from reader input or labels. */
export declare function resolveBookPublicationScheme(env: Readonly<Record<string, string | undefined>>): BookPublicationScheme | undefined;
export type FirstBookListing = Readonly<{
    work: string;
    original: string;
    transactionId: string;
    listedAt: string;
}>;
/** Fold original admissions under the current terminal. No evidence is moved by a merge or split. */
export declare function earlierBookListing(first: FirstBookListing | null, next: FirstBookListing): Readonly<{
    work: string;
    original: string;
    transactionId: string;
    listedAt: string;
}>;
export type BookEffectiveDate = Readonly<{
    time: string;
    precision: 9 | 10 | 11;
    calendarmodel: string;
    timezone?: number;
    before?: number;
    after?: number;
}>;
/** Ordinary Subject create input. Import each assertion as a separate facts proposal. */
export declare function bookPublicationStatements(bindings: BookPublicationScheme, input: {
    state: BookPublicationState;
    source: string;
    effectiveDate?: BookEffectiveDate;
}): {
    "wdt:P7937": {
        property: {
            id: string;
        };
        value: {
            type: 'value';
            content: string | Readonly<{
                time: string;
                precision: 9 | 10 | 11;
                calendarmodel: string;
                timezone?: number;
                before?: number;
                after?: number;
            }>;
        };
        references: {
            parts: {
                property: {
                    id: string;
                };
                value: {
                    type: 'value';
                    content: string | Readonly<{
                        time: string;
                        precision: 9 | 10 | 11;
                        calendarmodel: string;
                        timezone?: number;
                        before?: number;
                        after?: number;
                    }>;
                };
            }[];
        }[];
    }[];
    "schema:creativeWorkStatus": {
        property: {
            id: string;
        };
        value: {
            type: 'value';
            content: string | Readonly<{
                time: string;
                precision: 9 | 10 | 11;
                calendarmodel: string;
                timezone?: number;
                before?: number;
                after?: number;
            }>;
        };
        references: {
            parts: {
                property: {
                    id: string;
                };
                value: {
                    type: 'value';
                    content: string | Readonly<{
                        time: string;
                        precision: 9 | 10 | 11;
                        calendarmodel: string;
                        timezone?: number;
                        before?: number;
                        after?: number;
                    }>;
                };
            }[];
        }[];
        qualifiers: {
            property: {
                id: string;
            };
            value: {
                type: 'value';
                content: string | Readonly<{
                    time: string;
                    precision: 9 | 10 | 11;
                    calendarmodel: string;
                    timezone?: number;
                    before?: number;
                    after?: number;
                }>;
            };
        }[];
    }[];
};
export type BookLifecycle = Readonly<{
    work: string;
    context: string;
    release: string;
    revision: number;
    serialized: boolean;
    serialization: ItemStatement | null;
    status: Exclude<BookPublicationState, 'reopened'> | null;
    statusStatement: ItemStatement | null;
    reopened: boolean;
    effectiveDate: BookEffectiveDate | null;
    completionDay: Readonly<{
        year: number;
        month: number;
        day: number;
    }> | null;
}>;
/** All inputs must come from the current disclosed Global read, including Concept and scheme membership. */
export declare function selectBookLifecycle(work: Item, bindings: BookPublicationScheme, vocabulary: ReadonlyMap<string, Item>): BookLifecycle | null;
