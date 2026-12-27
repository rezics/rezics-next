import { createHash } from 'node:crypto';
import {
  publicRelatedWorkStatement,
  rankRelatedWorks,
  relatedWorkProperties,
  type RelatedWorkReason,
  type PageRead,
} from '@rezics/composition';
import type { Pool } from 'pg';
import { accessCheck, type Access, type Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { SessionComponent } from '../tokens/session.ts';
import { GLOBAL_SUBJECT_CONTEXT as global } from './contract/subject-values.ts';
import type { SubjectSummary } from './contract/summaries.ts';
import type { ItemStatement } from './contract/item-values.ts';
import { effectiveRelease } from './definition-release-read.ts';
import { readAuthorizedSubjectIdentity, relatedReadEligibility, subjectReadEligibility } from './eligibility.ts';
import { languageRanges } from './language.ts';
import { readRelatedLinkCoverage, waitForRelatedSubjectLinks } from './link-freshness.ts';
import { listSubjectLinks, listSubjectRelations } from './links.ts';
import { withReadTransaction } from './read.ts';
import { requireRelationRanges } from './relation-receiver-coverage.ts';
import { inPublicStatementScope } from './statement-disclosure.ts';
import { canBatchSummaryDecisions, prepareSummaryDecisions, summaryAuthorization } from './summaries.ts';
import relatedWorkStreams from './related-work-streams.sql';

// Never certify a directory from a truncated union. Larger sets retain every native, independently paged stream.
const maxWindows = 28;
const windowSize = 64;
const maxAssertions = 256;

type Read = Extract<PageRead, { kind: 'relatedWorks' }>;
type Dependencies = {
  pool: Pool;
  access: Access;
  actor: Actor;
  deadline: number;
  routeKey: Uint8Array;
  tokens: KeyRing;
};

export async function readRelatedWorks(
  deps: Dependencies,
  read: Read,
  book: { type: string; parentStatements: readonly string[] },
  language: string | null,
  seen: readonly SessionComponent[],
) {
  const { pool, actor, access, routeKey, tokens, deadline } = deps;
  const subject = read.id;
  const route = routeOf(subject);
  if (route === null || !inPublicStatementScope()) return;
  const context = read.context ?? global;
  const active = await effectiveRelease(pool, context, false, deadline);
  const definition = active?.release.types[book.type];
  if (!active || !definition || !(book.type === 'schema:Book' || definition.bases.includes('schema:Book'))) return;
  const release = active.release;
  const properties = relatedWorkProperties.filter((id) => release.properties[id]?.relation);
  const languages = languageRanges(language);
  const binding = {
    operation: 'page.relatedWorks',
    parameters: {
      subject,
      context,
      language: languages.join(','),
      release: active.digest,
      viewer: actor.kind === 'account' ? actor.accountId : null,
      preview: read.preview,
      limit: read.limit,
    },
  };
  const resume = read.cursor ? decodeCursor(tokens, binding, read.cursor) : undefined;
  if (resume && !resume.ok)
    return { error: resume.reason === 'expired' ? ('stale_cursor' as const) : ('invalid_cursor' as const) };
  const caughtUp = await waitForRelatedSubjectLinks(pool, seen, subject, deadline);
  if (!caughtUp) return;
  const prepareAuthorization = () =>
    accessCheck(
      access,
      actor,
      'subject:read',
      { route, id: subject, eligibility: subjectReadEligibility({ route, id: subject }) },
      { pool, deadline },
    );
  const authorize = await prepareAuthorization();
  const snapshot = await withReadTransaction(
    pool,
    async (client) => {
      const identity = await readAuthorizedSubjectIdentity(pool, client, route, subject, authorize);
      if (!identity || identity.redirect) return;
      if (caughtUp === 'scope' && !(await readRelatedLinkCoverage(client, seen, subject))) return;
      if (context !== global)
        await requireRelationRanges(
          client,
          properties.flatMap((property) => [true, false].map((inbound) => ({ subject, route, inbound, property }))),
        );
      const streams = await relatedWorkStreams.run(client, {
        route,
        subject,
        contexts: context === global ? [global] : [global, context],
        properties,
      });
      return {
        streams,
        component: { partition: identity.partitionNo, epoch: identity.epoch, position: BigInt(identity.position) },
      };
    },
    deadline,
  );
  if (!snapshot) return;
  if (resume && resume.epoch !== snapshot.component.epoch) return { error: 'stale_cursor' as const };
  let component = snapshot.component;
  const authorizeSummary = summaryAuthorization(
    async (id, batch) => {
      const resource = { route: routeOf(id)!, id };
      return accessCheck(
        access,
        actor,
        'subject:read',
        { ...resource, eligibility: relatedReadEligibility(resource, batch) },
        { pool, deadline },
      );
    },
    canBatchSummaryDecisions({ access }) ? () => prepareSummaryDecisions({ pool, access, actor, deadline }) : undefined,
  );
  const rows: { summary: SubjectSummary; reason: RelatedWorkReason }[] = [];
  const parents = new Set<string>();
  function add(
    property: string,
    direction: 'in' | 'out',
    holder: string,
    summary?: SubjectSummary | null,
    statement?: ItemStatement,
  ) {
    if (!summary || !statement || !publicRelatedWorkStatement(statement)) return;
    const sourceType = direction === 'in' ? summary.type : book.type;
    if (!release.types[sourceType]?.properties.includes(property)) return;
    if (
      read.preview &&
      direction === 'out' &&
      property === 'rezics:sideStoryOf' &&
      book.parentStatements.includes(statement.id)
    )
      parents.add(summary.id);
    rows.push({ summary, reason: { property, direction, holder, statement: statement.id } });
  }
  let windows = 0;
  for (const property of properties) {
    const stream = snapshot.streams.find((row) => row.property === property);
    if (!stream) return;
    for (const inbound of [true, false]) {
      if (!(inbound ? stream.inbound : stream.outbound)) continue;
      let cursor: string | null = null;
      do {
        if (++windows > maxWindows) return;
        const options: Parameters<typeof listSubjectRelations>[2] = {
          subject,
          routeKey,
          property,
          context,
          languages,
          limit: windowSize,
          release,
          releasePin: active.digest,
          authorize: await prepareAuthorization(),
          prepareAuthorization,
          authorizeSummary,
          deadline,
          seen,
          caughtUp,
          ...(cursor ? { cursor } : {}),
        };
        const page: Awaited<ReturnType<typeof listSubjectLinks>> | Awaited<ReturnType<typeof listSubjectRelations>> =
          inbound ? await listSubjectLinks(pool, tokens, options) : await listSubjectRelations(pool, tokens, options);
        if (!page.freshness.caught_up || page.component.epoch !== component.epoch) return;
        component = page.component;
        if ('links' in page) {
          for (const row of page.links) add(property, 'in', row.subject, row.summary, row.assertion);
        } else {
          for (const row of page.relations) add(property, 'out', subject, row.summary, row.statement);
        }
        if (rows.length > maxAssertions) return;
        cursor = page.next;
      } while (cursor);
    }
  }
  const works = rankRelatedWorks(subject, rows, parents);
  const order = createHash('sha256')
    .update(JSON.stringify(works.map(({ target, reason, additional }) => [target, reason, additional])))
    .digest('base64url');
  const offset = resume?.after[0] ?? 0;
  if (typeof offset !== 'number' || offset < 0 || (resume && (resume.after[1] !== order || offset >= works.length)))
    return { error: 'stale_cursor' as const };
  const end = offset + read.limit;
  const items = works
    .slice(offset, end)
    .map(({ additional, ...work }) => (read.preview || !additional ? work : { ...work, additional }));
  if (read.preview) return { body: { items, more: end < works.length, next: null }, component };
  const next =
    end < works.length ? encodeCursor(tokens, binding, { epoch: component.epoch, after: [end, order] }) : null;
  const previous =
    offset > read.limit
      ? encodeCursor(tokens, binding, { epoch: component.epoch, after: [offset - read.limit, order] })
      : null;
  return { body: { items, next, previous }, component };
}
