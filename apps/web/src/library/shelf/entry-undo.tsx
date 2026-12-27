import { useContext, useState, type FormEventHandler, type ReactNode } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Exposure } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import type {
  LibraryRemoveInput,
  LibraryRestoreReceipt,
  LibraryRestoreResult,
  ReloadedLibraryEntry,
} from './entries-read';
import { LibraryTitle } from '../title';

export type EntryFormContext = { locale: string; csrfToken?: string | null; returnTo?: string };

const entryActionClassName = 'ui-control-sm';

// Document responses have already checked this operation against the native exposure response.
function EntryOperation({
  operation,
  admitted,
  children,
}: {
  operation: 'library_entry.delete' | 'library_entry.restore';
  admitted?: boolean | undefined;
  children: ReactNode;
}) {
  return admitted ? children : <Exposure operation={operation}>{children}</Exposure>;
}

function ContextFields({ locale, csrfToken, returnTo }: EntryFormContext) {
  return (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="csrf_token" value={csrfToken ?? ''} />
      <input type="hidden" name="returnTo" value={returnTo ?? `/${locale}/library`} />
    </>
  );
}

/** The receipt is carried verbatim by a native form, including on a script-free response page. */
export function EntryUndoForm({
  undo,
  retry = false,
  admitted,
  onSubmit,
  disabled = false,
  ...context
}: EntryFormContext & {
  undo: LibraryRestoreReceipt;
  retry?: boolean;
  admitted?: boolean | undefined;
  onSubmit?: FormEventHandler<HTMLFormElement>;
  disabled?: boolean;
}) {
  const [key] = useState(() => undo.idempotencyKey ?? crypto.randomUUID());
  return (
    <EntryOperation operation="library_entry.restore" admitted={admitted}>
      <form
        method="post"
        action="/library/entry"
        onSubmit={onSubmit}
        className="flex min-w-0 max-w-full flex-wrap items-center gap-3 text-sm [overflow-wrap:anywhere]"
      >
        <ContextFields {...context} />
        <input type="hidden" name="intent" value="restore" />
        <input type="hidden" name="subjectId" value={undo.subjectId} />
        <input type="hidden" name="deletionId" value={undo.deletionId} />
        <input type="hidden" name="revision" value={undo.revision} />
        <input type="hidden" name="idempotencyKey" value={undo.idempotencyKey ?? key} />
        {undo.credential ? <input type="hidden" name="credential" value={undo.credential} /> : null}
        {!retry && (
          <p role="status" className="min-w-0 max-w-full">
            {m.library_removed()}
          </p>
        )}
        <Button className={entryActionClassName} variant="outline" size="sm" type="submit" disabled={disabled}>
          {retry ? m.library_entry_restore_retry_action() : m.editor_undo()}
        </Button>
      </form>
    </EntryOperation>
  );
}

export function EntryRemoveForm({
  subjectId,
  revision,
  incarnationId,
  idempotencyKey,
  credential,
  admitted,
  disabled = false,
  ...context
}: EntryFormContext & {
  subjectId: string;
  revision: number;
  incarnationId?: string | null;
  idempotencyKey: string;
  credential?: string | undefined;
  admitted?: boolean | undefined;
  disabled?: boolean;
}) {
  const client = useContext(QueryClientContext);
  const session = client?.getQueryData<{ csrfToken: string | null }>(['session']);
  return (
    <EntryOperation operation="library_entry.delete" admitted={admitted}>
      <form method="post" action="/library/entry" className="my-2 min-w-0 max-w-full">
        <ContextFields {...context} csrfToken={context.csrfToken ?? session?.csrfToken ?? null} />
        <input type="hidden" name="intent" value="remove" />
        <input type="hidden" name="subjectId" value={subjectId} />
        <input type="hidden" name="revision" value={revision} />
        {typeof incarnationId === 'string' ? <input type="hidden" name="incarnationId" value={incarnationId} /> : null}
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
        {credential ? <input type="hidden" name="credential" value={credential} /> : null}
        <Button className={entryActionClassName} variant="outline" size="sm" type="submit" disabled={disabled}>
          {m.library_remove_from_library()}
        </Button>
      </form>
    </EntryOperation>
  );
}

export function restoreFailureText(result: LibraryRestoreResult): string | null {
  if (result.ok) return null;
  if (result.reason === 'occupied') return m.library_restore_occupied();
  if (result.reason === 'stale') return m.library_restore_stale();
  if (result.reason === 'expired') return m.library_restore_expired();
  if (result.reason === 'closed') return m.platform_closed_message();
  return m.library_subject_unavailable();
}

/** This is also the document form's result: only a refusal that says occupied may display a current entry. */
export function EntryRestoreFeedback({ restore, locale }: { restore: LibraryRestoreResult; locale: string }) {
  const entry = restore.ok || restore.reason === 'occupied' ? restore.entry : undefined;
  const message = restore.ok ? m.library_bulk_undo_restored() : restoreFailureText(restore);
  return (
    <div className="min-w-0 max-w-full space-y-3 [overflow-wrap:anywhere]">
      {message ? (
        <p role="status" className="text-sm font-medium">
          {message}
        </p>
      ) : null}
      {entry ? <ReceivedEntry entry={entry} locale={locale} /> : null}
    </div>
  );
}

function ReceivedEntry({
  entry,
  locale,
  conflict = false,
}: {
  entry: ReloadedLibraryEntry;
  locale: string;
  conflict?: boolean;
}) {
  return entry.subject || entry.stateLabel ? (
    <article
      data-restored-entry={conflict ? undefined : true}
      data-entry-revision={entry.revision}
      className="min-w-0 max-w-full rounded-lg border border-border p-4"
    >
      <p className="font-medium">
        {entry.subject ? <LibraryTitle label={entry.subject.label} locale={locale} /> : m.library_subject_unavailable()}
      </p>
      {entry.stateLabel && <p className="text-sm text-muted-foreground">{entry.stateLabel}</p>}
    </article>
  ) : null;
}

export function EntryFormPage({
  locale,
  undo,
  restore,
  csrfToken,
  returnTo,
  removed = false,
  conflict = false,
  retryRemove,
}: {
  locale: string;
  undo?: LibraryRestoreReceipt | undefined;
  restore?: LibraryRestoreResult | undefined;
  csrfToken: string | null;
  returnTo: string;
  removed?: boolean;
  conflict?: boolean;
  retryRemove?: LibraryRemoveInput | undefined;
}) {
  const library = `/${locale}/library`;
  const ended = restore && !restore.ok && (restore.reason === 'stale' || restore.reason === 'expired');
  // A missing original key cannot be replaced by the key generated for a first Undo.
  const retry =
    !!undo?.idempotencyKey &&
    !!restore &&
    !restore.ok &&
    ['unavailable', 'closed', 'signed-out'].includes(restore.reason);
  return (
    <main className="mx-auto min-w-0 max-w-2xl space-y-6 p-6 text-foreground [overflow-wrap:anywhere]">
      <h1 className="text-2xl font-semibold">{m.library_heading()}</h1>
      {conflict ? <p role="status">{m.library_conflict()}</p> : null}
      {conflict && restore?.ok ? (
        <ReceivedEntry entry={restore.entry} locale={locale} conflict />
      ) : restore && !restore.ok && restore.reason === 'expired' ? (
        <p role="status" className="text-sm font-medium">
          {m.library_entry_restore_deadline_ended()}
        </p>
      ) : retry ? (
        <div className="space-y-1">
          {restore.reason === 'closed' && <p>{m.platform_closed_message()}</p>}
          <p role="status">{m.library_entry_restore_unconfirmed()}</p>
          <p className="text-sm text-muted-foreground">{m.library_entry_restore_original_deadline()}</p>
        </div>
      ) : restore ? (
        <EntryRestoreFeedback restore={restore} locale={locale} />
      ) : null}
      {undo && (!restore || retry) ? (
        <EntryUndoForm undo={undo} admitted retry={retry} locale={locale} csrfToken={csrfToken} returnTo={returnTo} />
      ) : null}
      {retryRemove ? (
        <EntryRemoveForm admitted {...retryRemove} locale={locale} csrfToken={csrfToken} returnTo={returnTo} />
      ) : null}
      {removed && !undo ? <p role="status">{m.library_removed()}</p> : null}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {ended ? (
          <a
            className={cn(buttonVariants({ variant: 'outline' }), 'ui-control h-auto whitespace-normal')}
            href={library}
          >
            {m.library_entry_restore_check()}
          </a>
        ) : null}
        {!ended || returnTo !== library ? (
          <a className={cn(buttonVariants({ variant: 'link', size: 'sm' }), 'ui-control-sm px-0')} href={returnTo}>
            {m.library_menu_back()}
          </a>
        ) : null}
      </div>
    </main>
  );
}
