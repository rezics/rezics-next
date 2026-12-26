export class ContentNotFoundError extends Error {
  constructor() {
    super('Content not found');
    this.name = 'ContentNotFoundError';
  }
}
export class ContentUndisclosedError extends ContentNotFoundError {
  constructor() {
    super();
    this.name = 'ContentUndisclosedError';
  }
}
export class ContentForbiddenError extends Error {
  constructor() {
    super('Content write is not authorized');
    this.name = 'ContentForbiddenError';
  }
}
export class RevisionPreconditionError extends Error {
  constructor() {
    super('Revision precondition failed');
    this.name = 'RevisionPreconditionError';
  }
}
export class ReviewConflictError extends Error {
  constructor(
    readonly placeId?: string,
    readonly subjectId?: string,
  ) {
    super('The author already has a live review of this subject in the publication scope');
    this.name = 'ReviewConflictError';
  }
}
