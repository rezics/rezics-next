import { expect } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { readAgentVerificationWorkflowRequest } from '../../../src/access/agent-verification.ts';
import type { createKernel } from '../../../src/http/kernel.ts';
import { actionCatalogue, IDEMPOTENCY_HEADER } from '../../../src/http/request.ts';
import { bootstrapGovernance } from '../../../src/access/bootstrap-governance.ts';
import { LIFECYCLE_ACTIONS } from '../../../src/access/lifecycle.ts';
import type { ActionCatalogue } from '../../../src/request/access.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/definitions.ts';
import { newId, routeOf } from '../../../src/route/route.ts';
import { accountToken } from '../../support/admitted-access.ts';

export type Seeded = { id: string; handle: string; kind: 'actor' | 'organization'; displayName: string };

export function verificationActions(mounted: ActionCatalogue) {
  const actions = new Map(mounted);
  for (const [action, value] of LIFECYCLE_ACTIONS) actions.set(action, value);
  actions.set('account:manage', { anonymous: false });
  return actions;
}

export async function claimHandle(pool: Pool, account: Seeded) {
  const handleRoute = createHash('sha256').update(account.handle).digest().readUInt16BE(0);
  await pool.query(
    `INSERT INTO access.handle_claim(route,normalized_handle,account_id,state,transaction_id)
    VALUES($1,$2,$3,'active',$3)`,
    [handleRoute, account.handle, account.id],
  );
}

export async function grantManager(pool: Pool, route: number, accountId: string, managerId: string) {
  await pool.query(
    `INSERT INTO access.resource_grant(route, resource_id, subject_id, action, valid, transaction_id)
     VALUES ($1, $2, $3, 'account:manage', '(,)', $3)`,
    [route, accountId, managerId],
  );
}

/** The caller owns setup, mounting, work delivery and teardown. Resolve the live pool and kernel at call time. */
export function verificationFixture(
  pool: () => Pool,
  kernel: () => ReturnType<typeof createKernel>,
  accountRoute: number,
) {
  const links = [{ label: 'Website', url: 'https://example.test/profile' }];

  async function seedAccount(
    handle: string,
    options: { kind?: 'actor' | 'organization'; automatedBy?: string; route?: number; displayName?: string } = {},
  ): Promise<Seeded> {
    const route = options.route ?? accountRoute;
    const id = newId(route);
    const kind = options.kind ?? 'actor';
    const displayName = options.displayName ?? handle.replaceAll('_', ' ');
    await pool().query(
      `INSERT INTO access.account
      (route, account_id, kind, handle, display_name, state, operator_account_id, transaction_id)
     VALUES ($1, $2, $3, $4, $5, 'active', $6, $2)`,
      [route, id, kind, handle, displayName, options.automatedBy ?? null],
    );
    if (kind === 'actor') {
      await pool().query(
        `INSERT INTO access.resource_grant(route, resource_id, subject_id, action, valid, transaction_id)
       VALUES ($1, $2, $2, 'account:update', '(,)', $2),
              ($1, $2, $2, 'account:read', '(,)', $2)`,
        [route, id],
      );
    }
    return { id, handle, kind, displayName };
  }

  async function accountState(id: string) {
    const { rows } = await pool().query(
      `SELECT agent_verified, agent_subject_id::text, agent_verification_receipt_id::text,
            pending_agent_subject_id::text, pending_agent_receipt_id::text
     FROM access.account WHERE route=$1 AND account_id=$2`,
      [routeOf(id), id],
    );
    return rows[0];
  }

  function credentials(account: Seeded, scopes = [...actionCatalogue(kernel()).keys(), 'account:manage', 'gate:any']) {
    return { accountId: account.id, clientId: 'agent-verification-test', scopes };
  }

  function bearer(account: Seeded, scopes?: string[]) {
    return accountToken(credentials(account, scopes));
  }

  async function request(
    account: Seeded,
    subject: string,
    token: string,
    body: { statement?: string; links?: typeof links } = {},
  ) {
    return post(`/v1/accounts/${account.id}:requestVerification`, token, {
      subject,
      statement: body.statement ?? `I represent ${account.handle}`,
      links: body.links ?? links,
    });
  }

  async function get(path: string, token?: string) {
    const response = await kernel().handle(
      new Request(`https://kernel.test${path}`, {
        ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}),
      }),
    );
    return { response, body: (await response.json()) as Record<string, any> };
  }

  async function post(path: string, token: string | undefined, body?: unknown, idempotencyKey: string = randomUUID()) {
    const headers: Record<string, string> = { [IDEMPOTENCY_HEADER]: JSON.stringify(idempotencyKey) };
    if (token) headers.authorization = `Bearer ${token}`;
    const init: RequestInit = { method: 'POST', headers };
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const response = await kernel().handle(new Request(`https://kernel.test${path}`, init));
    return { response, body: (await response.json()) as Record<string, any> };
  }

  async function openVerification(staff: Seeded) {
    await bootstrapGovernance(pool(), staff.id);
    await pool().query(
      `INSERT INTO access.resource_grant(route, resource_id, subject_id, action, valid, transaction_id)
     VALUES (0, $1, $2, 'subject:create', '(,)', $2)
     ON CONFLICT DO NOTHING`,
      [GLOBAL_CONTEXT, staff.id],
    );
    const opened = await post('/v1/platform/exposure/agent_verification:open', await bearer(staff));
    expect(opened.response.status).toBe(200);
  }

  async function approveVerification(account: Seeded, subject: string, token: string, reviewer: Seeded) {
    const applied = await request(account, subject, token);
    expect(applied.response.status).toBe(201);
    const requestId = applied.body.verificationRequest.id as string;
    const approved = await post(`/v1/verification-requests/${requestId}:approve`, await bearer(reviewer), {});
    expect(approved.response.status).toBe(200);
    const decision = await readAgentVerificationWorkflowRequest(pool(), requestId);
    if (!decision?.decisionReceiptId) throw new Error('Approved verification has no decision receipt');
    expect(decision).toMatchObject({ id: requestId, accountId: account.id, catalogueSubjectId: subject });
    return { ...decision, receiptId: decision.decisionReceiptId };
  }

  return {
    links,
    seedAccount,
    accountState,
    credentials,
    bearer,
    request,
    get,
    post,
    openVerification,
    approveVerification,
  };
}
