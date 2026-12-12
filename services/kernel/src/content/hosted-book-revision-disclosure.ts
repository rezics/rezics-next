import { createHash } from 'node:crypto';
import { serializeDocument } from '@rezics/document';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { ContentNotFoundError } from './commands.ts';
import { readContentAnchors } from './partition-anchors.ts';
import type { AnchoredPosition, ReadContext } from './model.ts';
import {
  observeIssuedRevisionDisclosure,
  revisionDisclosureReaderGate,
  type RevisionDisclosureMembership,
  type RevisionDisclosureReaderGate,
} from './revision-disclosure.ts';
import {
  ContentNotFoundError as ReadNotFoundError,
  readBookScopedPost,
  readBookScopedPostMetadata,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';
import { prepareManuscriptTarget } from './manuscript-disclosure.ts';
import { sameHostedTarget } from './hosted-target.ts';
import type { HostedChapterTarget, HostedDependencies, HostedPostTarget } from './hosted-chapters-model.ts';
import { MAX_DOCUMENT_BYTES } from './document.ts';
import { prepareHostedTarget, prepareHostedTargetMetadata } from './hosted-chapters-disclosure.ts';

export type HostedBookTargetDocument = Readonly<{
  anchor: AnchoredPosition;
  canonicalBytes: string;
  authorId: string;
  licence: string;
  subjectIds?: string[];
}>;

// Retain only successful scoped reads. A language preference probe or an
// independently readable Post never makes the result depend on a consent.
export type HostedPostConsents = Map<HostedPostTarget, { disclosureId: string; anchor: AnchoredPosition }>;

/** Recheck the immutable disclosure IDs in the catalogue's closing snapshot.
 * Revoking and issuing again cannot replace a selected occurrence's proof. */
export async function closeHostedPostConsents(
  client: AccessClient,
  catalogueId: string,
  consents: HostedPostConsents,
) {
  const withheld = new Set<HostedPostTarget>();
  const anchors: AnchoredPosition[] = [];
  if (!consents.size) return { withheld, anchors };
  const entries = [...consents.values()];
  const homes = await readContentAnchors(client, [...new Set(entries.map(({ anchor }) => anchor.partition.partitionNo))]);
  const current = await client.query<{ disclosure_id: string }>(
    `SELECT d.disclosure_id
       FROM unnest($1::integer[], $2::uuid[]) AS selected(route, disclosure_id)
       JOIN content.revision_disclosure d USING (route, disclosure_id)
      WHERE d.catalogue_id = $3 AND d.revoked_at IS NULL`,
    [entries.map(({ disclosureId }) => routeOf(disclosureId)), entries.map(({ disclosureId }) => disclosureId), catalogueId],
  );
  const issued = new Set(current.rows.map((row) => row.disclosure_id));
  for (const [target, { anchor, disclosureId }] of consents) {
    if (homes.get(anchor.partition.partitionNo)?.epoch !== anchor.epoch || !issued.has(disclosureId))
      withheld.add(target);
  }
  for (const partition of homes.values())
    anchors.push({ partition, epoch: partition.epoch, position: partition.position });
  return { withheld, anchors };
}

function metadataMatches(value: NativePostMetadata | null, target: HostedPostTarget): value is NativePostMetadata {
  return (
    value !== null &&
    value.id === target.postId &&
    value.threadId === target.threadId &&
    value.revisionId === target.revisionId &&
    value.sha256 === target.sha256
  );
}

async function issuedGate(
  deps: HostedDependencies,
  target: HostedPostTarget,
  membership: RevisionDisclosureMembership,
  context: ReadContext,
): Promise<RevisionDisclosureReaderGate | null> {
  const observation = await observeIssuedRevisionDisclosure(
    deps,
    { catalogueId: membership.catalogueId, target },
    { deadline: context.deadline },
  );
  if (!observation || !sameHostedTarget(observation.target, target)) return null;
  return revisionDisclosureReaderGate(observation, membership);
}

/** Public targets keep ordinary Content disclosure. A private target can
 * expose metadata only after the Book has selected this exact occurrence and
 * Content observes its current scoped consent and native source chain. */
export async function discloseHostedBookTargetMetadata(
  deps: HostedDependencies,
  target: HostedChapterTarget,
  membership: RevisionDisclosureMembership,
  context: ReadContext,
  language: string | null = null,
  consents?: HostedPostConsents,
) {
  if ('postId' in target) {
    const ordinary = await prepareHostedTargetMetadata(deps, target, context);
    if (ordinary) return await ordinary.final();
  }
  const scoped = await prepareHostedBookTargetMetadata(deps, target, membership, context, language, consents);
  return (await scoped?.final()) ?? null;
}

/** Retain one selected occurrence's membership, source chain and native Access
 * checks so page work cannot replace an observation that changes mid-page. */
export async function prepareHostedBookTargetMetadata(
  deps: HostedDependencies,
  target: HostedChapterTarget,
  membership: RevisionDisclosureMembership,
  context: ReadContext,
  language: string | null = null,
  consents?: HostedPostConsents,
) {
  if ('documentId' in target) return prepareManuscriptTarget(deps, target, context, false, { membership, language });
  const gate = await issuedGate(deps, target, membership, context);
  if (!gate) return null;
  const observation: { current?: Parameters<RetainContentRead<NativePostMetadata>>[0] } = {};
  try {
    const initial = await readBookScopedPostMetadata(deps, membership.catalogueId, target, gate, context, (current) => {
      observation.current = current;
    });
    if (!metadataMatches(initial.value, target) || initial.value.documentKind !== 'opening' || !observation.current)
      return null;
    const retained = observation.current;
    return {
      async final() {
        try {
          const disclosed = await retained();
          if (!metadataMatches(disclosed.value, target) || disclosed.value.documentKind !== 'opening') return null;
          consents?.set(target, { disclosureId: gate.observation.disclosureId, anchor: disclosed.anchor });
          return { anchor: disclosed.anchor };
        } catch (error) {
          if (error instanceof ContentNotFoundError || error instanceof ReadNotFoundError) return null;
          throw error;
        }
      },
    };
  } catch (error) {
    if (error instanceof ContentNotFoundError || error instanceof ReadNotFoundError) return null;
    throw error;
  }
}

/** Resolve one exact body through the native Content reader after Book
 * membership has already selected the immutable publication occurrence. */
export async function readHostedBookTarget(
  deps: HostedDependencies,
  target: HostedChapterTarget,
  membership: RevisionDisclosureMembership,
  context: ReadContext,
  language: string | null = null,
  consents?: HostedPostConsents,
): Promise<HostedBookTargetDocument | null> {
  const prepared =
    'documentId' in target
      ? await prepareManuscriptTarget(deps, target, context, true, { membership, language })
      : await prepareHostedTarget(deps, target, context);
  const document = await prepared?.final();
  if (document?.canonicalBytes) return { ...document, canonicalBytes: document.canonicalBytes };
  if ('documentId' in target) return null;

  const gate = await issuedGate(deps, target, membership, context);
  if (!gate) return null;
  try {
    const disclosed = await readBookScopedPost(deps, membership.catalogueId, target, gate, context);
    const post = disclosed.value;
    if (
      !post ||
      post.availability !== 'available' ||
      post.id !== target.postId ||
      post.threadId !== target.threadId ||
      post.revisionId !== target.revisionId ||
      post.sha256 !== target.sha256 ||
      !post.body
    )
      return null;
    const bytes = Buffer.from(serializeDocument(post.body), 'utf8');
    if (bytes.length > MAX_DOCUMENT_BYTES || createHash('sha256').update(bytes).digest('hex') !== target.sha256)
      return null;
    consents?.set(target, { disclosureId: gate.observation.disclosureId, anchor: disclosed.anchor });
    return {
      anchor: disclosed.anchor,
      canonicalBytes: bytes.toString('base64'),
      authorId: post.authorId,
      licence: post.licence,
    };
  } catch (error) {
    if (error instanceof ContentNotFoundError || error instanceof ReadNotFoundError) return null;
    throw error;
  }
}
