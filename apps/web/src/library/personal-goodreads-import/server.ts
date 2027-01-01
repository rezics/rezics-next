import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { hasKernelOrigin, kernelClient } from '../../kernel/client';
import { MediaProblem } from '../../media/kernel';
import type { SessionEnv } from '../../session/client';
import { isDependencyUnavailableError } from '../../session/unavailable';
import { prepareExpectedReader, validExpectedReader, type ExpectedReader } from '../../session/expected-reader';
import { goodreadsNative, type GoodreadsRequest } from './native';
import { GOODREADS_CSV_BYTES, GOODREADS_MAX_ROWS, GOODREADS_PAGE_SIZE, GOODREADS_TOKEN_LIMIT } from './limits';

function invalid(): never {
  throw new Error('Invalid Goodreads import request');
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function token(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > GOODREADS_TOKEN_LIMIT) return invalid();
  return value;
}

function edition(id: unknown): string {
  if (typeof id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(id)) return invalid();
  return id;
}

function validate(input: unknown): GoodreadsRequest & ExpectedReader {
  if (!validExpectedReader(input) || !('kind' in input) || !('body' in input) || !record(input.body)) return invalid();
  const { body, expectedReader, expectedCredential } = input;
  const reader = { expectedReader, expectedCredential };
  switch (input.kind) {
    case 'preview': {
      const { csv, after = -1 } = body;
      if (
        typeof csv !== 'string' ||
        csv.length === 0 ||
        csv.length > GOODREADS_CSV_BYTES ||
        new TextEncoder().encode(csv).byteLength > GOODREADS_CSV_BYTES ||
        typeof after !== 'number' ||
        !Number.isInteger(after) ||
        after < -1 ||
        after >= GOODREADS_MAX_ROWS
      )
        return invalid();
      return { ...reader, kind: 'preview', body: { csv, after } };
    }
    case 'status':
      return { ...reader, kind: 'status', body: { targetId: edition(body.targetId) } };
    case 'review': {
      const { rowToken, state } = body;
      const targetId = edition(body.targetId);
      if (typeof state !== 'string' || !/^[a-z][a-z0-9_.-]{0,63}$/u.test(state)) return invalid();
      return { ...reader, kind: 'review', body: { rowToken: token(rowToken), targetId, state } };
    }
    case 'apply': {
      if (!Array.isArray(body.rows) || !body.rows.length || body.rows.length > GOODREADS_PAGE_SIZE) return invalid();
      const rows = body.rows.map((row: unknown) => {
        if (!record(row)) return invalid();
        return { reviewToken: token(row.reviewToken) };
      });
      return { ...reader, kind: 'apply', body: { rows } };
    }
    default:
      return invalid();
  }
}

// Preview is a native read. Its POST envelope keeps the file and reader credential out of URLs.
export const callGoodreadsImport = createServerFn({ method: 'POST' })
  .validator(validate)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    if (!hasKernelOrigin()) return { kind: 'refused' as const, status: 503 };
    try {
      const request = getRequest();
      const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, data);
      if (!authorization) return { kind: 'refused' as const, status: 403 };
      return goodreadsNative(kernelClient(), authorization, data, request.signal);
    } catch (error) {
      if (isDependencyUnavailableError(error)) return { kind: 'uncertain' as const };
      if (error instanceof MediaProblem && error.problem.status < 500)
        return { kind: 'refused' as const, status: error.problem.status };
      throw error;
    }
  });
