import {
  InteractiveAdmissionSchema,
  InteractiveCoverRequestSchema,
  InteractiveCoverSchema,
  interactiveBodyLimit,
  interactiveOperations,
  type InteractiveAdmission,
  type InteractiveLaunch,
  type InteractiveOperation,
} from '@rezics/operations/interactive-post';
import { Value } from 'typebox/value';
import { problemCode } from '../../kernel/problem-code.ts';
import { directKernelFetch } from '../../kernel/direct-fetch.ts';
import { dependencyUnavailable, notFound, problem } from '../../media/kernel.ts';
import { readBoundedJson } from '../../security/bounded-body.ts';

const invalid = (status = 400) => problem(status, 'invalid_request', 'Invalid Request');

async function post(
  origin: string,
  authorization: string,
  op: InteractiveOperation | 'admission' | 'cover',
  body: unknown,
  signal: AbortSignal,
  key?: string,
) {
  signal.throwIfAborted();
  const headers = new Headers({ 'content-type': 'application/json', authorization });
  if (key) headers.set('idempotency-key', key);
  const response = await directKernelFetch(fetch)(new URL('/v1/interactive-posts/' + op, origin), {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  });
  const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (type !== 'application/json' && (response.ok || type !== 'application/problem+json')) {
    await response.body?.cancel();
    throw dependencyUnavailable();
  }
  return response;
}

export async function input(request: Request, op: InteractiveOperation | 'launch' | 'cover') {
  if (
    request.headers.has('content-encoding') ||
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    throw invalid(415);
  try {
    const body = await readBoundedJson(request, interactiveBodyLimit(op));
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch (error) {
    throw invalid(error instanceof RangeError ? 413 : 400);
  }
  throw invalid();
}

export async function interactiveApi(request: Request, origin: string, authorization: string, operation: string) {
  // The private admission decision includes an R2 locator. It has no site proxy route.
  if (!Object.hasOwn(interactiveOperations, operation)) throw notFound();
  const op = operation as InteractiveOperation;
  const key = request.headers.get('idempotency-key');
  if (interactiveOperations[op] === 'write' && !key) throw invalid();
  if (key !== null && !/^"(?:[\x20-\x21\x23-\x5b\x5d-\x7e]|\\["\\]){1,255}"$/.test(key)) throw invalid();
  const response = await post(origin, authorization, op, await input(request, op), request.signal, key ?? undefined);
  const headers = new Headers({
    'cache-control': 'private, no-store',
    'content-type': response.ok ? 'application/json' : 'application/problem+json',
    'x-content-type-options': 'nosniff',
  });
  const retry = response.headers.get('retry-after');
  if (retry) headers.set('retry-after', retry);
  return new Response(response.body, { status: response.status, headers });
}

export async function reviewCover(request: Request, origin: string, authorization: string) {
  const selection = await input(request, 'cover');
  if (!Value.Check(InteractiveCoverRequestSchema, selection)) throw invalid();
  const response = await post(origin, authorization, 'cover', selection, request.signal);
  if (!response.ok) {
    // Preserve the refusal without returning any private location or diagnostic fields.
    const code = problemCode(await readBoundedJson(response, 8192).catch(() => undefined));
    throw problem(response.status, code && /^[a-z_]{1,64}$/.test(code) ? code : 'unavailable', 'Cover Unavailable');
  }
  const decision = await readBoundedJson(response, 2048);
  if (!Value.Check(InteractiveCoverSchema, decision)) throw dependencyUnavailable();
  return decision;
}

export async function admit(
  origin: string,
  authorization: string,
  target: InteractiveLaunch,
  signal: AbortSignal,
): Promise<InteractiveAdmission> {
  const response = await post(origin, authorization, 'admission', target, signal);
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status >= 500) throw dependencyUnavailable();
    if (response.status === 429) throw problem(429, 'rate_limited', 'Too Many Requests');
    throw notFound();
  }
  const value = await readBoundedJson(response, 8192);
  if (
    !Value.Check(InteractiveAdmissionSchema, value) ||
    value.scriptHashes.length + value.styleHashes.length > 48 ||
    !/^i\/[a-f0-9]{2}\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value.key) ||
    value.key.slice(2, 4) !== value.key.slice(-2) ||
    (target.purpose === 'author' && value.packageVersionId !== target.packageVersionId)
  )
    throw dependencyUnavailable();
  return value;
}
