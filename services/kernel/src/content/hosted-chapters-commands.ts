import type { Actor } from '../request/access.ts';
import {
  authoritativeTimeValue,
  principalCommandIdentity,
  preflightCommandReceipt,
  runCommand,
  type AuthoritativeTime,
  type CommandAuthorization,
  type CommandTransaction,
} from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { ContentNotFoundError, RevisionPreconditionError, type ContentCommandDependencies } from './commands.ts';
import { hostedCatalogueAuthorization } from './hosted-catalogue-authorization.ts';
import { validateHostedTarget } from './hosted-target.ts';
import {
  prepareHostedPublicationPoint,
  type HostedPublicationPointPreparation,
  type HostedPublicationPointReads,
} from './hosted-publication-point.ts';
import { requireGamebookEntry, validateGamebookChapters } from './hosted-gamebook.ts';
import type { HostedPublicationPointInput } from './hosted-publication-point-selection.ts';
import { commitHostedVersionPublicationPoint } from './hosted-version-publication-write.ts';
import { HostedVersionPublicationWriteError } from './hosted-version-publication-write-model.ts';
import { advanceManuscriptEstimate, replaceManuscriptEstimate } from './hosted-manuscript-estimate.ts';
import { recordHostedChapterReleases } from './hosted-chapter-release-store.ts';
import { prepareHostedChapterReleases, type ReleaseEvidence } from './hosted-chapter-release-eligibility.ts';
import { snapshot } from './reads.ts';
import { validateHostedChapterAttachments } from './hosted-chapters-attachments.ts';
import { commitHostedDirectSelection } from './hosted-direct-selection.ts';
import { appendHostedOrderedRootChapter, hostedOrderedReleasePlacements } from './hosted-ordered-chapters.ts';
import { orderHostedPlacements, selectHostedRelease } from './hosted-chapters-tree.ts';
import { hostedCatalogue } from './hosted-chapters-store.ts';
import {
  InvalidHostedStructureError,
  type HostedCommandContext,
  type HostedCommandValue,
  type HostedCreateInput,
  type HostedDependencies,
  type HostedDraftPointInsertInput,
  type HostedDraftPointRemoveInput,
  type HostedReviseInput,
  type HostedPublishInput,
  type HostedRootAppendInput,
  type OrderedHostedPlacement,
} from './hosted-chapters-model.ts';
import { commitHostedDraftPointWrite, type HostedDraftPointMutation } from './hosted-version-draft-write.ts';
import {
  prepareHostedChapterLanguageRows,
  retainHostedChapterLanguageAssociations,
  freezeHostedChapterLanguageNamespaces,
  commitHostedChapterLanguageNamespace,
  type HostedLanguageSnapshotRow,
} from './hosted-chapter-languages.ts';
import { HOSTED_PLACEMENT_LIMIT } from './hosted-chapters-limits.ts';

export type HostedCommandDependencies = HostedDependencies & ContentCommandDependencies;

/** Create an empty outline in the same command as the author's opening manuscript. */
export async function initializeManuscriptCatalogue(
  tx: CommandTransaction,
  catalogueId: string,
  revisionId: string,
  transactionId: string,
  time: AuthoritativeTime,
) {
  const route = routeOf(catalogueId);
  if (route === null || routeOf(revisionId) !== route) throw new InvalidHostedStructureError();
  await tx.query(
    `INSERT INTO content.hosted_catalogue(route,catalogue_id,manuscript_id,head_revision_id)
       VALUES ($1,$2,$2,$3)`,
    [route, catalogueId, revisionId],
  );
  await commitHostedDirectSelection(tx, catalogueId, [], {
    kind: 'structure',
    revisionId,
    transactionId,
    recordedAt: authoritativeTimeValue(time),
    expectedDraftRevisionId: revisionId,
  });
}

type Mutation =
  | { kind: 'create'; input: HostedCreateInput }
  | { kind: 'revise'; input: HostedReviseInput }
  | { kind: 'append'; input: HostedRootAppendInput }
  | { kind: 'publish'; input: HostedPublishInput };

export function createHostedCatalogue(
  deps: HostedCommandDependencies,
  actor: Actor,
  input: HostedCreateInput,
  context: HostedCommandContext,
) {
  return mutate(deps, actor, input.postId, { kind: 'create', input }, context);
}
export function reviseHostedCatalogue(
  deps: HostedCommandDependencies,
  actor: Actor,
  catalogueId: string,
  input: HostedReviseInput,
  context: HostedCommandContext,
) {
  return mutate(deps, actor, catalogueId, { kind: 'revise', input }, context);
}
export function publishHostedCatalogue(
  deps: HostedCommandDependencies,
  actor: Actor,
  catalogueId: string,
  input: HostedPublishInput,
  context: HostedCommandContext,
) {
  return mutate(deps, actor, catalogueId, { kind: 'publish', input }, context);
}

/** Appends one root chapter to an exact draft head. Shares native edit authority,
 * deadlines, receipt replay, transaction retries and final container checks. */
export function appendHostedRootChapter(
  deps: HostedCommandDependencies,
  actor: Actor,
  catalogueId: string,
  input: HostedRootAppendInput,
  context: HostedCommandContext,
) {
  return mutate(deps, actor, catalogueId, { kind: 'append', input }, context);
}

/** Insert one occurrence at a parent/before anchor on the expected versioned draft. */
export function insertHostedDraftPoint(
  deps: HostedCommandDependencies,
  actor: Actor,
  catalogueId: string,
  input: HostedDraftPointInsertInput,
  context: HostedCommandContext,
) {
  return mutatePoint(deps, actor, catalogueId, { operation: 'insert', ...input }, context);
}

/** Remove one occurrence and its stored subtree from the expected versioned draft. */
export function removeHostedDraftPoint(
  deps: HostedCommandDependencies,
  actor: Actor,
  catalogueId: string,
  input: HostedDraftPointRemoveInput,
  context: HostedCommandContext,
) {
  return mutatePoint(deps, actor, catalogueId, { operation: 'remove', ...input }, context);
}

/** Build the native admission and receipt binding for a point operation. The
 * storage owner supplies reads pinned to the request's expected Book versions;
 * the returned preparation is consumed by its transaction writer. */
export async function prepareHostedPublicationPointCommand(
  deps: HostedCommandDependencies,
  actor: Actor,
  catalogueId: string,
  operation: HostedPublicationPointInput,
  reads: HostedPublicationPointReads,
  context: HostedCommandContext,
) {
  // Receipt preflight and every authorization attempt must select the same chapter and ancestors.
  operation = structuredClone(operation);
  const route = routeOf(catalogueId);
  if (route === null || actor.kind !== 'account') throw new ContentNotFoundError();
  const initial = (await snapshot(deps, catalogueId, context, (client) => hostedCatalogue(client, catalogueId))).value;
  if (!initial) throw new ContentNotFoundError();

  const kind = `content.hosted-catalogue.${operation.kind}`;
  const receipt = {
    kind,
    key: context.idempotencyKey,
    digest: requestDigest(kind, actor, { catalogueId, input: operation.input }),
  };
  const base = hostedCatalogueAuthorization(deps, actor, initial.thread_id, catalogueId, context);
  const namespaceId = newId(route);
  const preparedByTime = new WeakMap<AuthoritativeTime, HostedPublicationPointPreparation>();
  const authorization: CommandAuthorization = {
    ...base,
    async prepare(attempt) {
      const prepared = await prepareHostedPublicationPoint(deps, catalogueId, operation, reads, {
        actor,
        deadline: context.deadline,
      });
      // Mint current write authority after selection and foreign attachment reads.
      const evidence = await base.prepare!(attempt);
      const frozen = new Map(
        freezeHostedChapterLanguageNamespaces(prepared.selection.changedPlacements, namespaceId).map((placement) => [
          placement.occurrenceId,
          placement,
        ]),
      );
      const selection =
        prepared.selection.kind === 'publishChapter'
          ? {
              ...prepared.selection,
              chapter: frozen.get(prepared.selection.chapter.occurrenceId) ?? prepared.selection.chapter,
              changedPlacements: [...frozen.values()],
            }
          : {
              ...prepared.selection,
              draftChapter: frozen.get(prepared.selection.draftChapter.occurrenceId) ?? prepared.selection.draftChapter,
              changedPlacements: [...frozen.values()],
            };
      preparedByTime.set(attempt.time, { ...prepared, selection });
      return evidence;
    },
  };

  return {
    catalogueId,
    namespaceId,
    threadId: initial.thread_id,
    partition: partitionOf(route),
    receipt,
    receiptAuthorization: base,
    authorization,
    prepared(time: AuthoritativeTime) {
      const result = preparedByTime.get(time);
      if (!result) throw new Error('Hosted point command has no preparation for this attempt');
      return result;
    },
  };
}

/** Publish one selected draft point after current admission and receipt preflight.
 * The exact selection is read only after a missing receipt, then all index and
 * pointer changes commit on the ordinary Content command transaction. */
export async function publishHostedPublicationPoint(
  deps: HostedCommandDependencies,
  actor: Actor,
  catalogueId: string,
  operation: HostedPublicationPointInput,
  reads: HostedPublicationPointReads,
  context: HostedCommandContext,
) {
  const command = await prepareHostedPublicationPointCommand(deps, actor, catalogueId, operation, reads, context);
  const commandOptions = {
    ...principalCommandIdentity(actor),
    partition: command.partition,
    deadline: context.deadline,
    clock: deps.clock,
    receipt: command.receipt,
  };
  const replay = await preflightCommandReceipt<HostedCommandValue>(deps.pool, {
    ...commandOptions,
    authorization: command.receiptAuthorization,
  });
  if (replay) return replay;

  const revisionId = command.namespaceId;
  return runCommand<HostedCommandValue>(
    deps.pool,
    { ...commandOptions, authorization: command.authorization },
    async (tx, { transactionId, time }) => {
      const current = await hostedCatalogue(tx, catalogueId);
      if (!current || current.thread_id !== command.threadId) throw new ContentNotFoundError();
      const prepared = command.prepared(time);
      if (
        current.head_revision_id !== prepared.selection.expectedRevisionId ||
        current.publication_id !== prepared.selection.expectedPublicationId
      )
        throw new RevisionPreconditionError();

      await prepared.final(tx);
      const releases = [
        ...prepared.selection.changedPlacements.flatMap((entry) =>
          entry.kind === 'chapter'
            ? [
                {
                  occurrenceId: entry.occurrenceId,
                  language: '',
                  ...(entry.chapterRole === undefined ? {} : { chapterRole: entry.chapterRole }),
                },
              ]
            : [],
        ),
        ...(prepared.languageRows ?? []),
      ];
      try {
        await commitHostedVersionPublicationPoint(tx, {
          catalogueId,
          revisionId,
          recordedTransactionId: transactionId,
          recordedAt: authoritativeTimeValue(time),
          selection: prepared.selection,
          gamebookEntryId: prepared.gamebookEntryId,
        });
        if (current.thread_id === null)
          await advanceManuscriptEstimate(tx, catalogueId, revisionId, prepared.selection);
        if (prepared.languageRows !== null)
          await commitHostedChapterLanguageNamespace(
            tx,
            catalogueId,
            command.namespaceId,
            revisionId,
            prepared.languageRows,
          );
        await recordHostedChapterReleases(tx, catalogueId, { publicationId: revisionId }, releases);
      } catch (error) {
        if (error instanceof HostedVersionPublicationWriteError) throw new RevisionPreconditionError();
        throw error;
      }

      const value = { catalogueId, revisionId };
      return {
        value,
        events: [
          {
            type: 'com.rezics.content.hosted-catalogue.publish.v1',
            subject: catalogueId,
            data: value,
          },
        ],
      };
    },
  );
}

async function mutate(
  deps: HostedCommandDependencies,
  actor: Actor,
  catalogueId: string,
  mutation: Mutation,
  context: HostedCommandContext,
) {
  mutation = structuredClone(mutation);
  const route = routeOf(catalogueId);
  if (route === null || actor.kind !== 'account') throw new ContentNotFoundError();
  if (mutation.kind !== 'create' && routeOf(mutation.input.expectedRevisionId) !== route)
    throw new InvalidHostedStructureError('Invalid expected structure revision');
  if (
    mutation.kind === 'publish' &&
    mutation.input.expectedPublicationId !== null &&
    routeOf(mutation.input.expectedPublicationId) !== route
  )
    throw new InvalidHostedStructureError('Invalid expected publication');
  const initial = (await snapshot(deps, catalogueId, context, (client) => hostedCatalogue(client, catalogueId))).value;
  const threadId = mutation.kind === 'create' ? mutation.input.threadId : initial?.thread_id;
  if (threadId === undefined || (threadId === null ? mutation.kind === 'create' : routeOf(threadId) !== route))
    throw new ContentNotFoundError();
  const authored =
    mutation.kind === 'publish'
      ? null
      : orderHostedPlacements(
          catalogueId,
          mutation.kind === 'append'
            ? [
                {
                  occurrenceId: mutation.input.occurrenceId,
                  parentId: null,
                  position: 0,
                  title: mutation.input.title,
                  kind: 'chapter',
                  target: mutation.input.target,
                  ...(mutation.input.chapterRole === undefined ? {} : { chapterRole: mutation.input.chapterRole }),
                },
              ]
            : mutation.input.placements,
        );
  const kind = `content.hosted-catalogue.${mutation.kind}`;
  const receipt = {
    kind,
    key: context.idempotencyKey,
    digest: requestDigest(kind, actor, { catalogueId, input: mutation.input }),
  };
  const base = hostedCatalogueAuthorization(deps, actor, threadId, catalogueId, context);
  const prepared = new WeakMap<AuthoritativeTime, readonly OrderedHostedPlacement[]>();
  const releaseEvidence = new WeakMap<AuthoritativeTime, ReleaseEvidence>();
  const preparedLanguages = new WeakMap<AuthoritativeTime, readonly HostedLanguageSnapshotRow[] | null>();
  const authorization: CommandAuthorization = {
    ...base,
    async prepare(attempt) {
      let placements =
        mutation.kind === 'publish'
          ? (
              await snapshot(deps, catalogueId, context, async (client) => {
                const selected = mutation.input;
                const ordered = await hostedOrderedReleasePlacements(
                  client,
                  catalogueId,
                  selected.expectedRevisionId,
                  selected.occurrenceIds,
                );
                return selectHostedRelease(ordered, selected.occurrenceIds);
              })
            ).value
          : authored!;
      if (mutation.kind === 'revise')
        placements = await retainHostedChapterLanguageAssociations(
          deps,
          catalogueId,
          mutation.input.expectedRevisionId,
          placements,
          { actor, deadline: context.deadline },
        );
      await validateHostedChapterAttachments(deps, placements, { actor, deadline: context.deadline }, catalogueId);
      let languageRows: readonly HostedLanguageSnapshotRow[] | null = null;
      if (mutation.kind === 'publish') {
        const languages = await prepareHostedChapterLanguageRows(
          deps,
          catalogueId,
          placements,
          { actor, deadline: context.deadline },
          HOSTED_PLACEMENT_LIMIT,
        );
        await validateHostedChapterAttachments(
          deps,
          languages.placements,
          { actor, deadline: context.deadline },
          catalogueId,
        );
        const entryId = mutation.input.gamebookEntryId;
        if (entryId !== undefined) {
          const chapters = placements.filter((placement) => placement.kind === 'chapter');
          const selected = new Set(chapters.map((chapter) => chapter.occurrenceId));
          const membership = async () => selected;
          await requireGamebookEntry(entryId, membership);
          await validateGamebookChapters(deps, { actor, deadline: context.deadline }, chapters, languages.rows, {
            entryId,
            membership,
          });
        }
        if (placements.some((placement) => placement.kind === 'chapter' && placement.bodyLanguages !== undefined)) {
          languageRows = languages.rows;
          placements = freezeHostedChapterLanguageNamespaces(placements, revisionId);
        }
        releaseEvidence.set(
          attempt.time,
          await prepareHostedChapterReleases(
            deps,
            catalogueId,
            threadId,
            revisionId,
            placements,
            languageRows,
            context.deadline,
          ),
        );
      }
      // Attachment currentness can outlast Access evidence. Mint the write
      // proof afterward; transactional authorization still rechecks authority.
      const evidence = await base.prepare!(attempt);
      // Only complete preparation supplies this attempt's immutable selection.
      // A retry repeats admission and selection outside the write transaction.
      prepared.set(attempt.time, placements);
      preparedLanguages.set(attempt.time, languageRows);
      return evidence;
    },
  };
  const commandOptions = {
    ...principalCommandIdentity(actor),
    partition: partitionOf(route),
    deadline: context.deadline,
    clock: deps.clock,
    receipt,
  };
  const replay = await preflightCommandReceipt<HostedCommandValue>(deps.pool, {
    ...commandOptions,
    authorization: base,
  });
  if (replay) return replay;

  const revisionId = newId(route);
  return runCommand<HostedCommandValue>(
    deps.pool,
    { ...commandOptions, authorization },
    async (tx, { transactionId, time }) => {
      const releases = await releaseEvidence.get(time)?.(tx);
      const current = await hostedCatalogue(tx, catalogueId, true);
      // Preconditions belong after the receipt seam: a committed exact retry survives later edits.
      if (mutation.kind === 'create') {
        if (current) throw new RevisionPreconditionError();
        const inserted = await tx.query(
          `INSERT INTO content.hosted_catalogue(route,catalogue_id,thread_id,head_revision_id)
         VALUES ($1,$2,$3,$4) ON CONFLICT (route,catalogue_id) DO NOTHING RETURNING catalogue_id`,
          [route, catalogueId, threadId, revisionId],
        );
        if (!inserted.rows.length) throw new RevisionPreconditionError();
      } else {
        if (!current || current.thread_id !== threadId) throw new ContentNotFoundError();
        if (
          current.head_revision_id !== mutation.input.expectedRevisionId ||
          (mutation.kind === 'publish' && current.publication_id !== mutation.input.expectedPublicationId)
        )
          throw new RevisionPreconditionError();
      }
      if (mutation.kind === 'append') {
        await appendHostedOrderedRootChapter(
          tx,
          catalogueId,
          mutation.input.expectedRevisionId,
          { revisionId, recordedTransactionId: transactionId, recordedAt: authoritativeTimeValue(time) },
          prepared.get(time)![0] as Extract<OrderedHostedPlacement, { kind: 'chapter' }>,
        );
      } else {
        const recorded = {
          revisionId,
          transactionId,
          recordedAt: authoritativeTimeValue(time),
          expectedDraftRevisionId: mutation.kind === 'create' ? revisionId : mutation.input.expectedRevisionId,
        };
        const generationId = await commitHostedDirectSelection(
          tx,
          catalogueId,
          prepared.get(time)!,
          mutation.kind === 'publish'
            ? {
                ...recorded,
                kind: 'publication',
                expectedPublicationId: mutation.input.expectedPublicationId,
                gamebookEntryId: mutation.input.gamebookEntryId ?? null,
              }
            : { ...recorded, kind: 'structure' },
        );
        if (mutation.kind === 'publish' && threadId === null)
          await replaceManuscriptEstimate(tx, catalogueId, generationId, revisionId, prepared.get(time)!);
      }
      const languageRows = preparedLanguages.get(time);
      if (mutation.kind === 'publish' && languageRows != null)
        await commitHostedChapterLanguageNamespace(tx, catalogueId, revisionId, revisionId, languageRows);
      if (releases) await recordHostedChapterReleases(tx, catalogueId, { publicationId: revisionId }, releases);
      const value = { catalogueId, revisionId };
      return {
        value,
        events: [
          {
            type: `com.rezics.content.hosted-catalogue.${mutation.kind === 'append' ? 'revise' : mutation.kind}.v1`,
            subject: catalogueId,
            data: value,
          },
        ],
      };
    },
  );
}

function pointAttachments(input: HostedDraftPointMutation): OrderedHostedPlacement[] {
  if (input.operation !== 'insert' || input.placement.kind !== 'chapter') return [];
  return [
    {
      occurrenceId: input.occurrenceId,
      parentId: input.parentId,
      position: 0,
      ordinal: 0,
      title: input.title,
      kind: 'chapter',
      target: input.placement.target,
      ...(input.placement.chapterRole === undefined ? {} : { chapterRole: input.placement.chapterRole }),
    },
  ];
}

function assertPointRoutes(route: number, input: HostedDraftPointMutation) {
  if (routeOf(input.expectedRevisionId) !== route)
    throw new InvalidHostedStructureError('Invalid expected structure revision');
  if (routeOf(input.occurrenceId) !== route) throw new InvalidHostedStructureError('Invalid hosted draft point anchor');
  if (input.operation === 'insert') {
    if (input.parentId !== null && routeOf(input.parentId) !== route)
      throw new InvalidHostedStructureError('Invalid hosted draft point anchor');
    if (input.beforeOccurrenceId !== null && routeOf(input.beforeOccurrenceId) !== route)
      throw new InvalidHostedStructureError('Invalid hosted draft point anchor');
  }
}

async function mutatePoint(
  deps: HostedCommandDependencies,
  actor: Actor,
  catalogueId: string,
  input: HostedDraftPointMutation,
  context: HostedCommandContext,
) {
  input = structuredClone(input);
  const route = routeOf(catalogueId);
  if (route === null || actor.kind !== 'account') throw new ContentNotFoundError();
  assertPointRoutes(route, input);
  const initial = (await snapshot(deps, catalogueId, context, (client) => hostedCatalogue(client, catalogueId))).value;
  const threadId = initial?.thread_id;
  if (threadId === undefined || (threadId !== null && routeOf(threadId) !== route)) throw new ContentNotFoundError();
  if (input.operation === 'insert' && input.placement.kind === 'chapter')
    validateHostedTarget(input.placement.target, catalogueId);
  const kind = `content.hosted-catalogue.${input.operation === 'insert' ? 'insert-draft-point' : 'remove-draft-point'}`;
  const receipt = {
    kind,
    key: context.idempotencyKey,
    digest: requestDigest(kind, actor, { catalogueId, input }),
  };
  const base = hostedCatalogueAuthorization(deps, actor, threadId, catalogueId, context);
  const authorization: CommandAuthorization = {
    ...base,
    async prepare(attempt) {
      await validateHostedChapterAttachments(
        deps,
        pointAttachments(input),
        { actor, deadline: context.deadline },
        catalogueId,
      );
      // Mint short-lived Access evidence only after exact attachment admission.
      return base.prepare!(attempt);
    },
  };
  if (input.operation === 'insert') {
    const replay = await preflightCommandReceipt<HostedCommandValue>(deps.pool, {
      ...principalCommandIdentity(actor),
      partition: partitionOf(route),
      deadline: context.deadline,
      clock: deps.clock,
      receipt,
      authorization: base,
    });
    if (replay) return replay;
  }
  const revisionId = newId(route);
  return runCommand<HostedCommandValue>(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition: partitionOf(route),
      deadline: context.deadline,
      clock: deps.clock,
      receipt,
      authorization,
    },
    async (tx, { transactionId, time }) => {
      const current = await hostedCatalogue(tx, catalogueId, true);
      if (!current || current.thread_id !== threadId) throw new ContentNotFoundError();
      if (current.head_revision_id !== input.expectedRevisionId) throw new RevisionPreconditionError();
      await commitHostedDraftPointWrite(
        tx,
        catalogueId,
        {
          revisionId,
          recordedTransactionId: transactionId,
          recordedAt: authoritativeTimeValue(time),
        },
        input,
      );
      const value = { catalogueId, revisionId };
      return {
        value,
        events: [
          {
            type: 'com.rezics.content.hosted-catalogue.revise.v1',
            subject: catalogueId,
            data: value,
          },
        ],
      };
    },
  );
}
