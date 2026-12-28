import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState } from 'react';
import { useOperation } from '../../kernel/exposure';
import { startHostedReaderProgress } from '../../library/activity/progress/progress-server';
import type { HostedProgressSource } from '../../library/continue/hosted-checkpoint-source';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { ReadingLink } from './reading-link';
import { nativeBodyTarget } from './languages';
import type { BookChapterPage } from './source';

type Owner = {
  viewer: string;
  subjectId: string;
  locale: Locale;
  isCurrent: () => boolean;
  navigate: (href: string) => void;
};

export function HostedReaderProgress({ page, ...owner }: Owner & { page: BookChapterPage }) {
  const session = useSession();
  const canList = useOperation('progress_session.list');
  const canStart = useOperation('progress_session.create');
  const requestKey = useRef<string>(undefined);
  const { publication, selection } = page.address;
  if (
    !publication.releaseRevisionId ||
    session.state !== 'signed-in' ||
    session.subject !== owner.viewer ||
    (!canList && !(canStart && session.csrfToken))
  )
    return null;
  const source: HostedProgressSource = {
    catalogueId: publication.id,
    publicationRevisionId: publication.releaseRevisionId,
    occurrenceId: selection.occurrenceId,
    ...(selection.bodyLanguage === undefined ? {} : { bodyLanguage: selection.bodyLanguage }),
    ...nativeBodyTarget(selection.body),
  };
  return (
    <div className="flex min-w-0 flex-wrap items-start gap-2">
      {canList && (
        <ReadingLink
          className={buttonVariants({ variant: 'outline', className: 'ui-control whitespace-normal' })}
          href={`/${owner.locale}/library/progress?subjectId=${encodeURIComponent(owner.subjectId)}&state=active`}
        >
          {canStart && session.csrfToken
            ? m.library_audio_reader({}, { locale: owner.locale })
            : m.book_reader_progress_active({}, { locale: owner.locale })}
        </ReadingLink>
      )}
      {canStart && session.csrfToken && (
        <StartProgress
          key={session.csrfToken}
          {...owner}
          source={source}
          credential={session.csrfToken}
          requestKey={() => (requestKey.current ??= crypto.randomUUID())}
        />
      )}
    </div>
  );
}

function StartProgress({
  viewer,
  subjectId,
  locale,
  isCurrent,
  navigate,
  credential,
  source,
  requestKey,
}: Owner & { credential: string; source: HostedProgressSource; requestKey: () => string }) {
  const pending = useRef<AbortController | null>(null);
  const [state, setState] = useState<'ready' | 'pending' | 'unavailable'>('ready');
  useLayoutEffect(() => () => pending.current?.abort(), []);
  const options = { locale };

  async function start() {
    if (pending.current || !isCurrent()) return;
    const controller = new AbortController();
    pending.current = controller;
    setState('pending');
    try {
      const result = await startHostedReaderProgress({
        data: { viewer, subjectId, source, idempotencyKey: requestKey() },
        headers: { 'X-CSRF-Token': credential },
        signal: controller.signal,
      });
      if (controller.signal.aborted || !isCurrent()) return;
      if (result.ok) {
        navigate(`/${locale}/library/progress/${encodeURIComponent(result.id)}`);
        return;
      }
      setState('unavailable');
    } catch {
      if (!controller.signal.aborted && isCurrent()) setState('unavailable');
    } finally {
      pending.current = null;
    }
  }

  return (
    <div className="grid justify-items-start gap-2">
      <Button
        className="ui-control whitespace-normal"
        type="button"
        data-reading-pending={state === 'pending'}
        disabled={state === 'pending'}
        onClick={() => void start()}
      >
        {m.book_reader_progress_new({}, options)}
      </Button>
      <p className="max-w-prose text-sm text-muted-foreground">{m.book_reader_progress_scope({}, options)}</p>
      {state === 'unavailable' ? <p role="status">{m.book_reader_progress_unavailable({}, options)}</p> : null}
    </div>
  );
}
