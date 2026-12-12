import { randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { GLOBAL_CONTEXT } from '../../../src/semantic/definitions.ts';
import { itemFacts } from '../../../src/semantic/item.ts';
import { newId } from '../../../src/route/route.ts';
import { seed, type GrowthDatabase, type Population, type Row } from '../../support/growth.ts';

const NIL = '00000000-0000-0000-0000-000000000000';
const stmt = (property: string, content: string) => ({ property: { id: property }, value: { type: 'value', content } });

export const subjectPageAxes = ['population', 'noindex', 'history', 'degree'] as const;
type Axis = (typeof subjectPageAxes)[number];

export function subjectPagePopulation(axis: Axis, anchor: string): Population {
  return {
    name: `subject-pages-${axis}`,
    hotPartition: 0,
    hotShare: 1,
    rows: ({ ordinal }) => {
      const route = axis === 'population' ? 0xfff0 : 0;
      const id = newId(route);
      const tx = randomUUID();
      if (axis === 'history')
        return {
          'semantic.revision': [
            {
              route: 0,
              subject_id: anchor,
              revision: ordinal + 2,
              kind: 'propose',
              release: bundledDigest,
              recorded_transaction_id: tx,
            },
          ],
          'semantic.candidate': [
            {
              route: 0,
              subject_id: anchor,
              candidate_id: newId(0),
              slot_id: newId(0),
              property: 'schema:inLanguage',
              rank: 'normal',
              statement: { value: { type: 'value', content: 'ja' }, qualifiers: [], references: [] },
              release: bundledDigest,
              revision: ordinal + 2,
              origin: 'proposal',
              view_order: 0,
            },
          ],
        };
      const facts = itemFacts(id, { labels: { en: `Population ${ordinal}` } });
      const rows: Record<string, Row[]> = {
        'semantic.subject': [
          {
            route,
            subject_id: id,
            type: axis === 'degree' ? 'schema:Person' : 'schema:Book',
            recorded_transaction_id: tx,
            current_facts: 1,
            current_release: bundledDigest,
          },
        ],
        'semantic.revision': [
          { route, subject_id: id, revision: 1, kind: 'create', release: bundledDigest, recorded_transaction_id: tx },
        ],
        'semantic.fact': facts.map((fact) => ({
          ...fact,
          route,
          subject_id: id,
          recorded_transaction_id: tx,
          release: null,
          relation: false,
        })),
      };
      if (axis === 'degree') {
        const relation = itemFacts(
          anchor,
          { statements: { 'schema:author': [stmt('schema:author', id)] } },
          'schema:Book',
          bundledRelease,
        )[0]!;
        rows['semantic.fact'] = [
          ...rows['semantic.fact']!,
          {
            ...relation,
            route: 0,
            subject_id: anchor,
            recorded_transaction_id: tx,
            release: bundledDigest,
            relation: true,
          },
        ];
        rows['semantic.outbound_link'] = [
          {
            route: 0,
            subject_id: anchor,
            property: 'schema:author',
            context_id: GLOBAL_CONTEXT,
            filter_value: NIL,
            order_key: String(ordinal).padStart(8, '0'),
            target_subject_id: id,
            statement_id: relation.statement_id,
            slot_id: relation.slot_id,
            relation: true,
            source_type: 'schema:Book',
            source_revision: 1,
            target_type: 'schema:Person',
            value: 'value',
            present: true,
            recorded_transaction_id: tx,
          },
        ];
        rows['semantic.inbound_link'] = [
          {
            route: 0,
            subject_id: id,
            property: 'schema:author',
            source_subject_id: anchor,
            statement_id: relation.statement_id,
            source_revision: 1,
            present: true,
            recorded_transaction_id: tx,
          },
        ];
      }
      return rows;
    },
    finish: async (admin, range) => {
      if (axis !== 'history')
        await admin.query(
          `INSERT INTO semantic.partition_subjects(partition_no,visible) VALUES ($1,$2)
         ON CONFLICT(partition_no) DO UPDATE SET visible=semantic.partition_subjects.visible+EXCLUDED.visible`,
          [axis === 'population' ? 4095 : 0, range.to - range.from],
        );
      if (axis === 'degree')
        await admin.query(
          `INSERT INTO semantic.outbound_link_count(route,subject_id,property,filter_value,value)
         VALUES (0,$1,'schema:author',$2,$3)
         ON CONFLICT(route,subject_id,property,filter_value) DO UPDATE SET value=EXCLUDED.value`,
          [anchor, NIL, range.to],
        );
    },
  };
}

export async function seedSubjectPageAnchor(db: GrowthDatabase, anchor: string) {
  // Deliberately preexisting data: bootstrap needs original evidence, never a deployment-time stamp.
  const tx = randomUUID();
  await db.admin.query(
    `INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id,current_facts,current_release)
     VALUES (0,$1,'schema:Book',$2,2,$3)`,
    [anchor, tx, bundledDigest],
  );
  await db.admin.query(
    `INSERT INTO semantic.revision(route,subject_id,revision,kind,release,recorded_transaction_id)
     VALUES (0,$1,1,'create',$2,$3)`,
    [anchor, bundledDigest, tx],
  );
  const facts = itemFacts(
    anchor,
    { labels: { en: 'Fixed candidate' }, statements: { 'schema:inLanguage': [stmt('schema:inLanguage', 'ja')] } },
    'schema:Book',
    bundledRelease,
  );
  await seed(
    { pool: db.pool, admin: db.admin },
    {
      name: 'subject-pages-anchor-facts',
      hotPartition: 0,
      rows: () => ({
        'semantic.fact': facts.map((fact) => ({
          ...fact,
          route: 0,
          subject_id: anchor,
          recorded_transaction_id: tx,
          release: fact.kind === 'statement' ? bundledDigest : null,
        })),
      }),
    },
    { from: 0, to: 1 },
  );
  await db.admin.query(`INSERT INTO semantic.partition_subjects(partition_no,visible) VALUES (0,1)
    ON CONFLICT(partition_no) DO UPDATE SET visible=semantic.partition_subjects.visible+1`);
}
