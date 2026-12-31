import { AuthenticationError } from '../access/contract/authentication.ts';
import type { AccessClient, AccountActor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { decodeAuthorItemKey, encodeAuthorItemKey } from './author-item-cursor.ts';
import { HOSTED_PAGE_LIMIT } from './contract/hosted-chapters-limits.ts';
import {
  InvalidHostedCursorError,
  InvalidHostedStructureError,
  type HostedDependencies,
} from './hosted-chapters-model.ts';
import { accountBylineLabel, savedByline, type StoredByline } from './manuscript-byline.ts';
import { prepareManuscriptOpening, verifiedManuscriptBody } from './manuscript-disclosure.ts';
import type { ManuscriptPage, ManuscriptPageInput, ManuscriptView, ManuscriptVisibility } from './manuscript-model.ts';
import type { Anchored, ReadContext } from './model.ts';
import recheckTitles from './manuscript-title-recheck.sql';
import { ContentNotFoundError } from './reads.ts';

type Selection = {
  client: AccessClient;
  actor: AccountActor;
  route: number;
  epoch: number;
  versions: Map<string, string>;
  titles: Map<string, string>;
  publication: Pick<ManuscriptView, 'publishedRevisionId' | 'openingChanged'>;
};

/** The author, opening, current head, exact revision and any page candidates
 * share the final native snapshot. A public opening never admits a reader here. */
async function ownerRead<T>(
  deps: HostedDependencies,
  catalogueId: string,
  context: ReadContext,
  select: (selection: Selection) => Promise<T>,
): Promise<Anchored<T>> {
  const { actor } = context;
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const route = routeOf(catalogueId);
  if (route === null || routeOf(actor.accountId) !== route) throw new ContentNotFoundError();
  const opening = await prepareManuscriptOpening(deps, catalogueId, context, true);
  if (opening.value.authorId !== actor.accountId) throw new ContentNotFoundError();
  const epoch = opening.anchor.epoch;
  const versions = new Map<string, string>();
  const titles = new Map<string, string>();
  let value: T | undefined;
  await opening.current(async (client) => {
    value = await select({ client, actor, route, epoch, versions, titles, publication: opening.publication });
  });
  // The selection ran under repeatable read. Close the original author checks
  // in a fresh snapshot after the body or page query, even for an empty page.
  const final = await opening.current(async (client) => {
    if (titles.size) {
      const rows = await recheckTitles.run(client, { route, catalogue_id: catalogueId, ids: [...titles.keys()] });
      if (rows.length !== titles.size || rows.some((row) => titles.get(row.revision_id) !== row.title))
        throw new ContentNotFoundError();
    }
    if (!versions.size) return;
    const { rows } = await client.query<{ document_id: string; security_revision: string }>(
      `SELECT m.document_id, m.security_revision::text AS security_revision
       FROM content.manuscript m
       WHERE m.route=$1 AND m.catalogue_id=$2 AND ${liveDocument} AND m.document_id=ANY($4::uuid[])`,
      [route, catalogueId, actor.accountId, [...versions.keys()]],
    );
    if (rows.length !== versions.size || rows.some((row) => versions.get(row.document_id) !== row.security_revision))
      throw new ContentNotFoundError();
  });
  if (value === undefined || final.anchor.epoch !== epoch || final.value.authorId !== actor.accountId)
    throw new ContentNotFoundError();
  return { value, anchor: final.anchor };
}

// A public-only restriction leaves the private author view intact. A hard
// restriction on either the live head or the requested revision closes it.
const availableRevision = `r.availability='available' AND NOT EXISTS (
  SELECT 1 FROM content.manuscript_revision_restriction x
  WHERE x.route=r.route AND x.catalogue_id=r.catalogue_id AND x.document_id=r.document_id
    AND x.revision_id=r.revision_id AND x.mode='hard' AND x.lifted_at IS NULL
)`;
const liveDocument = `m.author_account_id=$3 AND m.availability='available'
  AND NOT m.author_erased AND m.visibility IN ('draft','published')`;
const ownedHead = `SELECT m.head_revision_id, m.visibility, m.security_revision::text AS security_revision
  FROM content.manuscript m
  JOIN content.manuscript_revision r ON r.route=m.route AND r.catalogue_id=m.catalogue_id
    AND r.document_id=m.document_id AND r.revision_id=m.head_revision_id
  WHERE m.route=$1 AND m.catalogue_id=$2 AND m.document_id=$4
    AND ${liveDocument} AND ${availableRevision}`;

type RevisionRow = StoredByline & {
  security_revision: string;
  head_revision_id: string;
  visibility: ManuscriptVisibility;
  revision_id: string;
  title: string;
  sha256: string;
  licence: string;
  subject_ids: string[];
};

// A review reads only immutable identities and currently disclosable metadata.
// Keep both projections on the same live head and revision predicates.
const revisionFields = `h.head_revision_id, h.visibility, h.security_revision, r.revision_id,
  content.manuscript_title_value(r.route,r.catalogue_id,r.revision_id,r.title,r.title_editor_id) AS title,
  encode(r.body_sha256,'hex') AS sha256, r.licence, r.subject_ids, r.byline_claim_id, r.byline_subject_id, r.byline_label`;
const revisionSource = `FROM (${ownedHead}) h
  JOIN content.manuscript_revision r ON r.route=$1 AND r.catalogue_id=$2 AND r.document_id=$4
  WHERE ${availableRevision}`;

function revisionDetails(
  { actor, versions, titles, publication }: Selection,
  catalogueId: string,
  documentId: string,
  row: RevisionRow,
  exact: boolean,
  accountLabel: string | null,
): Omit<ManuscriptView, 'body'> {
  versions.set(documentId, row.security_revision);
  if (documentId === catalogueId && exact) titles.set(row.revision_id, row.title);
  return {
    authorId: actor.accountId,
    catalogueId,
    documentId,
    revisionId: row.revision_id,
    headRevisionId: row.head_revision_id,
    ...(documentId === catalogueId ? { ...publication, byline: savedByline(row) } : {}),
    ...(accountLabel ? { accountLabel } : {}),
    visibility: row.visibility,
    title: row.title,
    sha256: row.sha256,
    licence: row.licence,
    subjectIds: row.subject_ids,
  };
}

export async function readManuscriptDocument(
  deps: HostedDependencies,
  catalogueId: string,
  documentId: string,
  revisionId: string | undefined,
  context: ReadContext,
): Promise<Anchored<ManuscriptView>> {
  const result = await ownerRead(deps, catalogueId, context, async (selection) => {
    const { client, actor, route } = selection;
    if (routeOf(documentId) !== route || (revisionId !== undefined && routeOf(revisionId) !== route))
      throw new ContentNotFoundError();
    const { rows } = await client.query<RevisionRow & { body: Buffer }>(
      `SELECT ${revisionFields}, r.body ${revisionSource} AND r.revision_id=COALESCE($5::uuid,h.head_revision_id)`,
      [route, catalogueId, actor.accountId, documentId, revisionId ?? null],
    );
    const row = rows[0];
    if (!row) throw new ContentNotFoundError();
    const label = documentId === catalogueId ? await accountBylineLabel(client, actor.accountId) : null;
    const details = revisionDetails(selection, catalogueId, documentId, row, revisionId !== undefined, label);
    return { details, body: row.body };
  });
  const { details, body } = result.value;
  return { anchor: result.anchor, value: { ...details, body: verifiedManuscriptBody(body, details.sha256) } };
}

export async function reviewManuscriptDocument(
  deps: HostedDependencies,
  catalogueId: string,
  documentId: string,
  revisionId: string,
  compareRevisionId: string | undefined,
  context: ReadContext,
) {
  const ids = compareRevisionId === undefined ? [revisionId] : [revisionId, compareRevisionId];
  return ownerRead(deps, catalogueId, context, async (selection) => {
    const { client, actor, route } = selection;
    if (routeOf(documentId) !== route || ids.some((id) => routeOf(id) !== route)) throw new ContentNotFoundError();
    const { rows } = await client.query<RevisionRow>(
      `SELECT ${revisionFields} ${revisionSource} AND r.revision_id=ANY($5::uuid[])`,
      [route, catalogueId, actor.accountId, documentId, ids],
    );
    const label = documentId === catalogueId ? await accountBylineLabel(client, actor.accountId) : null;
    return ids.map((id) => {
      const row = rows.find((item) => item.revision_id === id);
      if (!row) throw new ContentNotFoundError();
      return revisionDetails(selection, catalogueId, documentId, row, true, label);
    });
  });
}

type PageRow = {
  document_id: string;
  security_revision: string | null;
  revision_id: string | null;
  item_id: string;
  updated_at: string;
  title: string | null;
  sha256: string | null;
};

// Seek raw keys before disclosure. Withheld entries consume their slots and
// only the encrypted continuation can carry a skipped identity or timestamp.
const documents = `SELECT m.route, m.catalogue_id, m.document_id, m.document_id AS item_id,
         m.security_revision::text AS security_revision, m.updated_at AS stamp,
         CASE WHEN ${liveDocument} THEN m.head_revision_id END AS revision_id
  FROM content.manuscript m
  WHERE m.route=$1 AND m.catalogue_id=$2 AND m.document_id<>m.catalogue_id
    AND (m.updated_at,m.document_id)<($4::timestamptz,$5::uuid)
  ORDER BY m.updated_at DESC,m.document_id DESC LIMIT $6`;
const revisions = `SELECT v.route, v.catalogue_id, v.document_id, v.revision_id AS item_id,
         NULL::text AS security_revision, v.recorded_at AS stamp, v.revision_id
  FROM content.manuscript_revision v
  WHERE v.route=$1 AND v.catalogue_id=$2 AND v.document_id=$3
    AND (v.recorded_at,v.revision_id)<($4::timestamptz,$5::uuid)
  ORDER BY v.recorded_at DESC,v.revision_id DESC LIMIT $6`;

export async function listManuscriptPage(
  deps: HostedDependencies,
  catalogueId: string,
  documentId: string | undefined,
  input: ManuscriptPageInput,
  context: ReadContext,
): Promise<Anchored<ManuscriptPage>> {
  return ownerRead(deps, catalogueId, context, async ({ client, actor, route, epoch, versions, titles }) => {
    let headRevisionId: string | undefined;
    if (documentId !== undefined) {
      if (routeOf(documentId) !== route) throw new ContentNotFoundError();
      const head = await client.query<{ security_revision: string; head_revision_id: string }>(ownedHead, [
        route,
        catalogueId,
        actor.accountId,
        documentId,
      ]);
      if (!head.rows[0]) throw new ContentNotFoundError();
      headRevisionId = head.rows[0].head_revision_id;
      versions.set(documentId, head.rows[0].security_revision);
    }
    const limit = input.limit ?? HOSTED_PAGE_LIMIT;
    if (!Number.isInteger(limit) || limit < 1 || limit > HOSTED_PAGE_LIMIT) throw new InvalidHostedStructureError();
    const binding = {
      operation: documentId === undefined ? 'manuscript.list_documents' : 'manuscript.list_revisions',
      parameters: {
        catalogueId,
        documentId: documentId ?? null,
        limit,
        accountId: actor.accountId,
        clientId: actor.clientId,
        requestedBy: actor.requestedBy,
        authnEpoch: actor.authnEpoch,
        scopes: [...actor.scopes].sort().join(' '),
      },
    };
    const now = deps.clock().getTime();
    let after;
    if (input.cursor !== undefined) {
      try {
        after = decodeAuthorItemKey(deps.tokens, binding, input.cursor, epoch, now);
      } catch {
        throw new InvalidHostedCursorError();
      }
      if (routeOf(after.itemId) !== route) throw new InvalidHostedCursorError();
    }
    const { rows } = await client.query<PageRow>(
      `WITH candidates AS MATERIALIZED (${documentId === undefined ? documents : revisions})
       SELECT c.document_id, c.revision_id, c.item_id, c.security_revision,
              to_char(c.stamp AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at,
              visible.title, visible.sha256
       FROM candidates c
       LEFT JOIN LATERAL (
         SELECT content.manuscript_title_value(r.route,r.catalogue_id,r.revision_id,r.title,r.title_editor_id) AS title,
                encode(r.body_sha256,'hex') AS sha256
         FROM content.manuscript_revision r
         WHERE r.route=c.route AND r.catalogue_id=c.catalogue_id AND r.document_id=c.document_id
           AND r.revision_id=c.revision_id AND ${availableRevision}
         LIMIT 1
       ) visible ON true
       ORDER BY c.stamp DESC,c.item_id DESC`,
      [
        route,
        catalogueId,
        documentId ?? actor.accountId,
        after?.createdAt ?? 'infinity',
        after?.itemId ?? 'ffffffff-ffff-ffff-ffff-ffffffffffff',
        limit + 1,
      ],
    );
    const page = rows.slice(0, limit);
    for (const row of page) {
      if (row.security_revision !== null && row.title !== null) versions.set(row.document_id, row.security_revision);
      if (documentId === catalogueId && row.revision_id && row.title !== null) titles.set(row.revision_id, row.title);
    }
    const last = page.at(-1);
    return {
      ...(headRevisionId && { headRevisionId }),
      items: page.flatMap((row) =>
        row.revision_id && row.title !== null && row.sha256
          ? [
              {
                catalogueId,
                documentId: row.document_id,
                revisionId: row.revision_id,
                sha256: row.sha256,
                title: row.title,
                updatedAt: row.updated_at,
              },
            ]
          : [],
      ),
      nextCursor:
        rows.length > limit && last
          ? encodeAuthorItemKey(deps.tokens, binding, { createdAt: last.updated_at, itemId: last.item_id }, epoch, now)
          : null,
    };
  });
}
