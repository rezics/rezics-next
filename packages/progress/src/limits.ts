/** Literal-only progress bounds shared by contracts and the intent rules. */
export const MAX_COMPLETED_UNITS = 20_000;
export const MAX_PROGRESS_MEASURES = 8;

/** The default comes first. Each metric has a separate yearly target and revision. */
export const YEARLY_GOAL_METRICS = ['completed_consumption_occurrences', 'books', 'pages', 'seconds'] as const;
