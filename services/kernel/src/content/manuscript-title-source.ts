import { currentCommand, type CommandTransaction } from '../command/command.ts';
import { routeOf } from '../route/route.ts';
import { lockKnowledgeRevisionAccounts, readAccountCommandState } from './access-port.ts';
import { RevisionPreconditionError } from './commands.ts';
import type { ManuscriptSnapshot, ManuscriptWrite } from './manuscript-store.ts';
import { savedByline, currentByline } from './manuscript-byline.ts';
import source from './manuscript-title-source.sql';
import { ContentNotFoundError } from './reads.ts';

export type OpeningChange =
  | { kind: 'edit'; title: string; accountId: string }
  | { kind: 'revise'; snapshot: ManuscriptSnapshot }
  | { kind: 'visibility' };

/** Preserve provenance when saving other fields, restoring a revision, or
 * deciding visibility. A stale private copy must not recreate a removed title. */
export async function openingTitle(tx: CommandTransaction, write: ManuscriptWrite, change: OpeningChange) {
  const { route, authorId, catalogueId, expectedRevisionId, titleFromRevisionId } = write;
  const command = currentCommand(tx);
  if (!expectedRevisionId || catalogueId !== write.documentId) throw new RevisionPreconditionError();
  if (
    command.authorization?.mode !== 'execute' ||
    command.authorization.resource.id !== catalogueId ||
    command.authorization.resource.route !== route
  )
    throw new ContentNotFoundError();
  if (change.kind === 'edit') {
    if (
      command.authorization?.action !== 'manuscript:edit_title' ||
      command.basis?.actorAccountId !== change.accountId ||
      write.visibility !== null
    )
      throw new ContentNotFoundError();
  } else if (
    command.basis?.actorAccountId !== authorId ||
    command.authorization?.action !== 'manuscript:revise' ||
    (write.visibility !== null) !== (change.kind === 'visibility')
  )
    throw new ContentNotFoundError();

  const row = await source.run(tx, {
    route,
    catalogue_id: catalogueId,
    expected: expectedRevisionId,
    source: titleFromRevisionId ?? null,
  });
  if (!row || row.head_title == null || row.source_title == null) throw new RevisionPreconditionError();
  // The title editor cannot change attribution. Withdrawal must survive loss of the claim.
  if (change.kind !== 'edit' && write.visibility !== 'draft' && write.byline === undefined) {
    const byline = savedByline(row);
    if (byline && !(await currentByline(tx, authorId, byline))) throw new ContentNotFoundError();
  }
  if (change.kind === 'visibility' && write.visibility === 'draft' && (row.head_terminal || !row.head_title))
    return { title: '', editor: null };
  if (row.head_terminal || (row.head_title === '') !== Boolean(write.replaceErasedTitle))
    throw new RevisionPreconditionError();
  if (change.kind === 'edit') {
    if (row.head_title.trim() === change.title.trim()) throw new RevisionPreconditionError();
    return { title: change.title, editor: change.accountId };
  }

  const title = change.kind === 'revise' ? change.snapshot.title : row.head_title;
  if (titleFromRevisionId && (row.source_terminal || !row.source_title)) throw new RevisionPreconditionError();
  const editor =
    title.trim() === row.head_title.trim()
      ? row.head_editor
      : title.trim() === row.source_title.trim()
        ? row.source_editor
        : null;
  if (editor) {
    // Holding the existing contributor through commit prevents a new copy
    // appearing behind a completed deletion page. A suspended editor cannot
    // prevent the author withdrawing the existing opening.
    const state = await lockKnowledgeRevisionAccounts(tx, editor, authorId, route);
    if (state !== 'active') {
      const account = await readAccountCommandState(tx, routeOf(editor)!, editor);
      if (write.visibility !== 'draft' || state !== 'author_unavailable' || !account || account.state === 'deleted')
        throw new RevisionPreconditionError();
    }
  }
  return { title, editor };
}
