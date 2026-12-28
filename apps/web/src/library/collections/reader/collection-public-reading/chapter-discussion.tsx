import { spoilerReadiness } from '@rezics/operations/resource';
import { Button } from '@rezics/ui/shadcn/button';
import { useRouter } from '@tanstack/react-router';
import { ExternalLink } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { productAnchor } from '../../../../product-entry-navigation';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { ChapterReactions } from '../../../../threads/chapter-reactions';
import { clubLabels } from '../../club-labels';
import { discussionHref } from '../../reading-discussion';
import type { ReadingTarget } from '../../reading-schedule';
import { EditionCorrespondence } from './edition-correspondence';
import type { SharedCollectionMember } from './guide-start-query';
import { readingSession } from './session-file';
import { savedSessions, sessionKey, type Session } from './session-notes';
import { useReadingShelf, useShelfRevision } from './use-reading-shelf';

export function ChapterDiscussion({
  page,
  target,
  href,
}: {
  page: SharedCollectionMember;
  target: ReadingTarget;
  href: string;
}) {
  const { owner } = useReadingShelf();
  const version = useShelfRevision();
  const stop = useMemo(() => readingSession(page, target), [page, target]);
  const visit = JSON.stringify([owner, version, stop, href, target.discussion, page.collection.revision]);
  if (!target.discussion) return null;
  return (
    <DiscussionVisit
      key={visit}
      owner={owner}
      stop={stop}
      chapter={target.chapter}
      href={href}
      discussion={target.discussion}
      revision={page.collection.revision}
    />
  );
}

function DiscussionVisit({
  owner,
  stop,
  chapter,
  discussion,
  href,
  revision,
}: {
  owner: string | null;
  stop: Session | undefined;
  chapter: string;
  discussion: NonNullable<ReadingTarget['discussion']>;
  href: string;
  revision: number;
}) {
  const router = useRouter({ warn: false });
  const [revealed, setRevealed] = useState(false);
  const [finished, setFinished] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const id = useId();
  const text = clubLabels();
  useEffect(() => {
    const saved = stop && savedSessions(owner)?.find((row) => sessionKey(row) === sessionKey(stop));
    setFinished(spoilerReadiness({ kind: 'stop', current: stop, saved }) === 'ready');
  }, [owner, stop]);
  const ready = finished || confirmed;
  return (
    <section aria-labelledby={id} className="min-w-0 max-w-prose space-y-2 text-sm wrap-anywhere">
      <h3 id={id} className="font-semibold">
        {text.chapter}
        <span className="sr-only"> · {chapter}</span>
      </h3>
      {!ready && !revealed && <p className="text-muted-foreground">{text.spoiler}</p>}
      {!revealed && !finished && stop?.readingWorkId && stop.placement && !stop.passage && (
        <EditionCorrespondence current={stop} revision={revision} owner={owner} onChange={setConfirmed} />
      )}
      <Button
        className="ui-control h-auto max-w-full whitespace-normal"
        type="button"
        variant={ready && !revealed ? 'default' : 'outline'}
        aria-expanded={revealed}
        onClick={() => {
          setConfirmed(false);
          setRevealed(!revealed);
        }}
      >
        {revealed ? m.subject_spoiler_hide() : ready ? text.ready : text.reveal}
      </Button>
      {revealed && (
        <>
          <p className="text-muted-foreground">{text.posted}</p>
          <ChapterReactions link={discussion} reader={owner} returnTo={href} />
          <a
            href={productAnchor(router, discussionHref(discussion, getLocale()))}
            target="_blank"
            rel="noopener noreferrer"
            className="ui-control inline-flex items-center gap-2 font-medium underline underline-offset-4"
          >
            {m.collection_lists_agenda_discussion()}
            <ExternalLink className="size-4" aria-hidden />
            <span className="sr-only">{m.guide_new_tab()}</span>
          </a>
        </>
      )}
    </section>
  );
}
