import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { AccessSnapshot, Grant } from '../../../accounts/resource-access/model';

export const employee = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000412',
  kind: 'actor',
  state: 'active',
  displayName: 'Mira Alvarez',
  handle: 'mira_atlas',
  automated: false,
  operatorId: null,
} as const;
export const deletedId = '0192f3a0-6c1e-7b2a-9d4e-000000000413';
export const editor = {
  ...employee,
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000414',
  displayName: 'Aki Ono',
  handle: 'aki_books',
};
const identity = { id: deletedId, state: 'deleted', kind: 'actor' };
const profile = {
  ...employee,
  verified: false,
  subject: null,
  bio: null,
  avatar: null,
  links: [],
  publicViews: { posts: true, reviews: false, collections: false, realms: true },
};

export const archive = {
  ...profile,
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000415',
  handle: 'river_atlas_community_archive_and_oral_history',
  displayName: 'River Atlas Community Archive and Oral History Working Group',
  kind: 'organization',
} as const;

function grant(id: string, action: string, valid = '(,)'): Grant {
  return {
    kind: 'direct',
    subject: { kind: 'account', id },
    actions: [action],
    role: null,
    state: 'active',
    valid,
    startsAt: null,
    endsAt: null,
    manageable: true,
  };
}

/** Keep the real routed session and grant editor. Only the Kernel replies are illustrative. */
export function createAccountResponses(staffViewer: string, extraActions: string[] = []) {
  let reinstated = false;
  const receiptId = '0192f3a0-6c1e-7b2a-9d4e-000000000416';
  let archiveReads = 0;
  const reviewer = { ...employee, id: staffViewer, displayName: 'Rina Chen', handle: 'rina' };
  const page: AccessSnapshot = {
    resource: { route: 0, id: PAGE_GLOBAL_CONTEXT, type: 'semantic.context' },
    authority: { accountId: staffViewer, principalId: null, clientId: 'web' },
    roles: [],
    actions: [
      'access:grant',
      'account:suspend',
      'account:reinstate',
      'account:verify_agent',
      'account:read_erasure',
      'gate:agent_verification',
      ...extraActions,
      'context:accept',
      'realm:approve_claim',
      'moderation:read_reports',
      'exposure:manage_read',
      'staff:read_audit',
    ],
    grants: [grant(employee.id, 'moderation:read_reports'), grant(editor.id, 'context:accept')],
    identities: [reviewer, employee, editor],
    next: null,
    mutationState: 'ready',
  };
  return (url: URL, input: RequestInfo | URL, init?: RequestInit): Response | Promise<Response> | undefined => {
    if (url.pathname === '/v1/accounts') {
      const id = url.searchParams.get('ids');
      const handle = url.searchParams.get('handle');
      const accounts = id
        ? [employee, reviewer, editor, identity, archive].filter((item) => item.id === id)
        : [profile, editor, reviewer, archive].filter((item) => item.handle === handle);
      if (handle === archive.handle) archiveReads++;
      if (accounts.length || handle === 'unlisted_reader') return Response.json({ accounts, next: null });
    }
    if (url.pathname.startsWith(`/v1/accounts/${archive.id}/`)) {
      if (archiveReads < 2) return Response.json({ code: 'unavailable' }, { status: 503 });
      if (url.pathname.endsWith('/lifecycleReview'))
        return Response.json({
          account: { id: archive.id, kind: archive.kind, displayName: archive.displayName, handle: archive.handle },
          current: { state: 'active', minimumAuthnEpoch: '1', fenced: false },
          actions: [],
        });
      if (url.pathname.endsWith('/verification'))
        return Response.json({ verificationRequest: null, viewerActions: [] });
      return Response.json({ code: 'not_found' }, { status: 404 });
    }
    if (url.pathname === `/v1/accounts/${employee.id}:reinstate`) {
      const request = new Request(input, init);
      if (request.method !== 'POST' || !request.headers.has('idempotency-key') || reinstated)
        return Response.json({ effect_status: 'not_applied' }, { status: 409 });
      reinstated = true;
      return Response.json({
        reinstatement: { accountId: employee.id, state: 'active', minimumAuthnEpoch: '2', receiptId },
      });
    }
    if (url.pathname === `/v1/accounts/${employee.id}/lifecycleReview`)
      return Response.json({
        account: { id: employee.id, kind: employee.kind, displayName: employee.displayName, handle: employee.handle },
        current: { state: reinstated ? 'active' : 'suspended', minimumAuthnEpoch: '2', fenced: !reinstated },
        actions: reinstated ? [] : [{ action: 'account:reinstate', operationId: 'account.reinstate' }],
      });
    if (url.pathname === `/v1/accounts/${employee.id}/verification`)
      return Response.json({ verificationRequest: null, viewerActions: [] });
    if (url.pathname === `/v1/accounts/${deletedId}/erasureStatus`)
      return Response.json({
        accountId: deletedId,
        state: 'pending',
        at: '2026-10-01T10:00:00.000Z',
        completedAt: null,
        pendingParticipants: ['access'],
        retentionOutstanding: false,
        lateItems: false,
        effectsFrontier: false,
      });
    if (
      url.pathname.startsWith(`/v1/accounts/${deletedId}/`) ||
      url.pathname === `/v1/accounts/${employee.id}/erasureStatus`
    )
      return Response.json({ code: 'not_found' }, { status: 404 });
    if (url.pathname === '/v1/grants' && url.searchParams.get('resourceId') === PAGE_GLOBAL_CONTEXT)
      return Response.json(page);
    if (['/v1/grants', '/v1/grants:revoke', '/v1/grants:change'].includes(url.pathname)) {
      const request = new Request(input, init);
      if (request.method !== 'POST') return;
      return request.json().then((value) => {
        const body = value as {
          resource: { id: string };
          subject: { id: string };
          actions: string[];
          valid: string;
          previous?: { actions: string[]; valid: string };
        };
        if (body.resource.id !== PAGE_GLOBAL_CONTEXT || !page.identities.some((item) => item.id === body.subject.id))
          return Response.json({ code: 'forbidden' }, { status: 403 });
        const previous = body.previous ?? body;
        if (url.pathname !== '/v1/grants')
          page.grants = page.grants.filter(
            (row) =>
              row.subject.kind !== 'account' ||
              row.subject.id !== body.subject.id ||
              row.valid !== previous.valid ||
              !previous.actions.includes(row.actions[0]!),
          );
        if (!url.pathname.endsWith(':revoke'))
          page.grants.push(...body.actions.map((action) => grant(body.subject.id, action, body.valid)));
        return Response.json({ grant: body }, { status: url.pathname.endsWith('/grants') ? 201 : 200 });
      });
    }
  };
}
