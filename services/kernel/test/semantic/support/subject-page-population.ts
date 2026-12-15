import { createHash, randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { GLOBAL_CONTEXT } from '../../../src/semantic/definitions.ts';
import { itemFacts } from '../../../src/semantic/item.ts';
import { newId, partitionOf } from '../../../src/route/route.ts';
import {
  assertGrowthAccessPaths,
  seed,
  type GrowthCheck,
  type GrowthDatabase,
  type GrowthReport,
  type Row,
  type SeedRange,
} from '../../support/growth.ts';

const NIL = '00000000-0000-0000-0000-000000000000';
const stmt = (property: string, content: string) => ({ property: { id: property }, value: { type: 'value', content } });

export const subjectPageAxes = ['population', 'noindex', 'history', 'degree'] as const;
type Axis = (typeof subjectPageAxes)[number];

const publicationHistoryRelations = [
  'core.receipt',
  'editorial.write_basis',
  'semantic.erasure_source_commit',
  'semantic.moderation',
  'semantic.public_filter_privacy_log',
] as const;

export function assertPublicationHistory(report: GrowthReport) {
  for (const sample of report.samples)
    for (const repetition of sample.repetitions)
      for (const relation of publicationHistoryRelations)
        if (!Object.hasOwn(repetition.relations, relation))
          throw new Error(`${report.name}: missing native plan for ${relation} at scale ${sample.scale}`);
  assertGrowthAccessPaths(report.name, report.samples, publicationHistoryRelations);
}

type Anchor = { route: number; id: string };
type Writer = { editor: string; post?(path: string, body: unknown): Promise<unknown> };

export function publicationGrowthPopulation(
  axis: Axis,
  anchor: Anchor,
  options: { writer?: Writer; settleRepair?: () => Promise<void> },
): Pick<GrowthCheck, 'grow' | 'prepare'> {
  const { settleRepair } = options;
  return {
    async grow(database, scale, previous) {
      if (settleRepair && previous > 0) await settleRepair();
      await seedSubjectPagePopulation(database, axis, anchor, { from: previous * 32, to: scale * 32 }, options.writer);
      // A newly occupied distant home opens a separate bootstrap. Its work
      // cannot stand in for the explicitly requested anchor's repair step.
      if (settleRepair && axis === 'population') await settleRepair();
    },
    // Enqueue coalesces into pending work. Finish the preceding invocation
    // so every measured request starts its own full native window.
    ...(settleRepair && { prepare: settleRepair }),
  };
}

export function assertPublicationSourceAccess(report: GrowthReport) {
  assertGrowthAccessPaths(report.name, report.samples, [
    'semantic.subject',
    'semantic.term_head',
    'semantic.fact',
    'semantic.revision',
    'semantic.candidate',
    'semantic.outbound_link',
  ]);
}

async function anchorTransaction(db: GrowthDatabase, anchor: Anchor) {
  const {
    rows: [revision],
  } = await db.admin.query<{ recorded_transaction_id: string }>(
    `SELECT recorded_transaction_id FROM semantic.revision
     WHERE route=$1 AND subject_id=$2 AND revision=1 AND kind='create'`,
    [anchor.route, anchor.id],
  );
  if (!revision) throw new Error('Publication degree requires an original Book revision');
  return revision.recorded_transaction_id;
}

// Hide and restore also advance the home. Reserve the range against its current
// head in the private fixture so deferred locator delivery never predates its source.
async function reserveHistory(db: GrowthDatabase, route: number, range: SeedRange, editor: string) {
  const partition_no = partitionOf(route);
  const {
    rows: [head],
  } = await db.admin.query<{ epoch: number; position: string }>(
    `UPDATE core.partition SET position=position+$2::bigint
     WHERE partition_no=$1 AND write_state='active'
     RETURNING epoch, (position-$2::bigint)::text AS position`,
    [partition_no, range.to - range.from],
  );
  if (!head) throw new Error('Publication population requires an active home');
  return (ordinal: number, tx: string, id: string, revision: number, candidate?: string) => {
    const location = {
      partition_no,
      epoch: head.epoch,
      position: String(BigInt(head.position) + BigInt(ordinal - range.from + 1)),
    };
    const envelope = { ...location, transaction_id: tx, principal_kind: 'account', principal_id: editor };
    const events = candidate
      ? [
          { type: 'com.rezics.subject.revised.v1', data: { id, revision, kind: 'propose' } },
          { type: 'com.rezics.statement.proposed.v1', data: { candidate, revision } },
        ]
      : [{ type: 'com.rezics.subject.created.v1', data: { id } }];
    return {
      'core.receipt': [
        {
          ...envelope,
          command_kind: candidate ? 'subject.propose' : 'subject.create',
          idempotency_key: randomUUID(),
          request_digest: createHash('sha256').update(tx).digest(),
          response: candidate ? { candidate, revision } : { id, revision },
        },
      ],
      'core.outbox': events.map((event, event_seq) => ({
        ...location,
        event_seq,
        event_count: events.length,
        id: newId(route),
        subject: id,
        ...event,
      })),
      'editorial.write_basis': [{ ...envelope, client_id: 'web', requested_by: null }],
      'semantic.erasure_source_commit': [{ ...location, transaction_id: tx }],
      'semantic.erasure_source_role': [{ partition_no, transaction_id: tx, account_id: editor, role: 'operator' }],
    };
  };
}

export async function seedSubjectPagePopulation(
  db: GrowthDatabase,
  axis: Axis | 'degree-facts',
  anchor: Anchor,
  range: SeedRange,
  writer?: Writer,
) {
  const route = axis === 'population' ? anchor.route ^ 0xfff0 : anchor.route;
  // The Person creation can only witness its own revision. Both projections and
  // the compact Book statement originate in the Book's first revision.
  const source = axis === 'degree' || axis === 'degree-facts' ? await anchorTransaction(db, anchor) : undefined;
  // With a real editor grow the owner histories alongside the recorded transactions.
  // The preexisting feed fixture deliberately has no command history.
  const history = writer ? await reserveHistory(db, route, range, writer.editor) : undefined;
  const review: string[] = [];
  await seed(
    db,
    {
      name: `subject-pages-${axis}`,
      hotPartition: partitionOf(anchor.route),
      hotShare: 1,
      rows: ({ ordinal }) => {
        const tx = randomUUID();
        if (axis === 'history') {
          const candidate = newId(route);
          const revision = ordinal + 2;
          return {
            ...history?.(ordinal, tx, anchor.id, revision, candidate),
            'semantic.revision': [
              {
                route,
                subject_id: anchor.id,
                revision,
                kind: 'propose',
                release: bundledDigest,
                recorded_transaction_id: tx,
              },
            ],
            'semantic.candidate': [
              {
                route,
                subject_id: anchor.id,
                candidate_id: candidate,
                slot_id: newId(route),
                property: 'schema:inLanguage',
                rank: 'normal',
                statement: { value: { type: 'value', content: 'ja' }, qualifiers: [], references: [] },
                release: bundledDigest,
                revision,
                origin: 'proposal',
                view_order: 0,
              },
            ],
          };
        }
        const id = newId(route);
        // Native reviews of unrelated Books grow the moderation and privacy histories.
        // Three pairs per 32 Books leave the trusted editor room for every measured
        // command, warmup and cold-backend discard, even in a single rate window.
        if (axis === 'population' && writer?.post && ordinal % 32 < 3) review.push(id);
        const facts = axis === 'degree-facts' ? [] : itemFacts(id, { labels: { en: `Population ${ordinal}` } });
        const rows: Record<string, Row[]> = {
          ...history?.(ordinal, tx, id, 1),
          'semantic.subject': [
            {
              route,
              subject_id: id,
              type: source ? 'schema:Person' : 'schema:Book',
              recorded_transaction_id: tx,
              current_facts: facts.length,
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
        if (source) {
          const relation = itemFacts(
            anchor.id,
            { statements: { 'schema:author': [stmt('schema:author', id)] } },
            'schema:Book',
            bundledRelease,
          )[0]!;
          rows['semantic.fact'] = [
            ...rows['semantic.fact']!,
            {
              ...relation,
              route,
              subject_id: anchor.id,
              recorded_transaction_id: source,
              release: bundledDigest,
              relation: true,
            },
          ];
          if (axis === 'degree-facts') return rows;
          rows['semantic.outbound_link'] = [
            {
              route,
              subject_id: anchor.id,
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
              recorded_transaction_id: source,
            },
          ];
          rows['semantic.inbound_link'] = [
            {
              route,
              subject_id: id,
              property: 'schema:author',
              source_subject_id: anchor.id,
              statement_id: relation.statement_id,
              source_revision: 1,
              present: true,
              recorded_transaction_id: source,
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
            [partitionOf(route), range.to - range.from],
          );
        if (axis === 'degree')
          await admin.query(
            `INSERT INTO semantic.outbound_link_count(route,subject_id,property,filter_value,value)
         VALUES ($1,$2,'schema:author',$3,$4)
         ON CONFLICT(route,subject_id,property,filter_value) DO UPDATE SET value=EXCLUDED.value`,
            [route, anchor.id, NIL, range.to],
          );
      },
    },
    range,
  );
  if (writer?.post) {
    for (const id of review) {
      await writer.post(`/v1/subjects/${id}:hide`, { reason: 'Unrelated visibility review' });
      await writer.post(`/v1/subjects/${id}:restore`, { reason: 'Unrelated visibility restored' });
    }
  }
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
