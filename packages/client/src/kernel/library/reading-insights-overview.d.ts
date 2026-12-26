export type ReadingInsightsPanel<T> = Readonly<{ status: 'received'; value: T; }> | Readonly<{ status: 'failed'; reason: ReadingInsightsPanelFailure; }>;
export type ReadingInsightsDiaryAction<Month extends number | 'unallocated' | undefined = undefined> = { readonly operationId: 'library_diary.list'; readonly query: Readonly<Month extends undefined ? { year: number; } : { year: number; month: Month; }>; };
export type ReadingInsightsPanelFailure = 'deadline_exceeded' | 'dependency_unavailable' | 'overloaded' | 'partition_unavailable' | 'semantic_not_ready' | 'transaction_retry_exhausted';
