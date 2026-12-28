import { PROBLEMS, type ProblemCode, type FieldError } from '@rezics/operations/problem';
export {
  PROBLEM_TYPE_BASE,
  PROBLEMS,
  type ProblemCode,
  type FieldError,
  type FieldErrorCode,
} from '@rezics/operations/problem';

export function truncateDetail(detail: string): string {
  let result = '';
  let length = 0;
  for (const character of detail) {
    if (length === 512) break;
    result += character;
    length++;
  }
  return result;
}

export class ProblemError extends Error {
  readonly code: ProblemCode;
  readonly detail: string | undefined;
  readonly errors: readonly FieldError[] | undefined;
  readonly headers: Record<string, string> | undefined;
  readonly extensions: Readonly<Record<string, unknown>> | undefined;
  readonly effectStatus: 'not_applicable' | 'not_applied' | undefined;

  constructor(
    code: ProblemCode,
    options: {
      detail?: string;
      errors?: readonly FieldError[];
      headers?: Record<string, string>;
      effectStatus?: 'not_applicable' | 'not_applied';
      extensions?: Readonly<Record<string, unknown>>;
    } = {},
  ) {
    super(options.detail ?? PROBLEMS[code].title);
    this.name = 'ProblemError';
    this.code = code;
    this.detail = options.detail === undefined ? undefined : truncateDetail(options.detail);
    this.errors = options.errors;
    this.headers = options.headers;
    this.effectStatus = options.effectStatus;
    this.extensions = options.extensions;
  }
}

// The owner sent a write but lost the response. Only that transport knows
// whether a caller must reuse the same key until the effect is confirmed.
let lostReply: ProblemError | undefined;
export function lostCommandReplyError(): ProblemError {
  return lostReply ??= new ProblemError('internal_error');
}
export function isLostCommandReply(error: unknown): boolean {
  return lostReply !== undefined && error === lostReply;
}

export type AdmissionRefusalDetails = Readonly<{
  lane: 'normal' | 'reserved' | 'bearer';
  stage: 'entry' | 'return' | 'capacity_check' | 'owner_readiness' | 'continuation';
  reason: 'lane_queue_full' | 'shared_queue_full' | 'deadline' | 'displaced';
}>;

/** A named admission decision carries enough context to log without formatting a stack. */
export class AdmissionRefusal extends ProblemError {
  constructor(readonly admission: AdmissionRefusalDetails) {
    super('overloaded', { headers: { 'retry-after': '1' } });
  }
}
