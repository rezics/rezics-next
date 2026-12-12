import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { bundledDigest } from '@rezics/definitions/bundled';
import { tupleRoute } from '../../../src/content/imported-contract.ts';
import { newId, partitionOf, routeOf } from '../../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/definitions.ts';
import { statementSlotId } from '../../../src/semantic/item.ts';
import { assertGrowthAccessPaths, type GrowthReport, type Population } from '../../support/growth.ts';
import { citedValue, listRouteKey, type ListPresentationFixture } from './list-presentation-fixture.ts';

export function assertListGrowthPaths(report: GrowthReport) {
  // Every observed native relation participates, including negative/reread/Access/failed work.
  const relations = [
    ...new Set(report.samples.flatMap((sample) => sample.repetitions.flatMap((cost) => Object.keys(cost.relations)))),
  ];
  assertGrowthAccessPaths(report.name, report.samples, relations);
  for (const sample of report.samples) {
    for (const backends of sample.backendRepetitions) expect(new Set(backends).size).toBeLessThanOrEqual(1);
    expect(sample.cost.plans).toBeGreaterThan(0);
  }
  console.info(`GROWTH_SAMPLES ${JSON.stringify(report)}`);
}

export function listFactsPopulation(f: Pick<ListPresentationFixture, 'accounts'>, anchor: string): Population {
  return unrelatedFacts(f, anchor, {
    name: 'list-facts-native-neighborhood',
    type: 'schema:Book',
    property: 'schema:wordCount',
    value: () => ({ amount: '+1', unit: '1' }),
    source: 'list_growth',
    prefix: 'unrelated',
  });
}

/** Only background rows are synthetic. The native APIs supply the measured facts. */
export function unrelatedFacts(
  f: Pick<ListPresentationFixture, 'accounts'>,
  anchor: string,
  facts: {
    name: string;
    type: string;
    property: string;
    value: (subject: string) => unknown;
    source: string;
    prefix: string;
  },
): Population {
  const { name, type, property, value, source, prefix } = facts;
  return {
    name,
    hotPartition: partitionOf(routeOf(anchor)!),
    hotShare: 1,
    rows({ route, ordinal }) {
      const subject = newId(route),
        candidate = newId(route),
        transaction = randomUUID();
      const slot = statementSlotId(subject, property);
      const external_id = `${prefix}-${ordinal}`;
      return {
        'semantic.subject': [
          {
            route,
            subject_id: subject,
            type,
            current_release: bundledDigest,
            recorded_transaction_id: transaction,
          },
        ],
        'semantic.revision': [
          {
            route,
            subject_id: subject,
            revision: 1,
            kind: 'create',
            release: bundledDigest,
            recorded_transaction_id: transaction,
          },
          {
            route,
            subject_id: subject,
            revision: 2,
            kind: 'propose',
            release: bundledDigest,
            recorded_transaction_id: randomUUID(),
          },
        ],
        'semantic.candidate': [
          {
            route,
            subject_id: subject,
            candidate_id: candidate,
            slot_id: slot,
            property,
            rank: 'normal',
            statement: { ...citedValue(property, value(subject)), qualifiers: [], rank: 'normal' },
            release: bundledDigest,
            revision: 2,
            origin: 'proposal',
            view_order: 0,
          },
        ],
        'semantic.fact': [
          {
            route,
            subject_id: subject,
            slot_id: slot,
            log_seq: 1,
            kind: 'statement',
            property,
            operation: 'expand',
            body: {},
            recorded_transaction_id: transaction,
          },
        ],
        'semantic.adoption': [
          {
            route,
            subject_id: subject,
            slot_id: slot,
            context_id: GLOBAL_CONTEXT,
            head: 1,
            mode: 'replace',
            selection: [],
            revision: 2,
          },
        ],
        'access.account': [
          { route, account_id: newId(route), kind: 'actor', state: 'active', transaction_id: transaction },
        ],
        'access.resource_grant': [
          {
            route,
            resource_id: subject,
            subject_id: f.accounts.reader,
            action: 'subject:read',
            valid: '(,)',
            transaction_id: transaction,
          },
        ],
        'editorial.write_basis': [
          {
            partition_no: partitionOf(route),
            transaction_id: transaction,
            epoch: 1,
            position: ordinal + 1,
            principal_kind: 'account',
            principal_id: f.accounts.editor,
            client_id: 'web',
          },
        ],
        'content.source_fences': [
          {
            route: tupleRoute(listRouteKey, source, external_id),
            source,
            external_id,
            field_group: 'facts',
            taken_down: false,
            security_revision: 1,
          },
        ],
      };
    },
  };
}
