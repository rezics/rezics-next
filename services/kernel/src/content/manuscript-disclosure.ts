import { canonicalLanguageKey } from '@rezics/definitions/language';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { readCanonicalBody } from './document.ts';
import { MAX_DOCUMENT_BYTES } from './document-limits.ts';
import { readHostedLanguageBinding } from './hosted-chapter-language-store.ts';
import {
  InvalidHostedStructureError,
  type HostedDependencies,
  type HostedByline,
  type HostedDocumentTarget,
} from './hosted-chapters-model.ts';
import { readVersionedHostedPlacement } from './hosted-chapters-version-reads.ts';
import { hostedTargetKey, sameHostedTarget, validateHostedTarget } from './hosted-target.ts';
import { resolveHostedVersionRevision } from './hosted-version-revision.ts';
import { readHostedVersionSnapshot } from './hosted-version-store.ts';
import { prepareManuscriptOwner, prepareManuscriptPublic } from './manuscript-authority.ts';
import { accountBylineLabel } from './manuscript-byline.ts';
import openingSql from './manuscript-opening.sql';
import type { ReadContext } from './model.ts';
import { ContentNotFoundError } from './read-errors.ts';
import { snapshot } from './reads.ts';
import type { RevisionDisclosureMembership } from './revision-disclosure-model.ts';

type Dependencies = Pick<HostedDependencies, 'pool' | 'access'>;
type Metadata = Readonly<{ authorId: string; licence: string; revisionId: string; sha256: string }>;
type Opening = Metadata &
  Readonly<{ penName?: Required<HostedByline>; title: string; visibility: 'draft' | 'published' }>;
type Source = Metadata & Readonly<{ headRevisionId: string; securityRevision: string }>;
type Verify = (client: AccessClient) => Promise<void>;

function sameMetadata(left: Metadata, right: Metadata) {
  return (
    left.authorId === right.authorId &&
    left.licence === right.licence &&
    left.revisionId === right.revisionId &&
    left.sha256 === right.sha256
  );
}

/** Retain the selected opening and security revision through all dependent work.
 * A public opening alone never selects a private structure or chapter. */
async function retainOpening<T>(
  deps: Dependencies,
  catalogueId: string,
  context: ReadContext,
  requireRevise: boolean,
  select: (client: AccessClient, authorId: string, opening: Opening) => Promise<T>,
) {
  const route = routeOf(catalogueId);
  if (route === null || (requireRevise && context.actor.kind !== 'account')) throw new ContentNotFoundError();
  const allowed = await (requireRevise ? prepareManuscriptOwner : prepareManuscriptPublic)(deps, catalogueId, context);
  const read = async (client: AccessClient, check = allowed) => {
    if (!(await check(client))) throw new ContentNotFoundError();
    const row = await openingSql.run(client, { route, catalogue_id: catalogueId, owner: requireRevise });
    if (
      !row ||
      row.title == null ||
      (!requireRevise && !row.title) ||
      !row.licence ||
      !row.sha256 ||
      (row.visibility !== 'published' && row.visibility !== 'draft') ||
      routeOf(row.author_account_id) !== route ||
      routeOf(row.revision_id) !== route ||
      (requireRevise && (context.actor.kind !== 'account' || row.author_account_id !== context.actor.accountId))
    )
      throw new ContentNotFoundError();
    if (
      (row.byline_subject_id !== null || row.byline_label !== null) &&
      (!row.byline_subject_id || !row.byline_label || routeOf(row.byline_subject_id) === null)
    )
      throw new ContentNotFoundError();
    const selected: Opening = {
      ...(row.byline_subject_id && row.byline_label
        ? { penName: { subjectId: row.byline_subject_id, label: row.byline_label } }
        : {}),
      authorId: row.author_account_id,
      revisionId: row.revision_id,
      title: row.title,
      licence: row.licence,
      sha256: row.sha256,
      visibility: row.visibility,
    };
    const publication =
      row.published_revision_id && row.opening_changed !== null
        ? { publishedRevisionId: row.published_revision_id, openingChanged: row.opening_changed }
        : {};
    return { ...selected, publication, securityRevision: row.security_revision };
  };
  const initial = await snapshot(deps, catalogueId, context, async (client) => {
    const row = await read(client);
    return { row, selected: await select(client, row.authorId, row) };
  });
  const { securityRevision, publication, ...value } = initial.value.row;
  const current = async (verify?: Verify, check = allowed) => {
    const result = await snapshot(deps, catalogueId, context, async (client) => {
      const row = await read(client, check);
      if (
        !sameMetadata(initial.value.row, row) ||
        // Private saves advance the editor's validator without interrupting a public read.
        (requireRevise && row.securityRevision !== securityRevision) ||
        row.visibility !== initial.value.row.visibility ||
        row.title !== initial.value.row.title
      )
        throw new ContentNotFoundError();
      await verify?.(client);
      return value;
    });
    if (result.anchor.epoch !== initial.anchor.epoch) throw new ContentNotFoundError();
    return result;
  };
  return { value, anchor: initial.anchor, current, publication, selected: initial.value.selected };
}

export async function prepareManuscriptOpening(
  deps: Dependencies,
  catalogueId: string,
  context: ReadContext,
  requireRevise = false,
) {
  const {
    value,
    anchor,
    current: close,
    publication,
  } = await retainOpening(deps, catalogueId, context, requireRevise, async () => undefined);
  // A draft selection can span many chapter and translation reads. Prepare the owner's
  // short-lived evidence outside the closing snapshot, then check the original opening.
  const current = async (verify?: Verify) =>
    close(verify, requireRevise ? await prepareManuscriptOwner(deps, catalogueId, context) : undefined);
  return { value, anchor, current, publication };
}

export async function publicManuscriptByline(
  client: AccessClient,
  opening: Opening,
): Promise<HostedByline | undefined> {
  if (opening.penName) return opening.penName;
  const label = await accountBylineLabel(client, opening.authorId);
  return label ? { label } : undefined;
}

/** Only the current, explicitly published opening can supply an introduction. */
export async function readPublicManuscriptOpening(deps: Dependencies, catalogueId: string, context: ReadContext) {
  const opening = await retainOpening(deps, catalogueId, context, false, async (client, _author, head) => {
    const { rows } = await client.query<{ body: Buffer; subject_ids: string[] }>(
      `SELECT body, subject_ids FROM content.manuscript_revision
       WHERE route=$1 AND catalogue_id=$2 AND document_id=$2 AND revision_id=$3
         AND availability='available' AND body_sha256=decode($4,'hex') AND octet_length(body)<=$5`,
      [routeOf(catalogueId), catalogueId, head.revisionId, head.sha256, MAX_DOCUMENT_BYTES],
    );
    if (!rows[0]) throw new ContentNotFoundError();
    return { body: verifiedManuscriptBody(rows[0].body, head.sha256), subjectIds: rows[0].subject_ids };
  });
  let byline: HostedByline | undefined;
  const { value, anchor } = await opening.current(async (client) => {
    byline = await publicManuscriptByline(client, opening.value);
  });
  return {
    anchor,
    value: {
      catalogueId,
      documentId: catalogueId,
      revisionId: value.revisionId,
      sha256: value.sha256,
      title: value.title,
      licence: value.licence,
      ...(byline ? { byline } : {}),
      ...opening.selected,
    },
  };
}

type Member = Readonly<{ membership: RevisionDisclosureMembership; language: string | null }>;

/** A membership address is a selector, never proof. Resolve the retained release
 * itself, including its live tree membership and frozen alternative. */
async function verifyMembership(client: AccessClient, target: HostedDocumentTarget, { membership, language }: Member) {
  const { catalogueId, publicationId, occurrenceId, sourceRevisionId } = membership;
  if (
    catalogueId !== target.catalogueId ||
    sourceRevisionId !== target.revisionId ||
    routeOf(occurrenceId) !== routeOf(catalogueId) ||
    (language !== null && canonicalLanguageKey(language) !== language)
  )
    throw new ContentNotFoundError();
  const revision = await resolveHostedVersionRevision(client, catalogueId, publicationId);
  if (
    revision.kind !== 'ordered' ||
    revision.revisionKind !== 'publication' ||
    revision.snapshot.generationKind !== 'candidate'
  )
    throw new ContentNotFoundError();
  const { generationId, sequence } = revision.snapshot;
  const version = await readHostedVersionSnapshot(client, catalogueId, generationId, sequence);
  if (!version || version.generationKind !== 'candidate') throw new ContentNotFoundError();
  const chapter = await readVersionedHostedPlacement(client, version, occurrenceId);
  if (chapter?.kind !== 'chapter' || chapter.title == null) throw new ContentNotFoundError();
  let selected = chapter.target;
  if (language !== null && language !== chapter.bodyLanguages?.defaultLanguage) {
    if (!chapter.bodyLanguages?.namespaceId) throw new ContentNotFoundError();
    const binding = await readHostedLanguageBinding(client, catalogueId, occurrenceId, chapter.bodyLanguages, language);
    if (!binding?.target || binding.title === null) throw new ContentNotFoundError();
    selected = binding.target;
  }
  validateHostedTarget(selected, catalogueId);
  if (!sameHostedTarget(selected, target)) throw new ContentNotFoundError();
}

/** One bounded metadata read for both exact selection and the final catalogue snapshot.
 * A later private save need not replace a historical pin, but erasure closes every pin. */
export async function readManuscriptChapterSources(
  client: AccessClient,
  catalogueId: string,
  targets: readonly HostedDocumentTarget[],
  authorId: string,
  owner: boolean,
) {
  const { rows } = await client.query<Source & { documentId: string }>(
    `SELECT m.document_id AS "documentId",m.author_account_id AS "authorId",m.head_revision_id AS "headRevisionId",
            m.security_revision::text AS "securityRevision",r.revision_id AS "revisionId",
            r.licence,encode(r.body_sha256,'hex') AS sha256
     FROM unnest($3::uuid[], $4::uuid[]) AS pin(document_id,revision_id)
     JOIN content.manuscript m ON m.route=$1 AND m.catalogue_id=$2 AND m.document_id=pin.document_id
     JOIN content.manuscript_revision h ON (h.route,h.catalogue_id,h.document_id,h.revision_id)
       =(m.route,m.catalogue_id,m.document_id,m.head_revision_id)
     JOIN content.manuscript_revision r ON (r.route,r.catalogue_id,r.document_id,r.revision_id)
       =(m.route,m.catalogue_id,m.document_id,pin.revision_id)
     WHERE m.author_account_id=$5 AND m.visibility='draft' AND NOT m.author_erased
       AND m.availability='available' AND r.availability='available' AND h.availability='available'
       AND NOT EXISTS (
         SELECT 1 FROM content.manuscript_revision_restriction x
         WHERE (x.route,x.catalogue_id,x.document_id)=(m.route,m.catalogue_id,m.document_id)
           AND x.revision_id IN (r.revision_id,h.revision_id) AND x.lifted_at IS NULL AND (x.mode='hard' OR NOT $6))`,
    [
      routeOf(catalogueId),
      catalogueId,
      targets.map((target) => target.documentId),
      targets.map((target) => target.revisionId),
      authorId,
      owner,
    ],
  );
  return new Map(rows.map((row) => [hostedTargetKey({ ...row, catalogueId }), row] as const));
}

async function chapterSource(client: AccessClient, target: HostedDocumentTarget, authorId: string, owner: boolean) {
  const sources = await readManuscriptChapterSources(client, target.catalogueId, [target], authorId, owner);
  const row = sources.get(hostedTargetKey(target));
  if (!row || row.authorId !== authorId) throw new ContentNotFoundError();
  return row;
}

async function chapterBody(client: AccessClient, target: HostedDocumentTarget, publishedMember: boolean) {
  const row = (
    await client.query<{ body: Buffer; subject_ids: string[] | null }>(
      `SELECT body, CASE WHEN $7::boolean THEN subject_ids END AS subject_ids
     FROM content.manuscript_revision
     WHERE route=$1 AND catalogue_id=$2 AND document_id=$3 AND revision_id=$4
       AND availability='available' AND body_sha256=decode($5,'hex') AND octet_length(body)<=$6`,
      [
        routeOf(target.catalogueId),
        target.catalogueId,
        target.documentId,
        target.revisionId,
        target.sha256,
        MAX_DOCUMENT_BYTES,
        publishedMember,
      ],
    )
  ).rows[0];
  if (!row || (publishedMember && !row.subject_ids)) throw new ContentNotFoundError();
  verifiedManuscriptBody(row.body, target.sha256);
  return {
    canonicalBytes: row.body.toString('base64'),
    ...(row.subject_ids === null ? {} : { subjectIds: row.subject_ids }),
  };
}

export function verifiedManuscriptBody(bytes: Buffer, sha256: string) {
  const document = bytes && readCanonicalBody(bytes, sha256);
  if (!document) throw new ContentNotFoundError();
  return document;
}

type Purpose =
  | Readonly<{ kind: 'owner'; body: boolean }>
  | Readonly<{ kind: 'member'; member: Member; body: boolean }>
  | Readonly<{ kind: 'publication'; body: false }>;

async function prepareChapter(
  deps: Dependencies,
  catalogueId: string,
  requested: HostedDocumentTarget,
  context: ReadContext,
  purpose: Purpose,
) {
  // Keep both selectors stable across the initial and closing reads.
  const target = { ...requested };
  try {
    validateHostedTarget(target, catalogueId);
  } catch (error) {
    if (error instanceof InvalidHostedStructureError) throw new ContentNotFoundError();
    throw error;
  }
  const member =
    purpose.kind === 'member'
      ? { membership: { ...purpose.member.membership }, language: purpose.member.language }
      : null;
  const owner = purpose.kind === 'owner';
  const observe = async (client: AccessClient, authorId: string) => {
    if (member) await verifyMembership(client, target, member);
    return chapterSource(client, target, authorId, owner);
  };
  const opening = await retainOpening(deps, catalogueId, context, owner, async (client, authorId) => {
    const source = await observe(client, authorId);
    const body = purpose.body ? await chapterBody(client, target, member !== null) : undefined;
    return { source, body };
  });
  const { source, body } = opening.selected;
  const { authorId, licence, revisionId, sha256 } = source;
  const value = { authorId, licence, revisionId, sha256 };
  const current = async (verify?: Verify) => {
    const result = await opening.current(async (client) => {
      const row = await observe(client, authorId);
      if (
        !sameMetadata(source, row) ||
        row.headRevisionId !== source.headRevisionId ||
        row.securityRevision !== source.securityRevision
      )
        throw new ContentNotFoundError();
      await verify?.(client);
    });
    return { value, anchor: result.anchor };
  };
  return { value, anchor: opening.anchor, current, body };
}

/** Internal eligibility only. Never return a body handle for a candidate. */
export async function prepareManuscriptPublicationSource(
  deps: Dependencies,
  catalogueId: string,
  target: HostedDocumentTarget,
  context: ReadContext,
) {
  if (context.actor.kind !== 'anonymous') throw new ContentNotFoundError();
  const { value, anchor, current } = await prepareChapter(deps, catalogueId, target, context, {
    kind: 'publication',
    body: false,
  });
  return { value, anchor, current: () => current() };
}

/** Ordinary reads require the author. A reader must select an exact member of a release. */
export async function prepareManuscriptTarget(
  deps: Dependencies,
  target: HostedDocumentTarget,
  context: ReadContext,
  body: boolean,
  member?: Member,
) {
  try {
    const retained = await prepareChapter(
      deps,
      member?.membership.catalogueId ?? target.catalogueId,
      target,
      context,
      member ? { kind: 'member', member, body } : { kind: 'owner', body },
    );
    return {
      async final(verify?: Verify) {
        try {
          const { value, anchor } = await retained.current(verify);
          return {
            authorId: value.authorId,
            licence: value.licence,
            anchor,
            ...retained.body,
          };
        } catch (error) {
          if (error instanceof ContentNotFoundError || error instanceof InvalidHostedStructureError) return null;
          throw error;
        }
      },
    };
  } catch (error) {
    if (error instanceof ContentNotFoundError || error instanceof InvalidHostedStructureError) return null;
    throw error;
  }
}
