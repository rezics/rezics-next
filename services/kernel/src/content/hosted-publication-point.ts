import type { AccessClient, Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { ContentNotFoundError } from './command-errors.ts';
import {
  hostedPublicationOpeningTarget,
  prepareHostedPointDisclosureEligibility,
  type HostedPointDisclosureEligibility,
} from './hosted-publication-point-eligibility.ts';
import {
  selectHostedPublicationPoint,
  type HostedPointSelection,
  type HostedPointSelectionReads,
  type HostedPublicationPointInput,
} from './hosted-publication-point-selection.ts';
import { validateHostedChapterAttachments } from './hosted-chapters-attachments.ts';
import { prepareHostedChapterLanguageRows, type HostedLanguageSnapshotRow } from './hosted-chapter-languages.ts';
import { HOSTED_PLACEMENT_LIMIT } from './contract/hosted-chapters-limits.ts';
import { hostedCatalogue } from './hosted-chapters-store.ts';
import type { HostedDependencies } from './hosted-chapters-model.ts';
import { validateHostedTarget } from './hosted-target.ts';
import { snapshot } from './reads.ts';
import { validateGamebookChapters } from './hosted-gamebook.ts';
import type { HostedVersionSnapshot } from './hosted-version-model.ts';
import { readHostedVersionOccurrences } from './hosted-version-store.ts';
import type { HostedVersionPointValue } from './hosted-version-draft-write.ts';

export type HostedPublicationPointReads = HostedPointSelectionReads &
  Readonly<{
    publicationSnapshot(id: string): Promise<HostedVersionSnapshot & { gamebookEntryId: string | null }>;
  }>;

export type HostedPointPreparationContext = Readonly<{ actor: Actor; deadline: number }>;

export type HostedPublicationPointPreparation = Readonly<{
  selection: HostedPointSelection;
  gamebookEntryId: string | null;
  disclosureEligibility: HostedPointDisclosureEligibility;
  languageRows: readonly HostedLanguageSnapshotRow[] | null;
  /** Run in the command finalizer before receipt and outbox writes. */
  final(client: AccessClient): Promise<void>;
}>;

function assertHostedPointRoute(route: number, id: string): void {
  if (routeOf(id) !== route) throw new ContentNotFoundError();
}

function validatePointRoutes(route: number, operation: HostedPublicationPointInput): void {
  const { input } = operation;
  assertHostedPointRoute(route, input.expectedRevisionId);
  assertHostedPointRoute(route, input.expectedPublicationId);
  assertHostedPointRoute(route, input.occurrenceId);
  if (operation.kind === 'publishChapter') {
    if (operation.input.parentId !== null) assertHostedPointRoute(route, operation.input.parentId);
    if (operation.input.beforeOccurrenceId !== null) assertHostedPointRoute(route, operation.input.beforeOccurrenceId);
    for (const ancestor of operation.input.selectedAncestors) {
      assertHostedPointRoute(route, ancestor.occurrenceId);
      if (ancestor.beforeOccurrenceId !== null) assertHostedPointRoute(route, ancestor.beforeOccurrenceId);
    }
  }
}

/** A stale pointer can be the result of this request committing after preflight.
 * Defer the rejection until the transaction has checked for that receipt. */
export async function prepareHostedPublicationPoint(
  deps: HostedDependencies,
  catalogueId: string,
  operation: HostedPublicationPointInput,
  reads: HostedPublicationPointReads,
  context: HostedPointPreparationContext,
): Promise<HostedPublicationPointPreparation | null> {
  const route = routeOf(catalogueId);
  if (route === null) throw new ContentNotFoundError();
  validatePointRoutes(route, operation);
  validateHostedTarget(operation.input.target, catalogueId);

  const catalogue = (await snapshot(deps, catalogueId, context, (client) => hostedCatalogue(client, catalogueId)))
    .value;
  if (!catalogue?.publication_id) throw new ContentNotFoundError();
  if (
    catalogue.head_revision_id !== operation.input.expectedRevisionId ||
    catalogue.publication_id !== operation.input.expectedPublicationId
  )
    return null;

  const selection = await selectHostedPublicationPoint(reads, operation);
  const languages = await prepareHostedChapterLanguageRows(
    deps,
    catalogueId,
    selection.changedPlacements,
    context,
    HOSTED_PLACEMENT_LIMIT,
  );
  // The point commits the entire namespace. Its alternatives need the same
  // current consent and commit-time authority checks as the canonical text.
  const selected = [...selection.changedPlacements, ...languages.placements];
  await validateHostedChapterAttachments(deps, selected, context, catalogueId);

  // Point publication only inserts or replaces. Existing links and the entry
  // survive, so only changed programs and their own destinations need checking.
  const publication = await reads.publicationSnapshot(selection.expectedPublicationId);
  const entryId = publication.gamebookEntryId;
  if (entryId) {
    const chapters = selection.changedPlacements.filter((p) => p.kind === 'chapter');
    await validateGamebookChapters(deps, context, chapters, languages.rows, {
      entryId,
      async membership(ids) {
        const existing = (
          await snapshot(deps, catalogueId, context, (client) =>
            readHostedVersionOccurrences<HostedVersionPointValue>(client, publication, ids),
          )
        ).value;
        const selected = new Set(chapters.map((chapter) => chapter.occurrenceId));
        for (const [id, occurrence] of existing) if (occurrence.value.kind === 'chapter') selected.add(id);
        return selected;
      },
    });
  }
  const catalogueOpening = (
    await snapshot(deps, catalogueId, context, (client) =>
      hostedPublicationOpeningTarget(client, catalogueId, catalogue.thread_id),
    )
  ).value;
  if (!catalogueOpening) throw new ContentNotFoundError();
  const changedTargets = selected.flatMap((placement) => (placement.kind === 'chapter' ? [placement.target] : []));
  const disclosureEligibility = await prepareHostedPointDisclosureEligibility(
    deps,
    catalogueOpening,
    catalogueId,
    changedTargets,
    context,
  );
  if (!disclosureEligibility) throw new ContentNotFoundError();

  return {
    selection,
    gamebookEntryId: entryId,
    languageRows: selection.changedPlacements.some(
      (placement) => placement.kind === 'chapter' && placement.bodyLanguages !== undefined,
    )
      ? languages.rows
      : null,
    disclosureEligibility,
    async final(client) {
      if (!(await disclosureEligibility.final(client))) throw new ContentNotFoundError();
    },
  };
}
