import { prepareHostedChapterLanguageRows } from './hosted-chapter-languages.ts';
import { validateHostedChapterAttachments } from './hosted-chapters-attachments.ts';
import { HOSTED_PLACEMENT_LIMIT } from './contract/hosted-chapters-limits.ts';
import { type HostedDependencies, type HostedPublishInput } from './hosted-chapters-model.ts';
import { selectHostedRelease } from './hosted-chapters-tree.ts';
import { requireGamebookEntry, validateGamebookChapters } from './hosted-gamebook.ts';
import { hostedOrderedReleasePlacements } from './hosted-ordered-chapters.ts';
import type { ReadContext } from './model.ts';
import { snapshot } from './reads.ts';

/** Resolve one bounded selection. A private review and each publication attempt
 * independently read the exact chapter and language pins under current authority. */
export async function prepareHostedDirectPublication(
  deps: HostedDependencies,
  catalogueId: string,
  input: HostedPublishInput,
  context: ReadContext,
) {
  const { expectedRevisionId, occurrenceIds, gamebookEntryId } = input;
  const { value: placements } = await snapshot(deps, catalogueId, context, async (client) => {
    const ordered = await hostedOrderedReleasePlacements(client, catalogueId, expectedRevisionId, occurrenceIds);
    return selectHostedRelease(ordered, occurrenceIds);
  });
  await validateHostedChapterAttachments(deps, placements, context, catalogueId);
  const languages = await prepareHostedChapterLanguageRows(
    deps,
    catalogueId,
    placements,
    context,
    HOSTED_PLACEMENT_LIMIT,
  );
  await validateHostedChapterAttachments(deps, languages.placements, context, catalogueId);
  if (gamebookEntryId !== undefined) {
    const chapters = placements.filter((placement) => placement.kind === 'chapter');
    const selected = new Set(chapters.map((chapter) => chapter.occurrenceId));
    const membership = async () => selected;
    await requireGamebookEntry(gamebookEntryId, membership);
    await validateGamebookChapters(deps, context, chapters, languages.rows, { entryId: gamebookEntryId, membership });
  }
  return { placements, languageRows: languages.rows };
}
