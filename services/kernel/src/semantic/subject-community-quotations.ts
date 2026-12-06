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
import readKeys from './subject-community-quotation-keys.sql';

export type CommunityQuotationKey = Readonly<{ publishedAt: string; id: string }>;
export type CommunityQuotation = CommunityQuotationKey & Readonly<{ kind: 'quotation'; label: string | null }>;

const quoteProperties = ['schema:about', 'schema:spokenByCharacter'] as const;

export async function readSubjectCommunityQuotationKeys(
  pool: Pool,
  subjectId: string,
  deadline: number,
  after: CommunityQuotationKey | null,
  limit: number,
): Promise<readonly CommunityQuotationKey[]> {
  const route = routeOf(subjectId);
  if (route === null) throw new SubjectNotFoundError();
  if (!Number.isInteger(limit) || limit < 1 || limit > 81) throw new RangeError('Invalid quotation candidate window');
  return withReadTransaction(
    pool,
    async (client) =>
      (
        await readKeys.run(client, {
          route,
          subject_id: subjectId,
          after_at: after?.publishedAt ?? 'infinity',
          after_id: after?.id ?? 'ffffffff-ffff-ffff-ffff-ffffffffffff',
          limit,
        })
      ).map((row) => ({ publishedAt: row.published_at!, id: row.id! })),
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
