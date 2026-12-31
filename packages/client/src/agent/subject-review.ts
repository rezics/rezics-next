import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { catalogueBytes, catalogueDigest } from '@rezics/definitions/contract';
import { Type as t } from 'typebox';
import { AgentError, id, type AgentContext } from './runtime.ts';

export const confirmed = { key: id, permissionConfirmed: t.Literal(true) };
export const reviewSha256 = t.String({ pattern: '^[0-9a-f]{64}$' });

// A digest detects a changed request across hosts. The host and Kernel independently authorize every call.
export function reviewHash(host: AgentContext, operation: string, input: object) {
  return catalogueDigest(catalogueBytes({ origin: host.origin(), account: host.account(), operation, input })).slice(
    'sha256:'.length,
  );
}

export function requireReview(host: AgentContext, operation: string, input: object, digest: string) {
  if (reviewHash(host, operation, input) !== digest)
    throw new AgentError('The reviewed change or account changed. Review the exact request again.', {
      code: 'review_changed',
      next: 'review_state',
    });
}

export function unknownReceipt(): never {
  throw new AgentError('Unverified receipt. Reconcile or retry only the identical command and key.', {
    code: 'unverified_receipt',
    effect_status: 'unknown',
    next: 'reconcile',
  });
}

// Keep every evidence dependency mandatory. Only the enrichments can be absent on a paired host.
export function reviewOperations(host: AgentContext, required: string[], includeContext = false) {
  return [
    ...required,
    ...(includeContext && host.allows('context.get') ? ['context.get'] : []),
    ...(host.allows('viewer_actions.read') ? ['viewer_actions.read'] : []),
  ];
}

// A Subject grant cannot authorize the Context. Match both the action and the mounted operation.
export async function editorialActions(host: AgentContext, context: string, subjectId?: string) {
  const unavailable = { state: 'unavailable' as const, inspection: 'unavailable' as const, operations: [] as string[] };
  if (!host.allows('viewer_actions.read')) return unavailable;
  try {
    const requested = [{ type: 'semantic.context', id: context }];
    if (subjectId) requested.push({ type: 'semantic.subject', id: subjectId });
    const response = await host.kernel().viewerActions.post({ resources: requested });
    const resources = response.data?.resources;
    if (response.status !== 200 || !resources || resources.length !== requested.length) return unavailable;
    const component = (type: string, id: string) => {
      const matches = resources.filter((resource) => resource.id === id && resource.type === type);
      const resource = matches[0];
      if (matches.length !== 1 || !resource || !('viewerActions' in resource)) return null;
      const entries = resource.viewerActions;
      if (
        !Array.isArray(entries) ||
        entries.length > 64 ||
        entries.some(
          ({ action, operations }) =>
            typeof action !== 'string' ||
            !Array.isArray(operations) ||
            operations.length > 256 ||
            operations.some((operation) => typeof operation !== 'string'),
        ) ||
        entries.reduce((count, entry) => count + entry.operations.length, 0) > 256
      )
        return null;
      return entries;
    };
    const subject = subjectId ? component('semantic.subject', subjectId) : null;
    const inspection = !subjectId
      ? 'not_requested'
      : !subject
        ? 'unavailable'
        : subject.some(
              ({ action, operations }) => action === 'subject:read' && operations.includes('subject.list_candidates'),
            )
          ? 'allowed'
          : 'denied';
    const actions = component('semantic.context', context);
    if (!actions) return { ...unavailable, inspection };
    const operations = new Set<string>();
    for (const { action, operations: mounted } of actions) {
      for (const operation of mounted) {
        if (
          (action === 'context:accept' &&
            (operation === 'subject.accept_candidate' || operation === 'subject.reject_candidate')) ||
          (action === 'context:adopt' && operation === 'subject.adopt') ||
          (action === 'statement:propose' &&
            context === PAGE_GLOBAL_CONTEXT &&
            (operation === 'subject.propose' || operation === 'subject.terms'))
        )
          operations.add(operation);
      }
    }
    return { state: 'available' as const, inspection, operations: [...operations] };
  } catch {
    return unavailable;
  }
}
