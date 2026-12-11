import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { newId } from '../../src/route/route.ts';
import { itemFacts } from '../../src/semantic/item.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import type { Population } from '../support/growth.ts';

const at = '2020-01-01T00:00:00.000Z';
const property = 'schema:character';

// Preserve the two real leading keys even if the command assigned a derived ID.
const later = (route: number) => 'ffffffff' + newId(route).slice(8);

export function references(route: number, characterId: string, sourceRoute: number) {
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
        order_key: 'zzzz' + id,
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

export function adjustReferenceCount(route: number, characterId: string): NonNullable<Population['finish']> {
  return async (admin, { from, to }) => {
    await admin.query(
      `UPDATE semantic.inbound_link_count SET value=value+$3::int
              WHERE route=$1 AND subject_id=$2 AND property='schema:character'
                AND filter_value='00000000-0000-0000-0000-000000000000'`,
      [route, characterId, to - from],
    );
  };
}
