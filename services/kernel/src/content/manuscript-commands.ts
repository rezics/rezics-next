import { retireDiscovery } from './manuscript-discovery-events.ts';
import { countDocumentText } from '@rezics/document';
import { createHmac } from 'node:crypto';
import {
  authoritativeTimeValue,
  principalCommandIdentity,
  runCommand,
  type CommandAuthorization,
  type CommandEvent,
} from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import type { Actor } from '../request/access.ts';
import { derivedId, newId, partitionOf, routeOf } from '../route/route.ts';
import { RevisionPreconditionError } from './commands.ts';
import { InvalidDocumentError, validateContentDocument } from './document.ts';
import { initializeManuscriptCatalogue, type HostedCommandDependencies } from './hosted-chapters-commands.ts';
import type { HostedCommandContext, HostedDocumentTarget } from './hosted-chapters-model.ts';
import {
  initializeManuscriptAuthority,
  manuscriptAuthorization,
  manuscriptCreateAuthorization,
} from './manuscript-authority.ts';
import { claimManuscriptMedia, collectManuscriptMediaIds } from './manuscript-media.ts';
import { currentByline } from './manuscript-byline.ts';
import type {
  ManuscriptBookInput,
  ManuscriptInput,
  ManuscriptRevisionInput,
  ManuscriptVisibility,
} from './manuscript-model.ts';
import {
  copyManuscriptOpening,
  lockManuscript,
  saveManuscript,
  type ManuscriptSnapshot,
  type ManuscriptWrite,
} from './manuscript-store.ts';
import { ContentNotFoundError } from './reads.ts';

type Operation =
  | { kind: 'create_book'; input: ManuscriptBookInput }
  | { kind: 'create_document'; catalogueId: string; input: ManuscriptInput }
  | {
      kind: 'revise_document';
      catalogueId: string;
      documentId: string;
      expectedRevisionId: string;
      input: ManuscriptRevisionInput;
    }
  | { kind: 'set_visibility'; catalogueId: string; expectedRevisionId: string; visibility: ManuscriptVisibility };

export function createManuscriptBook(
  deps: HostedCommandDependencies,
  actor: Actor,
  input: ManuscriptBookInput,
  context: HostedCommandContext,
) {
  return mutate(deps, actor, { kind: 'create_book', input }, context);
}

export function createManuscriptDocument(
  deps: HostedCommandDependencies,
  actor: Actor,
  catalogueId: string,
  input: ManuscriptInput,
  context: HostedCommandContext,
) {
  return mutate(deps, actor, { kind: 'create_document', catalogueId, input }, context);
}

export function reviseManuscriptDocument(
  deps: HostedCommandDependencies,
  actor: Actor,
  catalogueId: string,
  documentId: string,
  expectedRevisionId: string,
  input: ManuscriptRevisionInput,
  context: HostedCommandContext,
) {
  return mutate(deps, actor, { kind: 'revise_document', catalogueId, documentId, expectedRevisionId, input }, context);
}

export function setManuscriptVisibility(
  deps: HostedCommandDependencies,
  actor: Actor,
  catalogueId: string,
  expectedRevisionId: string,
  visibility: ManuscriptVisibility,
  context: HostedCommandContext,
) {
  return mutate(deps, actor, { kind: 'set_visibility', catalogueId, expectedRevisionId, visibility }, context);
}

function manuscriptSnapshot(input: ManuscriptInput, chapter: boolean): ManuscriptSnapshot {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new InvalidDocumentError();
  const { title, byline: _byline, ...content } = input as ManuscriptBookInput;
  if (
    typeof title !== 'string' ||
    title.length > 512 ||
    !title.trim() ||
    title.includes('\0') ||
    !title.isWellFormed() ||
    [...title].length > 256 ||
    !Array.isArray(content.subjectIds) ||
    content.subjectIds.length > 128
  )
    throw new InvalidDocumentError();
  const validated = validateContentDocument(content);
  const counts = chapter ? countDocumentText(validated.searchText) : null;
  return {
    characterCount: counts?.characters ?? null,
    wordCount: counts && !counts.needsSegmentation ? counts.runs : null,
    title,
    body: validated.canonicalBytes,
    sha256: validated.sha256,
    licence: validated.licence,
    subjectIds: validated.subjectIds,
    mediaIds: collectManuscriptMediaIds(validated.snapshot),
  };
}

async function mutate(
  deps: HostedCommandDependencies,
  actor: Actor,
  operation: Operation,
  context: HostedCommandContext,
) {
  if (actor.kind !== 'account') throw new ContentNotFoundError();
  const authorId = actor.accountId;
  const route = routeOf(authorId);
  if (route === null) throw new ContentNotFoundError();
  // Keep the caller's mutable object out of every asynchronous attempt, including retries.
  let change: Operation;
  try {
    change = structuredClone(operation);
  } catch {
    throw new InvalidDocumentError();
  }
  const kind = `content.manuscript.${change.kind}`;
  const key = context.idempotencyKey;
  // Both the owner grant and the original exact revision must be addressable
  // before the executor may return a receipt, even after the head has moved.
  const seed = createHmac('sha256', deps.routeKey)
    .update(JSON.stringify([kind, authorId, key]))
    .digest('hex');
  const catalogueId = change.kind === 'create_book' ? derivedId(authorId, `book/${seed}`, route) : change.catalogueId;
  if (routeOf(catalogueId) !== route) throw new ContentNotFoundError();
  const documentId =
    change.kind === 'create_document'
      ? derivedId(catalogueId, `chapter/${seed}`, route)
      : change.kind === 'revise_document'
        ? change.documentId
        : catalogueId;
  if (routeOf(documentId) !== route) throw new ContentNotFoundError();
  if ('expectedRevisionId' in change && routeOf(change.expectedRevisionId) !== route)
    throw new RevisionPreconditionError();
  if (change.kind === 'set_visibility' && change.visibility !== 'draft' && change.visibility !== 'published')
    throw new InvalidDocumentError();
  const revisionId = derivedId(documentId, `revision/${seed}`, route);
  let digest: Uint8Array;
  try {
    digest = requestDigest(kind, actor, { change, revisionId });
  } catch {
    // Canonical JSON rejects lone surrogates before the document validator runs.
    throw new InvalidDocumentError();
  }
  let origin: Pick<ManuscriptWrite, 'titleFromRevisionId' | 'replaceErasedTitle'> = {};
  if (change.kind === 'revise_document') {
    if (!change.input || typeof change.input !== 'object' || Array.isArray(change.input))
      throw new InvalidDocumentError();
    const { titleFromRevisionId, replaceErasedTitle, ...draft } = change.input;
    if (
      (titleFromRevisionId !== undefined &&
        (typeof titleFromRevisionId !== 'string' || routeOf(titleFromRevisionId) !== route)) ||
      (replaceErasedTitle !== undefined && replaceErasedTitle !== true) ||
      (documentId !== catalogueId && (titleFromRevisionId !== undefined || replaceErasedTitle !== undefined))
    )
      throw new InvalidDocumentError();
    origin = {
      ...(titleFromRevisionId ? { titleFromRevisionId } : {}),
      ...(replaceErasedTitle ? { replaceErasedTitle } : {}),
    };
    change.input = draft;
  }
  const byline = change.kind === 'set_visibility' ? undefined : (change.input as ManuscriptBookInput)?.byline;
  if (byline !== undefined) {
    if (
      documentId !== catalogueId ||
      actor.requestedBy !== null ||
      (byline !== null &&
        (typeof byline !== 'object' ||
          typeof byline.claimId !== 'string' ||
          typeof byline.subjectId !== 'string' ||
          typeof byline.label !== 'string'))
    )
      throw new InvalidDocumentError();
  }
  const write: ManuscriptWrite = {
    ...(byline !== undefined ? { byline } : {}),
    ...origin,
    route,
    authorId,
    catalogueId,
    documentId,
    revisionId,
    expectedRevisionId: 'expectedRevisionId' in change ? change.expectedRevisionId : null,
    visibility: change.kind === 'set_visibility' ? change.visibility : null,
  };
  const base =
    change.kind === 'create_book'
      ? manuscriptCreateAuthorization(deps, actor, catalogueId, context)
      : manuscriptAuthorization(deps, actor, catalogueId, context);
  const authorization: CommandAuthorization = {
    ...base,
    async authorize(tx, attempt, evidence) {
      const mode = await base.authorize(tx, attempt, evidence);
      const existing = await lockManuscript(tx, write);
      if (byline && !(await currentByline(tx, authorId, byline))) throw new ContentNotFoundError();
      return existing && write.expectedRevisionId === null ? 'receipt-only' : mode;
    },
  };
  return runCommand<HostedDocumentTarget>(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition: partitionOf(route),
      deadline: context.deadline,
      clock: deps.clock,
      receipt: { kind, key, digest },
      authorization,
    },
    async (tx, { transactionId, time }) => {
      const recording = { transactionId, recordedAt: authoritativeTimeValue(time) };
      const saved =
        change.kind === 'set_visibility'
          ? await copyManuscriptOpening(tx, write, recording)
          : await saveManuscript(tx, write, manuscriptSnapshot(change.input, documentId !== catalogueId), recording);
      const events: CommandEvent[] = [
        {
          type: 'com.rezics.content.manuscript.changed.v1',
          subject: catalogueId,
          data: { catalogueId, documentId, revisionId },
        },
      ];
      if (change.kind === 'create_book') {
        const structureId = newId(route);
        await initializeManuscriptAuthority(tx, actor, catalogueId, transactionId, time);
        await initializeManuscriptCatalogue(tx, catalogueId, structureId, transactionId, time);
        events.push({
          type: 'com.rezics.content.hosted-catalogue.create.v1',
          subject: catalogueId,
          data: { catalogueId, revisionId: structureId },
        });
      }
      // A withdrawal cannot acquire new media and must survive a missing image.
      if (write.visibility !== 'draft')
        await claimManuscriptMedia(tx, {
          author: actor,
          catalogueId,
          documentId,
          revisionId,
          mediaIds: saved.mediaIds,
        });
      if (change.kind === 'set_visibility' && saved.previousPublishedRevisionId !== null)
        events.push(...(await retireDiscovery(tx, catalogueId)));
      if (
        change.kind === 'set_visibility' &&
        (change.visibility === 'published' || saved.previousPublishedRevisionId !== null)
      )
        events.push({
          type: 'com.rezics.content.manuscript.visibility.v1',
          subject: catalogueId,
          data: {
            catalogueId,
            revisionId,
            visibility: change.visibility,
            previousPublishedRevisionId: saved.previousPublishedRevisionId,
          },
        });
      return { value: { catalogueId, documentId, revisionId, sha256: saved.sha256 }, events };
    },
  );
}
