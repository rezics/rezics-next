import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { IsDateTime } from 'typebox/format';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';
import { curie } from './subject-preview.ts';
import { checkNext } from './subject-navigation.ts';
import { confirmed, requireReview, reviewHash, reviewSha256, unknownReceipt } from './subject-review.ts';

const address = t.Object({ subjectId: id, candidate: id, propertyId: curie }, closed);
type Address = Static<typeof address>;
const change = t.Object({ ...address.properties, ...confirmed, reviewSha256 }, closed);

async function lifecycle(host: AgentContext, input: Address) {
  const { subjectId, candidate, propertyId } = input;
  const response = await host
    .kernel()
    .subjects({ id: subjectId })
    .candidates({ candidate })
    .lifecycle.get({
      query: { property: propertyId },
    });
  const current = result(response);
  if (
    response.status !== 200 ||
    current.viewer !== 'account' ||
    current.subject !== subjectId ||
    current.candidate !== candidate ||
    current.property !== propertyId ||
    (current.state !== 'available' && current.state !== 'deleted') ||
    typeof current.selected !== 'boolean'
  )
    throw new AgentError('Exact contribution lifecycle unavailable.');
  const { actions, state, selected } = current;
  const operation = state === 'deleted' ? 'statement.restore_deleted' : 'statement.delete';
  const name = state === 'deleted' ? 'subject_restore' : 'subject_withdraw';
  const available =
    actions?.state === 'available' &&
    Array.isArray(actions.operations) &&
    actions.operations.length <= 2 &&
    actions.operations.every((action) => action === 'delete' || action === 'restore');
  const allowed = available && actions.operations.includes(state === 'deleted' ? 'restore' : 'delete');
  return {
    ...input,
    state,
    globalSelected: selected,
    authority: !available ? 'unavailable' : allowed ? 'allowed' : 'denied',
    action:
      allowed && host.toolsFor(operation).includes(name)
        ? { tool: name, input: { ...input, reviewSha256: reviewHash(host, operation, input) } }
        : null,
  };
}

async function changeContribution(
  host: AgentContext,
  operation: 'statement.delete' | 'statement.restore_deleted',
  { key, reviewSha256, subjectId, propertyId, candidate }: Static<typeof change>,
) {
  const input = { subjectId, propertyId, candidate };
  requireReview(host, operation, input, reviewSha256);
  // Replay the reviewed command directly. Its first delivery may already have changed the available actions.
  const endpoint = host.kernel().subjects({ id: subjectId }).candidates({ candidate });
  const deleted = operation === 'statement.delete';
  const response = deleted
    ? await endpoint.delete(undefined, command(key))
    : await endpoint.$restoreDeleted.post({}, command(key));
  const receipt = result(response);
  if (
    response.status !== 200 ||
    Object.keys(receipt).length !== 3 ||
    receipt.subject !== subjectId ||
    receipt.candidate !== candidate ||
    receipt.deleted !== deleted
  )
    unknownReceipt();
  const current = await lifecycle(host, input).catch(() => null);
  return {
    ...input,
    deleted,
    effect: 'applied',
    current,
    retryRead: current ? null : { tool: 'subject_proposal_lifecycle', input },
  };
}

export function subjectLifecycleTools(host: AgentContext) {
  return [
    tool(
      'subject_withdrawn',
      'Read one private page of this account’s withdrawn proposals. A retention date alone grants no restoration. Pass next unchanged after empty pages too.',
      t.Object({ cursor: t.Optional(t.String({ minLength: 1, maxLength: 8192 })) }, closed),
      async (query) => {
        const page = result(
          await host
            .kernel()
            .accounts({ accountId: host.account() })
            .catalogue['withdrawn-proposals'].get({ query: { ...query, limit: 20 } }),
        );
        checkNext(page.next, query.cursor, 8192);
        if (
          page.proposals.length > 20 ||
          new Set(page.proposals.map((item) => item.candidate)).size !== page.proposals.length
        )
          throw new AgentError('Unexpected withdrawn proposals.');
        return {
          items: page.proposals.map(({ subject, property, candidate, subjectLabel, deletedAt, purgeAfter }) => {
            const input = { subjectId: subject, propertyId: property, candidate };
            if (
              !Value.Check(address, input) ||
              !(subjectLabel === null || typeof subjectLabel === 'string') ||
              !IsDateTime(deletedAt) ||
              !IsDateTime(purgeAfter) ||
              Date.parse(purgeAfter) <= Date.parse(deletedAt)
            )
              throw new AgentError('Invalid withdrawn proposal.');
            return {
              ...input,
              subjectLabel,
              deletedAt,
              purgeAfter,
              inspect: host.toolsFor('statement.read_lifecycle').includes('subject_proposal_lifecycle')
                ? { tool: 'subject_proposal_lifecycle', input }
                : null,
            };
          }),
          next: page.next && { cursor: page.next },
        };
      },
      { access: 'private', operations: ['statement.list_owned_withdrawn'] },
    ),
    tool(
      'subject_proposal_lifecycle',
      'Check one contribution and its current Global selection. Only a native action for the original author and a matching host grant can offer withdrawal or restoration. Review the exact action with the user.',
      address,
      (input) => lifecycle(host, input),
      { access: 'private', operations: ['statement.read_lifecycle'] },
    ),
    ...(host.canAccess('publish')
      ? [
          tool(
            'subject_withdraw',
            'Withdraw this exact reviewed contribution after explicit confirmation. Editorial history and independent decisions remain. A confirmed change with missing readback needs a read only.',
            change,
            (input) => changeContribution(host, 'statement.delete', input),
            { access: 'discard', operations: ['statement.delete', 'statement.read_lifecycle'] },
          ),
        ]
      : []),
    tool(
      'subject_restore',
      'Restore this exact reviewed contribution after explicit confirmation. Kernel checks retention and authority again. Restoration alone cannot select a candidate.',
      change,
      (input) => changeContribution(host, 'statement.restore_deleted', input),
      { access: 'publish', operations: ['statement.restore_deleted', 'statement.read_lifecycle'] },
    ),
  ];
}
