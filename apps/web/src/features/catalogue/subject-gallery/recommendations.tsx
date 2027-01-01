import { videoTime } from '@rezics/document/snapshot';
import { Cover } from '@rezics/ui/cover';
import { Button } from '@rezics/ui/shadcn/button';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { readSparseWindows } from '../../../search/read-sparse-windows';
import { seenCursor, type CursorHistory } from '../../../search/visited-pages';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { useSession } from '../../../session/query';
import type { Reader } from '../../../subject/reader';
import type { Related, Subject } from '../../../subject/read-contract';
import { subjectHref } from '../../../subject/subject-href';
import { VideoPostAppearances } from '../../../video/post-appearances';
import {
  readRecommendationDelivery,
  useRecommendationReader,
  type VideoCandidate,
  type VideoPreview,
} from '../../../video/recommendation-delivery';
import type { PageLink } from '../../pages/shared';
import { candidateContext } from '../candidate-context';
import { ArtworkReaderContext } from '../subject-artwork/session';
import { videoType } from './model';
import { galleryPurpose } from './placement';
import { loadRecommendations } from './recommendation-action';
import { recommendationSources, type Recommendation, type Source } from './recommendation-read';

type Props = {
  subject: Subject;
  related: Related;
  reader: Reader;
  locale: string;
  realm?: string | undefined;
  link: PageLink;
};
type Visit = Props & { expectedReader: string | null };
type Turn = { sources: Source[]; pending: (Recommendation & VideoCandidate)[]; previous: string[] };
type Page = { rows: (Recommendation & VideoPreview)[]; next?: Turn; failed: boolean };

export function VideoRecommendations(props: Props) {
  const { subject, reader, locale, realm, link } = props;
  const { incarnation } = useContext(ArtworkReaderContext);
  const session = useSession();
  if (
    subject.type !== videoType ||
    incarnation == null ||
    (session.state !== 'signed-in' && session.state !== 'signed-out')
  )
    return null;
  const key = JSON.stringify([
    incarnation,
    subject.id,
    subject.context,
    subject.revision,
    subject.release,
    session.subject,
    reader.spoilerLevel,
    reader.suitability,
    locale,
    realm,
  ]);
  return (
    <div key={key} data-slot="video-related" className="min-w-0 space-y-5 empty:hidden">
      <Selection {...props} expectedReader={session.subject ?? null} />
      {!realm && subject.context === candidateContext && (
        <VideoPostAppearances subjectId={subject.id} locale={locale} link={link} />
      )}
    </div>
  );
}

async function readPage(
  visit: Visit,
  client: ReturnType<typeof useRecommendationReader>,
  turn: Turn | undefined,
  signal: AbortSignal,
): Promise<Page> {
  const { subject, related, reader, locale, realm, expectedReader } = visit;
  const { context } = subject;
  const { spoilerLevel } = reader;
  const initial = recommendationSources(subject, related, spoilerLevel, locale);
  const candidates = new Map<string, Recommendation & VideoCandidate>();
  let sources = turn?.sources ?? initial.sources;
  let failed = false;
  function add(row: Recommendation, credit?: string) {
    if (row.id === subject.id || turn?.previous.includes(row.id)) return;
    const existing = candidates.get(row.id);
    if (!existing) candidates.set(row.id, row);
    if (credit && !(existing ?? row).credit) candidates.set(row.id, { ...(existing ?? row), credit });
  }
  if (turn?.pending.length) {
    for (const item of turn.pending) add(item);
  } else {
    const pages = await loadRecommendations({
      data: { sources, expectedReader, context, locale, spoilerLevel },
      signal,
    });
    if (!pages) return { rows: [], failed: true };
    for (const [index, page] of pages.entries()) {
      const name = initial.names.get(sources[index]!.id);
      for (const item of page.rows) {
        if (item.reason === 'creator') add(item, name);
        else if (name && (item.reason === 'series' || item.reason === 'topic')) add({ ...item, contextLabel: name });
        else add(item);
      }
      failed ||= !!page.failed;
    }
    sources = pages.flatMap((page) => (page.next ? [page.next] : []));
    if (!turn) for (const work of initial.works) add(work);
  }
  signal.throwIfAborted();
  const videos = [...candidates.values()].filter((item) => item.type === videoType);
  const works = [...candidates.values()].filter((item) => item.type !== videoType);
  const delivery = await readRecommendationDelivery(
    client,
    videos,
    {
      context,
      realm,
      spoilerLevel,
      signedIn: expectedReader !== null,
    },
    signal,
  );
  const rows = [
    ...videos.flatMap((video) => {
      const preview = delivery.admitted.get(video.id);
      return preview ? [{ ...video, ...preview }] : [];
    }),
    ...works,
  ];
  return {
    rows,
    failed: failed || delivery.failed,
    ...(sources.length || delivery.pending.length
      ? {
          next: {
            sources,
            pending: delivery.pending,
            previous: [...(turn?.previous ?? []), ...rows.map((row) => row.id)].slice(-32),
          },
        }
      : {}),
  };
}

// Only source addresses and unresolved candidates identify progress. Keep media,
// names and previously rendered rows out of cursor history.
function position(turn: Turn) {
  return JSON.stringify([
    turn.sources.map(({ id, property, cursor, gallery }) => [id, property, cursor, gallery?.id, gallery?.cursor]),
    turn.pending.map(({ id, cursor }) => [id, cursor]),
  ]);
}

type Request = { turn?: Turn | undefined; history?: CursorHistory | undefined };
type Response = {
  request: Request;
  page: Page;
  attempted: Turn | undefined;
  history: CursorHistory | undefined;
  cycle: boolean;
};

function Selection(props: Visit) {
  const [visit] = useState(props);
  const [request, load] = useState<Request>({});
  const [result, show] = useState<Response>();
  const client = useRecommendationReader();
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const { locale, reader, link: Link } = props;
  const o = { locale: locale as never };
  useEffect(() => {
    const controller = new AbortController();
    let upcoming = request.turn;
    void readSparseWindows<{ page: Page; attempted: Turn | undefined }>({
      cursor: request.turn ? position(request.turn) : null,
      signal: controller.signal,
      history: request.history,
      read: async (_, signal) => {
        const attempted = upcoming;
        const page = await readPage(visit, client, attempted, signal).catch(() => ({ rows: [], failed: true }));
        return { page, attempted };
      },
      next: ({ page }) => {
        if (page.failed || page.rows.length || !page.next) return null;
        upcoming = page.next;
        return position(upcoming);
      },
    }).then(
      ({ value, history }) => {
        if (controller.signal.aborted) return;
        const cycle = !!value.page.next && seenCursor(history, position(value.page.next));
        show({ request, ...value, history, cycle });
      },
      () => {
        if (!controller.signal.aborted)
          show({
            request,
            page: { rows: [], failed: true },
            attempted: upcoming,
            history: request.history,
            cycle: false,
          });
      },
    );
    return () => controller.abort();
  }, [client, request, visit]);
  const current = result?.request === request ? result : undefined;
  const page = current?.page;
  if (!request.turn && page && !page.failed && !page.rows.length && !page.next) return null;
  function move(next: typeof request) {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
    load(next);
  }
  const reason = {
    gallery: m.video_related_gallery({}, o),
    series: m.video_related_series({}, o),
    creator: m.video_related_creator({}, o),
    topic: m.video_related_topic({}, o),
    work: m.video_related_work({}, o),
  };
  return (
    <section data-slot="video-recommendations" aria-labelledby={id} aria-busy={!page} className="min-w-0 space-y-3">
      <h2
        id={id}
        ref={heading}
        tabIndex={-1}
        className="scroll-mt-20 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-ring"
      >
        {m.video_related_title({}, o)}
      </h2>
      {page?.rows.length ? (
        <ol className="space-y-4">
          {page.rows.map(
            ({ id, title, type, language, cover, purpose, credit, contextLabel, durationMs, poster, reason: kind }) => (
              <li key={id}>
                <Link
                  href={subjectHref({ id, label: title }, locale).href}
                  className="group grid min-w-0 grid-cols-[min(41%,11rem)_minmax(0,1fr)] items-start gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="relative block aspect-video overflow-hidden rounded-lg bg-muted">
                    <Cover
                      inline
                      subject={{ id, title, types: [type] }}
                      cover={cover}
                      ratio="16:9"
                      size="fill"
                      src={coverSrc}
                      crop={{ width: 176 }}
                      suitability={reader.suitability}
                      decorative
                    />
                    {poster && reader.suitability === 'show' && !cover && (
                      <img
                        src={poster}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 size-full object-cover"
                        onError={(event) => {
                          event.currentTarget.hidden = true;
                        }}
                      />
                    )}
                    {durationMs && (
                      <bdi
                        dir="ltr"
                        className="absolute end-1 bottom-1 z-[2] rounded-sm bg-black/80 px-1 text-xs font-medium text-white tabular-nums"
                      >
                        {videoTime(Math.ceil(durationMs / 1000) * 1000)}
                      </bdi>
                    )}
                  </span>
                  <span className="min-w-0 text-xs leading-5 text-muted-foreground">
                    <bdi
                      lang={language}
                      className="mb-1 line-clamp-2 text-sm leading-snug font-semibold text-balance wrap-anywhere text-foreground group-hover:underline"
                    >
                      {title}
                    </bdi>
                    {(credit || contextLabel) && <bdi className="block truncate">{credit || contextLabel}</bdi>}
                    <span>{purpose ? galleryPurpose(purpose, locale) : reason[kind]}</span>
                  </span>
                </Link>
              </li>
            ),
          )}
        </ol>
      ) : page?.failed || current?.cycle ? null : (
        <p role="status" className="text-sm text-muted-foreground">
          {page ? m.video_related_empty({}, o) : m.candidate_loading({}, o)}
        </p>
      )}
      {page?.failed && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span role="alert">{m.video_related_error({}, o)}</span>
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            onClick={() => move({ ...request, turn: current?.attempted })}
          >
            {m.changes_retry({}, o)}
          </Button>
        </div>
      )}
      {current?.cycle && <p role="status">{m.search_window_repeated({}, o)}</p>}
      {page && (request.turn || page.next) && (
        <div className="flex flex-wrap gap-2">
          {(request.turn || current?.cycle) && (
            <Button type="button" variant="ghost" className="ui-control" onClick={() => move({})}>
              {m.av_first_page({}, o)}
            </Button>
          )}
          {page.next && !current?.cycle && (
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              onClick={() => move({ turn: page.next!, history: current?.history })}
            >
              {m.video_related_continue({}, o)}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
