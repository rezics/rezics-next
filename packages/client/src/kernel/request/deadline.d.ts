/** Only a request created by an in-process caller can carry its parent's deadline. */
export declare function bindDispatchDeadline(request: Request, deadline: number): Request;
export declare function httpRequestDeadline(request: Request, budgetMs: number): number;
/** Runs code with the request's shared deadline until its returned work settles. */
export declare function withRequestDeadline<T>(deadline: number, run: () => T): T;
/** Returns the request deadline, or starts a fresh budget from `now` outside request work. */
export declare function deadlineFor(budgetMs: number, now?: () => number): number;
/** Starts a local budget capped by any active caller deadline. */
export declare function cappedDeadlineFor(budgetMs: number, now?: () => number): number;
