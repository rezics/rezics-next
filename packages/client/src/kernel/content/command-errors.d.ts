export declare class ContentNotFoundError extends Error {
    constructor();
}
export declare class ContentUndisclosedError extends ContentNotFoundError {
    constructor();
}
export declare class ContentForbiddenError extends Error {
    constructor();
}
export declare class RevisionPreconditionError extends Error {
    constructor();
}
export declare class ReviewConflictError extends Error {
    readonly placeId?: string | undefined;
    readonly subjectId?: string | undefined;
    constructor(placeId?: string | undefined, subjectId?: string | undefined);
}
