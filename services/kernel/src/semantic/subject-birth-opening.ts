import { shiftSqlParameters } from '../database/pg-parameters.ts';
import type { Pool } from 'pg';
import type { checkSubjectInput } from '@rezics/definitions/validate';
import { currentCommand, bindSubjectOpening, type CommandTransaction } from '../command/command.ts';
import type { subjectBirthInstall } from '../command/subject-installation.ts';
import { jsonParameter } from '../database/json.ts';
import { memoizedValue } from '../memoized.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { Resource } from '../request/access.ts';
import { creationDeclares } from '../access/parent-creation.ts';
import { nativeFactStore } from './adapters/fact-store.ts';
import { resolvedSemanticDomain } from './adapters/registry.ts';
import { accountAgentId, AccountAgentWriteDeniedError } from './agents.ts';
import { revisionResource } from './authorship.ts';
import type { SubjectFactPlan } from './contract/subject-values.ts';
import type { DefinitionReleaseSelection } from './definition-release-read.ts';
import { enrollRevisionErasureSource } from './erasure-producer.ts';
import { isRelationProperty, itemFacts, type Fact } from './item.ts';
import { labelOrderKey } from './link-keys.ts';
import type { LinkChange } from './link-changes.ts';
import type { ItemTypeDetails } from './public-subject-facts.ts';
import { matchesTarget } from './targets.ts';
import insertSubject from './create-subject.sql';
import readTypes from './read-item-types.sql';

export function initialSubjectLabel(facts: readonly Fact[]) {
  const label = facts[0];
  if (
    facts.length === 1 &&
    label?.kind === 'label' &&
    label.operation === 'assert' &&
    label.property === null &&
    label.statement_id === null &&
    label.language &&
    typeof label.body === 'string'
  )
    return { language: label.language, slot: label.slot_id, sequence: label.log_seq, body: label.body };
  return undefined;
}

export function simpleBookFacts(facts: readonly Fact[], selection: DefinitionReleaseSelection) {
  return (
    facts.length <= 256 &&
    facts.some((fact) => fact.kind === 'statement') &&
    facts.every((fact) => {
      if (fact.kind !== 'statement') return true;
      const statement = fact.body as { qualifiers: unknown[]; references: unknown[] };
      const property = selection.release.properties[fact.property!];
      return (
        property &&
        property.datatype !== 'document' &&
        property.disclosure !== 'sourceOrConsent' &&
        !statement.qualifiers.length &&
        !statement.references.length
      );
    })
  );
}

export function birthFields(facts: readonly Fact[], selection: DefinitionReleaseSelection, labels: boolean) {
  return {
    current_facts: facts.filter(
      (fact) => fact.kind !== 'statement' || !isRelationProperty(selection.release, fact.property!),
    ).length,
    current_release: selection.baseDigest ?? selection.digest,
    canonical_book_labels: labels
      ? jsonParameter(
          facts
            .filter((fact) => fact.kind === 'label' && fact.operation === 'assert')
            .map(({ language, slot_id, log_seq, body }) => ({ language, slot_id, log_seq, body })),
        )
      : null,
  };
}

type Opened = {
  plan: SubjectFactPlan | undefined;
  facts: readonly Fact[];
  incarnation: string;
  details: Map<string, ItemTypeDetails>;
  named: { id: string; type: string; order: string } | undefined;
};
const allocated = new WeakMap<CommandTransaction, Opened>();
export function openedSubject(tx: CommandTransaction) {
  return allocated.get(tx);
}

/** Send the exact target key observed at this receipt miss. Only the
 * committed, independently witnessed receipt can later spare the holder
 * writer. Links still validates the current target at inverse delivery. */
export function prepareBirthHolder(
  tx: CommandTransaction,
  install: NonNullable<ReturnType<typeof subjectBirthInstall>>,
  subject: string,
  changes: readonly LinkChange[],
) {
  const named = allocated.get(tx)?.named;
  const [edge] = changes;
  if (
    !named ||
    changes.length !== 1 ||
    !edge?.relation ||
    !edge.present ||
    !edge.project_outbound ||
    edge.target !== named.id ||
    edge.outbound_order !== 'name' ||
    edge.context_id !== undefined ||
    edge.suppressed ||
    edge.source_type !== 'schema:Book' ||
    edge.filter_value !== '00000000-0000-0000-0000-000000000000'
  )
    return;
  const { partition, transactionId } = currentCommand(tx);
  install.operations.initialHolder = () =>
    tx.query({
      name: 'semantic_prepare_birth_holder_v1',
      text: 'SELECT semantic.prepare_birth_holder($1, $2, $3, $4, $5, $6)',
      values: [partition, transactionId, subject, named.id, named.order, named.type],
    });
}

// Keep one type expansion per verified release. The range belongs to the
// immutable definition. Target IDs, visibility and actual types stay live.
const lastRange = new WeakMap<
  DefinitionReleaseSelection['release'],
  { targets: readonly string[]; types: readonly string[] }
>();

/** Only a receipt miss can reach this scalar subquery. A mapped original
 * needs the real terminal protocol. Invalid or cross-home target groups go
 * through normal validation without any preliminary write. The insert still
 * checks the original agent and allocates its own native Source set incarnation.
 */
export function planBookBirth(
  body: object,
  pool: Pool,
  target: Resource,
  item: unknown,
  selection: DefinitionReleaseSelection,
  checked: ReturnType<typeof checkSubjectInput>,
) {
  const domain = resolvedSemanticDomain(pool);
  if (
    (domain &&
      (domain.ports.facts.initializeIdentity !== nativeFactStore().initializeIdentity ||
        domain.ports.facts.writeFacts !== nativeFactStore().writeFacts)) ||
    checked.targets.length > 256
  )
    return;
  const ids = [...new Set(checked.targets.map((t) => t.id))];
  const routes = ids.map((id) => routeOf(id)!);
  if (routes.some((route) => route === null)) return;
  const home = partitionOf(routes[0] ?? target.route);
  if (routes.some((route) => partitionOf(route) !== home)) return;
  const type = 'schema:Book';
  const plan = domain?.subjects.plan({
    subjectId: target.id,
    item,
    type,
    release: selection.release,
    releaseDigest: selection.digest,
  });
  const facts = plan?.facts ?? itemFacts(target.id, item, type, selection.release);
  if (facts.length === 1 && facts[0]?.kind === 'label') {
    if (ids.length || initialSubjectLabel(facts)?.language !== 'en') return;
  } else if (!simpleBookFacts(facts, selection) || facts.some((fact) => fact.property === 'wdt:P155')) return;
  let choices: string[] | undefined;
  const valid = Object.fromEntries(
    ids.map((id) => {
      const ranges = checked.targets.filter((t) => t.id === id);
      const single = ranges.length === 1 ? ranges[0]!.targets : undefined;
      const prior = single && lastRange.get(selection.release);
      if (prior && prior.targets === single) return [id, prior.types];
      choices ??= Object.keys(selection.release.types);
      const types = choices.filter((candidate) =>
        ranges.every((t) => matchesTarget(selection.release, candidate, t.targets)),
      );
      if (single && Object.isFrozen(single)) lastRange.set(selection.release, { targets: single, types });
      return [id, types];
    }),
  );
  const ranges = JSON.stringify(valid);
  if (ranges.length > 65_536) return;
  const fields = birthFields(facts, selection, true);
  // This probe is part of the existing one-home target observation. Only
  // nominate a single foreign target and never inline a wide label set.
  const namedRoute = ids.length === 1 && home !== partitionOf(target.route) ? routes[0]! : null;
  const targetValues = readTypes['~standard'].query.encode({ partition_no: home, routes, subject_ids: ids });
  const prefix = [target.route, target.id, ids.length, ranges, partitionOf(target.route), namedRoute];
  // Both compiled statements have fixed arity. Only their SQL is reusable.
  const sql = memoizedValue(planBookBirth, () => {
    const visible = shiftSqlParameters(readTypes.sql.trim().replace(/;$/, ''), prefix.length, targetValues.length);
    const birth = shiftSqlParameters(
      insertSubject.sql.trim().replace(/;$/, ''),
      prefix.length + targetValues.length,
      insertSubject.params.length,
    );
    return `WITH visible AS MATERIALIZED (${visible})
    SELECT CASE WHEN $1::integer / 16 = $5::integer AND NOT EXISTS (
      SELECT FROM semantic.identity_epoch_mapping
      WHERE route=$1::integer AND original=$2::uuid
    ) AND (SELECT count(*) FROM visible)=$3::integer
      AND NOT EXISTS (SELECT FROM visible
        WHERE agent_account_id IS NOT NULL OR NOT coalesce(($4::jsonb -> id) ? type, false))
    THEN json_build_object(
      'birth', (SELECT row_to_json(b) FROM (${birth}) b),
      'targets', (SELECT coalesce(json_agg(row_to_json(v)), '[]') FROM visible v),
      'labels', CASE WHEN $6::integer IS NOT NULL THEN (
        SELECT CASE WHEN count(*) BETWEEN 1 AND 8 AND sum(octet_length(body::text))<=8192
                    THEN jsonb_object_agg(language,body) END
        FROM (SELECT language,body FROM semantic.current_label_fact
              WHERE route=$6 AND subject_id=(SELECT id::uuid FROM visible LIMIT 1) LIMIT 9) labels
      ) END
    ) END`;
  });
  bindSubjectOpening(body, (tx, receipt) => {
    const command = currentCommand(tx);
    const actor = command.basis?.actorAccountId;
    if (
      !actor ||
      command.partition !== partitionOf(target.route) ||
      resolvedSemanticDomain(pool) !== domain ||
      !creationDeclares(tx, target) ||
      !creationDeclares(tx, revisionResource(target.id, 1))
    )
      return;
    const agent = accountAgentId(actor);
    if (target.id === agent || ids.includes(agent)) return;
    const input = insertSubject['~standard'].query.encode({
      ...fields,
      type,
      route: target.route,
      subject_id: target.id,
      check_agent_for_actor: actor,
      transaction_id: command.transactionId,
      source: null,
      source_set_home: command.partition,
    });
    return {
      sql,
      values: [...prefix, ...targetValues, ...input],
      enroll: () => enrollRevisionErasureSource(tx, target.route, target.id, 1, true, receipt, true),
      accept(json) {
        const { birth, targets, labels } = JSON.parse(json) as {
          birth: { denied: boolean; source_incarnation: string };
          targets: Array<{ id: string; type: string; agent_account_id: null; agent_verified: boolean }>;
          labels: Record<string, string> | null;
        };
        if (birth.denied === true) throw new AccountAgentWriteDeniedError(target.id);
        if (birth.denied !== false || typeof birth.source_incarnation !== 'string' || targets.length !== ids.length)
          throw new TypeError('Invalid opening Subject result');
        const details = new Map<string, ItemTypeDetails>();
        for (const row of targets) {
          if (row.agent_account_id !== null || !ids.includes(row.id)) throw new TypeError('Unexpected Subject target');
          details.set(row.id, { type: row.type, agentAccountId: null, agentVerified: row.agent_verified });
        }
        const sole = targets[0];
        const named =
          labels && sole && namedRoute !== null
            ? { id: sole.id, type: sole.type, order: labelOrderKey(labels) }
            : undefined;
        allocated.set(tx, { plan, facts, incarnation: birth.source_incarnation, details, named });
      },
    };
  });
}
