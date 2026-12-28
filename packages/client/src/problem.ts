import {
  FIELD_ERROR_CODES,
  PROBLEMS,
  PROBLEM_TYPE_BASE,
  problemEffects,
  type ProblemCode,
  type ProblemDocument,
} from '@rezics/operations/problem';

/** Extension values stay untrusted until the operation's own decoder validates them. */
export type KernelProblem = ProblemDocument & Readonly<Record<string, unknown>>;

export type KernelFailure =
  | { kind: 'problem'; status: number; problem: KernelProblem; retryAfter: string | null }
  | { kind: 'http'; status: number; retryAfter: string | null }
  | { kind: 'malformed'; status: number | null; retryAfter: string | null }
  | { kind: 'transport'; status: null; retryAfter: null };

export class PlatformClosedError extends Error {
  static readonly serializedMessage = 'rezics-platform-closed';

  constructor(
    readonly status: number,
    readonly problem: unknown,
    readonly failure?: KernelFailure,
  ) {
    super(PlatformClosedError.serializedMessage);
    this.name = 'PlatformClosedError';
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validProblem(body: unknown, status: number): body is KernelProblem {
  if (!record(body) || typeof body.code !== 'string' || !Object.hasOwn(PROBLEMS, body.code)) return false;
  const code = body.code as ProblemCode;
  const definition = PROBLEMS[code];
  if (
    status !== definition.status ||
    body.status !== status ||
    body.type !== PROBLEM_TYPE_BASE + code ||
    body.title !== definition.title ||
    body.retryable !== definition.retryable ||
    !problemEffects(code).some((effect) => effect === body.effect_status) ||
    typeof body.request_id !== 'string' ||
    !body.request_id.trim()
  )
    return false;
  if (code === 'realm_last_owner') return Object.keys(body).length === 7;
  if (
    'detail' in body &&
    (typeof body.detail !== 'string' || body.detail.length > 1024 || [...body.detail].length > 512)
  )
    return false;
  return (
    !('errors' in body) ||
    (Array.isArray(body.errors) &&
      body.errors.length <= 16 &&
      body.errors.every(
        (issue: unknown) =>
          record(issue) &&
          Object.keys(issue).length === 2 &&
          typeof issue.pointer === 'string' &&
          /^(?:\/(?:[^~/]|~[01])*)*$/.test(issue.pointer) &&
          FIELD_ERROR_CODES.some((code) => code === issue.code),
      ))
  );
}

/** Pass a failed Eden result or a rejected request. An HTTP status alone never establishes a command effect. */
export function decodeKernelFailure(result: unknown): KernelFailure {
  if (result instanceof PlatformClosedError && result.failure) return result.failure;
  if (result instanceof SyntaxError) return { kind: 'malformed', status: null, retryAfter: null };
  // Eden synthesizes status 503 when fetch rejects. Its error.value can be anything the transport threw.
  if (!record(result) || !(result.response instanceof Response) || !result.response.status)
    return { kind: 'transport', status: null, retryAfter: null };
  const { status, headers } = result.response;
  const retryAfter = headers.get('retry-after');
  if (headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/problem+json')
    return { kind: 'http', status, retryAfter };
  if (
    result.status === status &&
    record(result.error) &&
    result.error.status === status &&
    validProblem(result.error.value, status)
  )
    return { kind: 'problem', status, retryAfter, problem: result.error.value };
  return { kind: 'malformed', status, retryAfter };
}

/** Native Retry-After is a minimum delay, never a schedule for another request. */
export function parseRetryAfterDeadline(value: string | null, now: number): number | undefined {
  if (!value?.trim()) return;
  const text = value.trim();
  if (!/^\d+$/.test(text) && !/^[A-Za-z]{3}/.test(text)) return;
  const at = /^\d+$/.test(text) ? now + Number(text) * 1000 : Date.parse(text);
  return Number.isFinite(at) && at <= 8.64e15 ? Math.max(now, at) : undefined;
}

export function retryAfterSeconds(value: string | null): number | undefined {
  const now = Date.now();
  const at = parseRetryAfterDeadline(value, now);
  return at && at > now ? Math.ceil((at - now) / 1000) : undefined;
}
