import type { Pool } from 'pg';
import { accessCheck, type Access, type Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import { SubjectNotFoundError, SubjectRedirectError } from './contract/subject-errors.ts';
import { subjectReadEligibility } from './eligibility.ts';
import type { Item } from './item.ts';
import { chooseLabel } from './language.ts';
import { withReadTransaction } from './read.ts';
import { withPublicStatementReader } from './statement-disclosure.ts';
import { readSubject } from './subject.ts';
import { pg } from '../database/pg-fragment.ts';

export type CommunityQuotationKey = Readonly<{ publishedAt: string; id: string }>;
export type CommunityQuotation = CommunityQuotationKey & Readonly<{ kind: 'quotation'; label: string | null }>;

const quoteProperties = ['schema:about', 'schema:spokenByCharacter'] as const;

export async function readSubjectCommunityQuotationKeys(
  pool: Pool,
  subjectId: string,
  deadline: number,
  after: (CommunityQuotationKey & { source: 'thread' | 'quotation' }) | null,
  limit: number,
  sort: 'newest' | 'oldest' = 'newest',
): Promise<readonly CommunityQuotationKey[]> {
  const route = routeOf(subjectId);
  if (route === null) throw new SubjectNotFoundError();
  if (!Number.isInteger(limit) || limit < 1 || limit > 81) throw new RangeError('Invalid quotation candidate window');
  const oldest = sort === 'oldest';
  const direction = oldest ? pg`ASC` : pg`DESC`;
  // Include an equal quotation only on the first seek after an ascending thread.
  const inclusive = oldest && after?.source === 'thread';
  const seek = oldest ? pg`>` : pg`<`;
  const owner = pg`${route}`;
  const subject = pg`${subjectId}`;
  // Keep every recursive seek strict so duplicate statements are skipped by the index.
  const candidate = (boundary: ReturnType<typeof pg>) => pg`
    SELECT COALESCE(link.source_published_at, uuid_extract_timestamp(link.source_subject_id), 'epoch'::timestamptz)
      AS published_at, link.source_subject_id AS id
    FROM semantic.inbound_link AS link
    WHERE link.route = ${owner}::integer AND link.subject_id = ${subject}::uuid
      AND link.present AND NOT link.suppressed AND link.source_type = 'schema:Quotation'
      AND link.context_id = '00000000-0000-8000-8000-000000000000'
      AND link.filter_value = '00000000-0000-0000-0000-000000000000'
      AND link.property IN ('schema:about', 'schema:spokenByCharacter')
      AND (COALESCE(link.source_published_at, uuid_extract_timestamp(link.source_subject_id), 'epoch'::timestamptz),
           link.source_subject_id) ${boundary}
    ORDER BY published_at ${direction}, id ${direction}
    LIMIT 1`;
  const first = candidate(pg`${inclusive ? pg`>=` : seek}
    (${after?.publishedAt ?? (oldest ? '-infinity' : 'infinity')}::timestamptz,
     ${after?.id ?? 'ffffffff-ffff-ffff-ffff-ffffffffffff'}::uuid)`);
  const following = candidate(pg`${seek} (keys.published_at, keys.id)`);
  const statement = pg`
WITH RECURSIVE keys(n, published_at, id) AS (
  SELECT 1, candidate.published_at, candidate.id FROM (${first}) AS candidate
  UNION ALL
  SELECT keys.n + 1, candidate.published_at, candidate.id
  FROM keys CROSS JOIN LATERAL (${following}) AS candidate
  WHERE keys.n < ${limit}::integer
)
SELECT keys.id, to_char(keys.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS published_at
FROM keys
ORDER BY keys.n`.compile();
  return withReadTransaction(
    pool,
    async (client) => {
      const result = await client.query<{ id: string; published_at: string }>(statement.text, statement.values);
      return result.rows.map((row) => ({ publishedAt: row.published_at, id: row.id }));
    },
    deadline,
  );
}

function directlyCites(quotation: Item, subjectId: string): boolean {
  return quoteProperties.some((property) =>
    quotation.statements[property]?.some(
      (statement) =>
        statement.rank !== 'deprecated' && statement.value.type === 'value' && statement.value.content === subjectId,
    ),
  );
}

function hasText(quotation: Item): boolean {
  return ['schema:text', 'schema:abstract'].some((property) =>
    quotation.statements[property]?.some(
      (statement) => statement.rank !== 'deprecated' && statement.value.type === 'value',
    ),
  );
}

/** The reverse projection provides keys. The ordinary Semantic read confirms their current direct relation and text. */
export async function readSubjectCommunityQuotations(
  deps: { pool: Pool; access: Access; routeKey: Uint8Array },
  subjectId: string,
  context: { actor: Actor; deadline: number },
  keys: readonly CommunityQuotationKey[],
): Promise<ReadonlyMap<string, CommunityQuotation>> {
  if (keys.length > 20) throw new RangeError('Invalid quotation disclosure window');
  const result = new Map<string, CommunityQuotation>();
  async function read(key: CommunityQuotationKey) {
    const route = routeOf(key.id);
    if (route === null) return;
    const resource = { route, id: key.id, eligibility: subjectReadEligibility({ route, id: key.id }) };
    const authorize = () =>
      accessCheck(deps.access, context.actor, 'subject:read', resource, {
        pool: deps.pool,
        deadline: context.deadline,
      });
    try {
      const subject = await withPublicStatementReader(async () =>
        readSubject(deps.pool, key.id, await authorize(), GLOBAL_SUBJECT_CONTEXT, deps.routeKey, {
          deadline: context.deadline,
          prepareAuthorization: authorize,
        }),
      );
      const quotation = subject?.subject;
      if (quotation?.type !== 'schema:Quotation' || !directlyCites(quotation, subjectId) || !hasText(quotation)) return;
      const label = chooseLabel(quotation.labels, [])?.value ?? null;
      result.set(key.id, { ...key, kind: 'quotation', label });
    } catch (error) {
      if (!(error instanceof SubjectNotFoundError || error instanceof SubjectRedirectError)) throw error;
    }
  }
  for (let offset = 0; offset < keys.length; offset += 4) {
    await Promise.all(keys.slice(offset, offset + 4).map(read));
  }
  return result;
}
