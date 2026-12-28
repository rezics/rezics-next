import { canonicalLanguageKey } from '@rezics/definitions/language';
import { boundedReadWindow } from '../database/pool.ts';
import { routeOf } from '../route/route.ts';
import { bindingBody, bodyMetadata, validateChapterSelection } from './hosted-chapter-languages.ts';
import { pageHostedLanguageBindings } from './hosted-chapter-language-store.ts';
import { hostedCursorBinding } from './hosted-chapters-cursor.ts';
import { HOSTED_PAGE_LIMIT } from './contract/hosted-chapters-limits.ts';
import {
  InvalidHostedCursorError,
  InvalidHostedStructureError,
  type HostedChapterTarget,
  type HostedDependencies,
  type HostedReadSelection,
} from './hosted-chapters-model.ts';
import { readHostedOccurrenceSelection } from './hosted-chapters-reads.ts';
import { readHostedReleaseCursor, writeHostedReleaseCursor } from './hosted-release-cursor.ts';
import type { ReadContext } from './model.ts';
import { snapshot, ContentNotFoundError } from './reads.ts';

/** One frozen raw key page, sparse current disclosure, no body hydration or lifetime language cap. */
export async function listHostedChapterLanguages(
  deps: HostedDependencies,
  catalogueId: string,
  occurrenceId: string,
  selection: HostedReadSelection & Readonly<{ limit?: number; cursor?: string }>,
  context: ReadContext,
) {
  const limit = selection.limit ?? HOSTED_PAGE_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > HOSTED_PAGE_LIMIT) throw new InvalidHostedStructureError();
  const binding = {
    ...hostedCursorBinding(catalogueId, selection, context, { mode: 'children', parentId: null, occurrenceId, limit }),
    operation: 'content.hosted-catalogue.languages',
  };
  const decoded =
    selection.cursor === undefined
      ? null
      : readHostedReleaseCursor(deps.tokens, binding, selection.cursor, deps.clock().getTime());
  const after = decoded?.after;
  if (
    after &&
    (after.length !== 3 ||
      typeof after[0] !== 'string' ||
      typeof after[1] !== 'string' ||
      !/^(?:0|[1-9][0-9]{0,18})$/.test(after[1]) ||
      BigInt(after[1]) > 9_223_372_036_854_775_807n ||
      routeOf(after[0]) !== routeOf(catalogueId) ||
      typeof after[2] !== 'string' ||
      canonicalLanguageKey(after[2]) !== after[2])
  )
    throw new InvalidHostedCursorError();
  const admitted = await readHostedOccurrenceSelection(
    deps,
    catalogueId,
    occurrenceId,
    after ? { ...selection, revisionId: after[0] as string } : selection,
    context,
  );
  if (decoded && decoded.epoch !== admitted.selected.epoch) throw new InvalidHostedCursorError();
  const chapter = admitted.placement;
  if (chapter.kind !== 'chapter') throw new ContentNotFoundError();
  validateChapterSelection(admitted.selected.view, chapter);
  const rows = chapter.bodyLanguages
    ? (
        await snapshot(deps, catalogueId, context, (tx) =>
          pageHostedLanguageBindings(
            tx,
            catalogueId,
            occurrenceId,
            chapter.bodyLanguages!,
            after ? { firstVersion: after[1] as string, language: after[2] as string } : null,
            limit + 1,
          ),
        )
      ).value
    : [];
  const guards = await boundedReadWindow(rows.slice(0, limit), 4, async (row) => {
    const body = bindingBody(chapter, row);
    return {
      body,
      guard: body ? await bodyMetadata(deps, admitted.selected.view, body, context, admitted.selected.consents) : null,
    };
  });
  const items: Array<{ language: string; title: string; target: HostedChapterTarget; isDefault: boolean }> = [];
  const anchors = [admitted.anchor];
  for (const { body, guard } of guards) {
    const current = await guard?.final();
    if (body && current) {
      anchors.push(current.anchor);
      items.push({
        language: body.selectedLanguage!,
        title: body.title,
        target: body.target,
        isDefault: body.selectedLanguage === chapter.bodyLanguages?.defaultLanguage,
      });
    }
  }
  const final = await admitted.selected.finishChapters(items.map((item) => item.target));
  anchors.push(...final.anchors);
  const last = rows.slice(0, limit).at(-1);
  const nextCursor =
    rows.length > limit && last
      ? writeHostedReleaseCursor(deps.tokens, binding, {
          epoch: admitted.selected.epoch,
          after: [admitted.selected.view.revisionId, last.firstVersion, last.language],
          issuedAt: decoded?.issuedAt ?? deps.clock().getTime(),
        })
      : null;
  return {
    value: {
      ...admitted.selected.view,
      occurrenceId,
      items: items.filter((item) => final.admits(item.target)),
      nextCursor,
    },
    anchors,
  };
}
