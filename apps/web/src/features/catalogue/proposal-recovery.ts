import type { KernelClient } from '@rezics/client';
import { contributionAddressInput } from './contribution-lifecycle';

const pageSize = 20;
const cursorLimit = 8192;
const sessionLimit = 16384;

export type ProposalRecoveryRequest = { cursor?: string; session?: string };
export type WithdrawnProposal = {
  subject: string;
  subjectLabel: string | null;
  candidate: string;
  property: string;
  deletedAt: string;
  purgeAfter: string;
};
export type ProposalRecoveryRead =
  | { kind: 'ready'; proposals: WithdrawnProposal[]; next: string | null; session?: string }
  | { kind: 'denied' | 'invalid' | 'unavailable' };

type WithdrawnProposalsClient = {
  accounts: (params: { accountId: string }) => {
    catalogue: {
      'withdrawn-proposals': {
        get: (options: {
          headers: Record<string, string>;
          query: { limit: number; cursor?: string };
          fetch: Pick<RequestInit, 'cache' | 'credentials' | 'redirect'>;
        }) => Promise<{ status: number; data?: unknown; headers: HeadersInit }>;
      };
    };
  };
};

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

function boundedToken(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= limit && /^[\x21-\x7e]+$/u.test(value);
}

export function proposalRecoveryInput(value: unknown): ProposalRecoveryRequest {
  if (
    !record(value) ||
    Object.keys(value).some((key) => key !== 'cursor' && key !== 'session') ||
    (value.cursor !== undefined && !boundedToken(value.cursor, cursorLimit)) ||
    (value.session !== undefined && !boundedToken(value.session, sessionLimit))
  )
    throw new Error('Invalid proposal recovery request');
  return {
    ...(typeof value.cursor === 'string' ? { cursor: value.cursor } : {}),
    ...(typeof value.session === 'string' ? { session: value.session } : {}),
  };
}

function instant(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 40 &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

function proposal(value: unknown): WithdrawnProposal {
  if (
    !record(value) ||
    (value.subjectLabel !== null && typeof value.subjectLabel !== 'string') ||
    !instant(value.deletedAt) ||
    !instant(value.purgeAfter) ||
    Date.parse(value.deletedAt) >= Date.parse(value.purgeAfter)
  )
    throw new Error('Invalid withdrawn proposal');
  const address = contributionAddressInput({ id: value.subject, candidate: value.candidate, property: value.property });
  return {
    subject: address.id,
    subjectLabel: value.subjectLabel?.trim() ? value.subjectLabel : null,
    candidate: address.candidate,
    property: address.property,
    deletedAt: value.deletedAt,
    purgeAfter: value.purgeAfter,
  };
}

/** Read one owner-bound native page. The payload contains only exact restoration locators and timestamps. */
export async function readWithdrawnProposals(
  client: KernelClient,
  accountId: string,
  authorization: string,
  request: ProposalRecoveryRequest,
): Promise<ProposalRecoveryRead> {
  try {
    const endpoint = (client as unknown as WithdrawnProposalsClient).accounts({ accountId }).catalogue[
      'withdrawn-proposals'
    ];
    const response = await endpoint.get({
      headers: { authorization, ...(request.session ? { 'rezics-session-token': request.session } : {}) },
      query: { limit: pageSize, ...(request.cursor ? { cursor: request.cursor } : {}) },
      fetch: { cache: 'no-store', credentials: 'omit', redirect: 'manual' },
    });
    if (response.status === 401 || response.status === 403 || response.status === 404) return { kind: 'denied' };
    if (response.status === 400 || response.status === 409 || response.status === 422) return { kind: 'invalid' };
    const page = response.data;
    if (
      response.status !== 200 ||
      !record(page) ||
      !Array.isArray(page.proposals) ||
      page.proposals.length > pageSize ||
      (page.next !== null && !boundedToken(page.next, cursorLimit)) ||
      page.next === request.cursor
    )
      return { kind: 'unavailable' };
    const proposals = page.proposals.map(proposal);
    if (new Set(proposals.map((row) => row.candidate)).size !== proposals.length) return { kind: 'unavailable' };
    const session = new Headers(response.headers).get('rezics-session-token') ?? request.session;
    if (session && !boundedToken(session, sessionLimit)) return { kind: 'unavailable' };
    return { kind: 'ready', proposals, next: page.next, ...(session ? { session } : {}) };
  } catch {
    return { kind: 'unavailable' };
  }
}
