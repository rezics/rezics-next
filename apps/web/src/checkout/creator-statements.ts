import type { KernelClient } from '@rezics/client';
import { notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { freshPrivateRequest, prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { locales } from '../paraglide/runtime.js';
import {
  isCreatorStatementId,
  statementDetailSearch,
  statementSearch,
  type StatementSearch,
} from './creator-statement-search';
import {
  STATEMENT_PAGE_SIZE,
  nextCursor,
  validLine,
  validStatement,
  type CreatorLinesData,
  type CreatorStatementCurrentRead,
  type CreatorStatementData,
  type CreatorStatementsAddress,
  type CreatorStatementsCurrentRead,
  type CreatorStatementsData,
  type StatementFailure,
} from './creator-statement-admission';

type PreparedRead<T> = { sessionSubject: string | null; page: T };

function nativeStatementSearch(value: unknown): StatementSearch {
  const search = statementSearch(object(value));
  if (search.cursorMalformed) throw notFound();
  return search;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw notFound();
  return value as Record<string, unknown>;
}

function detailInput(value: unknown): { id: string; cursor?: string } {
  const input = object(value);
  if (!isCreatorStatementId(input.id)) throw notFound();
  return { id: input.id, ...nativeStatementSearch(input) };
}

function failure(status: number, problem: unknown, paginated = false): StatementFailure {
  if (status === 401 || status === 403 || status === 404) return { kind: 'denied' };
  // Only the API that consumed a cursor can reject it. A point-read failure must
  // never discard the as-yet unread line page or the list return address.
  const code = problem && typeof problem === 'object' && 'code' in problem ? problem.code : null;
  if (paginated && status === 400 && code === 'invalid_cursor') return { kind: 'error' };
  if (paginated && status === 409 && code === 'stale_cursor') return { kind: 'stale' };
  return { kind: 'unavailable' };
}

async function prepareStatementRead(request: Request, sessionEnv: Partial<SessionEnv>) {
  if (await prepareSession(request, sessionEnv)) return null;
  const authorization = viewerCredential(request);
  const subject = request.headers.has('authorization') ? null : sessionSubject(request) || null;
  if (!authorization || !subject?.trim() || !/^Bearer \S+$/.test(authorization)) return null;
  return { authorization, subject };
}

/** One native owner-self page. No creator selector, earnings calculation or per-row reads. */
async function loadStatementsBody(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: StatementSearch,
): Promise<PreparedRead<CreatorStatementsData>> {
  let subject: string | null = null;
  const finish = (page: CreatorStatementsData) => ({ sessionSubject: subject, page });
  try {
    const query = nativeStatementSearch(input);
    const prepared = await prepareStatementRead(request, sessionEnv);
    if (!prepared) return finish({ kind: 'denied' });
    const { authorization } = prepared;
    subject = prepared.subject;
    const result = await client.payoutStatements.get({
      query: { limit: STATEMENT_PAGE_SIZE, ...query },
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
    if (result.error) return finish(failure(result.status, result.error.value, true));
    const page = result.data;
    if (
      !page ||
      !Array.isArray(page.payoutStatements) ||
      page.payoutStatements.length > STATEMENT_PAGE_SIZE ||
      !page.payoutStatements.every((row) => validStatement(row) && row.creatorAccountId === subject) ||
      !nextCursor(page.next)
    )
      return finish({ kind: 'unavailable' });
    return finish({ kind: 'ready', payoutStatements: page.payoutStatements, next: page.next });
  } catch {
    return finish({ kind: 'unavailable' });
  }
}

/** The native point read and lines route each enforce current creator equality and permission. */
async function loadStatementBody(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: { id: string; cursor?: string },
): Promise<PreparedRead<CreatorStatementData>> {
  let subject: string | null = null;
  const finish = (page: CreatorStatementData) => ({ sessionSubject: subject, page });
  try {
    const { id, ...query } = detailInput(input);
    const prepared = await prepareStatementRead(request, sessionEnv);
    if (!prepared) return finish({ kind: 'denied' });
    const { authorization } = prepared;
    subject = prepared.subject;
    const api = client.payoutStatements({ statementId: id });
    const result = await api.get({
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
    if (result.error) return finish(failure(result.status, result.error.value));
    const statement = result.data?.statement;
    if (!statement || !validStatement(statement) || statement.id !== id || statement.creatorAccountId !== subject)
      return finish({ kind: 'unavailable' });
    let lines: CreatorLinesData;
    try {
      const result = await api.lines.get({
        query: { limit: STATEMENT_PAGE_SIZE, ...query },
        headers: { authorization },
        fetch: { cache: 'no-store', redirect: 'manual' },
      });
      if (result.error) {
        lines = failure(result.status, result.error.value, true);
        // A permission change between the two reads must conceal the entire inspector.
        if (lines.kind === 'denied') return finish(lines);
      } else {
        const page = result.data;
        // Unrelated line provenance cannot certify this current inspector.
        if (page && Array.isArray(page.lines) && page.lines.some((line) => !validLine(line, statement)))
          return finish({ kind: 'unavailable' });
        lines =
          page && Array.isArray(page.lines) && page.lines.length <= STATEMENT_PAGE_SIZE && nextCursor(page.next)
            ? { kind: 'ready', lines: page.lines, next: page.next }
            : { kind: 'unavailable' };
      }
    } catch {
      lines = { kind: 'unavailable' };
    }
    return finish({ kind: 'ready', statement, lines });
  } catch {
    return finish({ kind: 'unavailable' });
  }
}

function currentListInput(value: unknown) {
  const input = object(value);
  if (!locales.some((locale) => locale === input.locale)) throw notFound();
  return { locale: String(input.locale), ...nativeStatementSearch(input) };
}

function currentDetailInput(value: unknown) {
  const input = object(value);
  const list = currentListInput(input);
  const detail = detailInput(input);
  const search = statementDetailSearch(input);
  if (search.fromMalformed) throw notFound();
  return { ...list, ...detail, ...(search.from ? { from: search.from } : {}) };
}

export const readCreatorStatementsCurrent = createServerFn({ method: 'GET' })
  .validator(currentListInput)
  .handler(async ({ data }): Promise<CreatorStatementsCurrentRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    setResponseHeader('x-robots-tag', 'noindex, nofollow');
    const requested: CreatorStatementsAddress = { kind: 'list', locale: data.locale, cursor: data.cursor ?? null };
    try {
      const result = await loadStatementsBody(
        kernelClient(data.locale),
        freshPrivateRequest(getRequest()),
        env as Partial<SessionEnv>,
        data,
      );
      return { ...result, requested };
    } catch {
      return { sessionSubject: null, requested, page: { kind: 'unavailable' } };
    }
  });

export const readCreatorStatementCurrent = createServerFn({ method: 'GET' })
  .validator(currentDetailInput)
  .handler(async ({ data }): Promise<CreatorStatementCurrentRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    setResponseHeader('x-robots-tag', 'noindex, nofollow');
    const requested: CreatorStatementsAddress = {
      kind: 'detail',
      locale: data.locale,
      id: data.id,
      cursor: data.cursor ?? null,
      from: data.from ?? null,
    };
    try {
      const result = await loadStatementBody(
        kernelClient(data.locale),
        freshPrivateRequest(getRequest()),
        env as Partial<SessionEnv>,
        data,
      );
      return { ...result, requested };
    } catch {
      return { sessionSubject: null, requested, page: { kind: 'unavailable' } };
    }
  });
