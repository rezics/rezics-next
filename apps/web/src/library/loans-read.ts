import type { KernelClient, Loan, LoanMutation, LoanPage, LoanWrite } from '@rezics/client';
import { isPlatformClosedError, isPlatformClosedProblem, PlatformClosedError } from '../session/reading-policy';
import type { SessionEnv } from '../session/client';
import { prepareSession, viewerCredential } from '../session/request';
import { loanAddressId, loanCalendarDay, type LoansFilters } from './loans-query';

export type LoanWriteFailure = {
  ok: false;
  reason: 'closed' | 'conflict' | 'forbidden' | 'invalid' | 'unavailable';
};
export type LoanSaved = { ok: true; loan: Loan; boundary: LoanMutation['boundary'] };
export type LoanWriteResult = LoanSaved | LoanWriteFailure;
export type LoansPageData = LoansFilters & {
  signedIn: boolean;
  requestedCursor: string | null;
  inventoryState?: 'forbidden' | 'unavailable' | 'expired';
  boundary: LoanPage['boundary'] | null;
  items: LoanPage['items'];
  next: string | null;
  csrfToken?: string | null;
};
export type ExactLoanResult =
  | { state: 'ready'; item: LoanPage['items'][number]; boundary: LoanPage['boundary'] }
  | { state: 'forbidden' | 'unavailable' | 'closed' };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function problemBody(error: unknown): unknown {
  return isRecord(error) && 'value' in error ? error.value : undefined;
}

function counterpartyName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  let scalars = 0;
  let visible = false;
  for (const scalar of value) {
    const code = scalar.codePointAt(0)!;
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f) || (code >= 0xd800 && code <= 0xdfff)) return undefined;
    if (++scalars > 300) return undefined;
    if (!/\s/u.test(scalar)) visible = true;
  }
  return scalars >= 1 && visible ? value : undefined;
}

function writeHeaders(authorization: string, idempotencyKey: string) {
  return { authorization, 'idempotency-key': JSON.stringify(idempotencyKey) } as {
    authorization: string;
    'idempotency-key': string;
  };
}

export function writeLoanFailure(status: number | undefined, error: unknown): LoanWriteFailure {
  const body = problemBody(error);
  if (isPlatformClosedProblem(status, body)) return { ok: false, reason: 'closed' };
  if (status === 409) return { ok: false, reason: 'conflict' };
  if (status === 400 || status === 422) return { ok: false, reason: 'invalid' };
  if (status === 401 || status === 403) return { ok: false, reason: 'forbidden' };
  return { ok: false, reason: 'unavailable' };
}

async function bearer(request: Request, sessionEnv: Partial<SessionEnv>): Promise<string | LoanWriteFailure> {
  if (await prepareSession(request, sessionEnv)) return { ok: false, reason: 'forbidden' };
  const authorization = viewerCredential(request);
  if (!authorization) return { ok: false, reason: 'forbidden' };
  return authorization;
}

function parseCreate(input: unknown): (LoanWrite & { idempotencyKey: string }) | undefined {
  if (!isRecord(input)) return undefined;
  const copyId = typeof input.copyId === 'string' && uuid.test(input.copyId) ? input.copyId : undefined;
  const copyRevision =
    typeof input.copyRevision === 'number' && Number.isSafeInteger(input.copyRevision) && input.copyRevision >= 1
      ? input.copyRevision
      : undefined;
  const direction = input.direction === 'lent' || input.direction === 'borrowed' ? input.direction : undefined;
  const startedOn = loanCalendarDay(input.startedOn);
  const dueOn = Object.hasOwn(input, 'dueOn')
    ? input.dueOn === null || input.dueOn === ''
      ? null
      : loanCalendarDay(input.dueOn)
    : undefined;
  const idempotencyKey =
    typeof input.idempotencyKey === 'string' && uuid.test(input.idempotencyKey) ? input.idempotencyKey : undefined;
  const name =
    isRecord(input.counterparty) && input.counterparty.kind === 'name'
      ? counterpartyName(input.counterparty.name)
      : undefined;
  if (!copyId || copyRevision === undefined || !direction || !startedOn || !idempotencyKey || !name) return undefined;
  if (Object.hasOwn(input, 'dueOn') && dueOn === undefined) return undefined;
  return {
    copyId,
    copyRevision,
    direction,
    counterparty: { kind: 'name', name },
    startedOn,
    ...(dueOn === undefined ? {} : { dueOn }),
    idempotencyKey,
  };
}

function parseRevisionOperand(input: Record<string, unknown>) {
  const loanId = typeof input.loanId === 'string' && uuid.test(input.loanId) ? input.loanId : undefined;
  const revision =
    typeof input.revision === 'number' && Number.isSafeInteger(input.revision) && input.revision >= 1
      ? input.revision
      : undefined;
  const idempotencyKey =
    typeof input.idempotencyKey === 'string' && uuid.test(input.idempotencyKey) ? input.idempotencyKey : undefined;
  if (!loanId || revision === undefined || !idempotencyKey) return undefined;
  return { loanId, revision, idempotencyKey };
}

function parseRevisioned(input: unknown) {
  if (!isRecord(input)) return undefined;
  const operand = parseRevisionOperand(input);
  const day = loanCalendarDay(input.dueOn ?? input.returnedOn);
  return operand && day ? { ...operand, day } : undefined;
}

export async function loadLoansPage(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: LoansFilters & { cursor?: string; limit?: number; copyIds?: readonly string[] },
): Promise<LoansPageData> {
  const refused = await prepareSession(request, sessionEnv);
  const authorization = refused ? null : viewerCredential(request);
  const { filter, direction, dueThrough, cursor } = input;
  const predicates = { filter, ...(direction ? { direction } : {}), ...(dueThrough ? { dueThrough } : {}) };
  const provenance = { ...predicates, requestedCursor: cursor ?? null };
  if (!authorization) return { signedIn: false, ...provenance, boundary: null, items: [], next: null };
  try {
    const selected = input.copyIds ? new Set(input.copyIds) : null;
    const limit = selected?.size ?? input.limit ?? (filter === 'history' ? 50 : 20);
    const query = {
      ...predicates,
      ...(cursor ? { cursor } : {}),
      ...(selected ? { copyIds: [...selected].join(',') } : {}),
      limit,
    };
    const result = await client['copy-loans'].get({
      query,
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
    const body = problemBody(result.error);
    if (isPlatformClosedProblem(result.status, body))
      return { signedIn: true, ...provenance, inventoryState: 'unavailable', boundary: null, items: [], next: null };
    if (result.status === 401 || result.status === 403)
      return { signedIn: true, ...provenance, inventoryState: 'forbidden', boundary: null, items: [], next: null };
    if (
      cursor &&
      isRecord(body) &&
      ((result.status === 400 && body.code === 'invalid_cursor') ||
        (result.status === 409 && body.code === 'stale_cursor'))
    )
      return { signedIn: true, ...provenance, inventoryState: 'expired', boundary: null, items: [], next: null };
    if (result.status === 400 || result.status === 409)
      return { signedIn: true, ...provenance, inventoryState: 'unavailable', boundary: null, items: [], next: null };
    if (result.error || !result.data)
      return { signedIn: true, ...provenance, inventoryState: 'unavailable', boundary: null, items: [], next: null };
    if (
      result.data.filter !== filter ||
      result.data.boundary?.calendar !== 'gregorian' ||
      result.data.boundary.zone !== 'UTC' ||
      !loanCalendarDay(result.data.boundary.today) ||
      (selected && result.data.nextCursor !== null) ||
      result.data.items.some(({ loan, copy }) => {
        if (loan.viewer?.state !== 'owner' || copy?.id !== loan.copyId) return true;
        if (selected && !selected.delete(loan.copyId)) return true;
        if (direction && loan.direction !== direction) return true;
        if (loan.state === 'voided')
          return filter !== 'history' || loan.returnedOn !== null || !loanCalendarDay(loan.voidedOn);
        if (loan.state === 'returned')
          return filter !== 'history' || loan.voidedOn !== undefined || !loanCalendarDay(loan.returnedOn);
        if (
          filter !== 'open' ||
          loan.returnedOn !== null ||
          loan.voidedOn !== undefined ||
          !['due', 'overdue', 'undated'].includes(loan.state)
        )
          return true;
        if (!dueThrough) return false;
        const dueOn = loanCalendarDay(loan.dueOn);
        return !dueOn || dueOn > dueThrough;
      })
    )
      return { signedIn: true, ...provenance, inventoryState: 'unavailable', boundary: null, items: [], next: null };
    return {
      signedIn: true,
      ...provenance,
      boundary: result.data.boundary,
      items: result.data.items,
      next: result.data.nextCursor,
    };
  } catch (error) {
    if (isPlatformClosedError(error) || error instanceof PlatformClosedError)
      return { signedIn: true, ...provenance, inventoryState: 'unavailable', boundary: null, items: [], next: null };
    throw error;
  }
}

/** One owner-scoped point read through the installed native client. */
export async function loadExactLoan(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  id: unknown,
): Promise<ExactLoanResult> {
  const loanId = loanAddressId(id);
  if (!loanId) return { state: 'unavailable' };
  try {
    const authorization = await bearer(request, sessionEnv);
    if (typeof authorization !== 'string') return { state: 'forbidden' };
    const result = await client['copy-loans']({ loanId }).get({
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual', signal: request.signal },
    });
    if (isPlatformClosedProblem(result.status, problemBody(result.error))) return { state: 'closed' };
    if (result.status === 401 || result.status === 403 || result.status === 404) return { state: 'forbidden' };
    const { item, boundary } = result.data ?? {};
    if (
      result.error ||
      item?.loan?.id !== loanId ||
      item.loan.viewer?.state !== 'owner' ||
      item.copy?.id !== item.loan.copyId ||
      boundary?.calendar !== 'gregorian' ||
      boundary.zone !== 'UTC' ||
      !loanCalendarDay(boundary.today)
    )
      return { state: 'unavailable' };
    const { loan } = item;
    const closed = loan.state === 'returned' || loan.state === 'voided';
    if (
      (closed && (loan.actions?.extend?.allowed !== false || loan.actions?.return?.allowed !== false)) ||
      (loan.state === 'returned' && (!loanCalendarDay(loan.returnedOn) || loan.voidedOn !== undefined)) ||
      (loan.state === 'voided' && (!loanCalendarDay(loan.voidedOn) || loan.returnedOn !== null)) ||
      (!closed &&
        (!['due', 'overdue', 'undated'].includes(loan.state) ||
          loan.returnedOn !== null ||
          loan.voidedOn !== undefined ||
          typeof loan.actions?.return?.allowed !== 'boolean' ||
          typeof loan.actions?.extend?.allowed !== 'boolean'))
    )
      return { state: 'unavailable' };
    return { state: 'ready', item, boundary };
  } catch (error) {
    if (isPlatformClosedError(error) || error instanceof PlatformClosedError) return { state: 'closed' };
    return { state: 'unavailable' };
  }
}

export async function submitLoan(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: unknown,
): Promise<LoanWriteResult> {
  const draft = parseCreate(input);
  if (!draft) return { ok: false, reason: 'invalid' };
  try {
    const authorization = await bearer(request, sessionEnv);
    if (typeof authorization !== 'string') return authorization;
    const { idempotencyKey, ...body } = draft;
    const result = await client['copy-loans'].post(body, { headers: writeHeaders(authorization, idempotencyKey) });
    if (result.error || !result.data?.loan) return writeLoanFailure(result.status, result.error);
    if (result.data.loan.copyId !== draft.copyId || result.data.loan.viewer.state !== 'owner')
      return { ok: false, reason: 'unavailable' };
    return { ok: true, loan: result.data.loan, boundary: result.data.boundary };
  } catch (error) {
    if (isPlatformClosedError(error) || error instanceof PlatformClosedError) return { ok: false, reason: 'closed' };
    throw error;
  }
}

export async function extendLoan(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: unknown,
): Promise<LoanWriteResult> {
  const draft = parseRevisioned(input);
  if (!draft) return { ok: false, reason: 'invalid' };
  try {
    const authorization = await bearer(request, sessionEnv);
    if (typeof authorization !== 'string') return authorization;
    const result = await client['copy-loans']({ loanId: draft.loanId }).patch(
      { revision: draft.revision, dueOn: draft.day },
      { headers: writeHeaders(authorization, draft.idempotencyKey) },
    );
    if (result.error || !result.data?.loan) return writeLoanFailure(result.status, result.error);
    return { ok: true, loan: result.data.loan, boundary: result.data.boundary };
  } catch (error) {
    if (isPlatformClosedError(error) || error instanceof PlatformClosedError) return { ok: false, reason: 'closed' };
    throw error;
  }
}

export async function returnLoan(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: unknown,
): Promise<LoanWriteResult> {
  const draft = parseRevisioned({
    ...(isRecord(input) ? input : {}),
    returnedOn: isRecord(input) ? input.returnedOn : undefined,
  });
  if (!draft) return { ok: false, reason: 'invalid' };
  try {
    const authorization = await bearer(request, sessionEnv);
    if (typeof authorization !== 'string') return authorization;
    const result = await client['copy-loans']({ loanId: draft.loanId }).return.post(
      { revision: draft.revision, returnedOn: draft.day },
      { headers: writeHeaders(authorization, draft.idempotencyKey) },
    );
    if (result.error || !result.data?.loan) return writeLoanFailure(result.status, result.error);
    return { ok: true, loan: result.data.loan, boundary: result.data.boundary };
  } catch (error) {
    if (isPlatformClosedError(error) || error instanceof PlatformClosedError) return { ok: false, reason: 'closed' };
    throw error;
  }
}

export async function voidLoan(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: unknown,
): Promise<LoanWriteResult> {
  const draft = isRecord(input) ? parseRevisionOperand(input) : undefined;
  if (!draft || draft.revision > 2_147_483_647) return { ok: false, reason: 'invalid' };
  try {
    const authorization = await bearer(request, sessionEnv);
    if (typeof authorization !== 'string') return authorization;
    const result = await client['copy-loans']({ loanId: draft.loanId }).void.post(
      { revision: draft.revision },
      { headers: writeHeaders(authorization, draft.idempotencyKey) },
    );
    if (result.error || !result.data?.loan) return writeLoanFailure(result.status, result.error);
    const { loan, boundary } = result.data;
    if (
      loan.id !== draft.loanId ||
      loan.revision !== draft.revision + 1 ||
      loan.state !== 'voided' ||
      loan.returnedOn !== null ||
      !loanCalendarDay(loan.voidedOn)
    )
      return { ok: false, reason: 'unavailable' };
    return { ok: true, loan, boundary };
  } catch (error) {
    if (isPlatformClosedError(error) || error instanceof PlatformClosedError) return { ok: false, reason: 'closed' };
    throw error;
  }
}
