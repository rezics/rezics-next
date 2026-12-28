import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { historicalReaderSource } from '../threads/historical-reader-provenance';
import type { StudioFailure } from './contract';
import { readOwnedHostedBook } from './owner-read';
import { hostedBookAnchor } from './hosted-inventory';
import { manuscriptCopy } from './manuscript-editor-copy';
import { visitIdentity, type StudioSearch } from './visit-search';
import { StudioMessage } from './visit-state';

// Start a new owner observation only on request. The rejected viewer cannot admit an editor.
function ReopenBook({
  accountId,
  catalogueId,
  cursor,
  locale,
}: {
  accountId: string;
  catalogueId: string;
  cursor: string | undefined;
  locale: Locale;
}) {
  const client = useQueryClient();
  const search = useSearch({ from: '/studio' });
  const navigate = useNavigate({ from: '/studio' });
  const request = useRef<AbortController | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'failed' | 'ended'>('idle');
  useEffect(() => () => request.current?.abort(), [client]);

  async function reopen() {
    if (request.current) return;
    const source = historicalReaderSource(client);
    const origin = source.read();
    if (!origin.healthy || origin.state !== 'signed-in' || origin.subject !== accountId) {
      setState('ended');
      return;
    }
    const address = window.location.href;
    const controller = new AbortController();
    request.current = controller;
    setState('loading');
    const fresh = await readOwnedHostedBook({
      data: { accountId, catalogueId, locale },
      signal: controller.signal,
    }).catch(() => null);
    request.current = null;
    if (controller.signal.aborted) return;
    const now = source.read();
    if (
      window.location.href !== address ||
      !now.healthy ||
      now.state !== 'signed-in' ||
      now.subject !== accountId ||
      now.sourceId !== origin.sourceId ||
      now.generation !== origin.generation
    ) {
      setState('ended');
      return;
    }
    if (
      !fresh?.ok ||
      fresh.value.viewer.accountId !== accountId ||
      !Number.isSafeInteger(fresh.value.viewer.authnEpoch) ||
      fresh.value.item.catalogueId !== catalogueId ||
      fresh.value.item.threadId !== null
    ) {
      setState('failed');
      return;
    }
    // Resume the requested editor, never a pending command. The route still verifies
    // the requested occurrence against the original outline revision.
    const ownerEpoch = String(fresh.value.viewer.authnEpoch);
    await navigate({
      to: '/studio',
      replace: true,
      reloadDocument: ownerEpoch === search.ownerEpoch,
      search: {
        catalogueId,
        ownerAccount: accountId,
        ownerEpoch,
        chapter: search.chapter,
        manuscript: search.manuscript,
        outlineRevision: search.outlineRevision,
        cursor,
      },
    }).catch(() => setState('failed'));
  }

  const copy = manuscriptCopy[locale];
  const action =
    search.chapter === 'drafts'
      ? copy.chapters
      : search.chapter === 'new'
        ? copy.newChapter
        : search.chapter || search.manuscript
          ? m.rw_studio_resume({}, { locale })
          : copy.openBook;
  if (state === 'ended') return <p role="alert">{m.studio_books_ended({}, { locale })}</p>;
  return (
    <div>
      <Button className="ui-control" type="button" disabled={state === 'loading'} onClick={() => void reopen()}>
        {state === 'loading' ? m.studio_draft_point_loading({}, { locale }) : action}
      </Button>
      {state === 'failed' ? <p role="alert">{m.studio_workspace_book_unavailable({}, { locale })}</p> : null}
    </div>
  );
}

export function StudioBookRecovery({
  error,
  retry,
  catalogueId,
  editorAccount,
  ended,
  locale,
  search,
}: {
  error: Pick<StudioFailure, 'kind' | 'message'> | null;
  catalogueId: string;
  editorAccount: string | null;
  ended: boolean;
  retry: boolean;
  locale: Locale;
  search: StudioSearch;
}) {
  return (
    <StudioMessage
      message={
        ended
          ? m.studio_books_ended({}, { locale })
          : editorAccount && error?.kind === 'denied'
            ? m.studio_workspace_open_failed({}, { locale })
            : (error?.message ?? m.studio_workspace_book_unavailable({}, { locale }))
      }
    >
      <div className="flex flex-wrap gap-x-5">
        {editorAccount && error?.kind === 'denied' ? (
          <ReopenBook
            key={JSON.stringify([editorAccount, locale, visitIdentity(search)])}
            accountId={editorAccount}
            catalogueId={catalogueId}
            cursor={search.cursor}
            locale={locale}
          />
        ) : null}
        {retry ? (
          <Link className="studio-skip min-h-10" to="/studio" search={search} reloadDocument>
            {m.studio_books_retry({}, { locale })}
          </Link>
        ) : null}
        <Link
          className="studio-skip min-h-10"
          to="/studio"
          search={{ books: '1', ...(editorAccount && search.cursor ? { cursor: search.cursor } : {}) }}
          hash={editorAccount ? hostedBookAnchor(catalogueId) : ''}
          hashScrollIntoView={false}
          reloadDocument
        >
          {m.studio_books_reopen({}, { locale })}
        </Link>
      </div>
    </StudioMessage>
  );
}
