import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { newId, partitionOf } from '../../src/route/route.ts';
import { itemFacts } from '../../src/semantic/item.ts';
import { holderKeys } from '../../src/semantic/link-keys.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { placement, type SeedRange, type SeedTarget } from '../support/growth.ts';

const at = '2020-01-01T00:00:00.000Z';
const property = 'schema:character';

// Preserve the two real leading keys even if the command assigned a derived ID.
const later = (route: number) => 'ffffffff' + newId(route).slice(8);

function references(route: number, characterId: string, sourceRoute: number) {
  const id = later(sourceRoute);
  const transaction = crypto.randomUUID();
  const type = 'schema:Book';
  const facts = itemFacts(
    id,
    {
      labels: { en: 'Z collected works' },
      statements: {
        [property]: [
          {
            property: { id: property },
            value: { type: 'value', content: characterId },
            qualifiers: [],
            references: [],
          },
        ],
      },
    },
    type,
    bundledRelease,
  );
  const row = { route: sourceRoute, subject_id: id, recorded_transaction_id: transaction };
  return {
    'semantic.subject': [{ ...row, type, current_facts: facts.length, current_release: bundledDigest }],
    'semantic.revision': [{ ...row, revision: 1, kind: 'create', release: bundledDigest }],
    'semantic.fact': facts.map((fact) => ({
      ...fact,
      ...row,
      release: fact.kind === 'statement' ? bundledDigest : null,
      relation: fact.kind === 'statement',
    })),
    'semantic.inbound_link': [
      {
        route,
        subject_id: characterId,
        context_id: GLOBAL_CONTEXT,
        property,
        source_subject_id: id,
        statement_id: facts.find(({ kind }) => kind === 'statement')!.statement_id,
        source_revision: 1,
        present: true,
        recorded_transaction_id: transaction,
        source_type: type,
        order_key: holderKeys(facts, type).name,
      },
    ],
  };
}

export function communities(route: number, characterId: string, realmRoute: number, owner: string) {
  const realmId = later(realmRoute);
  const revisionId = newId(realmRoute);
  const realm = {
    route: realmRoute,
    realm_id: realmId,
    visibility: 'public',
    context_id: GLOBAL_CONTEXT,
    created_at: at,
  };
  const key = {
    route: realmRoute,
    realm_id: realmId,
    subject_id: characterId,
    publication_id: newId(realmRoute),
    verdict: 'adopt',
  };
  return {
    'community.realm': [{ ...realm, state: 'active', creator: owner, head_revision_id: revisionId }],
    'community.realm_revision': [
      { ...realm, revision_id: revisionId, predecessor: null, title: 'Later Realm', summary: '', author: owner },
    ],
    'community.publication': [{ ...key, created_at: at, actor: owner }],
    'community.publication_head': [{ ...key, published_at: at }],
    'community.publication_subject_candidate': [{ route, subject_id: characterId, realm_id: realmId }],
  };
}

// Every referenced work needs a revision, a self mapping and a home gate in
// its original creation transaction. Use the same initializer as Subject creation.
export async function seedWorkReferences(
  { admin }: SeedTarget,
  route: number,
  characterId: string,
  { from, to }: SeedRange,
) {
  const population = { name: 'linked Character works', hotPartition: partitionOf(route), hotShare: 1 };
  for (let offset = from; offset < to; offset += 128) {
    const rows = Array.from({ length: Math.min(to - offset, 128) }, (_, i) =>
      references(route, characterId, placement(population, offset + i).route),
    );
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      for (const table of [
        'semantic.subject',
        'semantic.revision',
        'semantic.fact',
        'semantic.inbound_link',
      ] as const) {
        const values = rows.flatMap((batch) => batch[table] as readonly Record<string, unknown>[]);
        const columns = Object.keys(values[0]!).join(',');
        await client.query(
          `INSERT INTO ${table} (${columns}) SELECT ${columns} FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`,
          [JSON.stringify(values)],
        );
        if (table === 'semantic.revision') {
          const initialized = await client.query(
            `SELECT r.subject_id FROM jsonb_populate_recordset(NULL::semantic.revision,$1::jsonb) r
              CROSS JOIN LATERAL semantic.initialize_identity_birth(r.route,r.subject_id) birth
              WHERE birth.status='created' AND birth.source_transaction=r.recorded_transaction_id`,
            [JSON.stringify(values)],
          );
          if (initialized.rowCount !== rows.length) throw new Error('Incomplete work identity creation');
        }
      }
      const counted = await client.query(
        `UPDATE semantic.inbound_link_count SET value=value+$3::int
         WHERE route=$1 AND subject_id=$2 AND property='schema:character'
           AND filter_value='00000000-0000-0000-0000-000000000000'`,
        [route, characterId, rows.length],
      );
      if (counted.rowCount !== 1) throw new Error('Missing credit count for the original work');
      await client.query('COMMIT');
    } catch (cause) {
      await client.query('ROLLBACK');
      throw cause;
    } finally {
      client.release();
    }
  }
}
