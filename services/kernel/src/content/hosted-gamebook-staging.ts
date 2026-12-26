import { nativeSourceQuery, nativeQueryValues } from '../database/native-source-query.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import type { HostedDependencies } from './hosted-chapters-model.ts';
import { requireGamebookEntry, validateGamebookChapters, type GamebookChapter } from './hosted-gamebook.ts';
import {
  HOSTED_PUBLICATION_STAGING_STEP_LIMIT,
  HostedPublicationStagingConflictError,
  type HostedPublicationStagingLocator,
} from './hosted-publication-staging-model.ts';
import { readStagedTarget } from './hosted-publication-staging-target.ts';
import type { ReadContext } from './model.ts';
import { snapshot } from './reads.ts';
import advance from './hosted-gamebook-stage-advance.sql';
import members from './hosted-gamebook-stage-members.sql';
import page from './hosted-gamebook-stage-page.sql';

type GamebookStep = Readonly<{
  entryId: string;
  after: string;
  next: string | null;
  processed: number;
}>;

function keys(locator: HostedPublicationStagingLocator) {
  return { route: routeOf(locator.catalogueId)!, catalogue_id: locator.catalogueId, stage_id: locator.stageId };
}

/** After source exhaustion the stage is an exact, closed membership set. This
 * permits forward links, including links across pages of a partial release. */
export async function prepareGamebookStep(
  deps: HostedDependencies,
  context: ReadContext,
  locator: HostedPublicationStagingLocator,
  entryId: string,
  after: string,
): Promise<GamebookStep> {
  const key = keys(locator);
  const membership = async (ids: string[]) => {
    const rows = (
      await snapshot(deps, locator.catalogueId, context, (tx) => nativeSourceQuery(tx, members, { ...key, ids }))
    ).value;
    return new Set(rows.map((row) => row.occurrence_id));
  };
  if (after === '-1') await requireGamebookEntry(entryId, membership);
  const limit = HOSTED_PUBLICATION_STAGING_STEP_LIMIT;
  const rows = (
    await snapshot(deps, locator.catalogueId, context, (tx) =>
      nativeSourceQuery(tx, page, { ...key, after_order: after, page_size: limit + 1 }),
    )
  ).value;
  const selected = rows.slice(0, limit);
  const chapters: GamebookChapter[] = [];
  for (const row of selected) {
    if (row.kind !== 'chapter') continue;
    const { source_key, document_id, target_revision_id, sha256 } = row;
    if (!source_key || !document_id || !target_revision_id || !sha256)
      throw new HostedPublicationStagingConflictError('Staged Gamebook chapter has no source');
    chapters.push({
      occurrenceId: row.occurrence_id,
      target: readStagedTarget(locator.catalogueId, { source_key, document_id, target_revision_id, sha256 }),
    });
  }
  await validateGamebookChapters(deps, context, chapters, [], { entryId, membership });
  return {
    entryId,
    after,
    next: rows.length > limit ? selected.at(-1)!.source_order : null,
    processed: selected.length,
  };
}

export async function applyGamebookStep(
  tx: AccessClient,
  locator: HostedPublicationStagingLocator,
  step: GamebookStep,
) {
  const updated = await tx.query(
    advance.sql,
    nativeQueryValues(advance, {
      ...keys(locator),
      entry_id: step.entryId,
      after_order: step.after,
      next_order: step.next,
    }),
  );
  if (updated.rowCount !== 1) throw new HostedPublicationStagingConflictError('Gamebook preparation frontier changed');
}
