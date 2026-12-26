import type { Source } from '@rezics/definitions/bulk';
import { GrantDeniedError } from '../access/resource-access-errors.ts';
import type { CommandTransaction } from '../command/command.ts';
import type { AccountActor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { readFences } from '../content/source-fences.ts';
import { StaleEditorialHeadError } from './contract/definition-values.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL } from './contract/subject-values.ts';
import { sourceTuple } from './fences.ts';
import { SubjectInputError } from './item.ts';
import type { Adoption } from './slots.ts';
import current from './book-count-maintenance-current.sql';
import latest from './book-count-maintenance-decision.sql';
import owner from './book-count-maintenance-owner.sql';

export const MAINTAIN_WORD_COUNT = 'subject.maintain_word_count';
export type WordCountMaintenance = {
  action: 'start' | 'update' | 'stop';
  source: Source;
  expected: { head: number; candidate: string; sourceRevision: string } | null;
  statement: unknown;
};

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function revision(value: unknown): number {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,15}(?![\s\S])/.test(value) || !Number.isSafeInteger(Number(value)))
    throw new SubjectInputError([{ pointer: '/source/record_revision', code: 'invalid_format' }]);
  return Number(value);
}

/** The released statement validator still owns the quantity, holder and reference shapes. */
export function checkMaintenanceInput({ source, action, expected, statement }: WordCountMaintenance) {
  const next = revision(source.record_revision);
  if ((action === 'start') !== (expected === null) || (action === 'stop') !== (statement === null))
    throw new SubjectInputError([{ pointer: '/action', code: 'invalid_format' }]);
  if (expected) {
    const previous = revision(expected.sourceRevision);
    if (action === 'stop' ? next !== previous : next <= previous) throw new StaleEditorialHeadError();
  }
  if (action === 'stop') return;
  const url = `https://www.wikidata.org/wiki/${source.external_id}?oldid=${source.record_revision}`;
  if (
    !record(statement) ||
    (statement.qualifiers !== undefined && (!Array.isArray(statement.qualifiers) || statement.qualifiers.length)) ||
    !Array.isArray(statement.references) ||
    !statement.references.some(
      (reference) =>
        record(reference) &&
        Array.isArray(reference.parts) &&
        reference.parts.some(
          (part) =>
            record(part) &&
            record(part.property) &&
            part.property.id === 'schema:url' &&
            record(part.value) &&
            part.value.type === 'value' &&
            part.value.content === url,
        ),
    )
  )
    throw new SubjectInputError([{ pointer: '/statement', code: 'unsupported' }]);
}

// Current authorization and source eligibility apply even when Core can return a saved receipt.
export async function requireMaintenanceOwner(
  tx: CommandTransaction,
  options: { actor: AccountActor; subject: string; routeKey: Uint8Array },
  source: Source,
) {
  const { actor, subject, routeKey } = options;
  const tuple = sourceTuple(routeKey, source);
  const actorRoute = routeOf(actor.accountId);
  if (actorRoute === null || actor.requestedBy !== null || tuple.route !== routeOf(subject)) throw new GrantDeniedError();
  const claim = await owner.run(tx, {
    route: tuple.route,
    subject_id: subject,
    source: source.source,
    external_id: source.external_id,
    converter: source.converter_revision,
    actor: actor.accountId,
    actor_route: actorRoute,
    client_id: actor.clientId,
  });
  if (!claim?.initial_revision || !claim.initial_digest || (await readFences(tx, [tuple]))[0]?.takenDown !== false)
    throw new GrantDeniedError();
  if (
    revision(source.record_revision) < revision(claim.initial_revision) ||
    (source.record_revision === claim.initial_revision && source.digest !== claim.initial_digest)
  )
    throw new StaleEditorialHeadError();
}

/** Only a receipt miss may compare against the previous head. A successful retry already advanced it. */
export async function requireManagedSelection(
  tx: CommandTransaction,
  input: WordCountMaintenance,
  options: { subject: string; actor: AccountActor },
  slot: string,
  adoption: Adoption | null,
) {
  const { subject, actor } = options;
  const { source, expected } = input;
  const target = { route: routeOf(subject)!, subject_id: subject, slot_id: slot, context_id: GLOBAL };
  const decision = await latest.run(tx, target);
  if (!decision) throw new StaleEditorialHeadError();
  if (!expected) {
    if (adoption || decision.decision !== null || (decision.first_operation && decision.first_operation !== 'expand'))
      throw new StaleEditorialHeadError();
    return;
  }
  if (
    !adoption ||
    adoption.head !== expected.head ||
    adoption.selection[0]?.candidate !== expected.candidate ||
    adoption.revision !== decision.decision
  )
    throw new StaleEditorialHeadError();
  const row = await current.run(tx, {
    ...target,
    revision: adoption.revision,
    candidate_id: expected.candidate,
    actor: actor.accountId,
    client_id: actor.clientId,
  });
  const prior = row?.source as Source | undefined;
  if (
    prior?.source !== source.source ||
    prior.external_id !== source.external_id ||
    prior.field_group !== 'facts' ||
    prior.converter_revision !== source.converter_revision ||
    prior.record_revision !== expected.sourceRevision ||
    (input.action === 'stop' && prior.digest !== source.digest)
  )
    throw new StaleEditorialHeadError();
}
