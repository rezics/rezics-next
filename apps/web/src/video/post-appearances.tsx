import { isVideoReference, videoInterval } from '@rezics/document/snapshot';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowUpRight } from 'lucide-react';
import { useContext, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { PageLink } from '../features/pages/shared';
import { m } from '../paraglide/messages.js';
import { browserSessionOwner } from '../reader/lifetime/index';
import { videoPostHref } from '../threads/thread-href';
import { VideoReaderContext, type VideoReader } from './sources';

type Props = { subjectId: string; locale: string; link?: PageLink | undefined };
type Page = Awaited<ReturnType<VideoReader['appearances']>>;
type Request = { cursor?: string };

/** Mount only for a disclosed Global work. A changed reader must never see the last reader's links. */
export function VideoPostAppearances({ subjectId, locale, link }: Props) {
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  return (
    <Appearances
      key={JSON.stringify([owner.revision, subjectId, locale])}
      subjectId={subjectId}
      locale={locale}
      link={link}
    />
  );
}

function Appearances({ subjectId, locale, link }: Props) {
  const Link = link ?? 'a';
  const o = { locale: locale as never };
  const client = useContext(VideoReaderContext);
  const heading = useId();
  const title = useRef<HTMLHeadingElement>(null);
  function changePage(next: Request) {
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView({ block: 'nearest' });
    load(next);
  }
  const [request, load] = useState<Request>({});
  const [response, show] = useState<{ request: Request; result: Page | 'error' }>();
  const page = response?.request === request ? response.result : undefined;
  useEffect(() => {
    const controller = new AbortController();
    void client.appearances({ subjectId, ...request }, { signal: controller.signal }).then(
      (result) => {
        if (!controller.signal.aborted) show({ request, result });
      },
      () => {
        if (!controller.signal.aborted) show({ request, result: 'error' });
      },
    );
    return () => controller.abort();
  }, [client, subjectId, request]);
  // Each continued read replaces the page. A filtered page can have no items and a valid next cursor.
  const rows =
    page && page !== 'error'
      ? page.items.flatMap(({ post, reference, title, createdAt, documentKind }) => {
          if (!isVideoReference(reference) || reference.subjectId !== subjectId) return [];
          const href = videoPostHref(locale, post);
          return href ? [{ post, reference, href, title: title?.trim(), createdAt, documentKind }] : [];
        })
      : [];
  const next = page && page !== 'error' && page.nextCursor;
  if (!request.cursor && page && page !== 'error' && !next && !rows.length) return null;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const peers = rows.map(({ post }) => post.postId);
  const encodes = rows.flatMap(({ reference }) => (reference.packageRevisionId ? [reference.packageRevisionId] : []));
  const sources = rows.flatMap(({ reference }) => (reference.sourceId ? [reference.sourceId] : []));
  const cuts = rows.flatMap(({ reference }) => (reference.timelineId ? [reference.timelineId] : []));
  return (
    <section data-slot="video-appearances" aria-labelledby={heading} className="min-w-0 space-y-2">
      <h2
        id={heading}
        ref={title}
        tabIndex={-1}
        className="scroll-mt-20 font-semibold focus-visible:outline-2 focus-visible:outline-ring"
      >
        {m.document_video_posts({}, o)}
      </h2>
      <div aria-live="polite" aria-busy={!page}>
        {!page ? (
          <p role="status" className="text-sm text-muted-foreground">
            {m.candidate_loading({}, o)}
          </p>
        ) : page === 'error' ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span role="alert">{m.document_video_posts_error({}, o)}</span>
            <Button type="button" variant="outline" className="ui-control" onClick={() => changePage({ ...request })}>
              {m.changes_retry({}, o)}
            </Button>
          </div>
        ) : !rows.length ? (
          <p role="status" className="text-sm text-muted-foreground">
            {m.document_video_posts_empty({}, o)}
          </p>
        ) : (
          <ol className="divide-y divide-border">
            {rows.map(({ post, reference, href, title, createdAt, documentKind }, index) => (
              <li key={JSON.stringify([post.postId, post.revisionId, post.nodeId, index])}>
                <Link
                  href={href}
                  {...(!link && { target: '_blank' as const, rel: 'noopener noreferrer' })}
                  className="ui-touch-target flex min-w-0 items-center gap-3 rounded-md py-2 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="text-muted-foreground tabular-nums">{index + 1}.</span>
                  <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <span className="min-w-0 space-y-0.5">
                      <bdi className="block font-medium wrap-anywhere">
                        {title || (documentKind === 'reply' ? m.own_drafts_reply({}, o) : m.exact_revision_post({}, o))}
                      </bdi>
                      <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        {Number.isFinite(Date.parse(createdAt)) && (
                          <time dateTime={createdAt}>{date.format(new Date(createdAt))}</time>
                        )}
                        {(!title ||
                          rows.some((other) => other.title === title && other.post.postId !== post.postId)) && (
                          <bdi className="font-mono">{shortenIdentifier(post.postId, peers)}</bdi>
                        )}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2">
                      {reference.sourceId && (
                        <span className="text-muted-foreground">
                          {m.video_player_fixed({}, o)} ·{' '}
                          <bdi className="font-mono text-xs">{shortenIdentifier(reference.sourceId, sources)}</bdi>
                        </span>
                      )}
                      {reference.timelineId && (
                        <span className="text-muted-foreground">
                          {m.document_video_cut({}, o)} ·{' '}
                          <bdi className="font-mono text-xs">{shortenIdentifier(reference.timelineId, cuts)}</bdi>
                        </span>
                      )}
                      {reference.packageRevisionId && (
                        <span className="text-muted-foreground">
                          {m.document_video_encode({}, o)} ·{' '}
                          <bdi className="font-mono text-xs">
                            {shortenIdentifier(reference.packageRevisionId, encodes)}
                          </bdi>
                        </span>
                      )}
                      {reference.startMs !== undefined && (
                        <bdi dir="ltr" className="tabular-nums">
                          {videoInterval(reference)}
                        </bdi>
                      )}
                    </span>
                  </div>
                  {!link && (
                    <>
                      <ArrowUpRight aria-hidden className="size-4 shrink-0" />
                      <span className="sr-only">{m.catalogue_context_new_tab({}, o)}</span>
                    </>
                  )}
                </Link>
              </li>
            ))}
          </ol>
        )}
      </div>
      {(request.cursor || next) && (
        <div className="flex flex-wrap gap-2">
          {request.cursor && (
            <Button
              type="button"
              variant="ghost"
              disabled={!page}
              className="ui-control"
              onClick={() => changePage({})}
            >
              {m.av_first_page({}, o)}
            </Button>
          )}
          {next && (
            <Button type="button" variant="outline" className="ui-control" onClick={() => changePage({ cursor: next })}>
              {m.av_next_page({}, o)}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
