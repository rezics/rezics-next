import type { Pool } from 'pg';
import type { checkSubjectInput } from '@rezics/definitions/validate';
import { currentCommand, type CommandTransaction } from '../command/command.ts';
import { bindSubjectOpening } from '../command/subject-opening.ts';
import { jsonParameter } from '../database/json.ts';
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
import type { ItemTypeDetails } from './public-subject-facts.ts';
import { matchesTarget } from './targets.ts';
import insertSubject from './create-subject.sql';
import readTypes from './read-item-types.sql';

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
  revision: number;
  details: Map<string, ItemTypeDetails>;
};
const allocated = new WeakMap<CommandTransaction, Opened>();
export function openedSubject(tx: CommandTransaction) {
  return allocated.get(tx);
}

function statement(sql: string, offset: number) {
  return sql
    .trim()
    .replace(/;$/, '')
    .replace(/\$(\d+)\b/g, (_, n: string) => '$' + (offset + Number(n)));
}

/** Only a receipt miss can reach this scalar subquery. A mapped original
 * needs the real terminal protocol. Invalid or cross-home target groups go
 * through normal validation without any preliminary write. The insert still
 * checks the original agent and allocates its own native Source revision.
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
  if (!simpleBookFacts(facts, selection) || facts.some((fact) => fact.property === 'wdt:P155')) return;
  const choices = Object.keys(selection.release.types);
  const valid = Object.fromEntries(
    ids.map((id) => {
      const ranges = checked.targets.filter((t) => t.id === id);
      return [
        id,
        choices.filter((candidate) => ranges.every((t) => matchesTarget(selection.release, candidate, t.targets))),
      ];
    }),
  );
  const ranges = JSON.stringify(valid);
  if (ranges.length > 65_536) return;
  const fields = birthFields(facts, selection, true);
  const targetValues = readTypes['~standard'].query.encode({ partition_no: home, routes, subject_ids: ids });
  const sql = `WITH visible AS MATERIALIZED (${statement(readTypes.sql, 5)})
    SELECT CASE WHEN $1::integer / 16 = $5::integer AND NOT EXISTS (
      SELECT FROM semantic.identity_epoch_mapping
      WHERE route=$1::integer AND original=$2::uuid
    ) AND (SELECT count(*) FROM visible)=$3::integer
      AND NOT EXISTS (SELECT FROM visible
        WHERE agent_account_id IS NOT NULL OR NOT coalesce(($4::jsonb -> id) ? type, false))
    THEN json_build_object(
      'birth', (SELECT row_to_json(b) FROM (${statement(insertSubject.sql, 5 + targetValues.length)}) b),
      'targets', (SELECT coalesce(json_agg(row_to_json(v)), '[]') FROM visible v)
    ) END`;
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
      values: [target.route, target.id, ids.length, ranges, command.partition, ...targetValues, ...input],
      enroll: () => enrollRevisionErasureSource(tx, target.route, target.id, 1, true, receipt, true),
      accept(json) {
        const { birth, targets } = JSON.parse(json) as {
          birth: { denied: boolean; source_revision: number };
          targets: Array<{ id: string; type: string; agent_account_id: null; agent_verified: boolean }>;
        };
        if (birth.denied === true) throw new AccountAgentWriteDeniedError(target.id);
        if (
          birth.denied !== false ||
          !Number.isSafeInteger(birth.source_revision) ||
          birth.source_revision < 1 ||
          targets.length !== ids.length
        )
          throw new TypeError('Invalid opening Subject result');
        const details = new Map<string, ItemTypeDetails>();
        for (const row of targets) {
          if (row.agent_account_id !== null || !ids.includes(row.id)) throw new TypeError('Unexpected Subject target');
          details.set(row.id, { type: row.type, agentAccountId: null, agentVerified: row.agent_verified });
        }
        allocated.set(tx, { plan, facts, revision: birth.source_revision, details });
      },
    };
  });
}
